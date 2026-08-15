import { useEffect, useRef, type RefObject } from 'react'
import * as THREE from 'three'
import { vertexShader, fragmentShader } from './sphereShaders'

/**
 * Standalone animated particle sphere (the same shader used by JarvisCrypto).
 * Fills its parent container. Optionally reacts to loudness when an
 * `analyserRef` is supplied — the sphere booms and pulses with the level. The
 * source is the caller's business: `useMicLevel` for what the room is saying,
 * `useConversation`'s voice analyser for what the assistant is saying.
 */
type ParticleSphereProps = {
  particleCount?: number
  rotationSpeed?: number
  glowIntensity?: number
  /** Live analyser to read loudness from each frame. */
  analyserRef?: RefObject<AnalyserNode | null>
  /** Scratch buffer sized to analyser.fftSize. */
  bufRef?: RefObject<Uint8Array<ArrayBuffer> | null>
  /** How strongly voice drives the sphere: 0 = ignore audio, 1 = full boom. */
  audioReactivity?: number
}

export default function ParticleSphere({
  particleCount = 12000,
  rotationSpeed = 0.4,
  glowIntensity = 1.6,
  analyserRef,
  bufRef,
  audioReactivity = 1,
}: ParticleSphereProps) {
  const wrapRef = useRef<HTMLDivElement>(null)

  // Read through a ref rather than closed over, so the caller can turn the
  // response up when the assistant starts speaking without this effect
  // re-running — rebuilding the scene mid-sentence is a visible hitch.
  const reactivityRef = useRef(audioReactivity)
  useEffect(() => {
    reactivityRef.current = audioReactivity
  }, [audioReactivity])

  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return

    const W = wrap.clientWidth || 640
    const H = wrap.clientHeight || 640

    const scene = new THREE.Scene()
    // Wider FOV keeps the sphere well inside the frame so voice-driven
    // expansion never reaches (and clips against) the canvas edge.
    const camera = new THREE.PerspectiveCamera(55, W / H, 0.1, 100)
    camera.position.z = 3.2

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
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
    let audioLevel = 0
    const animate = () => {
      uniforms.uTime.value = clock.getElapsedTime()

      // --- audio loudness (optional) ---
      let target = 0
      const analyser = analyserRef?.current
      const buf = bufRef?.current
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
      // fast attack, slower release for a punchy "boom"
      audioLevel = target > audioLevel ? audioLevel + (target - audioLevel) * 0.6 : audioLevel + (target - audioLevel) * 0.12
      // Scale the response so callers can tune how reactive the sphere is.
      const level = audioLevel * reactivityRef.current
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
    }
    // `analyserRef`/`bufRef` are deliberately absent: the loop reads `.current`
    // every frame, and listing them would rebuild the whole scene whenever the
    // caller swapped audio source — which is exactly what happens when the
    // assistant starts talking.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [particleCount, rotationSpeed, glowIntensity])

  return <div ref={wrapRef} style={{ position: 'absolute', inset: 0 }} />
}
