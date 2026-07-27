import { useEffect, useRef, useState, type CSSProperties } from 'react'
import * as THREE from 'three'
import { vertexShader, fragmentShader } from './sphereShaders'

/**
 * Ported from the Claude Design component `Jarvis Crypto.dc.html`.
 * A full-screen dark hero: a GPU particle sphere (three.js custom shader) that
 * animates a count-up TRX balance and reacts to microphone loudness.
 */

type JarvisCryptoProps = {
  /** Target TRX balance the counter animates up to. */
  trxTarget?: number
  /** Number of particles on the sphere. */
  particleCount?: number
  /** Base idle rotation speed of the sphere. */
  rotationSpeed?: number
  /** Point size / glow multiplier. */
  glowIntensity?: number
}

export default function JarvisCrypto({
  trxTarget = 665196,
  particleCount = 25000,
  rotationSpeed = 0.4,
  glowIntensity = 2,
}: JarvisCryptoProps) {
  const [trx, setTrx] = useState(0)
  const [listening, setListening] = useState(false)
  const [micErrorMsg, setMicErrorMsg] = useState('')

  const blobRef = useRef<HTMLDivElement>(null)

  // --- Mutable audio state shared with the render loop (kept out of React state). ---
  const analyserRef = useRef<AnalyserNode | null>(null)
  const audioBufRef = useRef<Uint8Array<ArrayBuffer> | null>(null)
  const audioLevelRef = useRef(0)
  const acRef = useRef<AudioContext | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const uniformsRef = useRef<Record<string, { value: number }> | null>(null)

  // --- Count-up animation on mount. ---
  useEffect(() => {
    const dur = 2000
    const start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const t = Math.min((now - start) / dur, 1)
      const e = 1 - Math.pow(1 - t, 3)
      setTrx(trxTarget * e)
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [trxTarget])

  // --- Three.js particle sphere. Rebuilds on structural prop changes. ---
  useEffect(() => {
    const wrap = blobRef.current
    if (!wrap) return

    const W = wrap.clientWidth || 1000
    const H = wrap.clientHeight || 1000

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(55, W / H, 0.1, 100)
    camera.position.z = 3.2

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(W, H)
    wrap.appendChild(renderer.domElement)

    const COUNT = particleCount
    const positions = new Float32Array(COUNT * 3)
    const seeds = new Float32Array(COUNT)
    const gr = Math.PI * (3 - Math.sqrt(5))
    for (let i = 0; i < COUNT; i++) {
      const y = 1 - (i / (COUNT - 1)) * 2
      const r = Math.sqrt(1 - y * y)
      const th = gr * i
      positions[i * 3] = Math.cos(th) * r
      positions[i * 3 + 1] = y
      positions[i * 3 + 2] = Math.sin(th) * r
      seeds[i] = Math.random()
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1))

    const uniforms = {
      uTime: { value: 0 },
      uSize: { value: glowIntensity },
      uPR: { value: renderer.getPixelRatio() },
      uAudio: { value: 0 },
    }
    uniformsRef.current = uniforms

    const mat = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader,
      fragmentShader,
    })

    const pts = new THREE.Points(geo, mat)
    scene.add(pts)

    const clock = new THREE.Clock()
    let raf = 0
    const animate = () => {
      uniforms.uTime.value = clock.getElapsedTime()

      // --- audio loudness ---
      let target = 0
      const analyser = analyserRef.current
      const buf = audioBufRef.current
      if (analyser && buf) {
        analyser.getByteTimeDomainData(buf)
        let sum = 0
        for (let i = 0; i < buf.length; i++) {
          const v = (buf[i] - 128) / 128
          sum += v * v
        }
        const rms = Math.sqrt(sum / buf.length)
        target = Math.min(rms * 4.0, 1.0)
      }
      const prev = audioLevelRef.current
      // fast attack, slower release for a punchy "boom"
      audioLevelRef.current =
        target > prev ? prev + (target - prev) * 0.6 : prev + (target - prev) * 0.12
      const level = audioLevelRef.current
      uniforms.uAudio.value = level

      wrap.style.transform = 'scale(' + (1 + level * 0.16) + ')'
      pts.rotation.y += ((0.0016 + level * 0.012) * rotationSpeed) / 0.35
      pts.rotation.x = Math.sin(clock.getElapsedTime() * 0.1) * 0.12
      renderer.render(scene, camera)
      raf = requestAnimationFrame(animate)
    }
    animate()

    const onResize = () => {
      const w = wrap.clientWidth
      const h = wrap.clientHeight
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    }
    window.addEventListener('resize', onResize)

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onResize)
      renderer.domElement.remove()
      renderer.dispose()
      geo.dispose()
      mat.dispose()
      uniformsRef.current = null
    }
  }, [particleCount, glowIntensity, rotationSpeed])

  // --- Microphone control. ---
  const stopMic = () => {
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
    audioLevelRef.current = 0
    if (uniformsRef.current) uniformsRef.current.uAudio.value = 0
    setListening(false)
  }

  // Stop the mic when the component unmounts.
  useEffect(() => () => stopMic(), [])

  const toggleMic = async () => {
    if (listening) {
      stopMic()
      return
    }
    const inFrame = window.self !== window.top
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMicErrorMsg(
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
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      const ac = new AC()
      acRef.current = ac
      if (ac.state === 'suspended') await ac.resume()
      const src = ac.createMediaStreamSource(stream)
      const analyser = ac.createAnalyser()
      analyser.fftSize = 1024
      analyser.smoothingTimeConstant = 0.6
      src.connect(analyser)
      analyserRef.current = analyser
      audioBufRef.current = new Uint8Array(new ArrayBuffer(analyser.fftSize))
      streamRef.current = stream
      setListening(true)
      setMicErrorMsg('')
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
      setMicErrorMsg(msg)
    }
  }

  // --- Derived view values (mirrors the DC component's renderVals). ---
  const trxDisplay = Math.round(trx).toLocaleString('en-US')
  const micDot = listening ? '#ff4d8f' : '#7a7088'
  const micLabel = listening ? 'Listening — speak up' : 'Enable voice reactive'
  const micHint = micErrorMsg
    ? micErrorMsg
    : listening
      ? 'The sphere booms with your loudness. Tap to stop.'
      : 'Tap and allow the mic, then talk or play music.'

  const micStyle: CSSProperties = {
    pointerEvents: 'auto',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '10px',
    background: listening ? 'rgba(255,77,143,0.14)' : 'rgba(255,255,255,0.04)',
    border: listening ? '1px solid rgba(255,77,143,0.6)' : '1px solid rgba(255,255,255,0.18)',
    color: '#fff',
    fontFamily: "'Manrope', sans-serif",
    fontSize: '14px',
    fontWeight: 600,
    letterSpacing: '0.4px',
    padding: '12px 22px',
    borderRadius: '12px',
    cursor: 'pointer',
    transition: 'background .25s, border-color .25s',
  }

  const onLangOver = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.style.borderColor = 'rgba(255,77,143,0.6)'
    e.currentTarget.style.background = 'rgba(255,77,143,0.08)'
  }
  const onLangOut = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.style.borderColor = 'rgba(255,255,255,0.18)'
    e.currentTarget.style.background = 'rgba(255,255,255,0.04)'
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: '#000',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        fontFamily: "'Manrope', sans-serif",
      }}
    >
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          background:
            'radial-gradient(120% 90% at 50% 42%, #150a20 0%, #0a0510 45%, #000 100%)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background:
              'radial-gradient(60% 55% at 50% 46%, rgba(120,40,140,0.22) 0%, rgba(60,20,90,0.08) 40%, transparent 70%)',
            pointerEvents: 'none',
          }}
        />

        {/* NAV */}
        <nav
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '40px 64px',
            zIndex: 20,
            opacity: 0,
            animation: 'jv-fade 0.9s ease 0.1s forwards',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                fontFamily: "'Orbitron', sans-serif",
                fontWeight: 700,
                fontSize: '30px',
                color: '#ff4d8f',
                lineHeight: 1,
                animation: 'jv-logo-pulse 2.6s ease-in-out infinite',
              }}
            >
              J
            </div>
            <span
              style={{ color: '#fff', fontWeight: 700, fontSize: '20px', letterSpacing: '0.5px' }}
            >
              JARVIS.
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '40px' }}>
            <a href="#" style={{ color: '#cfc6da', fontSize: '15px', fontWeight: 500 }}>
              Dashboard
            </a>
            <a href="#" style={{ color: '#ffffff', fontSize: '15px', fontWeight: 700 }}>
              Jarvis Secret Lab
            </a>
            <a href="#" style={{ color: '#cfc6da', fontSize: '15px', fontWeight: 500 }}>
              About
            </a>
            <button
              onMouseOver={onLangOver}
              onMouseOut={onLangOut}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                background: 'rgba(255,255,255,0.04)',
                border: '1px solid rgba(255,255,255,0.18)',
                borderRadius: '10px',
                padding: '9px 14px',
                color: '#fff',
                fontFamily: "'Manrope', sans-serif",
                fontSize: '14px',
                fontWeight: 500,
                cursor: 'pointer',
                transition: 'border-color 0.2s, background 0.2s',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
                <span
                  style={{
                    width: '15px',
                    height: '15px',
                    border: '1.5px solid #cfc6da',
                    borderRadius: '50%',
                    display: 'inline-block',
                    position: 'relative',
                  }}
                />
                Eng
              </span>
              <span style={{ color: '#9a90a8', fontSize: '11px' }}>&#9660;</span>
            </button>
          </div>
        </nav>

        {/* BLOB */}
        <div
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            width: '640px',
            height: '640px',
            zIndex: 5,
            opacity: 0,
            animation: 'jv-blob-in 1.4s cubic-bezier(0.2,0.8,0.2,1) 0.2s forwards',
          }}
        >
          <div
            style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%,-50%)',
              width: '460px',
              height: '460px',
              borderRadius: '50%',
              background:
                'radial-gradient(circle, rgba(255,60,130,0.35) 0%, rgba(120,40,180,0.22) 38%, transparent 66%)',
              filter: 'blur(24px)',
              animation: 'jv-glow 5s ease-in-out infinite',
            }}
          />
          <div id="jarvis-blob" ref={blobRef} style={{ position: 'absolute', inset: 0 }} />
        </div>

        {/* CENTER TEXT */}
        <div
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            zIndex: 10,
            textAlign: 'center',
            width: '100%',
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              color: '#d6c9e6',
              fontSize: '15px',
              fontWeight: 400,
              letterSpacing: '1px',
              marginBottom: '14px',
              opacity: 0,
              animation: 'jv-rise 0.9s ease 0.5s forwards',
            }}
          >
            Since 2022
          </div>
          <h1
            style={{
              fontFamily: "'Orbitron', sans-serif",
              fontWeight: 500,
              color: '#fff',
              fontSize: '62px',
              lineHeight: 1.08,
              letterSpacing: '2px',
              margin: 0,
              textShadow: '0 0 34px rgba(180,80,220,0.35)',
            }}
          >
            <span style={{ display: 'block', opacity: 0, animation: 'jv-rise 0.9s ease 0.62s forwards' }}>
              JARVIS CRYPTO
            </span>
            <span style={{ display: 'block', opacity: 0, animation: 'jv-rise 0.9s ease 0.76s forwards' }}>
              NEXT GEN
            </span>
          </h1>
          <div
            style={{
              display: 'inline-flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '2px',
              marginTop: '30px',
              padding: '16px 44px',
              background: 'rgba(20,14,28,0.55)',
              backdropFilter: 'blur(6px)',
              border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: '14px',
              boxShadow: '0 0 40px rgba(120,40,160,0.25)',
              pointerEvents: 'auto',
              opacity: 0,
              animation: 'jv-rise 0.9s ease 0.95s forwards',
            }}
          >
            <div
              style={{
                fontFamily: "'Orbitron', sans-serif",
                fontWeight: 600,
                fontSize: '24px',
                color: '#fff',
                letterSpacing: '1px',
              }}
            >
              {trxDisplay} <span style={{ color: '#ff4d8f' }}>TRX</span>
            </div>
            <div
              style={{
                color: '#9a90a8',
                fontSize: '12px',
                fontWeight: 400,
                letterSpacing: '0.5px',
              }}
            >
              Total TRX Balance
            </div>
          </div>
          <div style={{ marginTop: '26px', opacity: 0, animation: 'jv-rise 0.9s ease 1.15s forwards' }}>
            <button onClick={toggleMic} style={micStyle}>
              <span
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  background: micDot,
                  boxShadow: '0 0 10px ' + micDot,
                }}
              />
              {micLabel}
            </button>
            <div
              style={{
                marginTop: '12px',
                color: '#7a7088',
                fontSize: '12px',
                letterSpacing: '0.4px',
                minHeight: '15px',
              }}
            >
              {micHint}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
