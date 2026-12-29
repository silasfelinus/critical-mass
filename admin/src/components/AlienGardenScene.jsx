import React, { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'

const colors = [0x62ffb7, 0x9edbff, 0xdf91ff, 0xffc16c, 0xf69bc8]

export default function AlienGardenScene({ plots, picked, onPick }) {
  const mount = useRef(null)
  const pick = useRef(onPick)
  const highlight = useRef(null)
  const latestPicked = useRef(picked)
  const [unavailable, setUnavailable] = useState(false)
  useEffect(() => { pick.current = onPick }, [onPick])
  useEffect(() => { latestPicked.current = picked; highlight.current?.(picked) }, [picked])
  // Keep unchanged polling snapshots from rebuilding WebGL resources.
  const shape = JSON.stringify(plots.map(({ key, size, progress, palette, harvested, pnl, hasTarget, health, tier, position, purchaseCount, coveringOrder }) =>
    ({ key, size, progress: progress == null ? progress : Math.round(progress * 100) / 100, palette, harvested, pnl, hasTarget, health: health == null ? null : Math.sign(health), tier, position, purchaseCount, coveringOrder })))

  useEffect(() => {
    // Keep numbers and selection usable in the HTML view without WebGL.
    const host = mount.current
    if (!host || unavailable) return
    const scene = new THREE.Scene()
    const camera = new THREE.OrthographicCamera(-8, 8, 5, -5, .1, 80)
    let renderer
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true })
    } catch {
      setUnavailable(true)
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
    renderer.setClearColor(0x100a27, 0)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    host.appendChild(renderer.domElement)
    scene.add(new THREE.HemisphereLight(0xe4dbff, 0x48244c, 2.15))
    const light = new THREE.DirectionalLight(0xaefaff, 2.7)
    light.position.set(-6, 9, 4)
    scene.add(light)
    const warm = new THREE.DirectionalLight(0xff91d1, 1.6)
    warm.position.set(7, 3, -6)
    scene.add(warm)

    const sphere = new THREE.SphereGeometry(1, 12, 8)
    const crystal = new THREE.IcosahedronGeometry(1, 0)
    const round = new THREE.CylinderGeometry(1, .92, 1, 10)
    const ring = new THREE.TorusGeometry(1, .035, 5, 36)
    const material = (color, emissive = 0, intensity = 0) =>
      new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: intensity, roughness: .51, metalness: .22 })
    const soil = material(0x31254a)
    const rim = material(0x6b527f, 0x7433af, .34)
    const activeRim = material(0xfdd694, 0xffb661, .65)
    const stem = material(0x2d9f76, 0x245e51, .25)
    const goal = material(0xe6ad60, 0xfc9744, .46)
    const glass = colors.map(c => material(c, c, .22))
    const wilt = material(0xe57c51, 0xaf3f49, .24)
    const unknown = material(0xa1b1bf, 0x473454, .26)
    const floor = material(0x1d153e)
    const mesh = (parent, geo, mat, x, y, z, sx, sy, sz) => {
      const m = new THREE.Mesh(geo, mat)
      m.position.set(x, y, z); m.scale.set(sx, sy, sz); parent.add(m)
      return m
    }
    const columns = 4
    const spacing = 2.32
    const shapes = JSON.parse(shape)
    const rows = Math.max(1, Math.ceil(shapes.length / columns))
    const depth = Math.max(3.3, rows * spacing / 2 + .75)
    const hit = []
    mesh(scene, round, floor, 0, -.39, 0, 6.4, .23, depth)
    mesh(scene, round, rim, 0, -.51, 0, 6.34, .10, depth)
    // Luminous boundary crystals are decorative and don't encode account data.
    for (let i = 0; i < 22; i++) {
      const theta = i / 22 * Math.PI * 2
      const x = Math.cos(theta) * (5.45 + .2 * Math.sin(i * 3))
      const z = Math.sin(theta) * (depth - .25)
      const gem = mesh(scene, crystal, glass[i % glass.length], x, .1, z, .11, .19 + (i % 4) * .11, .11)
      gem.rotation.z = Math.sin(i * 9) * .38
    }
    const edges = new Map()
    shapes.forEach((plot, i) => {
      const bed = new THREE.Group()
      bed.position.set((i % columns - (Math.min(columns, shapes.length - Math.floor(i / columns) * columns) - 1) / 2) * spacing,
        0, (Math.floor(i / columns) - (rows - 1) / 2) * spacing)
      scene.add(bed)
      const radius = plot.harvested ? .82 : plot.size == null ? .65 : .44 + .51 * Math.sqrt(plot.size)
      const base = mesh(bed, round, soil, 0, -.08, 0, radius, .34, radius)
      const edge = mesh(bed, ring, plot.key === latestPicked.current ? activeRim : rim, 0, .10, 0, radius * .96, radius * .96, radius * .96)
      edge.rotation.x = Math.PI / 2
      edges.set(plot.key, edge)
      base.userData.plot = plot.key
      hit.push(base)
      const height = plot.harvested ? .46 + 1.32 * plot.size : .25 + 1.55 * (plot.progress ?? .08)
      const loss = plot.harvested ? plot.pnl < 0 : plot.health < 0
      const healthUnknown = plot.harvested ? plot.pnl == null : plot.health == null
      const tone = healthUnknown ? unknown : loss ? wilt : glass[plot.palette]
      const breadth = plot.harvested ? .63 + plot.size * .4 : .56 + (plot.size ?? .2) * .53
      mesh(bed, round, stem, 0, .11 + height * .46, 0, .055, height, .055)
      const branches = plot.harvested ? 5 : 3 + (plot.tier ?? 1)
      for (let j = 0; j < branches; j++) {
        const theta = j * 2.399 + i
        const leaf = new THREE.Group()
        leaf.position.set(0, .12 + height * (.18 + .62 * j / Math.max(1, branches - 1)), 0)
        leaf.rotation.y = theta
        bed.add(leaf)
        const blade = mesh(leaf, sphere, j % 2 === 0 ? tone : stem, .22 * breadth, 0, 0, .29 * breadth, .049, .105 * breadth)
        blade.rotation.z = (loss ? -.53 : .42)
      }
      const blossom = new THREE.Group()
      blossom.position.y = .14 + height
      if (loss) blossom.rotation.z = .65
      bed.add(blossom)
      blossom.scale.setScalar(breadth * (plot.harvested || plot.progress >= .25 ? 1 : .62))
      for (let j = 0; j < 7; j++) {
        const angle = j * Math.PI * 2 / 7
        const petal = mesh(blossom, sphere, tone, Math.cos(angle) * .23, .02, Math.sin(angle) * .23, .26, .063, .095)
        petal.rotation.y = -angle
        petal.rotation.z = .21
      }
      mesh(blossom, crystal, loss ? wilt : activeRim, 0, .12, 0, .12, .19, .12)
      // Root gems depict historical constituent purchases, never separate orders.
      if (plot.position) {
        const count = Math.min(plot.purchaseCount, 24)
        for (let j = 0; j < count; j++) {
          const angle = j * Math.PI * 2 / count
          mesh(bed, crystal, glass[plot.palette], radius * .72 * Math.cos(angle), .13, radius * .72 * Math.sin(angle), .065, .075, .065)
        }
      }
      if (!plot.harvested && plot.hasTarget) {
        mesh(bed, round, goal, -radius * .78, .96, -radius * .48, .024, 1.75, .024)
        mesh(bed, crystal, plot.coveringOrder ? goal : unknown, -radius * .78, 1.84, -radius * .48, .09, .10, .09)
      }
      bed.traverse(o => {
        if (o.isMesh) { o.userData.plot = plot.key; if (o !== base) hit.push(o) }
      })
    })
    camera.position.set(4.8, 10.5, 13.5)
    camera.lookAt(0, .45, 0)
    const draw = () => {
      const w = host.clientWidth, h = host.clientHeight
      if (!w || !h) return
      const a = w / h
      const halfHeight = Math.max(4.05 + (rows - 1) * .58, 7.15 / a)
      camera.left = -halfHeight * a; camera.right = halfHeight * a
      camera.top = halfHeight; camera.bottom = -halfHeight
      camera.updateProjectionMatrix()
      renderer.setSize(w, h, false)
      renderer.render(scene, camera)
    }
    highlight.current = key => {
      for (const [plot, edge] of edges) edge.material = plot === key ? activeRim : rim
      draw()
    }
    const observer = new ResizeObserver(draw)
    observer.observe(host)
    const ray = new THREE.Raycaster()
    const choose = e => {
      const b = renderer.domElement.getBoundingClientRect()
      ray.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), camera)
      const plot = ray.intersectObjects(hit, false)[0]?.object.userData.plot
      if (plot != null) pick.current(plot)
    }
    const lose = e => { e.preventDefault(); setUnavailable(true) }
    renderer.domElement.addEventListener('click', choose)
    renderer.domElement.addEventListener('webglcontextlost', lose)
    draw()
    return () => {
      observer.disconnect()
      highlight.current = null
      renderer.domElement.removeEventListener('webglcontextlost', lose)
      renderer.domElement.removeEventListener('click', choose)
      renderer.forceContextLoss()
      renderer.domElement.remove()
      for (const geo of [sphere, crystal, round, ring]) geo.dispose()
      for (const mat of [soil, rim, activeRim, stem, goal, ...glass, wilt, unknown, floor]) mat.dispose()
      renderer.dispose()
    }
  }, [shape, unavailable])

  if (unavailable || typeof window.WebGL2RenderingContext === 'undefined') {
    return <div className="garden-fallback" aria-hidden="true">{plots.map(p => <span key={p.key} style={{ '--bloom': '#' + colors[p.palette].toString(16), '--growth': (p.harvested ? p.size : p.progress ?? 0) }}>{p.index + 1}</span>)}</div>
  }
  return <div ref={mount} className="garden-viewport" aria-hidden="true" />
}
