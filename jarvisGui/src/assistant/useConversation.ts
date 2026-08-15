/**
 * The conversation itself: type or speak, and get an answer back.
 *
 * Both inputs land on the same agent loop and share one conversation id, so
 * you can ask by voice and follow up by typing without losing the thread.
 */

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { ApiError, api, audioUrlFromBase64, type SpeechProviders } from './api'
import { useVoiceRecorder, type VoiceRecorder } from './useVoiceRecorder'
import { enqueueSpeech, speechAnalyserRef, speechBufRef, stopSpeaking } from './voicePlayback'

export interface Turn {
  id: string
  role: 'user' | 'assistant'
  text: string
  /** Set on a user turn that came from the microphone. */
  spoken?: boolean
  /** Set on an assistant turn that was read aloud. There is no player in the
   *  thread — the hook speaks the reply once, when it arrives. */
  audioUrl?: string
  /** Which LLM or speech provider served this turn, for the activity panel. */
  provider?: string | null
  /** Present when the turn failed; `text` then holds the message. */
  failed?: boolean
  at: number
}

export type ConversationStatus = 'idle' | 'recording' | 'transcribing' | 'thinking' | 'speaking'

/**
 * When a turn was in flight, in epoch ms.
 *
 * The activity feed carries everything the backend does — background workers,
 * the reminder scheduler, other clients — and almost none of it belongs in
 * this conversation. Pairing the feed against these windows is what tells the
 * two apart: a tool call inside one was made answering you.
 */
export interface TurnWindow {
  from: number
  /** `Infinity` while the turn is still running. */
  to: number
}

export interface ConversationState {
  turns: Turn[]
  /** When each turn was working, so its tool calls can be picked out. */
  windows: TurnWindow[]
  status: ConversationStatus
  conversationId: string | null
  error: string | null
  recorder: VoiceRecorder
  /** Null until the providers endpoint has answered. */
  providers: SpeechProviders | null
  /**
   * Live analyser on the reply currently being spoken, and a scratch buffer
   * for it. Same shape `useMicLevel` returns, so an audio-reactive visual can
   * take either source without caring which one it got.
   */
  voiceAnalyserRef: RefObject<AnalyserNode | null>
  voiceBufRef: RefObject<Uint8Array<ArrayBuffer> | null>
  /** True when at least one TTS provider has a healthy key. */
  canSpeak: boolean
  /** True when at least one STT provider has a healthy key. */
  canListen: boolean
  /** Speak replies aloud. Persisted for the session. */
  voiceReplies: boolean
  setVoiceReplies: (on: boolean) => void
  send: (text: string) => Promise<void>
  startRecording: () => Promise<void>
  stopRecording: () => Promise<void>
  cancelRecording: () => void
  reset: () => void
}

let turnCounter = 0
function nextId(): string {
  turnCounter += 1
  return `turn-${turnCounter}`
}

/**
 * One page, one voice — see `./voicePlayback`, which owns the element and the
 * analyser hanging off it.
 *
 * Speaking from here rather than from an <audio> element in the thread is what
 * makes a reply play exactly once: the activity panel's tabs mount and unmount
 * as you switch between them, and an element that autoplays on mount would say
 * the whole backlog again every time.
 */
export function useConversation(): ConversationState {
  const [turns, setTurns] = useState<Turn[]>([])
  const [windows, setWindows] = useState<TurnWindow[]>([])
  const [status, setStatus] = useState<ConversationStatus>('idle')
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [providers, setProviders] = useState<SpeechProviders | null>(null)
  const [voiceReplies, setVoiceReplies] = useState(true)

  const recorder = useVoiceRecorder()

  // Object URLs for synthesized audio have to be revoked or they leak for the
  // lifetime of the page. Tracked here rather than per-turn so unmount is one
  // sweep.
  const audioUrls = useRef<string[]>([])

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const found = await api.speechProviders()
        if (!cancelled) setProviders(found)
      } catch {
        // Speech is optional; the text field works without it.
        if (!cancelled) setProviders(null)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [])

  /**
   * Queue a reply to be read out, once.
   *
   * Queued rather than played: a reminder coming due at the same moment used to
   * cut the answer off mid-word. It waits its turn now — and since a reminder
   * outranks a reply, an answer that arrives during one is read out after it
   * rather than over it.
   *
   * `speaking` is set when it actually starts, not when it is queued, so the
   * sphere is not animating a voice that is still waiting behind something.
   */
  const speak = useCallback((url: string) => {
    enqueueSpeech({
      // The object URL is unique per clip, so it identifies this utterance.
      id: url,
      source: 'reply',
      resolve: async () => url,
      onStart: () => setStatus('speaking'),
      // Not revoked here: the clip stays on the turn in the thread, and the
      // sweep on unmount owns releasing it.
      onEnd: () => setStatus((current) => (current === 'speaking' ? 'idle' : current)),
    })
  }, [])

  // Go quiet on unmount, and hand the synthesized clips back to the browser.
  useEffect(() => {
    const urls = audioUrls.current
    return () => {
      stopSpeaking()
      urls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [])

  const addTurn = useCallback((turn: Omit<Turn, 'id' | 'at'>) => {
    const id = nextId()
    setTurns((previous) => [...previous, { ...turn, id, at: Date.now() }])
    return id
  }, [])

  /** Update one turn in place, for a reply that is still being written. */
  const patchTurn = useCallback((id: string, patch: Partial<Turn>) => {
    setTurns((previous) =>
      previous.map((turn) => (turn.id === id ? { ...turn, ...patch } : turn)),
    )
  }, [])

  const openWindow = useCallback(() => {
    setWindows((previous) => [...previous, { from: Date.now(), to: Number.POSITIVE_INFINITY }])
  }, [])

  const closeWindow = useCallback(() => {
    setWindows((previous) =>
      previous.map((window, index) =>
        index === previous.length - 1 && window.to === Number.POSITIVE_INFINITY
          ? { ...window, to: Date.now() }
          : window,
      ),
    )
  }, [])

  const rememberAudio = useCallback((base64: string, format?: string) => {
    const url = audioUrlFromBase64(base64, format ?? 'wav')
    audioUrls.current.push(url)
    return url
  }, [])

  /** Turn a thrown error into the sentence to show the user. */
  const describe = useCallback((caught: unknown): string => {
    if (caught instanceof ApiError) {
      if (caught.code === 'NOT_FOUND' && caught.status === 422) {
        return "I didn't hear anything — try again a little closer to the mic."
      }
      if (caught.code === 'PERMISSION_DENIED') {
        return `${caught.message}. Add the API key to assistant/.env and restart.`
      }
      if (caught.code === 'RATE_LIMITED') {
        return 'Every API key is rate limited right now. Try again shortly.'
      }
      return caught.message
    }
    return caught instanceof Error ? caught.message : 'Something went wrong.'
  }, [])

  const send = useCallback(
    async (text: string) => {
      const message = text.trim()
      if (!message || status === 'thinking') return

      // Asking something new is an interruption: stop mid-sentence rather than
      // talking over the next answer, and drop what was queued behind it too.
      // Those announcements are all still on screen as cards.
      stopSpeaking()
      setError(null)
      addTurn({ role: 'user', text: message })
      openWindow()
      setStatus('thinking')

      // The assistant's turn is created empty and filled in as the words
      // arrive, so the answer starts appearing in a few hundred milliseconds
      // rather than after the whole turn — tool calls, speech and all — is done.
      let replyId: string | null = null
      let streamed = ''

      try {
        await api.chatStream(
          message,
          conversationId ?? undefined,
          { speak: voiceReplies },
          (frame) => {
            switch (frame.type) {
              case 'delta':
                streamed += frame.text
                if (replyId === null) replyId = addTurn({ role: 'assistant', text: streamed })
                else patchTurn(replyId, { text: streamed })
                break

              case 'done': {
                setConversationId(frame.conversation_id)
                // `reply` is authoritative: a provider that could not stream
                // sends the whole answer here and no deltas at all.
                const text = frame.reply || streamed
                if (replyId === null) replyId = addTurn({ role: 'assistant', text })
                else patchTurn(replyId, { text })
                patchTurn(replyId, { provider: frame.provider })
                // Speech, if any, is still coming; until it does the turn is
                // finished as far as the user is concerned.
                closeWindow()
                if (!voiceReplies) setStatus('idle')
                break
              }

              case 'audio': {
                if (frame.audio) {
                  const url = rememberAudio(frame.audio, frame.audio_format)
                  if (replyId !== null) patchTurn(replyId, { audioUrl: url })
                  speak(url)
                } else {
                  // A failed voice is worth mentioning once; the answer stands.
                  if (frame.tts_error) {
                    setError(`Answered, but could not speak: ${frame.tts_error}`)
                  }
                  setStatus('idle')
                }
                break
              }

              case 'error':
                throw new ApiError(frame.error, 500, frame.code)
            }
          },
        )
        // A stream that ended without an audio frame (voice on, but the turn
        // produced no text to speak) still has to settle.
        setStatus((current) => (current === 'thinking' ? 'idle' : current))
      } catch (caught) {
        // The failed turn is the message. Setting `error` too would print the
        // same sentence twice, once in the thread and once in the strip below.
        const text = describe(caught)
        if (replyId === null) addTurn({ role: 'assistant', text, failed: true })
        else patchTurn(replyId, { text: streamed ? `${streamed}\n\n${text}` : text, failed: true })
        setStatus('idle')
      }
    },
    [
      addTurn,
      closeWindow,
      conversationId,
      describe,
      openWindow,
      patchTurn,
      rememberAudio,
      speak,
      status,
      voiceReplies,
    ],
  )

  const startRecording = useCallback(async () => {
    stopSpeaking()
    setError(null)
    await recorder.start()
    setStatus('recording')
  }, [recorder])

  const cancelRecording = useCallback(() => {
    recorder.cancel()
    setStatus('idle')
  }, [recorder])

  const stopRecording = useCallback(async () => {
    const clip = await recorder.stop()
    if (!clip) {
      setStatus('idle')
      setError('Nothing was recorded.')
      return
    }

    setStatus('transcribing')
    openWindow()
    try {
      const reply = await api.converse(clip, conversationId ?? undefined, {
        speak: voiceReplies,
      })
      setConversationId(reply.conversation_id)
      addTurn({ role: 'user', text: reply.transcript, spoken: true })
      const audioUrl = reply.audio ? rememberAudio(reply.audio, reply.audio_format) : undefined
      addTurn({
        role: 'assistant',
        text: reply.reply,
        provider: reply.provider,
        audioUrl,
      })
      if (reply.tts_error) setError(`Answered, but could not speak: ${reply.tts_error}`)
      if (audioUrl) speak(audioUrl)
      else setStatus('idle')
    } catch (caught) {
      // As in `send`: the failed turn carries the message, so `error` stays
      // for things that never became a turn at all.
      addTurn({ role: 'assistant', text: describe(caught), failed: true })
      setStatus('idle')
    } finally {
      closeWindow()
    }
  }, [
    addTurn,
    closeWindow,
    conversationId,
    describe,
    openWindow,
    recorder,
    rememberAudio,
    speak,
    voiceReplies,
  ])

  const reset = useCallback(() => {
    stopSpeaking()
    setTurns([])
    setWindows([])
    setConversationId(null)
    setError(null)
    setStatus('idle')
  }, [])

  const canSpeak = (providers?.tts ?? []).some((p) => p.available)
  const canListen = (providers?.stt ?? []).some((p) => p.available)

  return {
    turns,
    windows,
    status,
    conversationId,
    error,
    recorder,
    providers,
    voiceAnalyserRef: speechAnalyserRef,
    voiceBufRef: speechBufRef,
    canSpeak,
    canListen,
    voiceReplies,
    setVoiceReplies,
    send,
    startRecording,
    stopRecording,
    cancelRecording,
    reset,
  }
}
