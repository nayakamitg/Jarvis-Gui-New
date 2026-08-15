/**
 * Right-side slide-out panel: everything the assistant is doing.
 *
 * Five tabs — a live activity stream, conversations with their tool calls and
 * results, tasks, reminders, and the raw structured log. Styling follows the
 * LumiHome glass aesthetic (see ActivityPanel.css).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  api,
  type AssistantEvent,
  type ChatMessage,
  type Conversation,
  type LogRecord,
  type Reminder,
  type Task,
} from './api'
import type { ConnectionState } from './useAssistant'
import type { ConversationState, Turn } from './useConversation'
import './ActivityPanel.css'

type Tab = 'chat' | 'activity' | 'tasks' | 'reminders' | 'logs'

const TABS: { id: Tab; label: string }[] = [
  { id: 'chat', label: 'Chat' },
  { id: 'activity', label: 'Activity' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'reminders', label: 'Reminders' },
  { id: 'logs', label: 'Logs' },
]

/** Accent per event type, so the feed is scannable without reading it. */
const EVENT_TONE: Record<string, string> = {
  tool_call_started: '#8b6cff',
  tool_call_finished: '#34d399',
  task_status_changed: '#35d0ff',
  reminder_fired: '#f5b74a',
  reminder_missed: '#ff6b6b',
  reminder_changed: '#f5b74a',
  file_op_completed: '#4dd6ff',
}

const LEVEL_TONE: Record<string, string> = {
  DEBUG: '#6b7280',
  INFO: '#4dd6ff',
  WARNING: '#f5b74a',
  ERROR: '#ff6b6b',
}

const STATUS_TONE: Record<string, string> = {
  pending: '#8a90a6',
  running: '#8b6cff',
  done: '#34d399',
  failed: '#ff6b6b',
  cancelled: '#6b7280',
  scheduled: '#35d0ff',
  fired: '#34d399',
  missed: '#ff6b6b',
}

function clock(seconds: number | null | undefined): string {
  if (!seconds) return '--:--:--'
  return new Date(seconds * 1000).toLocaleTimeString()
}

/** Render a value compactly; objects become one-line JSON. */
function preview(value: unknown, max = 160): string {
  if (value === null || value === undefined) return ''
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  return text.length > max ? `${text.slice(0, max)}…` : text
}

/** Within this many pixels of the bottom still counts as "at the bottom". */
const STICK_SLACK = 48

/**
 * Keep a scroll container pinned to its newest content.
 *
 * Every list in this panel grows downwards, so the useful default is to follow
 * the tail. Scrolling up releases the pin — reading back through the feed
 * should not be yanked away by the next event — and scrolling back down takes
 * it again.
 */
function useStickToBottom(deps: unknown[]) {
  const container = useRef<HTMLDivElement | null>(null)
  const [pinned, setPinned] = useState(true)

  // Handed to the caller as a callback ref, so the ref object itself is never
  // read during render.
  const attach = useCallback((node: HTMLDivElement | null) => {
    container.current = node
  }, [])

  const jump = useCallback(() => {
    const node = container.current
    if (!node) return
    setPinned(true)
    node.scrollTop = node.scrollHeight
  }, [])

  const onScroll = useCallback(() => {
    const node = container.current
    if (!node) return
    setPinned(node.scrollHeight - node.scrollTop - node.clientHeight < STICK_SLACK)
  }, [])

  // Effects run after the DOM has been updated, so the container has already
  // grown by the new row and this can be a plain assignment. Deliberately not
  // deferred to an animation frame: those do not run while the tab is in the
  // background, which is exactly when the feed is quietly filling up.
  useEffect(() => {
    const node = container.current
    if (!node || !pinned) return
    node.scrollTop = node.scrollHeight
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinned, ...deps])

  return [attach, { pinned, onScroll, jump }] as const
}

// --- Feed ------------------------------------------------------------------

function EventRow({ event }: { event: AssistantEvent }) {
  const tone = EVENT_TONE[event.type] ?? '#8a90a6'
  const data = event.data ?? {}

  let headline = event.type
  let detail = ''

  switch (event.type) {
    case 'tool_call_started':
      headline = `→ ${String(data.tool)}`
      detail = preview(data.input)
      break
    case 'tool_call_finished':
      headline = `${data.ok ? '✓' : '✗'} ${String(data.tool)}`
      detail = data.ok
        ? `${String(data.duration_ms ?? '?')}ms · ${preview(data.summary)}`
        : `${String(data.code)}: ${preview(data.error)}`
      break
    case 'task_status_changed':
      headline = `task · ${String(data.status)}`
      detail = preview(data.title ?? data.detail ?? data.task_id)
      break
    case 'reminder_fired':
    case 'reminder_missed':
    case 'reminder_changed':
      headline = `reminder · ${event.type.replace('reminder_', '')}`
      detail = preview(data.message)
      break
    case 'file_op_completed':
      headline = `file · ${String(data.operation)}`
      detail = preview(data.path)
      break
  }

  return (
    <div className="ap-row" style={{ borderLeftColor: tone }}>
      <div className="ap-row-head">
        <span className="ap-row-title" style={{ color: tone }}>
          {headline}
        </span>
        <span className="ap-row-time">{clock(event.timestamp)}</span>
      </div>
      {detail && <div className="ap-row-detail">{detail}</div>}
      {event.replayed && <span className="ap-chip ap-chip-replayed">replayed</span>}
    </div>
  )
}

// --- Conversation ----------------------------------------------------------

function BlockView({ block }: { block: ChatMessage['blocks'][number] }) {
  if (block.type === 'text') {
    return block.text ? <div className="ap-msg-text">{block.text}</div> : null
  }
  if (block.type === 'tool_use') {
    return (
      <div className="ap-block ap-block-request">
        <div className="ap-block-label">request · {block.name}</div>
        <pre className="ap-pre">{JSON.stringify(block.input ?? {}, null, 2)}</pre>
      </div>
    )
  }
  if (block.type === 'tool_result') {
    return (
      <div className={`ap-block ${block.is_error ? 'ap-block-error' : 'ap-block-response'}`}>
        <div className="ap-block-label">{block.is_error ? 'error' : 'response'}</div>
        <pre className="ap-pre">{block.content}</pre>
      </div>
    )
  }
  return <div className="ap-block ap-block-thinking">thinking…</div>
}

const STATUS_LABEL: Record<ConversationState['status'], string> = {
  idle: '',
  recording: 'Listening…',
  transcribing: 'Working out what you said…',
  thinking: 'Thinking…',
  speaking: 'Speaking…',
}

/**
 * One live turn.
 *
 * Replies are spoken by `useConversation` as they arrive, once. There is no
 * player here on purpose: a transport bar under every answer is clutter, and
 * an autoplaying element in the thread would repeat the whole backlog each
 * time this tab remounted. A small tag records that it was read aloud.
 */
function TurnRow({ turn }: { turn: Turn }) {
  return (
    <div className={`ap-msg ap-msg-${turn.role}${turn.failed ? ' ap-msg-failed' : ''}`}>
      <div className="ap-msg-head">
        <span className="ap-msg-role">{turn.role}</span>
        {turn.spoken && <span className="ap-chip ap-chip-voice">voice</span>}
        {turn.audioUrl && <span className="ap-chip ap-chip-spoken">spoken</span>}
        {turn.provider && <span className="ap-chip">{turn.provider}</span>}
        <span className="ap-row-time">{clock(turn.at / 1000)}</span>
      </div>
      <div className="ap-block ap-block-text">{turn.text}</div>
    </div>
  )
}

/** A live turn or an activity event, placed on one timeline. */
type Entry =
  | { kind: 'turn'; at: number; turn: Turn }
  | { kind: 'event'; at: number; event: AssistantEvent }

/**
 * The conversation.
 *
 * Live turns from this session come from the shared `useConversation` state,
 * so whatever is asked in the dashboard's ask bar — typed or spoken — shows up
 * here. The composer below routes through the same place, so there is one
 * conversation rather than two competing ones.
 *
 * Activity is woven into the same thread: what the assistant *did* between a
 * question and its answer belongs next to them, not in a tab you have to go
 * looking for.
 */
function ChatTab({
  conversations,
  conversation,
  events,
  toggleMic,
  listening,
}: {
  conversations: Conversation[]
  conversation: ConversationState
  events: AssistantEvent[]
  toggleMic?: () => void
  listening?: boolean
}) {
  const [selected, setSelected] = useState<string | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')

  const live = conversation.turns
  const windows = conversation.windows
  // Speaking does not block the next question — you can talk over the reply.
  const busy = conversation.status === 'transcribing' || conversation.status === 'thinking'
  const working = busy || conversation.status === 'speaking'
  const active = selected ?? conversation.conversationId ?? conversations[0]?.id ?? null

  // Older conversations are read from the server; the live one is in memory.
  const showHistory = live.length === 0

  // What belongs in the thread is what the assistant did *answering you*, and
  // that is a narrow slice of the feed: tool calls, made while one of your
  // turns was in flight. Everything else on /ws — background workers, the
  // reminder scheduler, other clients — is real activity but not part of this
  // conversation, and stays in the Activity tab.
  //
  // Events carry the backend's clock and turns the browser's; they run on the
  // same machine, so ordering by timestamp interleaves them correctly.
  const timeline = useMemo<Entry[]>(() => {
    if (live.length === 0) return []
    const entries: Entry[] = live.map((turn) => ({ kind: 'turn', at: turn.at, turn }))
    for (const event of events) {
      if (!event.type.startsWith('tool_call_')) continue
      const at = event.timestamp * 1000
      if (windows.some((window) => at >= window.from && at <= window.to)) {
        entries.push({ kind: 'event', at, event })
      }
    }
    return entries.sort((a, b) => a.at - b.at)
  }, [events, live, windows])

  const [attachChat, chatScroll] = useStickToBottom([
    timeline.length,
    messages.length,
    conversation.status,
    showHistory,
  ])

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      if (!active || !showHistory) {
        if (!cancelled && !active) setMessages([])
        return
      }
      try {
        const rows = await api.history(active)
        if (!cancelled) setMessages(rows)
      } catch {
        if (!cancelled) setMessages([])
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [active, conversations, showHistory])

  const send = () => {
    const text = draft.trim()
    if (!text || busy) return
    setDraft('')
    void conversation.send(text)
  }

  return (
    <div className="ap-chat">
      {showHistory && conversations.length > 0 && (
        <select
          className="ap-select"
          value={active ?? ''}
          onChange={(e) => setSelected(e.target.value)}
        >
          {conversations.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title ?? c.id.slice(0, 8)} · {c.message_count} msg
            </option>
          ))}
        </select>
      )}

      <div className="ap-chat-scroll" ref={attachChat} onScroll={chatScroll.onScroll}>
        {showHistory && messages.length === 0 && (
          <div className="ap-empty">
            No messages yet. Ask in the bar below, or use the mic on the dashboard.
          </div>
        )}

        {showHistory
          ? messages.map((message, index) => (
              <div key={index} className={`ap-msg ap-msg-${message.role}`}>
                <div className="ap-msg-head">
                  <span className="ap-msg-role">{message.role}</span>
                  {message.provider_used && <span className="ap-chip">{message.provider_used}</span>}
                  <span className="ap-row-time">{clock(message.created_at)}</span>
                </div>
                {message.blocks.map((block, blockIndex) => (
                  <BlockView key={blockIndex} block={block} />
                ))}
              </div>
            ))
          : timeline.map((entry, index) =>
              entry.kind === 'turn' ? (
                <TurnRow key={entry.turn.id} turn={entry.turn} />
              ) : (
                <EventRow
                  key={entry.event.id ?? `event-${entry.at}-${entry.event.type}-${index}`}
                  event={entry.event}
                />
              ),
            )}

        {working && (
          <div className="ap-msg ap-msg-assistant">
            <div className="ap-busy">
              <span className="ap-spinner" />
              {STATUS_LABEL[conversation.status]}
            </div>
          </div>
        )}
      </div>

      {!chatScroll.pinned && (
        <button className="ap-jump" onClick={chatScroll.jump}>
          Jump to latest ↓
        </button>
      )}

      {/* Failed turns carry their own message in the thread; this strip is for
          problems that never became a turn — a refused microphone, an empty
          recording, or a reply that was answered but could not be spoken. */}
      {(conversation.error ?? conversation.recorder.error) && (
        <div className="ap-error">{conversation.error ?? conversation.recorder.error}</div>
      )}

      <div 
        className="ap-composer lumi-border lumi-b-ask"
        style={{
          margin: '16px',
          borderRadius: '24px',
          borderTop: 'none',
          position: 'relative',
          padding: '6px 6px 6px 16px',
          gap: '8px',
          background: 'rgba(10, 10, 20, 0.4)',
          backdropFilter: 'blur(10px)',
          alignItems: 'center',
        }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
          <path d="M12 3l1.6 5.4L19 10l-5.4 1.6L12 17l-1.6-5.4L5 10l5.4-1.6L12 3z" fill="#8b6cff" />
        </svg>
        <input
          className="ap-input"
          placeholder="Ask the assistant..."
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') send()
          }}
          style={{
            flex: 1,
            background: 'transparent',
            border: 'none',
            outline: 'none',
            fontSize: '14px',
            color: '#eef0f7',
            padding: '8px 0'
          }}
        />
        {toggleMic && (
          <div
            onClick={toggleMic}
            className={listening ? 'lumi-mic-live' : undefined}
            title={listening ? 'Listening — stop voice reactive' : 'Enable voice reactive'}
            style={{
              width: '36px',
              height: '36px',
              flexShrink: 0,
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: listening
                ? 'linear-gradient(150deg,#ff5d73,#e0364f)'
                : 'rgba(255, 255, 255, 0.05)',
              cursor: 'pointer',
              border: listening ? 'none' : '1px solid rgba(255,255,255,0.08)',
              boxShadow: listening ? '0 4px 12px rgba(224,54,79,.55)' : 'none',
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
              <rect x="9" y="3" width="6" height="11" rx="3" stroke={listening ? '#fff' : '#a8b0c8'} strokeWidth="1.7" />
              <path d="M6 11a6 6 0 0012 0M12 17v3" stroke={listening ? '#fff' : '#a8b0c8'} strokeWidth="1.7" strokeLinecap="round" />
            </svg>
          </div>
        )}
        <button 
          className="ap-send" 
          onClick={send} 
          disabled={busy || !draft.trim()}
          style={{
            borderRadius: '18px',
            padding: '0 16px',
            height: '36px',
            flexShrink: 0,
            background: (busy || !draft.trim()) ? 'rgba(255,255,255,0.05)' : 'linear-gradient(150deg,#8b6cff,#5b3ff0)',
            color: (busy || !draft.trim()) ? '#8a90a6' : '#fff',
            boxShadow: (busy || !draft.trim()) ? 'none' : '0 4px 12px rgba(123,92,255,.3)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: (busy || !draft.trim()) ? '1px solid rgba(255,255,255,0.08)' : 'none',
          }}
        >
          {busy ? '…' : 'Send'}
        </button>
      </div>
    </div>
  )
}

// --- Logs ------------------------------------------------------------------

function LogsTab() {
  const [records, setRecords] = useState<LogRecord[]>([])
  const [level, setLevel] = useState<string>('')
  const [search, setSearch] = useState('')
  const [auto, setAuto] = useState(true)
  const [attachLogs, logScroll] = useStickToBottom([records.length, level, search])

  useEffect(() => {
    let cancelled = false
    const load = () => {
      api
        .logs({ level: level || undefined, search: search || undefined, limit: 300 })
        .then((rows) => !cancelled && setRecords(rows))
        .catch(() => {})
    }
    load()
    if (!auto) return () => { cancelled = true }
    const id = window.setInterval(load, 2000)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [level, search, auto])

  return (
    <div className="ap-logs">
      <div className="ap-logs-controls">
        <select className="ap-select ap-select-sm" value={level} onChange={(e) => setLevel(e.target.value)}>
          <option value="">All levels</option>
          <option value="DEBUG">Debug</option>
          <option value="INFO">Info</option>
          <option value="WARNING">Warning</option>
          <option value="ERROR">Error</option>
        </select>
        <input
          className="ap-input ap-input-sm"
          placeholder="Filter…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button
          className={`ap-toggle ${auto ? 'ap-toggle-on' : ''}`}
          onClick={() => setAuto((v) => !v)}
          title="Auto-refresh every 2s"
        >
          {auto ? 'Live' : 'Paused'}
        </button>
      </div>

      <div className="ap-scroll" ref={attachLogs} onScroll={logScroll.onScroll}>
        {records.length === 0 && <div className="ap-empty">No matching log records.</div>}
        {records.map((record, index) => (
          <div key={index} className="ap-log">
            <span className="ap-log-level" style={{ color: LEVEL_TONE[record.level] ?? '#8a90a6' }}>
              {record.level}
            </span>
            <span className="ap-row-time">{clock(record.timestamp)}</span>
            <span className="ap-log-module">{record.module}</span>
            <span className="ap-log-msg">{record.message}</span>
            {record.event ? <span className="ap-chip">{String(record.event)}</span> : null}
          </div>
        ))}
      </div>
    </div>
  )
}

// --- Panel -----------------------------------------------------------------

export interface ActivityPanelProps {
  open: boolean
  onToggle: () => void
  connection: ConnectionState
  events: AssistantEvent[]
  tasks: Task[]
  reminders: Reminder[]
  conversations: Conversation[]
  activeTool: string | null
  onClearEvents: () => void
  /** Shared turn state, so the dashboard ask bar and this panel are one thread. */
  conversation: ConversationState
  toggleMic?: () => void
  listening?: boolean
  /**
   * Incremented by the dashboard whenever a turn starts, to pull this panel to
   * the Chat tab. A counter rather than a boolean so a second ask re-focuses
   * even if the user has since switched tabs.
   */
  focusChat?: number
}

export default function ActivityPanel({
  open,
  onToggle,
  connection,
  events,
  tasks,
  reminders,
  conversations,
  activeTool,
  onClearEvents,
  conversation,
  toggleMic,
  listening,
  focusChat = 0,
}: ActivityPanelProps) {
  const [tab, setTab] = useState<Tab>('chat')

  // Asking from the dashboard should land you on the answer, not on whichever
  // tab happened to be open. Adjusted during render rather than in an effect:
  // this is derived state, and an effect would render the wrong tab first and
  // then correct it.
  const [seenFocus, setSeenFocus] = useState(focusChat)
  if (focusChat !== seenFocus) {
    setSeenFocus(focusChat)
    if (focusChat > 0) setTab('chat')
  }
  // Newest rows are appended everywhere, so every list follows its tail. `tab`
  // is a dependency so switching back to a list lands on the latest, not on
  // wherever it was left.
  const [attachFeed, feed] = useStickToBottom([events.length, tab])
  const [attachTasks, taskScroll] = useStickToBottom([tasks.length, tab])
  const [attachReminders, reminderScroll] = useStickToBottom([reminders.length, tab])

  return (
    <>
      <aside className={`ap-panel ${open ? 'ap-open' : ''}`} aria-hidden={!open}>
        <header className="ap-header">
          <div className="ap-title">
            <span className={`ap-dot ap-dot-${connection}`} />
            <span>Assistant Activity</span>
          </div>
          <button className="ap-close" onClick={onToggle} aria-label="Close panel">
            ✕
          </button>
        </header>

        <div className="ap-status">
          {activeTool ? (
            <span className="ap-working">
              <span className="ap-spinner" /> running <b>{activeTool}</b>
            </span>
          ) : (
            <span className="ap-idle">
              {connection === 'live'
                ? 'Idle · connected'
                : connection === 'connecting'
                  ? 'Connecting…'
                  : 'Backend offline · retrying'}
            </span>
          )}
        </div>

        <nav className="ap-tabs">
          {TABS.map((entry) => (
            <button
              key={entry.id}
              className={`ap-tab ${tab === entry.id ? 'ap-tab-active' : ''}`}
              onClick={() => setTab(entry.id)}
            >
              {entry.label}
              {entry.id === 'tasks' && tasks.length > 0 && (
                <span className="ap-count">{tasks.length}</span>
              )}
              {entry.id === 'activity' && events.length > 0 && (
                <span className="ap-count">{events.length}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="ap-body">
          {tab === 'activity' && (
            <>
              <div className="ap-scroll" ref={attachFeed} onScroll={feed.onScroll}>
                {events.length === 0 && (
                  <div className="ap-empty">
                    Nothing yet. Ask the assistant something in the Chat tab and watch it work.
                  </div>
                )}
                {events.map((event, index) => (
                  <EventRow key={`${event.timestamp}-${index}`} event={event} />
                ))}
              </div>
              <div className="ap-footer">
                <button className="ap-toggle" onClick={onClearEvents}>
                  Clear
                </button>
                {!feed.pinned && (
                  <button className="ap-toggle ap-toggle-on" onClick={feed.jump}>
                    Jump to latest
                  </button>
                )}
              </div>
            </>
          )}

          {tab === 'chat' && (
            <ChatTab 
              conversations={conversations} 
              conversation={conversation} 
              events={events} 
              toggleMic={toggleMic}
              listening={listening}
            />
          )}

          {tab === 'tasks' && (
            <div className="ap-scroll" ref={attachTasks} onScroll={taskScroll.onScroll}>
              {tasks.length === 0 && <div className="ap-empty">No tasks.</div>}
              {tasks.map((task) => (
                <div
                  key={task.id}
                  className="ap-row"
                  style={{ borderLeftColor: STATUS_TONE[task.status] ?? '#8a90a6' }}
                >
                  <div className="ap-row-head">
                    <span className="ap-row-title">{task.title}</span>
                    <span
                      className="ap-chip"
                      style={{ color: STATUS_TONE[task.status] ?? '#8a90a6' }}
                    >
                      {task.status}
                    </span>
                  </div>
                  <div className="ap-row-detail">
                    {task.priority} · {clock(task.created_at)}
                    {task.description ? ` · ${task.description}` : ''}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'reminders' && (
            <div className="ap-scroll" ref={attachReminders} onScroll={reminderScroll.onScroll}>
              {reminders.length === 0 && <div className="ap-empty">No reminders.</div>}
              {reminders.map((reminder) => (
                <div
                  key={reminder.id}
                  className="ap-row"
                  style={{ borderLeftColor: STATUS_TONE[reminder.status] ?? '#8a90a6' }}
                >
                  <div className="ap-row-head">
                    <span className="ap-row-title">{reminder.message}</span>
                    <span
                      className="ap-chip"
                      style={{ color: STATUS_TONE[reminder.status] ?? '#8a90a6' }}
                    >
                      {reminder.status}
                    </span>
                  </div>
                  <div className="ap-row-detail">
                    {reminder.cron_expr
                      ? `cron ${reminder.cron_expr}`
                      : `fires ${clock(reminder.fire_at)}`}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'logs' && <LogsTab />}
        </div>
      </aside>

      {!open && (
        <button className="ap-launcher" onClick={onToggle} aria-label="Open activity panel">
          <span className={`ap-dot ap-dot-${connection}`} />
          Activity
          {activeTool && <span className="ap-spinner" />}
        </button>
      )}
    </>
  )
}
