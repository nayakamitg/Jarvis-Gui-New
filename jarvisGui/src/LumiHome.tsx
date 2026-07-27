import type { CSSProperties } from 'react'
import lumiAvatar from './assets/lumi-avatar.webp'
import ParticleSphere from './ParticleSphere'
import { useMicLevel } from './useMicLevel'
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
const nav = [
  { label: 'Dashboard', icon: 'grid', color: '#8b6cff', bg: 'rgba(139,108,255,0.14)' },
  { label: 'Rooms', icon: 'home', color: '#9aa0b6', bg: 'transparent' },
  { label: 'Automation', icon: 'auto', color: '#9aa0b6', bg: 'transparent' },
  { label: 'Energy', icon: 'energy', color: '#9aa0b6', bg: 'transparent' },
  { label: 'Security', icon: 'sec', color: '#9aa0b6', bg: 'transparent' },
  { label: 'Settings', icon: 'set', color: '#9aa0b6', bg: 'transparent' },
]

const side = [
  { label: 'Overview', icon: 'home', color: '#fff', weight: 700, bg: 'linear-gradient(100deg,rgba(139,108,255,0.28),rgba(91,63,240,0.14))', bd: 'rgba(139,108,255,0.35)', isNew: false },
  { label: 'Devices', icon: 'devices', color: '#b3b9cf', weight: 500, bg: 'transparent', bd: 'transparent', isNew: false },
  { label: 'Scenes', icon: 'scenes', color: '#b3b9cf', weight: 500, bg: 'transparent', bd: 'transparent', isNew: false },
  { label: 'Routines', icon: 'routines', color: '#b3b9cf', weight: 500, bg: 'transparent', bd: 'transparent', isNew: false },
  { label: 'AI Training', icon: 'train', color: '#b3b9cf', weight: 500, bg: 'transparent', bd: 'transparent', isNew: true },
  { label: 'Analytics', icon: 'analytics', color: '#b3b9cf', weight: 500, bg: 'transparent', bd: 'transparent', isNew: false },
  { label: 'Notifications', icon: 'notif', color: '#b3b9cf', weight: 500, bg: 'transparent', bd: 'transparent', isNew: false },
]

const pills = [
  { icon: 'pwr', glow: '#34d399', iconBg: 'rgba(52,211,153,0.14)', big: '12', unit: 'Devices On', sub: '' },
  { icon: 'auto', glow: '#8b6cff', iconBg: 'rgba(139,108,255,0.14)', big: '6', unit: 'Automations', sub: 'Active' },
  { icon: 'sec', glow: '#35d0ff', iconBg: 'rgba(53,208,255,0.14)', big: '', unit: 'Security', sub: 'Armed' },
  { icon: 'house', glow: '#f5b74a', iconBg: 'rgba(245,183,74,0.14)', big: '', unit: 'All Rooms', sub: 'Normal' },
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

// Reusable glass-panel base.
const glass: CSSProperties = {
  background: 'transparent',
  backdropFilter: 'blur(7px)',
  WebkitBackdropFilter: 'blur(7px)',
  border: '1px solid rgba(255,255,255,0.06)',
}

export default function LumiHome() {
  const { listening, error: micError, toggle: toggleMic, analyserRef, bufRef } = useMicLevel()

  return (
    <div
      className="lumi-root"
      style={{
        width: '100vw',
        height: '100vh',
        background: '#020204',
        fontFamily: "'Manrope', system-ui, sans-serif",
        color: '#eef0f7',
        padding: '18px',
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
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
            audioReactivity={0.45}
            analyserRef={analyserRef}
            bufRef={bufRef}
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

      {/* ================= HEADER ================= */}
      <div
        className="lumi-header"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '16px',
          height: '74px',
          flex: '0 0 auto',
          position: 'relative',
          zIndex: 1,
        }}
      >
        {/* Logo card */}
        <div
          className="lumi-logo lumi-border lumi-b-logo"
          style={{
            position: 'relative',
            width: '288px',
            height: '64px',
            display: 'flex',
            alignItems: 'center',
            gap: '16px',
            padding: '0 22px',
            borderRadius: '20px',
            ...glass,
          }}
        >
          <div
            style={{
              width: '35px',
              height: '34px',
              borderRadius: '13px',
              background: 'linear-gradient(150deg,#8b6cff,#5b3ff0)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 6px 22px rgba(123,92,255,.5)',
            }}
          >
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
              <rect x="4" y="6" width="16" height="12" rx="4" stroke="#fff" strokeWidth="1.7" />
              <circle cx="9" cy="12" r="1.5" fill="#fff" />
              <circle cx="15" cy="12" r="1.5" fill="#fff" />
              <path d="M12 6V3M9 3h6" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
          </div>
          <div style={{ fontSize: '20px', fontWeight: 800, letterSpacing: '-.3px' }}>
            Home<span style={{ color: 'rgb(139, 108, 255)' }}>OS</span>
          </div>
        </div>

        {/* Nav */}
        <div
          className="lumi-nav"
          style={{
            margin: '0 auto',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '8px',
            borderRadius: '20px',
            ...glass,
          }}
        >
          {nav.map((n) => (
            <div
              key={n.label}
              className="lumi-hover-soft"
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '5px',
                width: '82px',
                height: '46px',
                borderRadius: '14px',
                cursor: 'pointer',
                background: n.bg,
              }}
            >
              <div style={{ color: n.color, display: 'flex' }}>
                <Svg html={ICONS[n.icon]} />
              </div>
              <span style={{ fontSize: '12.5px', fontWeight: 600, color: n.color }}>{n.label}</span>
            </div>
          ))}
        </div>

        {/* Bell + weather */}
        <div className="lumi-topright" style={{ display: 'flex', alignItems: 'center', gap: '14px', height: '100%' }}>
          <div
            style={{
              position: 'relative',
              width: '48px',
              height: '70px',
              borderRadius: '18px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              ...glass,
            }}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
              <path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9" stroke="#c9cee0" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M13.7 21a2 2 0 01-3.4 0" stroke="#c9cee0" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
            <div
              style={{
                position: 'absolute',
                top: '16px',
                right: '14px',
                width: '14px',
                height: '16px',
                borderRadius: '50%',
                background: 'linear-gradient(#ff5d73,#e0364f)',
                border: '2px solid #0a0b12',
                fontSize: '10px',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              3
            </div>
          </div>
          <div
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
              <div style={{ fontSize: '22px', fontWeight: 800, lineHeight: 1 }}>23°C</div>
              <div style={{ fontSize: '13px', color: '#8a90a6', marginTop: '3px' }}>Mumbai</div>
            </div>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <path d="M6 9l6 6 6-6" stroke="#8a90a6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
        </div>
      </div>

      {/* ================= BODY GRID ================= */}
      <div
        className="lumi-grid"
        style={{
          flex: 1,
          display: 'grid',
          gridTemplateColumns: '230px 1fr 340px',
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
              <div style={{ fontSize: '12px', fontWeight: 700 }}>Hey, Arjun 👋</div>
              <div style={{ fontSize: '10px', color: '#8b6cff', fontWeight: 600 }}>Premium Plan</div>
            </div>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
              <path d="M9 6l6 6-6 6" stroke="#8a90a6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
        </div>

        {/* ---------- CENTER ---------- */}
        <div className="lumi-center" style={{ display: 'flex', flexDirection: 'column', gap: '14px', minWidth: 0 }}>
          {/* greeting */}
          <div>
            <div style={{ fontSize: '29px', fontWeight: 800, letterSpacing: '-.5px' }}>
              Good Evening, <span style={{ color: '#8b6cff' }}>AMIT</span>
            </div>
            <div style={{ fontSize: '13px', color: '#9aa0b6', marginTop: '4px' }}>Your home is running perfectly!</div>
          </div>

          {/* stat pills */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: '12px' }}>
            {pills.map((p, i) => (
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
              {/* Energy Overview */}
              <div
                className="lumi-energy"
                style={{
                  position: 'absolute',
                  top: '6px',
                  left: '2px',
                  width: '248px',
                  padding: '18px',
                  borderRadius: '20px',
                  border: '1px solid rgba(255,255,255,0.08)',
                  ...glass,
                  height: '442px',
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

              {/* Favorite Devices */}
              <div
                className="lumi-favs"
                style={{
                  position: 'absolute',
                  left: '4px',
                  top: '453px',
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
          <div
            className="lumi-border lumi-b-ask"
            style={{
              position: 'relative',
              height: '62px',
              flex: '0 0 auto',
              display: 'flex',
              alignItems: 'center',
              gap: '14px',
              padding: '0 10px 0 20px',
              borderRadius: '20px',
              background: 'transparent',
              backdropFilter: 'blur(7px)',
              WebkitBackdropFilter: 'blur(7px)',
            }}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
              <path d="M12 3l1.6 5.4L19 10l-5.4 1.6L12 17l-1.6-5.4L5 10l5.4-1.6L12 3z" fill="#8b6cff" />
            </svg>
            <input
              placeholder="Ask Lumi anything..."
              style={{
                flex: 1,
                background: 'transparent',
                border: 'none',
                outline: 'none',
                color: '#eef0f7',
                fontSize: '16px',
                fontFamily: 'inherit',
              }}
            />
            <div
              onClick={toggleMic}
              className={listening ? 'lumi-mic-live' : undefined}
              title={listening ? 'Listening — stop voice reactive' : 'Enable voice reactive'}
              style={{
                width: '42px',
                height: '42px',
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: listening
                  ? 'linear-gradient(150deg,#ff5d73,#e0364f)'
                  : 'linear-gradient(150deg,#8b6cff,#5b3ff0)',
                cursor: 'pointer',
                boxShadow: listening ? '0 6px 20px rgba(224,54,79,.55)' : '0 6px 20px rgba(123,92,255,.5)',
              }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                <rect x="9" y="3" width="6" height="11" rx="3" stroke="#fff" strokeWidth="1.7" />
                <path d="M6 11a6 6 0 0012 0M12 17v3" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" />
              </svg>
            </div>
          </div>
        </div>

        {/* ---------- RIGHT ---------- */}
        <div className="lumi-right" style={{ display: 'flex', flexDirection: 'column', gap: '14px', minHeight: 0 }}>
          {/* Max AI */}
          <div
            className="lumi-border lumi-b-max"
            style={{
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '16px 20px',
              borderRadius: '20px',
              background: 'transparent',
              backdropFilter: 'blur(7px)',
              WebkitBackdropFilter: 'blur(7px)',
            }}
          >
            <div>
              <div style={{ fontSize: '18px', fontWeight: 800 }}>Max AI</div>
              {micError ? (
                <div style={{ fontSize: '11.5px', color: '#ff8ea3', fontWeight: 600, marginTop: '4px', maxWidth: '210px', lineHeight: 1.35 }}>
                  {micError}
                </div>
              ) : (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '13px',
                    color: listening ? '#ff5d73' : '#34d399',
                    fontWeight: 600,
                    marginTop: '2px',
                  }}
                >
                  <span
                    style={{
                      width: '7px',
                      height: '7px',
                      borderRadius: '50%',
                      background: listening ? '#ff5d73' : '#34d399',
                      boxShadow: listening ? '0 0 8px #ff5d73' : '0 0 8px #34d399',
                      animation: listening ? 'lumiGlow 1s ease-in-out infinite' : undefined,
                    }}
                  />
                  {listening ? 'Listening — speak or play music' : 'Online'}
                </div>
              )}
            </div>
            <div
              style={{
                width: '52px',
                height: '52px',
                borderRadius: '50%',
                background: 'radial-gradient(circle at 40% 35%, #a892ff, #5b3ff0 60%, #1a1150)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" style={{ width: '60px', height: '52px' }}>
                <ellipse cx="9" cy="11" rx="1.5" ry="2.4" fill="#eafaff" />
                <ellipse cx="15" cy="11" rx="1.5" ry="2.4" fill="#eafaff" />
              </svg>
            </div>
          </div>

          {/* Voice Shortcuts */}
          <div style={{ padding: '18px', borderRadius: '20px', ...glass, border: '1px solid rgba(255,255,255,0.07)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '9px', fontSize: '16px', fontWeight: 700, marginBottom: '14px' }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                <path d="M5 10v4M9 6v12M13 3v18M17 8v8M21 11v2" stroke="#35d0ff" strokeWidth="2" strokeLinecap="round" />
              </svg>
              Voice Shortcuts
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '11px' }}>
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

          {/* AI Suggestion */}
          <div
            className="lumi-border lumi-b-suggest"
            style={{
              position: 'relative',
              flex: 1,
              minHeight: 0,
              padding: '18px',
              borderRadius: '20px',
              background: 'transparent',
              backdropFilter: 'blur(7px)',
              WebkitBackdropFilter: 'blur(7px)',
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
              }}
            >
              <div style={{ position: 'absolute', top: '12px', right: '12px', color: '#6d7284', cursor: 'pointer' }}>✕</div>
              <div style={{ display: 'flex', gap: '12px' }}>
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
                  marginTop: '14px',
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

          {/* Security Live Feed */}
          <div style={{ padding: '18px', borderRadius: '20px', ...glass, border: '1px solid rgba(255,255,255,0.07)' }}>
            <div style={{ fontSize: '16px', fontWeight: 700, marginBottom: '12px' }}>Security Live Feed</div>
            <div style={{ position: 'relative', height: '118px', borderRadius: '16px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.08)' }}>
              <div className="lumi-img-empty">Camera feed</div>
              <div style={{ position: 'absolute', top: '10px', left: '12px', fontSize: '13px', fontWeight: 700, textShadow: '0 1px 4px #000' }}>Main Door</div>
              <div style={{ position: 'absolute', top: '30px', left: '12px', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 600, color: '#34d399' }}>
                <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: '#34d399', animation: 'lumiGlow 1.5s ease-in-out infinite' }} />
                Live
              </div>
              <div style={{ position: 'absolute', top: '8px', right: '10px', color: '#fff' }}>›</div>
              <div style={{ position: 'absolute', left: '10px', bottom: '10px', width: '30px', height: '30px', borderRadius: '50%', background: 'rgba(0,0,0,.4)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>‹</div>
              <div style={{ position: 'absolute', right: '10px', bottom: '10px', width: '30px', height: '30px', borderRadius: '50%', background: 'rgba(0,0,0,.4)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                  <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', gap: '6px', marginTop: '12px' }}>
              <span style={{ width: '18px', height: '5px', borderRadius: '3px', background: '#8b6cff' }} />
              <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: 'rgba(255,255,255,.2)' }} />
              <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: 'rgba(255,255,255,.2)' }} />
              <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: 'rgba(255,255,255,.2)' }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
