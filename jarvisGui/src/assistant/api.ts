/**
 * Typed client for the Jarvis assistant backend.
 *
 * REST for on-demand reads, and a WebSocket for the live event stream. Both
 * base URLs come from Vite env vars so the container build can point at a
 * different host without a code change.
 */

const API_BASE: string =
  (import.meta.env.VITE_API_BASE as string | undefined) ?? 'http://localhost:8000'

const WS_URL: string =
  (import.meta.env.VITE_WS_URL as string | undefined) ??
  API_BASE.replace(/^http/, 'ws') + '/ws'

export { API_BASE, WS_URL }

// --- Event stream ---------------------------------------------------------

/** Event types the backend publishes. `ready` is the server's hello frame. */
export type AssistantEventType =
  | 'ready'
  | 'task_status_changed'
  | 'reminder_fired'
  | 'reminder_missed'
  | 'reminder_changed'
  | 'app_launch_result'
  | 'file_op_completed'
  | 'tool_call_started'
  | 'tool_call_finished'
  /** The backend asking this client to do something on the user's desktop. */
  | 'desktop_request'
  | 'speech_stopped'

/** One frame off the `/ws` stream. */
export interface AssistantEvent {
  type: AssistantEventType | string
  timestamp: number
  /** Present on replayed frames, so a client can dedupe. */
  id?: string
  /** True when this came from the SQLite backlog rather than live. */
  replayed?: boolean
  data: Record<string, unknown>
}

// --- REST shapes ----------------------------------------------------------

export interface Health {
  status: 'ok' | 'degraded'
  tools: number
  scheduler_running: boolean
  websocket_clients: number
  events_connected: boolean
}

export interface Task {
  id: string
  title: string
  description: string
  status: 'pending' | 'running' | 'done' | 'failed' | 'cancelled'
  created_at: number
  updated_at: number
  due_at: number | null
  priority: 'low' | 'normal' | 'high' | 'urgent'
  metadata: Record<string, unknown>
  events?: TaskEvent[]
}

export interface TaskEvent {
  id: string
  event: string
  detail: string | null
  created_at: number
}

export interface Reminder {
  id: string
  message: string
  fire_at: number | null
  cron_expr: string | null
  status: 'scheduled' | 'fired' | 'missed' | 'cancelled'
  created_at: number
}

export interface MessageBlock {
  type: 'text' | 'tool_use' | 'tool_result' | 'thinking'
  text?: string
  id?: string
  name?: string
  input?: Record<string, unknown>
  tool_use_id?: string
  content?: string
  is_error?: boolean
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system'
  text: string
  blocks: MessageBlock[]
  provider_used: string | null
  created_at: number | null
}

export interface Conversation {
  id: string
  started_at: number
  title: string | null
  message_count: number
  last_message_at: number | null
}

export interface LogRecord {
  timestamp: number
  level: 'DEBUG' | 'INFO' | 'WARNING' | 'ERROR'
  module: string
  message: string
  event?: string
  [key: string]: unknown
}

export interface ChatReply {
  conversation_id: string
  reply: string
  provider: string | null
  stop_reason: string
  iterations: number
  /** Base64 audio of the reply, present only when `speak` was requested. */
  audio: string | null
  audio_format?: string
  tts_provider?: string
  /** Set when synthesis failed; the reply text is still valid. */
  tts_error?: string
  tts_error_code?: string
}

/** What the local voice gate decided about a recording. */
export interface VadReport {
  /** False when the gate could not run — non-WAV audio, or explicitly off. */
  checked: boolean
  has_speech?: boolean
  speech_ratio?: number
  speech_ms?: number
  total_ms?: number
  reason: string
}

/** Reply to a spoken turn: what was heard, what was thought, what was said. */
export interface ConverseReply extends ChatReply {
  transcript: string
  stt_provider: string
  vad: VadReport | null
}

export interface SpeechProvider {
  provider: string
  keys: number
  healthy_keys: number
  available: boolean
}

export interface SpeechProviders {
  tts: SpeechProvider[]
  stt: SpeechProvider[]
}

// --- Fetch helper ---------------------------------------------------------

/** Shape the API returns inside `detail` on a non-2xx response. */
interface ApiErrorBody {
  detail?: { error?: string; code?: string } | string
}

export class ApiError extends Error {
  readonly status: number
  readonly code?: string

  constructor(message: string, status: number, code?: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })

  if (!response.ok) {
    let message = `${response.status} ${response.statusText}`
    let code: string | undefined
    try {
      const body = (await response.json()) as ApiErrorBody
      if (body.detail && typeof body.detail === 'object') {
        message = body.detail.error ?? message
        code = body.detail.code
      } else if (typeof body.detail === 'string') {
        message = body.detail
      }
    } catch {
      // Non-JSON error body; the status line is all we have.
    }
    throw new ApiError(message, response.status, code)
  }

  return (await response.json()) as T
}

// --- Streamed chat --------------------------------------------------------

/** One frame from `POST /chat/stream`. */
export type ChatStreamFrame =
  | { type: 'delta'; text: string }
  | {
      type: 'done'
      conversation_id: string
      reply: string
      provider: string | null
      stop_reason: string
      iterations: number
    }
  | { type: 'audio'; audio: string | null; audio_format?: string; tts_error?: string }
  | { type: 'error'; error: string; code?: string }

/**
 * Send a message and receive the answer as it is written.
 *
 * The whole point is the first frame: a turn that takes two seconds start to
 * finish still shows its first words in a few hundred milliseconds. Audio, when
 * asked for, arrives *after* the text is complete, so a spoken reply never
 * delays a written one.
 *
 * @param onFrame Called for every frame, in order.
 */
async function chatStream(
  message: string,
  conversationId: string | undefined,
  opts: { maxTokens?: number; speak?: boolean; voice?: string; language?: string },
  onFrame: (frame: ChatStreamFrame) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch(`${API_BASE}/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      message,
      conversation_id: conversationId ?? null,
      max_tokens: opts.maxTokens ?? 700,
      speak: opts.speak ?? false,
      voice: opts.voice ?? null,
      language: opts.language ?? null,
    }),
  })

  if (!response.ok || !response.body) {
    throw new ApiError(
      `${response.status} ${response.statusText}`,
      response.status,
      response.status === 429 ? 'RATE_LIMITED' : undefined,
    )
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })

    // SSE frames are separated by a blank line. A chunk can split one in half,
    // so anything after the last separator stays buffered for the next read.
    const parts = buffer.split('\n\n')
    buffer = parts.pop() ?? ''
    for (const part of parts) {
      const line = part.split('\n').find((l) => l.startsWith('data: '))
      if (!line) continue
      try {
        onFrame(JSON.parse(line.slice(6)) as ChatStreamFrame)
      } catch {
        // A frame we cannot parse is one frame lost, not a dead turn.
      }
    }
  }
}

export const api = {
  health: () => request<Health>('/health'),

  tasks: (status?: string, limit = 50) =>
    request<Task[]>(
      `/tasks?limit=${limit}${status ? `&status=${encodeURIComponent(status)}` : ''}`,
    ),

  task: (id: string) => request<Task>(`/tasks/${encodeURIComponent(id)}`),

  createTask: (body: { title: string; description?: string; priority?: string }) =>
    request<Task>('/tasks', { method: 'POST', body: JSON.stringify(body) }),

  reminders: (status?: string) =>
    request<Reminder[]>(`/reminders${status ? `?status=${encodeURIComponent(status)}` : ''}`),

  conversations: (limit = 50) => request<Conversation[]>(`/conversations?limit=${limit}`),

  history: (conversationId: string) =>
    request<ChatMessage[]>(`/history/${encodeURIComponent(conversationId)}`),

  logs: (opts: { level?: string; search?: string; limit?: number } = {}) => {
    const params = new URLSearchParams()
    if (opts.level) params.set('level', opts.level)
    if (opts.search) params.set('search', opts.search)
    params.set('limit', String(opts.limit ?? 200))
    return request<LogRecord[]>(`/logs?${params.toString()}`)
  },

  replay: (since: number) => request<AssistantEvent[]>(`/events/replay?since=${since}`),

  /** Send a message and stream the answer back. See {@link chatStream}. */
  chatStream,

  /**
   * Send a message to the assistant and wait for the whole answer.
   *
   * Kept for callers that cannot stream; the UI uses `chatStream`.
   *
   * `maxTokens` is deliberately small: providers count the *requested* cap
   * against the per-request token budget, so a generous one gets a short reply
   * rejected outright.
   */
  chat: (
    message: string,
    conversationId?: string,
    opts: { maxTokens?: number; speak?: boolean; voice?: string; language?: string } = {},
  ) =>
    request<ChatReply>('/chat', {
      method: 'POST',
      body: JSON.stringify({
        message,
        conversation_id: conversationId ?? null,
        max_tokens: opts.maxTokens ?? 700,
        speak: opts.speak ?? false,
        voice: opts.voice ?? null,
        language: opts.language ?? null,
      }),
    }),

  speechProviders: () => request<SpeechProviders>('/speech/providers'),

  /**
   * Synthesize a line of speech and get something playable back.
   *
   * Used for anything the assistant says that did not come from a chat turn —
   * a firing reminder, most of all. Returns an object URL: the caller owns it
   * and should revoke it once the clip has been played.
   */
  speak: async (text: string, opts: { voice?: string; language?: string } = {}): Promise<string> => {
    const response = await fetch(`${API_BASE}/speech/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        voice: opts.voice ?? null,
        language: opts.language ?? null,
        audio_format: 'wav',
      }),
    })
    if (!response.ok) {
      throw new ApiError(`${response.status} ${response.statusText}`, response.status)
    }
    // The endpoint returns audio bytes, not JSON, so `request` does not apply.
    return URL.createObjectURL(await response.blob())
  },

  /**
   * Send a recording and get back the spoken answer.
   *
   * One request rather than transcribe/think/speak separately, so a turn
   * cannot half-complete and the conversation gets exactly one entry.
   */
  converse: async (
    audio: Blob,
    conversationId?: string,
    opts: { speak?: boolean; voice?: string; language?: string; maxTokens?: number } = {},
  ): Promise<ConverseReply> => {
    const form = new FormData()
    // The filename extension is how the backend knows the container, and only
    // WAV can be checked for a human voice before a provider is billed.
    form.append('file', audio, 'clip.wav')
    if (conversationId) form.append('conversation_id', conversationId)
    if (opts.voice) form.append('voice', opts.voice)
    if (opts.language) form.append('language', opts.language)
    form.append('speak', String(opts.speak ?? true))
    form.append('max_tokens', String(opts.maxTokens ?? 700))

    // No Content-Type header: the browser must set the multipart boundary.
    const response = await fetch(`${API_BASE}/speech/converse`, { method: 'POST', body: form })
    if (!response.ok) {
      let message = `${response.status} ${response.statusText}`
      let code: string | undefined
      try {
        const body = (await response.json()) as ApiErrorBody
        if (body.detail && typeof body.detail === 'object') {
          message = body.detail.error ?? message
          code = body.detail.code
        }
      } catch {
        // Non-JSON error body; the status line is all we have.
      }
      throw new ApiError(message, response.status, code)
    }
    return (await response.json()) as ConverseReply
  },
}

/** Turn base64 audio from the API into something an <audio> element can play. */
export function audioUrlFromBase64(base64: string, format = 'wav'): string {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return URL.createObjectURL(
    new Blob([bytes], { type: format === 'mp3' ? 'audio/mpeg' : 'audio/wav' }),
  )
}
