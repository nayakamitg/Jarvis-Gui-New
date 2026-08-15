import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import lumiAvatar from './assets/lumi-avatar.webp'
import ParticleSphere from './ParticleSphere'
import { useMicLevel } from './useMicLevel'
import ActivityPanel from './assistant/ActivityPanel'
import { AssistantAlerts } from './assistant/AssistantAlert'
import { useAssistant } from './assistant/useAssistant'
import { useConversation } from './assistant/useConversation'
import './LumiHome.css'

/**
 * Ported from the Claude Design component `Lumi Home AI.dc.html`.
 * "HomeOS" — a holographic smart-home dashboard. The DC runtime primitives are
 * translated to React: `sc-for` -> map, `sc-if` -> conditional, `style-before`
 * (animated conic-gradient borders) and `style-hover` -> CSS classes in
 * LumiHome.css, and `<image-slot>` -> <img> / placeholder.
 */

// --- Inline SVG icon set (strokes use currentColor; parent `color` tints them). ---
const ICONS: Record<string, string> = {
  grid: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none"><rect x="3" y="3" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="1.7"/><rect x="14" y="3" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="1.7"/><rect x="3" y="14" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="1.7"/><rect x="14" y="14" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="1.7"/></svg>',
  home: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M4 10l8-6 8 6v9a1 1 0 01-1 1h-4v-6h-6v6H5a1 1 0 01-1-1v-9z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
  auto: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M12 4v3M12 17v3M4 12h3M17 12h3M6.3 6.3l2.1 2.1M15.6 15.6l2.1 2.1M17.7 6.3l-2.1 2.1M8.4 15.6l-2.1 2.1" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.7"/></svg>',
  energy: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M6 20V10M12 20V6M18 20v-7" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M5 9l4-4 3 3 6-6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  sec: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6l7-3z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M9 12l2 2 4-4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  set: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.7"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M16.9 16.9l2.1 2.1M19.1 4.9l-2.1 2.1M7 16.9l-2.1 2.1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
  devices: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><rect x="3" y="5" width="13" height="9" rx="1.5" stroke="currentColor" stroke-width="1.7"/><rect x="17" y="8" width="4" height="11" rx="1.2" stroke="currentColor" stroke-width="1.7"/><path d="M7 18h5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  scenes: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M20 15a8 8 0 11-9-11 6 6 0 009 11z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
  routines: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8" stroke="currentColor" stroke-width="1.7"/><path d="M12 8v4l3 2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  train: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M12 3a5 5 0 015 5c0 2 1 3 1 5a6 6 0 11-12 0c0-2 1-3 1-5a5 5 0 015-5z" stroke="currentColor" stroke-width="1.6"/><path d="M9 13h6M10 16h4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
  analytics: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M5 20V9M12 20V5M19 20v-7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  notif: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M13.7 20a2 2 0 01-3.4 0" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  pwr: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M12 4v8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M7 7a7 7 0 109.9 0" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  moon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M20 15a8 8 0 11-9-11 6 6 0 009 11z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
  movie: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><rect x="3" y="6" width="18" height="13" rx="2" stroke="currentColor" stroke-width="1.7"/><path d="M3 9l4-3M9 9l4-3M15 9l4-3" stroke="currentColor" stroke-width="1.5"/></svg>',
  leaf: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M20 4C10 4 4 10 4 20c10 0 16-6 16-16z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M8 16c3-3 6-5 9-6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
  house: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M4 11l8-6 8 6v8a1 1 0 01-1 1H5a1 1 0 01-1-1v-8z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
  bulb: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M9 18h6M10 21h4M12 3a6 6 0 00-4 10c1 1 1 2 1 3h6c0-1 0-2 1-3a6 6 0 00-4-10z" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  ac: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><rect x="3" y="5" width="18" height="8" rx="2" stroke="currentColor" stroke-width="1.6"/><path d="M7 17c0 1 1 1 1 2M12 17c0 1 1 1 1 2M17 17c0 1 1 1 1 2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  curtain: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M3 3h18M6 3v18c3-1 3-9 3-9M18 3v18c-3-1-3-9-3-9" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  chand: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M12 3v6M6 12a6 6 0 0012 0M6 12l-2 3M18 12l2 3M12 9v3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
}

function Svg({ html, style }: { html: string; style?: CSSProperties }) {
  return <span style={{ display: 'inline-flex', ...style }} dangerouslySetInnerHTML={{ __html: html }} />
}

// --- Data (mirrors the DC component's renderVals). ---
const side = [
  { label: 'Overview', icon: 'home', color: '#fff', weight: 700, bg: 'linear-gradient(100deg,rgba(139,108,255,0.28),rgba(91,63,240,0.14))', bd: 'rgba(139,108,255,0.35)', isNew: false },
  { label: 'Devices', icon: 'devices', color: '#b3b9cf', weight: 500, bg: 'transparent', bd: 'transparent', isNew: false },
  { label: 'Scenes', icon: 'scenes', color: '#b3b9cf', weight: 500, bg: 'transparent', bd: 'transparent', isNew: false },
  { label: 'Routines', icon: 'routines', color: '#b3b9cf', weight: 500, bg: 'transparent', bd: 'transparent', isNew: false },
  { label: 'AI Training', icon: 'train', color: '#b3b9cf', weight: 500, bg: 'transparent', bd: 'transparent', isNew: true },
  { label: 'Analytics', icon: 'analytics', color: '#b3b9cf', weight: 500, bg: 'transparent', bd: 'transparent', isNew: false },
  { label: 'Notifications', icon: 'notif', color: '#b3b9cf', weight: 500, bg: 'transparent', bd: 'transparent', isNew: false },
]


const breakdown = [
  { label: 'AC', pct: '45%', color: '#8b6cff' },
  { label: 'Lights', pct: '20%', color: '#4dd6ff' },
  { label: 'Others', pct: '15%', color: '#6b7280' },
  { label: 'Appliances', pct: '20%', color: '#34d399' },
]

const favs = [
  { name: 'Living Room', room: 'Lights', state: 'On • 80%', stateColor: '#f5b74a', icon: 'bulb', iconBg: 'rgba(245,183,74,0.16)', iconColor: '#f5b74a', pwrBg: 'linear-gradient(150deg,#8b6cff,#5b3ff0)', pwrColor: '#fff' },
  { name: 'AC', room: 'Living Room', state: '24°C', stateColor: '#35d0ff', icon: 'ac', iconBg: 'rgba(53,208,255,0.16)', iconColor: '#35d0ff', pwrBg: 'rgba(255,255,255,0.06)', pwrColor: '#8a90a6' },
  { name: 'Curtains', room: 'Bedroom', state: 'Closed', stateColor: '#9aa0b6', icon: 'curtain', iconBg: 'rgba(53,208,255,0.16)', iconColor: '#35d0ff', pwrBg: 'rgba(255,255,255,0.06)', pwrColor: '#8a90a6' },
  { name: 'Chandelier', room: 'Dining', state: 'On • 70%', stateColor: '#34d399', icon: 'chand', iconBg: 'rgba(52,211,153,0.16)', iconColor: '#34d399', pwrBg: 'rgba(255,255,255,0.06)', pwrColor: '#8a90a6' },
]

const shortcuts = [
  { label: 'Good Night', icon: 'moon', color: '#8b6cff', bg: 'rgba(139,108,255,0.12)', bd: 'rgba(139,108,255,0.3)' },
  { label: 'Movie Time', icon: 'movie', color: '#f5b74a', bg: 'rgba(245,183,74,0.12)', bd: 'rgba(245,183,74,0.3)' },
  { label: 'Relax Mode', icon: 'leaf', color: '#34d399', bg: 'rgba(52,211,153,0.12)', bd: 'rgba(52,211,153,0.3)' },
  { label: "I'm Home", icon: 'house', color: '#35d0ff', bg: 'rgba(53,208,255,0.12)', bd: 'rgba(53,208,255,0.3)' },
]

// Who the page is for. One constant because it is shown twice — the greeting
// said AMIT while the card two elements away said "Hey, Arjun", which is the
// kind of thing that reads as someone else's screenshot.
const USER_NAME = import.meta.env.VITE_USER_NAME ?? 'Amit'

/** Greet by the actual hour: "Good Evening" was hardcoded, so it was wrong at 9am. */
function greeting(now: Date = new Date()): string {
  const hour = now.getHours()
  if (hour < 12) return 'Good Morning'
  if (hour < 17) return 'Good Afternoon'
  return 'Good Evening'
}

// Reusable glass-panel base.
const glass: CSSProperties = {
  background: 'transparent',
  backdropFilter: 'blur(7px)',
  WebkitBackdropFilter: 'blur(7px)',
  border: '1px solid rgba(255,255,255,0.06)',
}

export default function LumiHome() {
  const { listening, error: micError, toggle: toggleMic, analyserRef, bufRef } = useMicLevel()

  // Live backend state: one WebSocket for the page, REST for the lists.
  const assistant = useAssistant()

  // Live weather. The header it used to sit in is gone; the widget itself
  // stayed, and now rides at the top of the greeting row.
  const [weatherData, setWeatherData] = useState<any>(null)
  const [weatherDropdownOpen, setWeatherDropdownOpen] = useState(false)
  const weatherDropdownRef = useRef<HTMLDivElement>(null)

  const [activeSliderIndex, setActiveSliderIndex] = useState(0)
  const [isSliderHovered, setIsSliderHovered] = useState(false)

  useEffect(() => {
    if (isSliderHovered) return
    const interval = setInterval(() => {
      setActiveSliderIndex(prev => (prev + 1) % 3)
    }, 5000)
    return () => clearInterval(interval)
  }, [isSliderHovered])

  // Click anywhere else and the details close.
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (weatherDropdownRef.current && !weatherDropdownRef.current.contains(event.target as Node)) {
        setWeatherDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  useEffect(() => {
    fetch(
      'https://api.open-meteo.com/v1/forecast?latitude=19.0760&longitude=72.8777&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&timezone=auto',
    )
      .then((res) => res.json())
      .then((data) => setWeatherData(data))
      .catch((err) => console.error('Failed to fetch weather data:', err))
  }, [])

  // Typing and speaking both go to the same agent loop and share one
  // conversation, so you can ask aloud and follow up by typing.
  const conversation = useConversation()

  // The exchange itself lives in the activity panel, so starting a turn from
  // here opens it on the Chat tab — otherwise you would ask and see nothing.
  // Bumped rather than boolean so a second ask re-focuses the tab.
  const [focusChat, setFocusChat] = useState(0)

  // The panel used to be mounted `open={true}` with an empty onToggle, so its
  // close button did nothing and the "Open activity" pill called a setter that
  // did not exist — a ReferenceError on click rather than a dead button.
  const [panelOpen, setPanelOpen] = useState(true)

  const revealConversation = useCallback(() => {
    setFocusChat((n) => n + 1)
  }, [])

  // --- what drives the sphere -------------------------------------------
  //
  // While the assistant is talking the sphere follows its voice; the rest of
  // the time it follows the mic, if the mic is even on. Speaking wins when
  // both are live, because an open mic hears the speakers and would double
  // every syllable.
  //
  // The switch happens *inside* these ref objects rather than by handing the
  // sphere a different prop: its render loop reads `.current` every frame but
  // captures the ref itself once, so a new prop would be ignored until the
  // scene rebuilt — and rebuilding 16k particles mid-sentence is a visible
  // hitch. A getter is read fresh on every frame instead.
  const speaking = conversation.status === 'speaking'
  const speakingRef = useRef(speaking)
  useEffect(() => {
    speakingRef.current = speaking
  }, [speaking])

  const sphereAnalyserRef = useMemo(
    () => ({
      get current() {
        return speakingRef.current ? conversation.voiceAnalyserRef.current : analyserRef.current
      },
    }),
    [analyserRef, conversation.voiceAnalyserRef],
  )

  const sphereBufRef = useMemo(
    () => ({
      get current() {
        return speakingRef.current ? conversation.voiceBufRef.current : bufRef.current
      },
    }),
    [bufRef, conversation.voiceBufRef],
  )

  /**
   * Push to talk: first press records, second press sends.
   *
   * The scene's audio-reactive visualiser is toggled alongside, so the sphere
   * responds while you speak. They are separate microphone streams — the
   * visualiser only ever reads levels, and the recorder is what gets sent.
   */
  const toggleVoice = useCallback(async () => {
    if (conversation.recorder.recording) {
      if (listening) toggleMic()
      revealConversation()
      await conversation.stopRecording()
      return
    }
    if (!listening) toggleMic()
    await conversation.startRecording()
  }, [conversation, listening, revealConversation, toggleMic])

  const pendingTasks = assistant.tasks.filter((t) => t.status === 'pending')
  const runningTasks = assistant.tasks.filter((t) => t.status === 'running')
  const dueReminders = assistant.reminders.filter((r) => r.status === 'scheduled')

  // The four header pills now report the assistant, not mock smart-home data.
  const livePills = [
    {
      icon: 'pwr',
      glow: assistant.connection === 'live' ? '#34d399' : '#ff6b6b',
      iconBg:
        assistant.connection === 'live' ? 'rgba(52,211,153,0.14)' : 'rgba(255,107,107,0.14)',
      big: String(assistant.health?.tools ?? 0),
      unit: 'Tools',
      sub: assistant.connection === 'live' ? 'Online' : 'Offline',
    },
    {
      icon: 'auto',
      glow: '#8b6cff',
      iconBg: 'rgba(139,108,255,0.14)',
      big: String(runningTasks.length),
      unit: 'Running',
      sub: `${pendingTasks.length} pending`,
    },
    {
      icon: 'routines',
      glow: '#35d0ff',
      iconBg: 'rgba(53,208,255,0.14)',
      big: String(dueReminders.length),
      unit: 'Reminders',
      sub: 'Scheduled',
    },
    {
      icon: 'sec',
      glow: assistant.health?.scheduler_running ? '#34d399' : '#f5b74a',
      iconBg: assistant.health?.scheduler_running
        ? 'rgba(52,211,153,0.14)'
        : 'rgba(245,183,74,0.14)',
      big: '',
      unit: 'Scheduler',
      sub: assistant.health?.scheduler_running ? 'Armed' : 'Down',
    },
  ]

  return (
    <div
      className="lumi-root"
      style={{
        width: '100vw',
        // minHeight, not height: the column below needs about 780px of room,
        // and on a shorter window `height: 100vh` with `overflow: hidden` did
        // not shrink the content — it sliced the Favorite Devices card in half
        // at the bottom of the screen with no way to reach the rest of it.
        minHeight: '100vh',
        background: '#020204',
        fontFamily: "'Manrope', system-ui, sans-serif",
        color: '#eef0f7',
        padding: '18px',
        // The panel is 440px of fixed overlay; when it is closed that space is
        // the page's again.
        paddingRight: panelOpen ? '440px' : '18px',
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
        position: 'relative',
        // Sideways is still clipped — the sphere and the glows bleed past the
        // edge by design and must not add a horizontal scrollbar.
        overflowX: 'hidden',
        overflowY: 'auto',
      }}
    >
      {/* A page the assistant wanted to open that the popup blocker stopped.
          One click is all Chrome needs, so ask for it rather than losing it. */}
      {assistant.blockedOpens.length > 0 && (
        <div className="lumi-blocked-opens">
          {assistant.blockedOpens.map((entry) => (
            <div key={entry.url} className="lumi-blocked-open">
              <span>Your browser blocked this from opening:</span>
              <a
                href={entry.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => assistant.dismissBlockedOpen(entry.url)}
              >
                {entry.url.replace(/^https?:\/\//, '')}
              </a>
              <button
                type="button"
                onClick={() => assistant.dismissBlockedOpen(entry.url)}
                aria-label="Dismiss"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Reminders coming due, applications that would not open. The backend
          has no desktop session to notify from, so this client is the alert. */}
      <AssistantAlerts
        alerts={assistant.alerts}
        onDismiss={assistant.dismissAlert}
        onAct={(suggestion) => void conversation.send(suggestion)}
        speak={conversation.voiceReplies}
      />

      {/* ============ ASSISTANT ACTIVITY PANEL (right side) ============ */}
      <ActivityPanel
        open={panelOpen}
        onToggle={() => setPanelOpen((open) => !open)}
        connection={assistant.connection}
        events={assistant.events}
        tasks={assistant.tasks}
        reminders={assistant.reminders}
        conversations={assistant.conversations}
        activeTool={assistant.activeTool}
        onClearEvents={assistant.clearEvents}
        conversation={conversation}
        focusChat={focusChat}
        toggleMic={toggleVoice}
        listening={listening}
      />

      {/* ============ FULL-BLEED BACKGROUND: centered particle sphere ============ */}
      <div style={{ position: 'fixed', inset: 0, zIndex: 0, pointerEvents: 'none' }}>
        {/* soft glow behind the sphere */}
        <div
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%,-50%)',
            width: '520px',
            height: '520px',
            borderRadius: '50%',
            background:
              'radial-gradient(circle, rgba(124,92,255,0.28) 0%, rgba(53,208,255,0.14) 40%, transparent 68%)',
            filter: 'blur(30px)',
          }}
        />
        {/* the sphere itself — radial mask fades the edges so voice-driven
            expansion never shows a hard canvas border */}
        <div
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%,-50%)',
            width: '640px',
            height: '640px',
            maxWidth: '96vw',
            maxHeight: '96vh',
            WebkitMaskImage: 'radial-gradient(circle, #000 52%, transparent 74%)',
            maskImage: 'radial-gradient(circle, #000 52%, transparent 74%)',
          }}
        >
          <ParticleSphere
            particleCount={16000}
            rotationSpeed={0.4}
            glowIntensity={2.5}
            // Turned up while speaking: synthesized speech measures around
            // 0.10 RMS at its peaks against the 0.2-0.3 a mic sees from a
            // close voice, so matching the mic's gain would leave the sphere
            // barely moving through the one moment it should look alive.
            audioReactivity={speaking ? 0.6 : 0.45}
            analyserRef={sphereAnalyserRef}
            bufRef={sphereBufRef}
          />
        </div>
      </div>
      {/* vignette to keep the UI legible over the sphere */}
      <div
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 0,
          background:
            'radial-gradient(1200px 760px at 50% 50%, transparent 0%, rgba(2,2,6,0.35) 60%, rgba(2,2,6,0.72) 100%)',
          pointerEvents: 'none',
        }}
      />


      {/* ================= BODY GRID ================= */}
      <div
        className="lumi-grid"
        style={{
          flex: 1,
          display: 'grid',
          gridTemplateColumns: '230px 1fr',
          gap: '16px',
          minHeight: 0,
          position: 'relative',
          zIndex: 1,
        }}
      >
        {/* ---------- SIDEBAR ---------- */}
        <div
          className="lumi-side"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
            padding: '18px 14px',
            borderRadius: '22px',
            ...glass,
          }}
        >
          {/* Max AI, where the HomeOS logo used to be. It carries the state
              the removed card carried: the ring turns red while the mic is
              open, and a microphone that refused to start says so here rather
              than nowhere. */}
          <div
            title={micError ?? (listening ? 'Listening' : 'Max AI · online')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '2px 4px 12px',
              borderBottom: '1px solid rgba(255,255,255,0.06)',
            }}
          >
            <div
              style={{
                width: '42px',
                height: '42px',
                flex: '0 0 auto',
                borderRadius: '50%',
                background: 'radial-gradient(circle at 40% 35%, #a892ff, #5b3ff0 60%, #1a1150)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: listening
                  ? '0 0 0 2px rgba(255,93,115,0.7), 0 6px 20px rgba(255,93,115,0.35)'
                  : '0 6px 20px rgba(123,92,255,0.45)',
                animation: listening ? 'lumiGlow 1s ease-in-out infinite' : undefined,
              }}
            >
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none">
                <ellipse className="lumi-eye" cx="8.6" cy="11" rx="2.1" ry="3.3" fill="#eafaff" />
                <ellipse className="lumi-eye" cx="15.4" cy="11" rx="2.1" ry="3.3" fill="#eafaff" />
              </svg>
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '15px', fontWeight: 800, letterSpacing: '-.2px' }}>Max AI</div>
              <div
                style={{
                  fontSize: '11px',
                  fontWeight: 600,
                  marginTop: '2px',
                  color: micError ? '#ff8ea3' : listening ? '#ff5d73' : '#34d399',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {micError ? 'Mic unavailable' : listening ? 'Listening' : 'Online'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: 1 }}>
            {side.map((s) => (
              <div
                key={s.label}
                className="lumi-hover-soft"
                style={{
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                  padding: '13px 14px',
                  borderRadius: '14px',
                  cursor: 'pointer',
                  background: s.bg,
                  border: `1px solid ${s.bd}`,
                }}
              >
                <div style={{ color: s.color, display: 'flex' }}>
                  <Svg html={ICONS[s.icon]} />
                </div>
                <span style={{ fontSize: '15px', fontWeight: s.weight, color: s.color, flex: 1 }}>{s.label}</span>
                {s.isNew && (
                  <span
                    style={{
                      fontSize: '10px',
                      fontWeight: 700,
                      color: '#8b6cff',
                      background: 'rgba(139,108,255,0.15)',
                      border: '1px solid rgba(139,108,255,0.4)',
                      padding: '2px 7px',
                      borderRadius: '8px',
                    }}
                  >
                    New
                  </span>
                )}
              </div>
            ))}
          </div>
          {/* user card */}
          <div
            style={{
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              gap: '11px',
              padding: '11px 12px',
              borderRadius: '16px',
              background: 'rgba(255,255,255,0.04)',
              border: '1px solid rgba(255,255,255,0.08)',
              cursor: 'pointer',
            }}
          >
            <div style={{ width: '38px', height: '38px', borderRadius: '11px', overflow: 'hidden', flex: '0 0 auto' }}>
              <img src={lumiAvatar} alt="" className="lumi-img-slot" style={{ borderRadius: '11px' }} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: '12px', fontWeight: 700 }}>Hey, {USER_NAME} 👋</div>
              <div style={{ fontSize: '10px', color: '#8b6cff', fontWeight: 600 }}>Premium Plan</div>
            </div>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
              <path d="M9 6l6 6-6 6" stroke="#8a90a6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
        </div>

        {/* ---------- CENTER ---------- */}
        <div className="lumi-center" style={{ display: 'flex', flexDirection: 'column', gap: '14px', minWidth: 0 }}>
          {/* greeting, with the weather kept from the removed header */}
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '16px' }}>
          <div>
            <div style={{ fontSize: '29px', fontWeight: 800, letterSpacing: '-.5px' }}>
              {greeting()}, <span style={{ color: '#8b6cff' }}>{USER_NAME.toUpperCase()}</span>
            </div>
            <div
              style={{
                fontSize: '13px',
                color: '#9aa0b6',
                marginTop: '4px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                flexWrap: 'wrap',
              }}
            >
              <span
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  flex: 'none',
                  background:
                    assistant.connection === 'live'
                      ? '#34d399'
                      : assistant.connection === 'connecting'
                        ? '#f5b74a'
                        : '#ff6b6b',
                  boxShadow:
                    assistant.connection === 'live'
                      ? '0 0 10px rgba(52,211,153,.85)'
                      : '0 0 10px rgba(255,107,107,.7)',
                }}
              />
              {assistant.activeTool ? (
                <span>
                  Working on <b style={{ color: '#8b6cff' }}>{assistant.activeTool}</b>…
                </span>
              ) : assistant.connection === 'live' ? (
                <span>Assistant online · {assistant.health?.tools ?? 0} tools ready</span>
              ) : assistant.connection === 'connecting' ? (
                <span>Connecting to the assistant…</span>
              ) : (
                <span>Assistant offline · retrying</span>
              )}
              <button
                onClick={() => setPanelOpen(true)}
                style={{
                  background: 'rgba(139,108,255,0.14)',
                  border: '1px solid rgba(139,108,255,0.34)',
                  color: '#c7bcff',
                  borderRadius: '999px',
                  padding: '3px 11px',
                  fontSize: '11px',
                  fontWeight: 700,
                  fontFamily: 'inherit',
                  cursor: 'pointer',
                }}
              >
                Open activity
              </button>
            </div>
          </div>

          <div style={{ position: 'relative' }} ref={weatherDropdownRef}>
            <div
              onClick={() => setWeatherDropdownOpen(prev => !prev)}
              style={{
                width: '212px',
                height: '46px',
                padding: '0 18px',
                borderRadius: '18px',
                display: 'flex',
                alignItems: 'center',
                gap: '14px',
                cursor: 'pointer',
                ...glass,
              }}
            >
              <svg width="34" height="34" viewBox="0 0 24 24" fill="none">
                <circle cx="9" cy="9" r="4" fill="#ffcf5c" />
                <path d="M14 16a4 4 0 100-8 5 5 0 00-9 1.5A3.5 3.5 0 006 16h8z" fill="#c9cee0" />
              </svg>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '22px', fontWeight: 800, lineHeight: 1 }}>
                  {weatherData ? `${Math.round(weatherData.current.temperature_2m)}°C` : '...'}
                </div>
                <div style={{ fontSize: '13px', color: '#8a90a6', marginTop: '3px' }}>Mumbai</div>
              </div>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" style={{ transform: weatherDropdownOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}>
                <path d="M6 9l6 6 6-6" stroke="#8a90a6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            {weatherDropdownOpen && weatherData && (
              <div
                style={{
                  position: 'absolute',
                  top: '56px',
                  right: 0,
                  width: '212px',
                  padding: '18px',
                  borderRadius: '20px',
                  ...glass,
                  zIndex: 10,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '16px',
                  background: 'linear-gradient(145deg, rgba(16, 17, 28, 0.95), rgba(10, 11, 20, 0.98))',
                  border: '1px solid rgba(255,255,255,0.12)',
                  boxShadow: '0 12px 40px rgba(0,0,0,0.6), inset 0 1px 0 rgba(255,255,255,0.08)',
                  backdropFilter: 'blur(12px)',
                  WebkitBackdropFilter: 'blur(12px)',
                  animation: 'fadeIn 0.2s ease-out',
                }}
              >
                {/* Feels like */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div style={{ width: '34px', height: '34px', borderRadius: '10px', background: 'rgba(245,183,74,0.15)', color: '#f5b74a', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                      <path d="M12 9v4M12 16h.01M8.5 21h7a2 2 0 002-2v-4.5a3 3 0 00-.5-1.5L14 8.5V4a2 2 0 10-4 0v4.5l-3 4.5a3 3 0 00-.5 1.5V19a2 2 0 002 2z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '11px', color: '#8a90a6', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}>Feels Like</div>
                    <div style={{ fontSize: '16px', fontWeight: 800, color: '#eef0f7', marginTop: '2px' }}>{Math.round(weatherData.current.apparent_temperature)}°C</div>
                  </div>
                </div>

                {/* Humidity */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div style={{ width: '34px', height: '34px', borderRadius: '10px', background: 'rgba(53,208,255,0.15)', color: '#35d0ff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                      <path d="M12 2.69l5.66 5.66a8 8 0 11-11.31 0z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '11px', color: '#8a90a6', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}>Humidity</div>
                    <div style={{ fontSize: '16px', fontWeight: 800, color: '#eef0f7', marginTop: '2px' }}>{weatherData.current.relative_humidity_2m}%</div>
                  </div>
                </div>

                {/* Wind */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div style={{ width: '34px', height: '34px', borderRadius: '10px', background: 'rgba(52,211,153,0.15)', color: '#34d399', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                      <path d="M9.59 4.59A2 2 0 1111 8H2m10.59 11.41A2 2 0 1014 16H2m15.73-8.27A2.5 2.5 0 1119.5 12H2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '11px', color: '#8a90a6', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}>Wind</div>
                    <div style={{ fontSize: '16px', fontWeight: 800, color: '#eef0f7', marginTop: '2px' }}>{weatherData.current.wind_speed_10m} <span style={{ fontSize: '11px', color: '#9aa0b6', fontWeight: 600 }}>km/h</span></div>
                  </div>
                </div>
              </div>
            )}
          </div>
          </div>

          {/* stat pills */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: '12px' }}>
            {livePills.map((p, i) => (
              <div
                key={i}
                className="lumi-border lumi-b-pill"
                style={
                  {
                    position: 'relative',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '14px 16px',
                    borderRadius: '16px',
                    '--glow': p.glow,
                    ...glass,
                    border: '1px solid rgba(255,255,255,0.07)',
                  } as CSSProperties
                }
              >
                <div
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '10px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: p.iconBg,
                    color: p.glow,
                  }}
                >
                  <Svg html={ICONS[p.icon]} />
                </div>
                <div style={{ lineHeight: 1.15 }}>
                  <div style={{ fontSize: '15px', fontWeight: 700 }}>
                    <span style={{ fontSize: '18px' }}>{p.big}</span> {p.unit}
                  </div>
                  <div style={{ fontSize: '12px', color: '#9aa0b6' }}>{p.sub}</div>
                </div>
              </div>
            ))}
          </div>

          {/* SCENE */}
          <div className="lumi-scene" style={{ position: 'relative', flex: 1, borderRadius: '24px', minHeight: '420px' }}>
            <div
              style={{
                position: 'absolute',
                inset: '-2px 0px 0px -6px',
                background: 'radial-gradient(700px 500px at 55% 45%, rgba(90, 60, 220, 0.14), transparent 70%)',
                left: '-18px',
                top: '-10px',
              }}
            >
              {/* Slider for Left Side (Energy, Voice, AI) */}
              <div 
                style={{ position: 'absolute', top: '6px', left: '2px', width: '248px', height: '442px' }}
                onMouseEnter={() => setIsSliderHovered(true)}
                onMouseLeave={() => setIsSliderHovered(false)}
              >
                {activeSliderIndex === 0 && (
                  <div
                    className="lumi-energy lumi-border lumi-b-suggest"
                    style={{
                      width: '100%',
                      height: '100%',
                      padding: '18px',
                      borderRadius: '20px',
                      ...glass,
                      animation: 'slideInRight 0.4s ease-out',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div style={{ fontSize: '16px', fontWeight: 700 }}>Energy Overview</div>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                        <path d="M9 6l6 6-6 6" stroke="#8a90a6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </div>
                    <div style={{ fontSize: '12px', color: '#8a90a6', marginTop: '2px' }}>Today's Consumption</div>
                    <div style={{ marginTop: '10px' }}>
                      <span style={{ fontSize: '32px', fontWeight: 800 }}>18.6</span>{' '}
                      <span style={{ fontSize: '15px', color: '#9aa0b6', fontWeight: 600 }}>kWh</span>
                    </div>
                    <div style={{ fontSize: '13px', color: '#34d399', fontWeight: 600, marginTop: '2px' }}>↓ 12% vs yesterday</div>
                    {/* sparkline */}
                    <svg viewBox="0 0 240 66" width="100%" height="66" style={{ marginTop: '10px' }} preserveAspectRatio="none">
                      <defs>
                        <linearGradient id="spk" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0" stopColor="#34d399" stopOpacity=".45" />
                          <stop offset="1" stopColor="#34d399" stopOpacity="0" />
                        </linearGradient>
                      </defs>
                      <path
                        d="M0,52 C20,50 30,40 46,42 C64,44 72,30 92,34 C110,38 118,20 140,26 C160,31 170,18 190,22 C210,26 224,12 240,16 L240,66 L0,66 Z"
                        fill="url(#spk)"
                      />
                      <path
                        d="M0,52 C20,50 30,40 46,42 C64,44 72,30 92,34 C110,38 118,20 140,26 C160,31 170,18 190,22 C210,26 224,12 240,16"
                        fill="none"
                        stroke="#34d399"
                        strokeWidth="2"
                      />
                    </svg>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#727890', marginTop: '2px' }}>
                      <span>12 AM</span>
                      <span>12 PM</span>
                      <span>12 AM</span>
                    </div>
                    {/* breakdown */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginTop: '14px' }}>
                      <div
                        style={{
                          width: '64px',
                          height: '65px',
                          borderRadius: '50%',
                          flex: '0 0 auto',
                          background: 'conic-gradient(#8b6cff 0 45%, #4dd6ff 45% 65%, #6b7280 65% 80%, #34d399 80% 100%)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <div style={{ width: '48px', height: '48px', borderRadius: '50%', background: '#0a0b14' }} />
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: '12px', color: '#8a90a6', marginBottom: '6px' }}>Breakdown</div>
                        {breakdown.map((b) => (
                          <div key={b.label} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', marginBottom: '4px' }}>
                            <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: b.color }} />
                            <span style={{ flex: 1, color: '#c9cee0' }}>{b.label}</span>
                            <span style={{ fontWeight: 700 }}>{b.pct}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div
                      className="lumi-hover-strong"
                      style={{
                        marginTop: '14px',
                        textAlign: 'center',
                        padding: '10px',
                        borderRadius: '12px',
                        background: 'rgba(255,255,255,0.04)',
                        border: '1px solid rgba(255,255,255,0.08)',
                        fontSize: '13px',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      View Full Report
                    </div>
                  </div>
                )}

                {activeSliderIndex === 1 && (
                  <div
                    className="lumi-border lumi-b-suggest"
                    style={{
                      width: '100%',
                      height: '100%',
                      padding: '18px',
                      borderRadius: '20px',
                      ...glass,
                      animation: 'slideInRight 0.4s ease-out',
                      display: 'flex',
                      flexDirection: 'column',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '9px', fontSize: '16px', fontWeight: 700, marginBottom: '14px' }}>
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                        <path d="M5 10v4M9 6v12M13 3v18M17 8v8M21 11v2" stroke="#35d0ff" strokeWidth="2" strokeLinecap="round" />
                      </svg>
                      Voice Shortcuts
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '11px', flex: 1 }}>
                      {shortcuts.map((v) => (
                        <div
                          key={v.label}
                          className="lumi-hover-bright"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            padding: '13px 14px',
                            borderRadius: '14px',
                            background: v.bg,
                            border: `1px solid ${v.bd}`,
                            cursor: 'pointer',
                          }}
                        >
                          <div style={{ color: v.color, display: 'flex' }}>
                            <Svg html={ICONS[v.icon]} />
                          </div>
                          <span style={{ fontSize: '14px', fontWeight: 600 }}>{v.label}</span>
                        </div>
                      ))}
                    </div>
                    <div style={{ textAlign: 'center', marginTop: '14px' }}>
                      <a href="#" style={{ fontSize: '13.5px', fontWeight: 600 }}>+ Add New Shortcut</a>
                    </div>
                  </div>
                )}

                {activeSliderIndex === 2 && (
                  <div
                    className="lumi-border lumi-b-suggest"
                    style={{
                      width: '100%',
                      height: '100%',
                      padding: '18px',
                      borderRadius: '20px',
                      ...glass,
                      animation: 'slideInRight 0.4s ease-out',
                      display: 'flex',
                      flexDirection: 'column',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '9px', fontSize: '16px', fontWeight: 700 }}>
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                        <path d="M12 3l1.4 4.6L18 9l-4.6 1.4L12 15l-1.4-4.6L6 9l4.6-1.4L12 3z" fill="#8b6cff" />
                      </svg>
                      AI Suggestion
                    </div>
                    <div style={{ fontSize: '12.5px', color: '#8a90a6', marginTop: '2px' }}>Based on your routine</div>
                    <div
                      style={{
                        marginTop: '14px',
                        padding: '16px',
                        borderRadius: '16px',
                        background: 'rgba(255,255,255,0.04)',
                        border: '1px solid rgba(255,255,255,0.08)',
                        position: 'relative',
                        flex: 1,
                      }}
                    >
                      <div style={{ position: 'absolute', top: '12px', right: '12px', color: '#6d7284', cursor: 'pointer' }}>✕</div>
                      <div style={{ display: 'flex', gap: '12px', flexDirection: 'column' }}>
                        <div
                          style={{
                            width: '38px',
                            height: '38px',
                            borderRadius: '50%',
                            flex: '0 0 auto',
                            background: 'radial-gradient(circle at 40% 35%, #a892ff, #5b3ff0 60%, #1a1150)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                            <ellipse cx="9" cy="11" rx="1.2" ry="2" fill="#eafaff" />
                            <ellipse cx="15" cy="11" rx="1.2" ry="2" fill="#eafaff" />
                          </svg>
                        </div>
                        <div style={{ fontSize: '14px', lineHeight: 1.5, color: '#dfe3ef' }}>
                          Looks like you often turn on AC at 9 PM. Want me to automate it?
                        </div>
                      </div>
                      <div
                        style={{
                          position: 'absolute',
                          bottom: '16px',
                          left: '16px',
                          right: '16px',
                          textAlign: 'center',
                          padding: '11px',
                          borderRadius: '12px',
                          background: 'linear-gradient(100deg,#8b6cff,#5b3ff0)',
                          fontSize: '14px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          boxShadow: '0 6px 20px rgba(123,92,255,.4)',
                        }}
                      >
                        Automate Now
                      </div>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'center', gap: '6px', marginTop: '12px' }}>
                      <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#8b6cff' }} />
                      <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'rgba(255,255,255,.2)' }} />
                      <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'rgba(255,255,255,.2)' }} />
                    </div>
                  </div>
                )}
              </div>

              {/* Favorite Devices */}
              <div
                className="lumi-favs"
                style={{
                  position: 'absolute',
                  left: '4px',
                  bottom: '20px',
                  padding: '16px 18px',
                  borderRadius: '20px',
                  border: '1px solid rgba(255,255,255,0.08)',
                  ...glass,
                  width: '846px',
                  maxWidth: 'calc(100% - 8px)',
                  height: '148px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                  <div style={{ fontSize: '15px', fontWeight: 700 }}>Favorite Devices</div>
                  <a href="#" style={{ fontSize: '13px', color: '#8b6cff', fontWeight: 600 }}>Edit</a>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: '12px' }}>
                  {favs.map((d) => (
                    <div
                      key={d.name}
                      style={{
                        position: 'relative',
                        padding: '14px',
                        borderRadius: '16px',
                        background: 'rgba(255,255,255,0.04)',
                        border: '1px solid rgba(255,255,255,0.08)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '11px' }}>
                        <div
                          style={{
                            width: '34px',
                            height: '34px',
                            borderRadius: '10px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            background: d.iconBg,
                            color: d.iconColor,
                          }}
                        >
                          <Svg html={ICONS[d.icon]} />
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: '14px', fontWeight: 700 }}>{d.name}</div>
                          <div style={{ fontSize: '12px', color: '#8a90a6' }}>{d.room}</div>
                          <div style={{ fontSize: '12.5px', color: d.stateColor, fontWeight: 600, marginTop: '2px' }}>{d.state}</div>
                        </div>
                      </div>
                      <div
                        style={{
                          width: '24px',
                          height: '22px',
                          borderRadius: '50%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: d.pwrBg,
                          color: d.pwrColor,
                          cursor: 'pointer',
                          marginLeft: 'auto',
                          marginTop: '10px',
                        }}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                          <path d="M12 4v8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                          <path d="M7 7a7 7 0 109.9 0" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                        </svg>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Ask Lumi bar */}
        </div>

        {/* The right column held only the Max AI card; with that gone the
            grid is two columns and the scene gets the width back. */}
      </div>
    </div>
  )
}
