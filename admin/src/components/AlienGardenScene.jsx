import React, { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { gardenTheme, gardenZoom } from './gardenArt.mjs'

export default function AlienGardenScene({ plots, picked, onPick, asset }) {
  const theme = gardenTheme(asset)
  const colors = theme.colors
  const mount = useRef(null)
  const cameraPose = useRef(null)
  const cameraAction = useRef(null)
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
    scene.add(new THREE.HemisphereLight(theme.canopy, 0x48244c, 2.15))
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
    const soil = material(theme.soil)
    const rim = material(theme.rim, theme.rim, .30)
    const activeRim = material(0xfdd694, 0xffb661, .65)
    const stem = material(theme.stem, theme.stem, .20)
    const goal = material(0xe6ad60, 0xfc9744, .46)
    const glass = colors.map(c => material(c, c, .22))
    const wilt = material(0xe57c51, 0xaf3f49, .24)
    const unknown = material(0xa1b1bf, 0x473454, .26)
    const floor = material(theme.floor)
    const pathStone = material(0x967b69, theme.rim, .14)
    const water = material(theme.accent, theme.accent, .48)
    const rail = material(theme.rim, theme.rim, .32)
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
    mesh(scene, round, floor, 0, -.39, 0, 6.5, .23, depth + .65)
    mesh(scene, round, rim, 0, -.51, 0, 6.44, .10, depth + .65)
    // All architecture and water are decorative; no financial data is encoded here.
    for (let row = 0; row < rows + 1; row++) {
      const z = (row - rows / 2) * spacing
      for (let col = 0; col < 12; col++) {
        mesh(scene, round, pathStone, (col - 5.5) * .76, -.23, z, .35, .055, .25)
      }
    }
    for (const sign of [-1, 1]) {
      const x = sign * 5.18
      mesh(scene, round, rim, x, -.02, 0, .72, .38, .72)
      mesh(scene, round, water, x, .19, 0, .60, .045, .60)
      mesh(scene, round, rail, x, .41, 0, .16, .50, .16)
      mesh(scene, sphere, water, x, .78, 0, .17, .32, .17)
      for (let j = 0; j < 6; j++) {
        const angle = j * Math.PI / 3
        const droplets = mesh(scene, sphere, water, x + .34 * Math.cos(angle), .47, .34 * Math.sin(angle), .042, .18, .042)
        droplets.rotation.z = .45 * Math.cos(angle)
      }
      for (const z of [-depth * .50, depth * .50]) {
        mesh(scene, round, rail, x, .38, z, .13, 1.4, .13)
        mesh(scene, crystal, activeRim, x, 1.18, z, .21, .33, .21)
        const collar = mesh(scene, ring, rail, x, .94, z, .25, .25, .25)
        collar.rotation.x = Math.PI / 2
      }
    }
    // Delicate metal trellises frame the back rather than cover investable plots.
    for (const x of [-3.7, 0, 3.7]) {
      mesh(scene, ring, rail, x, 1.25, -depth * .82, 1.16, 1.23, 1.0)
      for (const sign of [-1, 1]) mesh(scene, round, rail, x + sign * 1.13, .43, -depth * .82, .07, 1.24, .07)
      mesh(scene, crystal, glass[2], x, 2.55, -depth * .82, .13, .24, .13)
    }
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
      for (let j = 0; j < theme.petals; j++) {
        const angle = j * Math.PI * 2 / theme.petals
        const petal = mesh(blossom, theme.crystal ? crystal : sphere, tone, Math.cos(angle) * .23, .02, Math.sin(angle) * .23, .26, theme.crystal ? .115 : .083, .095)
        petal.rotation.y = -angle
        petal.rotation.z = .21
      }
      mesh(blossom, crystal, loss ? wilt : activeRim, 0, .12, 0, .12, .19, .12)
      if (plot.harvested || plot.progress >= .75) {
        for (let j = 0; j < 5; j++) {
          const a = j * Math.PI * 2 / 5
          mesh(blossom, theme.crystal ? crystal : sphere, loss ? wilt : tone, .33 * Math.cos(a), .13, .33 * Math.sin(a), .07, .13, .07)
        }
      }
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
    // Cache world-space corners of the actual decorative and plot meshes.
    // Fit their projected bounds, not an arbitrary world-size viewport.
    scene.updateMatrixWorld(true)
    const corners = []
    scene.traverse(object => {
      if (!object.isMesh) return
      const geometry = object.geometry
      // The broad cylindrical platform has no geometry at its box corners.
      // Use its real vertices so the visible garden gets the available space.
      if (object.scale.x > 2 || object.scale.z > 2) {
        const positions = geometry.attributes.position
        for (let i = 0; i < positions.count; i++) {
          corners.push(new THREE.Vector3().fromBufferAttribute(positions, i).applyMatrix4(object.matrixWorld))
        }
        return
      }
      if (!geometry.boundingBox) geometry.computeBoundingBox()
      const { min, max } = geometry.boundingBox
      for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
        corners.push(new THREE.Vector3(x, y, z).applyMatrix4(object.matrixWorld))
      }
    })
    const projected = new THREE.Vector3()
    const fit = () => {
      const w = host.clientWidth, h = host.clientHeight
      if (!w || !h) return
      camera.updateMatrixWorld(true)
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
      for (const corner of corners) {
        projected.copy(corner).applyMatrix4(camera.matrixWorldInverse)
        minX = Math.min(minX, projected.x); maxX = Math.max(maxX, projected.x)
        minY = Math.min(minY, projected.y); maxY = Math.max(maxY, projected.y)
      }
      const a = w / h
      const halfHeight = Math.max((maxY - minY) / 2, (maxX - minX) / (2 * a)) * 1.08
      const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2
      camera.left = cx - halfHeight * a; camera.right = cx + halfHeight * a
      camera.top = cy + halfHeight; camera.bottom = cy - halfHeight
      camera.updateProjectionMatrix()
    }
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enablePan = false
    controls.enableDamping = false
    controls.minPolarAngle = .18
    controls.maxPolarAngle = Math.PI / 2.25
    controls.minZoom = .75
    controls.maxZoom = 2.5
    const resetCamera = () => {
      camera.position.set(4.8, 10.5, 13.5)
      camera.zoom = 1
      controls.target.set(0, .45, 0)
      camera.updateProjectionMatrix()
      controls.update()
    }
    if (cameraPose.current) {
      camera.position.fromArray(cameraPose.current.position)
      camera.zoom = gardenZoom(cameraPose.current.zoom)
      controls.target.fromArray(cameraPose.current.target)
      controls.update()
    } else resetCamera()
    const render = () => renderer.render(scene, camera)
    const remember = () => {
      cameraPose.current = { position: camera.position.toArray(), target: controls.target.toArray(), zoom: camera.zoom }
      fit()
      render()
    }
    controls.addEventListener('change', remember)
    cameraAction.current = action => {
      if (action === 'reset') resetCamera()
      else if (action === 'in' || action === 'out') {
        camera.zoom = gardenZoom(camera.zoom * (action === 'in' ? 1.2 : 1 / 1.2))
        camera.updateProjectionMatrix()
      } else {
        const offset = camera.position.clone().sub(controls.target)
        offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), action === 'left' ? -.35 : .35)
        camera.position.copy(controls.target).add(offset)
      }
      controls.update()
      remember()
    }
    const draw = () => {
      const w = host.clientWidth, h = host.clientHeight
      if (!w || !h) return
      fit()
      renderer.setSize(w, h, false)
      render()
    }
    highlight.current = key => {
      for (const [plot, edge] of edges) edge.material = plot === key ? activeRim : rim
      render()
    }
    const observer = new ResizeObserver(draw)
    observer.observe(host)
    const ray = new THREE.Raycaster()
    let pointerStart = null
    const startPointer = e => { pointerStart = [e.clientX, e.clientY] }
    const choose = e => {
      if (pointerStart && Math.hypot(e.clientX - pointerStart[0], e.clientY - pointerStart[1]) > 6) return
      const b = renderer.domElement.getBoundingClientRect()
      ray.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), camera)
      const plot = ray.intersectObjects(hit, false)[0]?.object.userData.plot
      if (plot != null) pick.current(plot)
    }
    const lose = e => { e.preventDefault(); setUnavailable(true) }
    renderer.domElement.addEventListener('pointerdown', startPointer)
    renderer.domElement.addEventListener('click', choose)
    renderer.domElement.addEventListener('webglcontextlost', lose)
    draw()
    return () => {
      observer.disconnect()
      highlight.current = null
      cameraAction.current = null
      controls.removeEventListener('change', remember)
      controls.dispose()
      renderer.domElement.removeEventListener('pointerdown', startPointer)
      renderer.domElement.removeEventListener('webglcontextlost', lose)
      renderer.domElement.removeEventListener('click', choose)
      renderer.forceContextLoss()
      renderer.domElement.remove()
      for (const geo of [sphere, crystal, round, ring]) geo.dispose()
      for (const mat of [soil, rim, activeRim, stem, goal, ...glass, wilt, unknown, floor, pathStone, water, rail]) mat.dispose()
      renderer.dispose()
    }
  }, [shape, unavailable, theme, colors])

  if (unavailable || typeof window.WebGL2RenderingContext === 'undefined') {
    return <div className="garden-fallback" aria-hidden="true">{plots.map(p => <span key={p.key} style={{ '--bloom': '#' + colors[p.palette].toString(16), '--growth': (p.harvested ? p.size : p.progress ?? 0) }}>{p.index + 1}</span>)}</div>
  }
  return <div className="garden-scene">
    <div ref={mount} className="garden-viewport" aria-hidden="true" />
    <div className="garden-camera" role="group" aria-label="Garden camera">
      <button type="button" aria-label="Orbit left" onClick={() => cameraAction.current?.('left')}>↶</button>
      <button type="button" aria-label="Orbit right" onClick={() => cameraAction.current?.('right')}>↷</button>
      <button type="button" aria-label="Zoom in" onClick={() => cameraAction.current?.('in')}>+</button>
      <button type="button" aria-label="Zoom out" onClick={() => cameraAction.current?.('out')}>−</button>
      <button type="button" onClick={() => cameraAction.current?.('reset')}>Reset view</button>
    </div>
  </div>
}

