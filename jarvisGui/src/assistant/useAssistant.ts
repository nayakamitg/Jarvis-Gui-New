/**
 * React binding for the assistant backend.
 *
 * Holds one WebSocket for the whole app, reconnects with backoff, and asks the
 * server to replay whatever was missed while the socket was down — so the
 * activity feed has no holes across a backend restart or a laptop sleeping.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  api,
  WS_URL,
  type AssistantEvent,
  type Conversation,
  type Health,
  type Reminder,
  type Task,
} from './api'
import { stopSpeaking } from './voicePlayback'

export type ConnectionState = 'connecting' | 'live' | 'offline'

/** How many events to keep in memory. Old ones scroll out of the feed. */
const MAX_EVENTS = 500

const RECONNECT_MIN_MS = 1000
const RECONNECT_MAX_MS = 15000

/** Stable identity for an event, used to drop duplicate deliveries. */
function eventKey(event: AssistantEvent): string {
  return event.id ?? `${event.type}|${event.timestamp}|${JSON.stringify(event.data)}`
}

/** A page the assistant wanted opened, that the browser would not open itself. */
export interface BlockedOpen {
  url: string
  at: number
}

/**
 * Something that happened and still owes the user an interruption.
 *
 * A reminder coming due, or an application that would not open. Both arrive
 * as backend events carrying an `announcement` already phrased for speech, so
 * this client's job is to show it and say it — not to word it.
 */
export interface AssistantAlert {
  id: string
  /** Also the speech queue's priority source — see `PRIORITY_BY_SOURCE`. */
  kind: 'reminder' | 'missed-reminder' | 'task' | 'task-failed' | 'app'
  /** Short label on the card: "Reminder", "Couldn't open". */
  title: string
  /** The body text shown on screen. */
  message: string
  /** The sentence to read aloud, phrased by the model. */
  announcement: string
  /** What the assistant proposes doing next, worded as the user would ask for
   *  it. Empty when nothing useful follows. */
  suggestion: string
  at: number
}

export interface AssistantState {
  connection: ConnectionState
  events: AssistantEvent[]
  tasks: Task[]
  reminders: Reminder[]
  conversations: Conversation[]
  health: Health | null
  /** What the assistant is doing right now, or null when idle. */
  activeTool: string | null
  /** Pages the popup blocker stopped, waiting for a click to open. */
  blockedOpens: BlockedOpen[]
  dismissBlockedOpen: (url: string) => void
  /** Alerts raised and not yet dismissed, oldest first. */
  alerts: AssistantAlert[]
  dismissAlert: (id: string) => void
  refresh: () => void
  clearEvents: () => void
}

/**
 * Turn an event into an alert, or null when it does not warrant one.
 *
 * A successful launch deliberately produces nothing: the application appearing
 * on screen is its own confirmation, and a card saying "opened Chrome" over
 * the top of Chrome is noise.
 */
function toAlert(event: AssistantEvent): AssistantAlert | null {
  const data = event.data ?? {}

  if (event.type === 'reminder_fired' || event.type === 'reminder_missed') {
    const message = String(data.message ?? '')
    const missed = event.type === 'reminder_missed'
    return {
      id: String(data.reminder_id ?? eventKey(event)),
      kind: missed ? 'missed-reminder' : 'reminder',
      title: missed ? 'Missed reminder' : 'Reminder',
      message,
      announcement: String(data.announcement ?? message),
      suggestion: String(data.suggestion ?? ''),
      at: Date.now(),
    }
  }

  // A background task reaching the end of its life. Only the terminal
  // statuses: `pending` and `running` are it getting on with the job, and
  // `cancelled` is something the user did themselves and already knows about.
  //
  // Worth an interruption because nobody is watching a task they handed off —
  // that is the whole reason it was handed off.
  if (event.type === 'task_status_changed' && (data.status === 'done' || data.status === 'failed')) {
    const failed = data.status === 'failed'
    const title = String(data.title ?? '').trim()
    const detail = String(data.detail ?? '').trim()
    const named = title ? `"${title}"` : 'a background task'

    return {
      id: `task-${String(data.task_id ?? eventKey(event))}-${String(data.status)}`,
      // Split the way reminder/missed-reminder is: same event, different news,
      // and a failure that looks like a success on screen is worse than no card.
      kind: failed ? 'task-failed' : 'task',
      title: failed ? 'Task failed' : 'Task done',
      message: [title, detail].filter(Boolean).join(' — ') || 'A background task finished.',
      // Composed here rather than by the model: unlike a reminder, nothing
      // upstream phrases this, and a status change does not warrant a round
      // trip to an LLM to be told a task finished.
      announcement: failed
        ? `Sir, ${named} failed.${detail ? ` ${detail}` : ''}`
        : `Sir, ${named} is done.`,
      suggestion: '',
      at: Date.now(),
    }
  }

  if (event.type === 'app_launch_result' && !data.opened) {
    const requested = String(data.requested ?? '')
    return {
      id: eventKey(event),
      kind: 'app',
      title: "Couldn't open",
      message: String(data.announcement || `${requested} is not installed.`),
      announcement: String(data.announcement ?? ''),
      suggestion: String(data.suggestion ?? ''),
      at: Date.now(),
    }
  }

  return null
}

/** Only ever hand the browser a web page. */
function isSafeUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false
  try {
    return ['http:', 'https:'].includes(new URL(raw).protocol)
  } catch {
    return false
  }
}

export function useAssistant(): AssistantState {
  const [connection, setConnection] = useState<ConnectionState>('connecting')
  const [events, setEvents] = useState<AssistantEvent[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [reminders, setReminders] = useState<Reminder[]>([])
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [health, setHealth] = useState<Health | null>(null)
  const [activeTool, setActiveTool] = useState<string | null>(null)
  const [blockedOpens, setBlockedOpens] = useState<BlockedOpen[]>([])
  const [alerts, setAlerts] = useState<AssistantAlert[]>([])

  const dismissBlockedOpen = useCallback((url: string) => {
    setBlockedOpens((previous) => previous.filter((entry) => entry.url !== url))
  }, [])

  const dismissAlert = useCallback((id: string) => {
    setAlerts((previous) => previous.filter((entry) => entry.id !== id))
  }, [])

  // Timestamp of the newest event we have. Sent as `since` on reconnect so the
  // server replays the gap rather than us silently missing it. Seeded in the
  // effect rather than here: reading the clock during render is impure.
  const lastEventAt = useRef<number>(0)
  const socketRef = useRef<WebSocket | null>(null)
  const retryRef = useRef(RECONNECT_MIN_MS)
  const timerRef = useRef<number | null>(null)
  const closedByUs = useRef(false)

  const refresh = useCallback(() => {
    api.tasks(undefined, 100).then(setTasks).catch(() => {})
    api.reminders().then(setReminders).catch(() => {})
    api.conversations().then(setConversations).catch(() => {})
    api.health().then(setHealth).catch(() => setHealth(null))
  }, [])

  const clearEvents = useCallback(() => setEvents([]), [])

  useEffect(() => {
    // Seed the replay watermark on mount. Anything older than this predates
    // the session and is already covered by the REST snapshot.
    if (lastEventAt.current === 0) lastEventAt.current = Date.now() / 1000

    // Must be reset per effect run. React StrictMode mounts, unmounts and
    // remounts in development; leaving this true from the first cleanup would
    // permanently disable reconnect for the surviving socket.
    closedByUs.current = false

    refresh()

    const connect = () => {
      // Never run two sockets at once. Without this, StrictMode's double mount
      // leaves both connected and every event arrives twice.
      const existing = socketRef.current
      if (existing && existing.readyState <= WebSocket.OPEN) {
        existing.onclose = null
        existing.close()
      }

      setConnection((current) => (current === 'live' ? current : 'connecting'))

      const socket = new WebSocket(WS_URL)
      socketRef.current = socket

      socket.onopen = () => {
        // Ask for everything since our newest event; the server replays it
        // before switching to live.
        //
        // `role` decides who carries out a `desktop_request`. A page can only
        // ever manage `window.open`, and the host agent — when one is running
        // — does it properly, so we announce ourselves as the fallback rather
        // than as an equal. Without this both acted on the same request and
        // one page opened as two tabs.
        socket.send(JSON.stringify({ since: lastEventAt.current, role: 'web' }))
      }

      socket.onmessage = (raw) => {
        if (socketRef.current !== socket) return // superseded connection
        let event: AssistantEvent
        try {
          event = JSON.parse(raw.data as string) as AssistantEvent
        } catch {
          return
        }

        if (event.type === 'ready') {
          setConnection('live')
          retryRef.current = RECONNECT_MIN_MS
          refresh()
          return
        }

        if (typeof event.timestamp === 'number' && event.timestamp > lastEventAt.current) {
          lastEventAt.current = event.timestamp
        }

        // Surface what the assistant is doing right now.
        if (event.type === 'tool_call_started') {
          setActiveTool(String(event.data.tool ?? ''))
        } else if (event.type === 'tool_call_finished') {
          setActiveTool(null)
        }

        // The backend runs in a container and cannot touch this desktop. When
        // it wants the user to actually *see* a page, it asks whoever is
        // connected from a real browser — that is this code.
        //
        // Only one client is asked, so this arrives only when no host agent
        // or Electron shell is connected to do it better. Acting on every
        // `desktop_request` is therefore still correct: the choosing happens
        // on the server, from the `role` sent in the hello frame above.
        //
        // Replayed frames are deliberately excluded: reconnecting after a nap
        // should not fling open every page the assistant opened while away.
        // The user said "stop" and the backend answered it from its activity
        // registry without going near a model — this is the half of that which
        // has to happen here, because the reply is playing in this tab and the
        // backend has no speakers of its own. Broadcast rather than routed:
        // every client playing it should fall silent.
        if (event.type === 'speech_stopped' && !event.replayed) {
          stopSpeaking()
        }

        if (event.type === 'desktop_request' && !event.replayed) {
          if (event.data.action === 'open_url' && isSafeUrl(event.data.url)) {
            const url = event.data.url
            // Chrome allows this only while a real interaction is still
            // "recent" — a few seconds after the keypress that sent the
            // message. Turns are fast enough that it usually lands, but when
            // it does not, the page becomes a button instead of vanishing.
            const opened = window.open(url, '_blank', 'noopener,noreferrer')
            if (!opened) {
              setBlockedOpens((previous) =>
                previous.some((entry) => entry.url === url)
                  ? previous
                  : [...previous, { url, at: Date.now() }],
              )
            }
          }
        }

        // Events the user is owed an actual interruption for. A row in the
        // feed is not an alert, and the backend's native notification is a
        // no-op from inside a container, so this client is what announces it.
        //
        // Replayed frames are excluded for the same reason `desktop_request`
        // excludes them: reconnecting must not re-announce everything that
        // happened while the tab was closed.
        if (!event.replayed) {
          const raised = toAlert(event)
          if (raised) {
            setAlerts((previous) =>
              previous.some((entry) => entry.id === raised.id) ? previous : [...previous, raised],
            )
          }
        }

        setEvents((previous) => {
          // A replay/live overlap, or a duplicate delivery, must not show up
          // as two identical rows. Timestamps carry microsecond precision, so
          // this only collapses genuine duplicates.
          const key = eventKey(event)
          if (previous.some((seen) => eventKey(seen) === key)) return previous

          const next = [...previous, event]
          return next.length > MAX_EVENTS ? next.slice(next.length - MAX_EVENTS) : next
        })

        // Anything that changes stored state invalidates our cached lists.
        if (
          event.type === 'task_status_changed' ||
          event.type.startsWith('reminder_') ||
          event.type === 'file_op_completed'
        ) {
          refresh()
        }
      }

      socket.onerror = () => socket.close()

      socket.onclose = () => {
        if (socketRef.current === socket) socketRef.current = null
        if (closedByUs.current) return

        setConnection('offline')
        setActiveTool(null)

        // Exponential backoff, capped — a backend that is down for a while
        // should not be hammered.
        timerRef.current = window.setTimeout(connect, retryRef.current)
        retryRef.current = Math.min(retryRef.current * 2, RECONNECT_MAX_MS)
      }
    }

    connect()

    return () => {
      closedByUs.current = true
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      socketRef.current?.close()
    }
  }, [refresh])

  return {
    connection,
    events,
    tasks,
    reminders,
    conversations,
    health,
    activeTool,
    blockedOpens,
    dismissBlockedOpen,
    alerts,
    dismissAlert,
    refresh,
    clearEvents,
  }
}
