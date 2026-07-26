import { useEffect, useRef, useState, type CSSProperties } from 'react'
import * as THREE from 'three'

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

// GLSL simplex noise (Ashima) shared by the vertex shader.
const noise = `
  vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
  vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
  vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
  vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
  float snoise(vec3 v){
    const vec2 C=vec2(1.0/6.0,1.0/3.0);const vec4 D=vec4(0.0,0.5,1.0,2.0);
    vec3 i=floor(v+dot(v,C.yyy));vec3 x0=v-i+dot(i,C.xxx);
    vec3 g=step(x0.yzx,x0.xyz);vec3 l=1.0-g;vec3 i1=min(g.xyz,l.zxy);vec3 i2=max(g.xyz,l.zxy);
    vec3 x1=x0-i1+C.xxx;vec3 x2=x0-i2+C.yyy;vec3 x3=x0-D.yyy;
    i=mod289(i);
    vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
    float n_=0.142857142857;vec3 ns=n_*D.wyz-D.xzx;
    vec4 j=p-49.0*floor(p*ns.z*ns.z);
    vec4 x_=floor(j*ns.z);vec4 y_=floor(j-7.0*x_);
    vec4 x=x_*ns.x+ns.yyyy;vec4 y=y_*ns.x+ns.yyyy;vec4 h=1.0-abs(x)-abs(y);
    vec4 b0=vec4(x.xy,y.xy);vec4 b1=vec4(x.zw,y.zw);
    vec4 s0=floor(b0)*2.0+1.0;vec4 s1=floor(b1)*2.0+1.0;vec4 sh=-step(h,vec4(0.0));
    vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
    vec3 p0=vec3(a0.xy,h.x);vec3 p1=vec3(a0.zw,h.y);vec3 p2=vec3(a1.xy,h.z);vec3 p3=vec3(a1.zw,h.w);
    vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
    p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
    vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);m=m*m;
    return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
  }`

export default function JarvisCrypto({
  trxTarget = 665196,
  particleCount = 16000,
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

    const W = wrap.clientWidth || 640
    const H = wrap.clientHeight || 640

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(45, W / H, 0.1, 100)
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
      vertexShader: `
        uniform float uTime; uniform float uSize; uniform float uPR; uniform float uAudio;
        attribute float aSeed;
        varying float vMix; varying float vA;
        ${noise}
        void main(){
          vec3 p = position;
          float n = snoise(p*1.5 + vec3(0.0, uTime*0.18, uTime*0.05));
          float n2 = snoise(p*(3.2 + uAudio*2.5) + vec3(uTime*0.22));
          float boom = uAudio*(0.5 + 0.55*n2 + 0.25*sin(aSeed*6.28 + uTime*3.0));
          float disp = n*0.34 + n2*0.11 + boom;
          vec3 dp = p*(1.0 + disp);
          vMix = disp;
          vec4 mv = modelViewMatrix * vec4(dp,1.0);
          float glow = (0.55 + 0.5*(n*0.5+0.5)) * (1.0 + uAudio*1.7);
          gl_PointSize = uSize * uPR * (6.0 / -mv.z) * glow;
          gl_Position = projectionMatrix * mv;
          vA = clamp(0.35 + 0.65*(n*0.5+0.5) + uAudio*0.4, 0.0, 1.0);
        }`,
      fragmentShader: `
        varying float vMix; varying float vA;
        void main(){
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c);
          if(d>0.5) discard;
          float soft = smoothstep(0.5,0.0,d);
          vec3 blue = vec3(0.22,0.42,1.0);
          vec3 purp = vec3(0.58,0.20,0.88);
          vec3 pink = vec3(1.0,0.24,0.55);
          float t = clamp(vMix*1.3+0.5,0.0,1.0);
          vec3 col = mix(blue, purp, smoothstep(0.0,0.5,t));
          col = mix(col, pink, smoothstep(0.5,1.0,t));
          gl_FragColor = vec4(col, soft*vA);
        }`,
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
