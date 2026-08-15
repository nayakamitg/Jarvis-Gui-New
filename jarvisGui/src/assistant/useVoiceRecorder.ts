/**
 * Microphone capture that produces 16-bit PCM WAV.
 *
 * `MediaRecorder` — the obvious choice — emits WebM/Opus, which the backend
 * cannot decode locally. That matters: the voice gate that stops silence being
 * billed and hallucinated into text only runs on WAV. So this records raw
 * samples through the Web Audio API and writes the WAV header itself.
 *
 * Audio is downsampled to 16 kHz mono, which is what speech models want and
 * roughly a third of the upload of the browser's native 48 kHz.
 */

import { useCallback, useEffect, useRef, useState } from 'react'

/** What speech recognisers expect, and what the backend's VAD assumes. */
const TARGET_SAMPLE_RATE = 16000

/** Buffer size for the capture callback: ~85 ms at 48 kHz. Smaller stutters. */
const BUFFER_SIZE = 4096

export interface VoiceRecorder {
  recording: boolean
  /** 0–1, for a level meter. Smoothed so it does not strobe. */
  level: number
  /** Set when the microphone could not be opened. */
  error: string | null
  start: () => Promise<void>
  /** Resolves with the recording, or null if nothing usable was captured. */
  stop: () => Promise<Blob | null>
  cancel: () => void
}

/** Average several input frames down to one output frame. */
function downsample(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (toRate >= fromRate) return input

  const ratio = fromRate / toRate
  const output = new Float32Array(Math.floor(input.length / ratio))

  for (let i = 0; i < output.length; i += 1) {
    const start = Math.floor(i * ratio)
    const end = Math.min(Math.floor((i + 1) * ratio), input.length)
    let sum = 0
    for (let j = start; j < end; j += 1) sum += input[j]
    // Averaging rather than picking one sample: cheap anti-aliasing, and
    // dropping samples outright adds high-frequency noise that reads as hiss
    // to the zero-crossing half of the voice gate.
    output[i] = end > start ? sum / (end - start) : 0
  }
  return output
}

/** Wrap float samples in a mono 16-bit PCM WAV container. */
function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2)
  const view = new DataView(buffer)

  const writeText = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i))
  }

  writeText(0, 'RIFF')
  view.setUint32(4, 36 + samples.length * 2, true)
  writeText(8, 'WAVE')
  writeText(12, 'fmt ')
  view.setUint32(16, 16, true) // PCM header size
  view.setUint16(20, 1, true) // format: PCM
  view.setUint16(22, 1, true) // channels: mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true) // byte rate
  view.setUint16(32, 2, true) // block align
  view.setUint16(34, 16, true) // bits per sample
  writeText(36, 'data')
  view.setUint32(40, samples.length * 2, true)

  let offset = 44
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true)
    offset += 2
  }

  return new Blob([buffer], { type: 'audio/wav' })
}

export function useVoiceRecorder(): VoiceRecorder {
  const [recording, setRecording] = useState(false)
  const [level, setLevel] = useState(0)
  const [error, setError] = useState<string | null>(null)

  const streamRef = useRef<MediaStream | null>(null)
  const contextRef = useRef<AudioContext | null>(null)
  const processorRef = useRef<ScriptProcessorNode | null>(null)
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null)
  const chunksRef = useRef<Float32Array[]>([])

  /** Release the microphone and the audio graph. Safe to call twice. */
  const teardown = useCallback(() => {
    processorRef.current?.disconnect()
    sourceRef.current?.disconnect()
    // Stopping the tracks is what actually turns the browser's recording
    // indicator off; without it the tab looks like it is still listening.
    streamRef.current?.getTracks().forEach((track) => track.stop())
    void contextRef.current?.close().catch(() => {})

    processorRef.current = null
    sourceRef.current = null
    streamRef.current = null
    contextRef.current = null
  }, [])

  const start = useCallback(async () => {
    setError(null)
    chunksRef.current = []

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      streamRef.current = stream

      const context = new AudioContext()
      contextRef.current = context

      const source = context.createMediaStreamSource(stream)
      sourceRef.current = source

      // ScriptProcessorNode is deprecated in favour of AudioWorklet, but it is
      // supported everywhere, needs no separately served module, and there is
      // no removal date. Revisit if a browser actually drops it.
      const processor = context.createScriptProcessor(BUFFER_SIZE, 1, 1)
      processorRef.current = processor

      processor.onaudioprocess = (event) => {
        const input = event.inputBuffer.getChannelData(0)
        chunksRef.current.push(new Float32Array(input))

        let peak = 0
        for (let i = 0; i < input.length; i += 1) {
          const value = Math.abs(input[i])
          if (value > peak) peak = value
        }
        // Ease towards the peak so the meter moves smoothly rather than
        // flickering on every buffer.
        setLevel((previous) => previous * 0.7 + Math.min(peak * 2, 1) * 0.3)
      }

      source.connect(processor)
      // Chrome will not run a ScriptProcessor that is not connected to a
      // destination, so route it to one at zero gain rather than to the
      // speakers, which would echo the microphone back.
      const mute = context.createGain()
      mute.gain.value = 0
      processor.connect(mute)
      mute.connect(context.destination)

      setRecording(true)
    } catch (caught) {
      teardown()
      const message =
        caught instanceof DOMException && caught.name === 'NotAllowedError'
          ? 'Microphone access was denied. Allow it in the browser address bar and try again.'
          : caught instanceof Error
            ? caught.message
            : 'Could not open the microphone.'
      setError(message)
      setRecording(false)
    }
  }, [teardown])

  const stop = useCallback(async (): Promise<Blob | null> => {
    if (!recording) return null

    const sourceRate = contextRef.current?.sampleRate ?? TARGET_SAMPLE_RATE
    const chunks = chunksRef.current

    teardown()
    setRecording(false)
    setLevel(0)
    chunksRef.current = []

    const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0)
    if (total === 0) return null

    const merged = new Float32Array(total)
    let offset = 0
    for (const chunk of chunks) {
      merged.set(chunk, offset)
      offset += chunk.length
    }

    const resampled = downsample(merged, sourceRate, TARGET_SAMPLE_RATE)
    return encodeWav(resampled, TARGET_SAMPLE_RATE)
  }, [recording, teardown])

  const cancel = useCallback(() => {
    teardown()
    chunksRef.current = []
    setRecording(false)
    setLevel(0)
  }, [teardown])

  // Leaving the page mid-recording must not leave the microphone open.
  useEffect(() => teardown, [teardown])

  return { recording, level, error, start, stop, cancel }
}
