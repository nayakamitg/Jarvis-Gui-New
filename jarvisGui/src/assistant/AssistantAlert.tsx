/**
 * The alerts the assistant raises: a reminder coming due, an application that
 * would not open.
 *
 * The backend cannot do this itself. It runs in a container with no desktop
 * session, so its native notification is always a no-op and all it can do is
 * publish an event. Whoever is connected from a real browser — this — turns
 * that into something the user sees and hears.
 *
 * The wording is not decided here. Every alert arrives with an `announcement`
 * already phrased by the model, so the same event says the same thing in every
 * client rather than each one inventing its own copy.
 *
 * Speech is best-effort. Autoplay stays blocked until the page has been
 * interacted with, and TTS providers fail; the card on screen is the alert,
 * and the voice is the part that is allowed to go missing.
 */

import { useEffect, useRef, useState } from 'react'
import { api } from './api'
import type { AssistantAlert as Alert } from './useAssistant'
import { cancelSpeech, enqueueSpeech, stopSpeaking } from './voicePlayback'
import './AssistantAlert.css'

interface Props {
  alerts: Alert[]
  onDismiss: (id: string) => void
  /**
   * Take the assistant up on what it offered. Handed the suggestion as the
   * user would have typed it, so the follow-up lands in the normal
   * conversation rather than a side channel of its own.
   */
  onAct?: (suggestion: string) => void
  /** Read the reminder aloud. Off when the user has muted voice replies. */
  speak?: boolean
}

/** Clock time, for a card that may sit on screen a while after it fired. */
function firedAt(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

/** Card accent and glyph per alert kind. */
const GLYPH: Record<Alert['kind'], string> = {
  reminder: '🔔',
  'missed-reminder': '!',
  task: '✓',
  'task-failed': '✕',
  app: '⊘',
}

export function AssistantAlerts({ alerts, onDismiss, onAct, speak = true }: Props) {
  // Ids already announced. Without this every re-render of the list — a second
  // reminder arriving, a dismissal — would say the first one again.
  const announced = useRef<Set<string>>(new Set())
  const [speaking, setSpeaking] = useState<string | null>(null)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      stopSpeaking()
    }
  }, [])

  useEffect(() => {
    if (!speak) return

    // Every new alert is handed straight to the speech queue, which is what
    // makes them come out one at a time — including against a reply being read
    // in the conversation, which this component cannot see. Ordering is the
    // queue's job too: `kind` is the source, and a reminder or a finished task
    // outranks whatever normal-priority thing is waiting.
    for (const alert of alerts) {
      if (announced.current.has(alert.id)) continue
      announced.current.add(alert.id)

      // Captured so `onEnd` can release it. The clip is synthesized only when
      // this alert reaches the front of the queue, so dismissing one that is
      // still waiting costs no TTS call at all.
      let clip: string | null = null

      enqueueSpeech({
        id: alert.id,
        source: alert.kind,
        resolve: async () => {
          clip = await api.speak(alert.announcement)
          return clip
        },
        onStart: () => {
          if (mounted.current) setSpeaking(alert.id)
        },
        onEnd: () => {
          if (clip) URL.revokeObjectURL(clip)
          clip = null
          if (mounted.current) setSpeaking((current) => (current === alert.id ? null : current))
        },
      })
    }
  }, [alerts, speak])

  if (alerts.length === 0) return null

  return (
    <div className="reminder-alerts" role="region" aria-label="Assistant alerts">
      {alerts.map((alert) => (
        <div
          key={alert.id}
          className={`reminder-alert reminder-alert--${alert.kind}`}
          role="alert"
        >
          <div className="reminder-alert__glyph" aria-hidden="true">
            {GLYPH[alert.kind]}
          </div>

          <div className="reminder-alert__body">
            <div className="reminder-alert__label">
              {alert.title}
              <span className="reminder-alert__time">{firedAt(alert.at)}</span>
              {speaking === alert.id && (
                <span className="reminder-alert__speaking" aria-label="Speaking">
                  <i />
                  <i />
                  <i />
                </span>
              )}
            </div>
            <p className="reminder-alert__message">{alert.message}</p>

            {alert.suggestion && onAct && (
              <button
                type="button"
                className="reminder-alert__act"
                onClick={() => {
                  // Taking the offer answers the alert, so the card goes with
                  // it — leaving it up would ask twice. Cancelling by id drops
                  // this one whether it is speaking or still waiting, and
                  // leaves the rest of the queue alone.
                  cancelSpeech(alert.id)
                  onAct(alert.suggestion)
                  onDismiss(alert.id)
                }}
              >
                {alert.suggestion}
                <span aria-hidden="true">→</span>
              </button>
            )}
          </div>

          <button
            type="button"
            className="reminder-alert__dismiss"
            onClick={() => {
              cancelSpeech(alert.id)
              onDismiss(alert.id)
            }}
            aria-label="Dismiss"
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  )
}
