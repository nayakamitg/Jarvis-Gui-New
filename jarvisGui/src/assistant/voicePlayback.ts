/**
 * The page's one voice, and the queue in front of it.
 *
 * The element is module scope for the same reason it always was: two replies
 * talking over each other is never what you want, whoever asked. The analyser
 * has to live here too — `createMediaElementSource` may be called only once
 * per element, so it cannot be set up per-component or per-turn.
 *
 * **Why a queue and not just one element.** One element was never enough on its
 * own: whoever called `play()` last won, so a reminder coming due mid-answer
 * cut the answer off, and an answer arriving mid-reminder cut the reminder off.
 * Both were "spoken" as far as the rest of the app was concerned, and neither
 * was heard. Everything that wants to be said now goes through
 * {@link enqueueSpeech}, which starts the next clip only when the last one has
 * finished.
 *
 * **Priority is derived, never passed.** Callers say what kind of thing is
 * speaking — a reminder, a finished task, a reply — and {@link PRIORITY_BY_SOURCE}
 * decides where it goes. A caller cannot mark its own announcement important,
 * which is the point: importance is a property of the event, and it is settled
 * in one table here rather than argued at four call sites.
 *
 * Priority reorders the *waiting*, it does not interrupt the *speaking*. A
 * reminder that arrives while a reply is being read goes to the front of the
 * queue and is said next, in full, rather than cutting the reply in half and
 * leaving the user with two half-sentences and no idea what either said.
 */

type Ref<T> = { current: T }

/** Live analyser for whatever the assistant is currently saying. */
export const speechAnalyserRef: Ref<AnalyserNode | null> = { current: null }

/** Scratch buffer sized to `analyser.fftSize`, as `useMicLevel` provides. */
export const speechBufRef: Ref<Uint8Array<ArrayBuffer> | null> = { current: null }

/** What kind of thing wants to speak. Determines priority, and nothing else. */
export type SpeechSource =
  | 'reminder'
  | 'missed-reminder'
  | 'task'
  | 'task-failed'
  | 'app'
  | 'reply'

export type SpeechPriority = 'high' | 'normal'

/**
 * Which sources jump the queue.
 *
 * High is for things the user is owed *now* and did not ask for: a reminder
 * coming due, a background task finishing. Both are time-sensitive and neither
 * is on screen because the user went looking for it.
 *
 * A reply is normal even though it is the thing most likely to be waited on —
 * the user is sitting there, they know they asked, and the text is already in
 * the thread while the voice waits its turn.
 */
export const PRIORITY_BY_SOURCE: Record<SpeechSource, SpeechPriority> = {
  reminder: 'high',
  'missed-reminder': 'high',
  task: 'high',
  'task-failed': 'high',
  app: 'normal',
  reply: 'normal',
}

const RANK: Record<SpeechPriority, number> = { high: 0, normal: 1 }

/** How a queued item's turn ended, handed to `onEnd`. */
export type SpeechOutcome = 'played' | 'failed' | 'cancelled'

export interface SpeechItem {
  /** Caller's id, used to cancel this item later. Ids are not deduplicated. */
  id: string
  source: SpeechSource
  /**
   * Produce the clip. Called when the item reaches the front, not when it is
   * queued — synthesizing four announcements up front bills for four and
   * throws away the ones the user cancels.
   */
  resolve: () => Promise<string>
  /** Fired when this item actually starts playing. */
  onStart?: () => void
  /**
   * Fired exactly once, whatever happened — including for an item cancelled
   * before it ever spoke. Anything the caller allocated in `resolve` (an
   * object URL, most likely) is released here.
   */
  onEnd?: (outcome: SpeechOutcome) => void
}

interface Queued extends SpeechItem {
  priority: SpeechPriority
}

let player: HTMLAudioElement | null = null
let context: AudioContext | null = null

let queue: Queued[] = []
let current: Queued | null = null
/**
 * Bumped every time something starts or stops speaking. An `onended` from a
 * clip we have already moved past — or a `resolve()` that settles after its
 * item was cancelled — carries a stale token and is ignored, which is what
 * keeps one utterance from ending the next one.
 */
let token = 0

function attachAnalyser(element: HTMLAudioElement): void {
  const AC =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AC) return

  try {
    const ac = new AC()
    const source = ac.createMediaElementSource(element)
    const analyser = ac.createAnalyser()
    // Matched to useMicLevel so a sphere driven by either source behaves the
    // same — a different smoothing constant reads as a different personality.
    analyser.fftSize = 1024
    analyser.smoothingTimeConstant = 0.6
    source.connect(analyser)
    // Routing an element through WebAudio takes it off the default output.
    // Without this the reply plays completely silently.
    analyser.connect(ac.destination)

    context = ac
    speechAnalyserRef.current = analyser
    speechBufRef.current = new Uint8Array(new ArrayBuffer(analyser.fftSize))
  } catch {
    // No visualiser, but the voice still works. That is the right way round.
    context = null
    speechAnalyserRef.current = null
    speechBufRef.current = null
  }
}

/** The shared player, analysed on first use. */
export function getVoicePlayer(): HTMLAudioElement {
  if (player) return player
  player = new Audio()
  attachAnalyser(player)
  return player
}

/**
 * Resume the audio graph.
 *
 * A context created before the page has been clicked starts suspended, and a
 * suspended context swallows the audio even though `play()` resolves happily.
 * Cheap to call on every reply; a running context short-circuits.
 */
export async function resumeVoiceContext(): Promise<void> {
  if (!context || context.state !== 'suspended') return
  try {
    await context.resume()
  } catch {
    /* Autoplay is still blocked; the answer is on screen as text regardless. */
  }
}

/**
 * Queue something to be said.
 *
 * Placed after everything of the same or higher priority and before anything
 * lower, so items of one priority stay in the order they arrived. Starts
 * immediately when nothing is speaking.
 */
export function enqueueSpeech(item: SpeechItem): void {
  const queued: Queued = { ...item, priority: PRIORITY_BY_SOURCE[item.source] }

  const at = queue.findIndex((waiting) => RANK[waiting.priority] > RANK[queued.priority])
  if (at === -1) queue.push(queued)
  else queue.splice(at, 0, queued)

  void drain()
}

/** Play the next item, if nothing is playing already. */
async function drain(): Promise<void> {
  if (current) return
  const next = queue.shift()
  if (!next) return

  current = next
  token += 1
  const mine = token
  next.onStart?.()

  let url: string
  try {
    url = await next.resolve()
  } catch {
    // Synthesis failed. The card is still on screen; the voice is the part
    // allowed to go missing.
    finish(mine, 'failed')
    return
  }

  // Cancelled while its audio was being synthesized. `onEnd` has already been
  // called by whoever cancelled it, so this only has to not play.
  if (mine !== token) return

  const element = getVoicePlayer()
  element.onended = () => finish(mine, 'played')
  element.onerror = () => finish(mine, 'failed')
  element.src = url

  await resumeVoiceContext()
  try {
    await element.play()
  } catch {
    // Autoplay stays blocked until the page has been clicked once. Whatever
    // this was, it is on screen as text.
    finish(mine, 'failed')
  }
}

/** Retire the current item and start the next one. */
function finish(mine: number, outcome: SpeechOutcome): void {
  if (mine !== token) return // a stale handler from an item we already moved past
  const done = current
  current = null
  token += 1
  done?.onEnd?.(outcome)
  void drain()
}

/** Stop the element without letting its handlers fire. */
function silence(): void {
  if (!player) return
  player.onended = null
  player.onerror = null
  player.pause()
}

/**
 * Cut off everything: what is speaking and everything waiting behind it.
 *
 * This is what a user interruption means — asking something new, starting the
 * microphone, resetting the thread. Queued announcements are dropped rather
 * than saved for later, because the cards that raised them are still on screen
 * and a reminder read out half a minute after the user moved on is noise, not
 * a reminder. Every dropped item still gets its `onEnd`, so nothing is left
 * holding an object URL or a stuck "speaking" indicator.
 */
export function stopSpeaking(): void {
  silence()
  token += 1

  const dropped = current ? [current, ...queue] : [...queue]
  current = null
  queue = []
  dropped.forEach((item) => item.onEnd?.('cancelled'))
}

/**
 * Drop one item by id, whether it is speaking or still waiting.
 *
 * For dismissing a single alert: the rest of the queue carries on.
 */
export function cancelSpeech(id: string): void {
  if (current?.id === id) {
    silence()
    finish(token, 'cancelled')
    return
  }

  const waiting = queue.filter((item) => item.id === id)
  if (waiting.length === 0) return
  queue = queue.filter((item) => item.id !== id)
  waiting.forEach((item) => item.onEnd?.('cancelled'))
}

/** Whether anything is speaking or waiting to. For tests and diagnostics. */
export function speechQueueState(): { speaking: string | null; waiting: string[] } {
  return { speaking: current?.id ?? null, waiting: queue.map((item) => item.id) }
}
