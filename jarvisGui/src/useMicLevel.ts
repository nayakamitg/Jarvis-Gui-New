import { useEffect, useRef, useState } from 'react'

/**
 * Microphone capture for audio-reactive visuals. Manages getUserMedia +
 * AudioContext/AnalyserNode and exposes the live analyser (plus a scratch
 * buffer) so a render loop can read loudness each frame. Extracted from
 * JarvisCrypto so both the Jarvis hero and the Lumi sphere can share it.
 */
export function useMicLevel() {
  const [listening, setListening] = useState(false)
  const [error, setError] = useState('')

  const analyserRef = useRef<AnalyserNode | null>(null)
  const bufRef = useRef<Uint8Array<ArrayBuffer> | null>(null)
  const acRef = useRef<AudioContext | null>(null)
  const streamRef = useRef<MediaStream | null>(null)

  const stop = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    if (acRef.current) {
      try {
        acRef.current.close()
      } catch {
        /* ignore */
      }
      acRef.current = null
    }
    analyserRef.current = null
    setListening(false)
  }

  // Stop the mic when the consumer unmounts.
  useEffect(() => () => stop(), [])

  const toggle = async () => {
    if (listening) {
      stop()
      return
    }
    const inFrame = window.self !== window.top
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError(
        inFrame
          ? 'Mic is blocked inside this embedded preview. Open the page in its own browser tab to use it.'
          : 'This browser has no microphone API available.',
      )
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      })
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      const ac = new AC()
      acRef.current = ac
      if (ac.state === 'suspended') await ac.resume()
      const src = ac.createMediaStreamSource(stream)
      const analyser = ac.createAnalyser()
      analyser.fftSize = 1024
      analyser.smoothingTimeConstant = 0.6
      src.connect(analyser)
      analyserRef.current = analyser
      bufRef.current = new Uint8Array(new ArrayBuffer(analyser.fftSize))
      streamRef.current = stream
      setListening(true)
      setError('')
    } catch (e) {
      const name = e instanceof DOMException ? e.name : ''
      let msg: string
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        msg = inFrame
          ? 'This embedded preview blocks the mic (frame permission policy). Open the page in its own browser tab, then allow the mic.'
          : 'Mic permission was denied. Click the mic/lock icon in the address bar and allow it, then retry.'
      } else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
        msg = 'No microphone was found on this device.'
      } else if (name === 'NotReadableError') {
        msg = 'The microphone is in use by another app. Close it and retry.'
      } else {
        msg = 'Could not start the microphone' + (name ? ' (' + name + ').' : '.')
      }
      setError(msg)
    }
  }

  return { listening, error, toggle, analyserRef, bufRef }
}
