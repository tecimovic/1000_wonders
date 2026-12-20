<script setup>
import { ref, computed, onUnmounted } from 'vue'

const props = defineProps({
  places:        { type: Array,   required: true },
  markerColor:   { type: String,  default: '#60a5fa' },
  gridColor:     { type: String,  default: '#60a5fa' },
  showNames:     { type: Boolean, default: true },
  showCoords:    { type: Boolean, default: true },
  showHeight:    { type: Boolean, default: true },
  selectedCoords: { type: Object, default: null },
  mapId:          { type: String, required: true },
  highlightedTypes: { type: Array, default: () => [] },
  highlightPanelOpen: { type: Boolean, default: true },
})

const emit = defineEmits(['update:showNames', 'update:showCoords', 'update:showHeight', 'update:selectedCoords', 'update:highlightedTypes', 'update:highlightPanelOpen'])

// ── Type highlighting ────────────────────────────────────────────────────────

const HIGHLIGHT_COLOR = '#ff1f1f'

// Every type present on this map, alphabetically, with how many places have it.
const placeTypes = computed(() => {
  const counts = new Map()
  for (const place of props.places) {
    if (typeof place.type !== 'string') continue
    counts.set(place.type, (counts.get(place.type) ?? 0) + 1)
  }
  return [...counts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([type, count]) => ({ type, count }))
})

function isHighlighted(type) {
  return props.highlightedTypes.includes(type)
}

function toggleHighlight(type, on) {
  const rest = props.highlightedTypes.filter(t => t !== type)
  emit('update:highlightedTypes', on ? [...rest, type] : rest)
}

function iconColor(m) {
  return isHighlighted(m.description) ? HIGHLIGHT_COLOR : props.markerColor
}

const MAPSIZE = 1_000_000
const hoveredId = ref(null)
const mapState = ref({ zoom: 1, shiftX: 0, shiftY: 0 })
const isDragging = ref(false)
let dragData = null
let didDrag = false

const layout = computed(() => {
  const entries = props.places
  if (entries.length === 0) {
    return { factorX: 1, factorZ: 1, originX: MAPSIZE / 2, originZ: MAPSIZE / 2, minX: -1, maxX: 1, minZ: -1, maxZ: 1 }
  }

  let maxX = -Infinity, minX = Infinity, maxZ = -Infinity, minZ = Infinity
  for (const place of entries) {
    const x = place.x, z = place.z
    if (x > maxX) maxX = x
    if (x < minX) minX = x
    if (z > maxZ) maxZ = z
    if (z < minZ) minZ = z
  }

  const rangeX = maxX - minX || 1
  const rangeZ = maxZ - minZ || 1

  return {
    factorX: (MAPSIZE * 0.9) / rangeX,
    factorZ: (MAPSIZE * 0.9) / rangeZ,
    originX: (MAPSIZE * -minX) / rangeX,
    originZ: (MAPSIZE * -minZ) / rangeZ,
    minX, maxX, minZ, maxZ
  }
})

const markers = computed(() => {
  const { factorX, factorZ, originX, originZ } = layout.value
  return props.places.map(place => ({
    id: `${place.x},${place.y},${place.z}`,
    name: place.name,
    x: originX + factorX * place.x,
    z: originZ + factorZ * place.z,
    wx: place.x,
    wy: place.y,
    wz: place.z,
    description: typeof place.type === 'string' ? place.type : null,
    features: place.features ?? [],
    who: place.who ?? null // posted from the game by this player
  }))
})

const gridLines = computed(() => {
  const { factorX, factorZ, originX, originZ, minX, maxX, minZ, maxZ } = layout.value
  const step = 100
  const x0 = Math.floor(minX / step) * step
  const x1 = Math.ceil(maxX / step) * step
  const z0 = Math.floor(minZ / step) * step
  const z1 = Math.ceil(maxZ / step) * step

  const svgX0 = originX + factorX * x0
  const svgX1 = originX + factorX * x1
  const svgZ0 = originZ + factorZ * z0
  const svgZ1 = originZ + factorZ * z1

  const verticals = []
  for (let wx = x0; wx <= x1; wx += step) {
    verticals.push({ svgX: originX + factorX * wx, major: wx % 1000 === 0, zero: wx === 0 })
  }
  const horizontals = []
  for (let wz = z0; wz <= z1; wz += step) {
    horizontals.push({ svgZ: originZ + factorZ * wz, major: wz % 1000 === 0, zero: wz === 0 })
  }
  return { verticals, horizontals, svgX0, svgX1, svgZ0, svgZ1 }
})

// Pentagon "house" silhouette (roof peak + straight walls) — the church's nave
// without its tower, scaled down to read as a small standalone house.
const HOUSE_SHAPE = [
  [0, -0.55], [0.65, 0.05], [0.65, 1], [-0.65, 1], [-0.65, 0.05]
]

// A tiny doorway centered under the roof peak.
const HOUSE_DOOR = { x: -0.13, y: 0.65, w: 0.26, h: 0.35 }

function housePoints(cx, cz, r) {
  return HOUSE_SHAPE.map(([dx, dz]) => `${cx + dx * r},${cz + dz * r}`).join(' ')
}

function houseDoorRect(cx, cz, r) {
  return {
    x: cx + HOUSE_DOOR.x * r,
    y: cz + HOUSE_DOOR.y * r,
    width: HOUSE_DOOR.w * r,
    height: HOUSE_DOOR.h * r
  }
}

// "Woodland mansion" silhouette: a hip roof (flat ridge) over walls twice the
// width of a plain house, in [-1, 1]-ish unit space.
const MANSION_SHAPE = [
  [-0.5, -0.75], [0.5, -0.75], [1.3, 0.05], [1.3, 1], [-1.3, 1], [-1.3, 0.05]
]

// A doorway centered under the roof, same proportions as the house's.
const MANSION_DOOR = { x: -0.13, y: 0.65, w: 0.26, h: 0.35 }

// 2 windows flanking the door on the ground floor, 3 windows above on the
// upper floor (outer two aligned with the ground-floor windows, one centered
// over the door).
const MANSION_WINDOWS = [
  { x: -1.0,  y: 0.55, w: 0.32, h: 0.3 },
  { x: 0.68,  y: 0.55, w: 0.32, h: 0.3 },
  { x: -1.0,  y: 0.15, w: 0.3,  h: 0.28 },
  { x: -0.15, y: 0.15, w: 0.3,  h: 0.28 },
  { x: 0.68,  y: 0.15, w: 0.3,  h: 0.28 },
]

function mansionPoints(cx, cz, r) {
  return MANSION_SHAPE.map(([dx, dz]) => `${cx + dx * r},${cz + dz * r}`).join(' ')
}

function mansionDoorRect(cx, cz, r) {
  return {
    x: cx + MANSION_DOOR.x * r,
    y: cz + MANSION_DOOR.y * r,
    width: MANSION_DOOR.w * r,
    height: MANSION_DOOR.h * r
  }
}

function mansionWindowRects(cx, cz, r) {
  return MANSION_WINDOWS.map(w => ({
    x: cx + w.x * r,
    y: cz + w.y * r,
    width: w.w * r,
    height: w.h * r
  }))
}

// "Monument" silhouette: a Washington-Monument-style obelisk — a narrow shaft
// topped by a pyramidion — in [-1, 1]-ish unit space.
const MONUMENT_SHAPE = [
  [0, -1.6], [0.25, -1], [0.25, 1], [-0.25, 1], [-0.25, -1]
]

function monumentPoints(cx, cz, r) {
  return MONUMENT_SHAPE.map(([dx, dz]) => `${cx + dx * r},${cz + dz * r}`).join(' ')
}

// "Ship" silhouette: an old sailing ship — a curved hull with a mast and yard
// sticking up from its center — in [-1, 1]-ish unit space.
const SHIP_HULL = [
  [-1, 0.1], [1, 0.1], [0.7, 0.55], [0.3, 1], [-0.3, 1], [-0.7, 0.55]
]

const SHIP_MAST = { x: -0.06, y: -1, w: 0.12, h: 1.1 }
const SHIP_YARD = { x: -0.4, y: -0.7, w: 0.8, h: 0.1 }

function shipHullPoints(cx, cz, r) {
  return SHIP_HULL.map(([dx, dz]) => `${cx + dx * r},${cz + dz * r}`).join(' ')
}

function shipMastRect(cx, cz, r) {
  return {
    x: cx + SHIP_MAST.x * r,
    y: cz + SHIP_MAST.y * r,
    width: SHIP_MAST.w * r,
    height: SHIP_MAST.h * r
  }
}

function shipYardRect(cx, cz, r) {
  return {
    x: cx + SHIP_YARD.x * r,
    y: cz + SHIP_YARD.y * r,
    width: SHIP_YARD.w * r,
    height: SHIP_YARD.h * r
  }
}

// "Village" silhouette: a low nave with a peaked roof, joined to a taller spired
// tower on the right, in [-1, 1] unit space. Outline traced clockwise from the
// nave's roof peak.
const CHURCH_SHAPE = [
  [-0.45, -0.5],  // nave roof peak
  [0.1, 0.05],    // nave/tower shared wall, top
  [0.1, -0.5],    // tower left wall, up to spire base
  [0.4, -1],      // tower spire peak
  [0.7, -0.5],    // tower right wall, spire base
  [0.7, 1],       // tower right wall, base
  [0.1, 1],       // nave/tower shared wall, base
  [-1, 1],        // nave left wall, base
  [-1, 0.05],     // nave left wall, top
]

// A large doorway cut into the nave, centered under the roof peak.
const CHURCH_DOOR = { x: -0.62, y: 0.35, w: 0.35, h: 0.65 }

function churchPoints(cx, cz, r) {
  return CHURCH_SHAPE.map(([dx, dz]) => `${cx + dx * r},${cz + dz * r}`).join(' ')
}

function churchDoorRect(cx, cz, r) {
  return {
    x: cx + CHURCH_DOOR.x * r,
    y: cz + CHURCH_DOOR.y * r,
    width: CHURCH_DOOR.w * r,
    height: CHURCH_DOOR.h * r
  }
}

// "Portal" icon: a picture-frame square — a solid square with a smaller square
// hole cut out of its center. Drawn at 80% of the usual icon size.
const PORTAL_SCALE = 0.8

function portalFrameRect(cx, cz, r) {
  const s = r * PORTAL_SCALE
  return { x: cx - s, y: cz - s, width: 2 * s, height: 2 * s }
}

function portalHoleRect(cx, cz, r) {
  const hole = r * PORTAL_SCALE * 0.5
  return { x: cx - hole, y: cz - hole, width: 2 * hole, height: 2 * hole }
}

// "Hole" icon: a jagged rocky mound with a dark cave mouth cut into its base,
// in [-1, 1] unit space. Outline traced clockwise from the bottom-left.
const CAVE_SHAPE = [
  [-1, 1], [-0.9, 0.25], [-0.6, -0.25], [-0.3, -0.7],
  [0, -0.9], [0.3, -0.65], [0.6, -0.15], [0.85, 0.35], [1, 1]
]

function cavePoints(cx, cz, r) {
  return CAVE_SHAPE.map(([dx, dz]) => `${cx + dx * r},${cz + dz * r}`).join(' ')
}

// The cave mouth: an arch sitting on the mound's base, centered near the bottom.
function caveMouthEllipse(cx, cz, r) {
  return { cx, cy: cz + 0.55 * r, rx: 0.4 * r, ry: 0.45 * r }
}

// "Ancient city" icon: a front-on silhouette of the Warden — a broad, hulking
// body with long arms hanging to the knees, stubby legs, and a big head with
// the two antler-like tendrils sweeping up and out from its sides. In [-1, 1]
// unit space, traced clockwise from the head's top-left corner.
const WARDEN_SHAPE = [
  [-0.4, -0.85], [0.4, -0.85],                  // head top
  [0.4, -0.7], [0.85, -1.05], [0.4, -0.5],      // right tendril
  [0.4, -0.3], [0.95, -0.3],                    // neck, right shoulder
  [0.95, 0.6], [0.72, 0.6], [0.72, 0.4],        // right arm
  [0.45, 0.4], [0.45, 1], [0.1, 1],             // right leg
  [0.1, 0.45], [-0.1, 0.45],                    // crotch
  [-0.1, 1], [-0.45, 1], [-0.45, 0.4],          // left leg
  [-0.72, 0.4], [-0.72, 0.6], [-0.95, 0.6],     // left arm
  [-0.95, -0.3], [-0.4, -0.3],                  // left shoulder, neck
  [-0.4, -0.5], [-0.85, -1.05], [-0.4, -0.7],   // left tendril
]

// Thin dark slits separating each arm from the torso, so the arms read as limbs.
const WARDEN_ARM_GAPS = [
  { x: -0.74, y: -0.12, w: 0.07, h: 0.52 },
  { x: 0.67,  y: -0.12, w: 0.07, h: 0.52 },
]

function wardenPoints(cx, cz, r) {
  return WARDEN_SHAPE.map(([dx, dz]) => `${cx + dx * r},${cz + dz * r}`).join(' ')
}

function wardenArmGapRects(cx, cz, r) {
  return WARDEN_ARM_GAPS.map(g => ({
    x: cx + g.x * r,
    y: cz + g.y * r,
    width: g.w * r,
    height: g.h * r
  }))
}

// "Tent" icon: a small A-frame camp tent, its two poles crossing and poking
// out above the peak, with a triangular door flap open at the front. In
// [-1, 1] unit space; drawn at 80% of the usual icon size, since it's tiny.
const TENT_SCALE = 0.8
const TENT_SHAPE = [[0, -0.75], [1, 1], [-1, 1]]
const TENT_DOOR = [[0, 0.05], [0.38, 1], [-0.38, 1]]
const TENT_POLES = [[-0.28, -1.15], [0, -0.75], [0.28, -1.15]]

function tentPoints(shape, cx, cz, r) {
  const s = r * TENT_SCALE
  return shape.map(([dx, dz]) => `${cx + dx * s},${cz + dz * s}`).join(' ')
}

// "Geyser" icon: a low rocky mound with a column of water shooting up out of
// its vent and bursting into a three-lobed splash at the top, plus two
// droplets falling off to the sides. In [-1, 1]-ish unit space.
const GEYSER_MOUND = [[-1, 1], [-0.55, 0.5], [0.55, 0.5], [1, 1]]
const GEYSER_PLUME = [
  [-0.12, 0.5], [-0.14, -0.3],                  // column, left side
  [-0.55, -0.6], [-0.35, -0.95], [-0.15, -0.8], // left lobe
  [0, -1.15],                                   // top lobe
  [0.15, -0.8], [0.35, -0.95], [0.55, -0.6],    // right lobe
  [0.14, -0.3], [0.12, 0.5],                    // column, right side
]
const GEYSER_DROPS = [[-0.7, -0.1, 0.12], [0.72, 0.05, 0.1]]
// The dark vent opening at the top of the mound, behind the water column.
const GEYSER_VENT = { dx: 0, dz: 0.6, rx: 0.32, ry: 0.1 }

function geyserPoints(shape, cx, cz, r) {
  return shape.map(([dx, dz]) => `${cx + dx * r},${cz + dz * r}`).join(' ')
}

function geyserDrops(cx, cz, r) {
  return GEYSER_DROPS.map(([dx, dz, dr]) => ({ cx: cx + dx * r, cy: cz + dz * r, r: dr * r }))
}

function geyserVent(cx, cz, r) {
  const v = GEYSER_VENT
  return { cx: cx + v.dx * r, cy: cz + v.dz * r, rx: v.rx * r, ry: v.ry * r }
}

// "Trail ruin" icon: a crumbling stone wall on a base slab — a tall broken
// pillar on the left, the top stepping down jaggedly to the right, an arched
// doorway through it, and a fallen block lying beside it. In [-1, 1] unit
// space, the wall traced clockwise from the base's bottom-left corner.
const RUIN_WALL = [
  [-1, 1], [-1, 0.72], [-0.88, 0.72], [-0.88, -0.82], [-0.72, -1],
  [-0.6, -0.86], [-0.48, -0.95], [-0.42, -0.45], [-0.22, -0.55],
  [-0.08, -0.2], [0.1, -0.3], [0.22, 0.05], [0.42, -0.02],
  [0.52, 0.72], [1, 0.72], [1, 1]
]
const RUIN_BLOCK = [[0.6, 0.72], [0.66, 0.4], [0.94, 0.46], [0.9, 0.72]]

function ruinPoints(shape, cx, cz, r) {
  return shape.map(([dx, dz]) => `${cx + dx * r},${cz + dz * r}`).join(' ')
}

// The arched doorway: straight jambs from the base up to a semicircular top.
function ruinDoorPath(cx, cz, r) {
  const x0 = cx - 0.62 * r, x1 = cx - 0.14 * r
  const bottom = cz + 0.72 * r, spring = cz + 0.12 * r, rad = 0.24 * r
  return `M ${x0} ${bottom} L ${x0} ${spring} A ${rad} ${rad} 0 0 1 ${x1} ${spring} L ${x1} ${bottom} Z`
}

function isSelected(m) {
  const s = props.selectedCoords
  return s !== null && s.mapId === props.mapId && s.wx === m.wx && s.wz === m.wz
}

// Render selected marker second-to-last, hovered marker last, so they paint on top.
const sortedMarkers = computed(() => {
  const h = hoveredId.value
  const copy = [...markers.value]
  const selIdx = copy.findIndex(m => isSelected(m))
  if (selIdx !== -1 && copy[selIdx].id !== h) copy.push(copy.splice(selIdx, 1)[0])
  if (h) {
    const idx = copy.findIndex(m => m.id === h)
    if (idx !== -1) copy.push(copy.splice(idx, 1)[0])
  }
  return copy
})

// Keep dots/text at constant visual pixel size when zoomed in past 1×.
const labelScale = computed(() => {
  const zoom = mapState.value.zoom
  if (zoom >= 1.5) return 4.5 / zoom
  // Below zoom 1.5, interpolate from 3 (at zoom 1.5) down to 1.5 (at zoom 0.2).
  return 1.5 + (zoom - 0.2) * (1.5 / 1.3)
})

// User-adjustable multiplier for location name/coordinate text. Follows zoom
// continuously (no floor/ceiling) times the manual font-size preference.
// Default/reset value is half the original 1x baseline.
const DEFAULT_FONT_SCALE = 0.5
const fontScale = ref(DEFAULT_FONT_SCALE)
const textScale = computed(() => (4.5 / mapState.value.zoom) * fontScale.value)

// Circles shrink twice as fast when zoomed out: half of labelScale at min zoom.
const dotScale = computed(() => {
  const zoom = mapState.value.zoom
  if (zoom >= 1.5) return 4.5 / zoom
  return 0.75 + (zoom - 0.2) * (2.25 / 1.3)
})

// Matches the radius used to draw a marker's icon, so the label can anchor to its corner.
function iconRadius(m) {
  const r = (hoveredId.value === m.id ? 4000 : 2500) * dotScale.value
  if (m.description === 'portal') return r * PORTAL_SCALE
  if (m.description === 'tent') return r * TENT_SCALE
  return r
}

function coordText(m) {
  const height = props.showHeight ? `, Y:${m.wy}` : ''
  return `(X:${m.wx}, Z:${m.wz}${height})`
}

function typeText(m) {
  if (!m.description) return ''
  const by = m.who ? ` · by ${m.who}` : ''
  if (m.features && m.features.length > 0) {
    return `${m.description}: ${m.features.join(', ')}${by}`
  }
  return m.description + by
}

const viewBox = computed(() => {
  const { zoom, shiftX, shiftY } = mapState.value
  const size = MAPSIZE / zoom
  return `${shiftX} ${shiftY} ${size} ${size}`
})

function onWheel(event) {
  event.preventDefault()
  const s = { ...mapState.value }
  const panStep = 15000 / s.zoom
  if (event.shiftKey || event.ctrlKey) {
    if (event.deltaY < 0) {
      if (event.shiftKey) s.shiftX -= panStep
      else s.shiftY -= panStep
    } else {
      if (event.shiftKey) s.shiftX += panStep
      else s.shiftY += panStep
    }
    mapState.value = s
    return
  }

  // Zoom while keeping the map point under the cursor fixed on screen.
  const svgEl = event.currentTarget
  const pt = svgEl.createSVGPoint()
  pt.x = event.clientX
  pt.y = event.clientY
  const svgPt = pt.matrixTransform(svgEl.getScreenCTM().inverse())

  const oldSize = MAPSIZE / s.zoom
  const newZoom = event.deltaY < 0
    ? Math.min(s.zoom * 1.15, 20)
    : Math.max(s.zoom / 1.15, 0.2)
  const newSize = MAPSIZE / newZoom

  const fracX = (svgPt.x - s.shiftX) / oldSize
  const fracZ = (svgPt.y - s.shiftY) / oldSize

  s.zoom = newZoom
  s.shiftX = svgPt.x - fracX * newSize
  s.shiftY = svgPt.y - fracZ * newSize

  mapState.value = s
}

function onMousedown(event) {
  if (event.button !== 0) return
  event.preventDefault()
  didDrag = false
  const s = mapState.value
  const size = MAPSIZE / s.zoom
  const svgEl = event.currentTarget
  isDragging.value = true
  dragData = {
    startX: event.clientX,
    startY: event.clientY,
    startShiftX: s.shiftX,
    startShiftY: s.shiftY,
    scaleX: size / svgEl.clientWidth,
    scaleY: size / svgEl.clientHeight
  }
  document.addEventListener('mousemove', onMousemove)
  document.addEventListener('mouseup', onMouseup)
}

function onMousemove(event) {
  if (!dragData) return
  const dx = event.clientX - dragData.startX
  const dy = event.clientY - dragData.startY
  if (Math.abs(dx) > 3 || Math.abs(dy) > 3) didDrag = true
  const d = dragData
  mapState.value = {
    ...mapState.value,
    shiftX: d.startShiftX - dx * d.scaleX,
    shiftY: d.startShiftY - dy * d.scaleY
  }
}

function selectMarker(m) {
  if (didDrag) return
  const already = isSelected(m)
  emit('update:selectedCoords', already ? null : { mapId: props.mapId, wx: m.wx, wy: m.wy, wz: m.wz, name: m.name, type: m.description })
}

function onMouseup() {
  isDragging.value = false
  dragData = null
  document.removeEventListener('mousemove', onMousemove)
  document.removeEventListener('mouseup', onMouseup)
}

function onMapClick(event) {
  if (didDrag) return
  const svgEl = event.currentTarget
  const pt = svgEl.createSVGPoint()
  pt.x = event.clientX
  pt.y = event.clientY
  const svgPt = pt.matrixTransform(svgEl.getScreenCTM().inverse())
  const svgX = svgPt.x
  const svgZ = svgPt.y
  const { factorX, factorZ, originX, originZ } = layout.value
  const wx = Math.round((svgX - originX) / factorX)
  const wz = Math.round((svgZ - originZ) / factorZ)
  const s = props.selectedCoords
  const isCustomLocation = !markers.value.some(m => m.wx === wx && m.wz === wz)
  if (s && s.mapId === props.mapId && s.wx === wx && s.wz === wz && isCustomLocation) {
    emit('update:selectedCoords', null)
  } else {
    emit('update:selectedCoords', { mapId: props.mapId, wx, wz })
  }
}

const customSelectionSvg = computed(() => {
  const s = props.selectedCoords
  if (!s || s.mapId !== props.mapId) return null
  if (markers.value.some(m => m.wx === s.wx && m.wz === s.wz)) return null
  const { factorX, factorZ, originX, originZ } = layout.value
  return {
    x: originX + factorX * s.wx,
    z: originZ + factorZ * s.wz
  }
})

onUnmounted(() => {
  document.removeEventListener('mousemove', onMousemove)
  document.removeEventListener('mouseup', onMouseup)
})

// ── HUD controls ──────────────────────────────────────────────────────────────

const PAN_FRACTION = 0.15

function pan(direction) {
  const s = { ...mapState.value }
  const step = (MAPSIZE / s.zoom) * PAN_FRACTION
  if (direction === 'up')    s.shiftY -= step
  if (direction === 'down')  s.shiftY += step
  if (direction === 'left')  s.shiftX -= step
  if (direction === 'right') s.shiftX += step
  mapState.value = s
}

function centerMap() {
  const { originX, originZ } = layout.value
  const size = MAPSIZE / mapState.value.zoom
  mapState.value = { ...mapState.value, shiftX: originX - size / 2, shiftY: originZ - size / 2 }
}

function zoomIn()    { mapState.value = { ...mapState.value, zoom: Math.min(mapState.value.zoom * 1.5, 20) } }
function zoomOut()   { mapState.value = { ...mapState.value, zoom: Math.max(mapState.value.zoom / 1.5, 0.2) } }
function zoomReset() { mapState.value = { zoom: 1, shiftX: 0, shiftY: 0 } }

function fontIncrease() { fontScale.value *= 1.2 }
function fontDecrease() { fontScale.value /= 1.2 }
function fontReset()    { fontScale.value = DEFAULT_FONT_SCALE }
</script>

<template>
  <div class="map-wrapper">
    <svg
      :viewBox="viewBox"
      :style="{ cursor: isDragging ? 'grabbing' : 'crosshair' }"
      class="world-map"
      @wheel.prevent="onWheel"
      @mousedown="onMousedown"
      @click="onMapClick"
    >
      <!-- Grid -->
      <line
        v-for="(vl, i) in gridLines.verticals"
        :key="'gv' + i"
        :x1="vl.svgX" :y1="gridLines.svgZ0"
        :x2="vl.svgX" :y2="gridLines.svgZ1"
        :stroke="gridColor"
        :stroke-width="(vl.zero ? 2500 : vl.major ? 1250 : 800) * labelScale"
        :opacity="vl.zero ? 0.65 : vl.major ? 0.45 : 0.18"
      />
      <line
        v-for="(hl, i) in gridLines.horizontals"
        :key="'gh' + i"
        :x1="gridLines.svgX0" :y1="hl.svgZ"
        :x2="gridLines.svgX1" :y2="hl.svgZ"
        :stroke="gridColor"
        :stroke-width="(hl.zero ? 2500 : hl.major ? 1250 : 800) * labelScale"
        :opacity="hl.zero ? 0.65 : hl.major ? 0.45 : 0.18"
      />

      <!-- Axes -->
      <line
        class="axis"
        :x1="0" :y1="layout.originZ"
        :x2="MAPSIZE" :y2="layout.originZ"
      />
      <line
        class="axis"
        :x1="layout.originX" :y1="0"
        :x2="layout.originX" :y2="MAPSIZE"
      />

      <g
        v-for="m in sortedMarkers"
        :key="m.id"
        class="place-marker"
      >
        <!-- glow halo behind the dot -->
        <circle
          v-if="hoveredId === m.id"
          :cx="m.x" :cy="m.z"
          :r="7000 * dotScale"
          :fill="markerColor"
          opacity="0.15"
          pointer-events="none"
        />
        <!-- selection halo -->
        <circle
          v-if="isSelected(m)"
          :cx="m.x" :cy="m.z"
          :r="5500 * dotScale"
          fill="none"
          stroke="#facc15"
          :stroke-width="900 * dotScale"
          opacity="0.9"
          pointer-events="none"
        />
        <template v-if="m.description === 'house'">
          <polygon
            :points="housePoints(m.x, m.z, (hoveredId === m.id ? 4000 : 2500) * dotScale)"
            :fill="iconColor(m)"
            style="cursor: pointer"
            @mouseenter="hoveredId = m.id"
            @mouseleave="hoveredId = null"
            @click.stop="selectMarker(m)"
          />
          <rect
            v-bind="houseDoorRect(m.x, m.z, (hoveredId === m.id ? 4000 : 2500) * dotScale)"
            fill="#0a0a18"
            pointer-events="none"
          />
        </template>
        <template v-else-if="m.description === 'woodland mansion'">
          <polygon
            :points="mansionPoints(m.x, m.z, (hoveredId === m.id ? 4000 : 2500) * dotScale)"
            :fill="iconColor(m)"
            style="cursor: pointer"
            @mouseenter="hoveredId = m.id"
            @mouseleave="hoveredId = null"
            @click.stop="selectMarker(m)"
          />
          <rect
            v-bind="mansionDoorRect(m.x, m.z, (hoveredId === m.id ? 4000 : 2500) * dotScale)"
            fill="#0a0a18"
            pointer-events="none"
          />
          <rect
            v-for="(win, i) in mansionWindowRects(m.x, m.z, (hoveredId === m.id ? 4000 : 2500) * dotScale)"
            :key="'win' + i"
            v-bind="win"
            fill="#0a0a18"
            pointer-events="none"
          />
        </template>
        <polygon
          v-else-if="m.description === 'monument'"
          :points="monumentPoints(m.x, m.z, (hoveredId === m.id ? 4000 : 2500) * dotScale)"
          :fill="iconColor(m)"
          style="cursor: pointer"
          @mouseenter="hoveredId = m.id"
          @mouseleave="hoveredId = null"
          @click.stop="selectMarker(m)"
        />
        <template v-else-if="m.description === 'ship'">
          <polygon
            :points="shipHullPoints(m.x, m.z, (hoveredId === m.id ? 4000 : 2500) * dotScale)"
            :fill="iconColor(m)"
            style="cursor: pointer"
            @mouseenter="hoveredId = m.id"
            @mouseleave="hoveredId = null"
            @click.stop="selectMarker(m)"
          />
          <rect
            v-bind="shipMastRect(m.x, m.z, (hoveredId === m.id ? 4000 : 2500) * dotScale)"
            :fill="iconColor(m)"
            pointer-events="none"
          />
          <rect
            v-bind="shipYardRect(m.x, m.z, (hoveredId === m.id ? 4000 : 2500) * dotScale)"
            :fill="iconColor(m)"
            pointer-events="none"
          />
        </template>
        <template v-else-if="m.description === 'village'">
          <polygon
            :points="churchPoints(m.x, m.z, (hoveredId === m.id ? 4000 : 2500) * dotScale)"
            :fill="iconColor(m)"
            style="cursor: pointer"
            @mouseenter="hoveredId = m.id"
            @mouseleave="hoveredId = null"
            @click.stop="selectMarker(m)"
          />
          <rect
            v-bind="churchDoorRect(m.x, m.z, (hoveredId === m.id ? 4000 : 2500) * dotScale)"
            fill="#0a0a18"
            pointer-events="none"
          />
        </template>
        <template v-else-if="m.description === 'portal'">
          <rect
            v-bind="portalFrameRect(m.x, m.z, (hoveredId === m.id ? 4000 : 2500) * dotScale)"
            :fill="iconColor(m)"
            style="cursor: pointer"
            @mouseenter="hoveredId = m.id"
            @mouseleave="hoveredId = null"
            @click.stop="selectMarker(m)"
          />
          <rect
            v-bind="portalHoleRect(m.x, m.z, (hoveredId === m.id ? 4000 : 2500) * dotScale)"
            fill="#0a0a18"
            pointer-events="none"
          />
        </template>
        <template v-else-if="m.description === 'hole'">
          <polygon
            :points="cavePoints(m.x, m.z, (hoveredId === m.id ? 4000 : 2500) * dotScale)"
            :fill="iconColor(m)"
            style="cursor: pointer"
            @mouseenter="hoveredId = m.id"
            @mouseleave="hoveredId = null"
            @click.stop="selectMarker(m)"
          />
          <ellipse
            v-bind="caveMouthEllipse(m.x, m.z, (hoveredId === m.id ? 4000 : 2500) * dotScale)"
            fill="#0a0a18"
            pointer-events="none"
          />
        </template>
        <template v-else-if="m.description === 'ancient city'">
          <polygon
            :points="wardenPoints(m.x, m.z, (hoveredId === m.id ? 4000 : 2500) * dotScale)"
            :fill="iconColor(m)"
            style="cursor: pointer"
            @mouseenter="hoveredId = m.id"
            @mouseleave="hoveredId = null"
            @click.stop="selectMarker(m)"
          />
          <rect
            v-for="(gap, i) in wardenArmGapRects(m.x, m.z, (hoveredId === m.id ? 4000 : 2500) * dotScale)"
            :key="i"
            v-bind="gap"
            fill="#0a0a18"
            pointer-events="none"
          />
        </template>
        <template v-else-if="m.description === 'tent'">
          <polygon
            :points="tentPoints(TENT_SHAPE, m.x, m.z, (hoveredId === m.id ? 4000 : 2500) * dotScale)"
            :fill="iconColor(m)"
            style="cursor: pointer"
            @mouseenter="hoveredId = m.id"
            @mouseleave="hoveredId = null"
            @click.stop="selectMarker(m)"
          />
          <polyline
            :points="tentPoints(TENT_POLES, m.x, m.z, (hoveredId === m.id ? 4000 : 2500) * dotScale)"
            fill="none"
            :stroke="iconColor(m)"
            :stroke-width="(hoveredId === m.id ? 4000 : 2500) * dotScale * 0.14"
            stroke-linecap="round"
            stroke-linejoin="round"
            pointer-events="none"
          />
          <polygon
            :points="tentPoints(TENT_DOOR, m.x, m.z, (hoveredId === m.id ? 4000 : 2500) * dotScale)"
            fill="#0a0a18"
            pointer-events="none"
          />
        </template>
        <template v-else-if="m.description === 'geyser'">
          <polygon
            :points="geyserPoints(GEYSER_MOUND, m.x, m.z, (hoveredId === m.id ? 4000 : 2500) * dotScale)"
            :fill="iconColor(m)"
            style="cursor: pointer"
            @mouseenter="hoveredId = m.id"
            @mouseleave="hoveredId = null"
            @click.stop="selectMarker(m)"
          />
          <ellipse
            v-bind="geyserVent(m.x, m.z, (hoveredId === m.id ? 4000 : 2500) * dotScale)"
            fill="#0a0a18"
            pointer-events="none"
          />
          <polygon
            :points="geyserPoints(GEYSER_PLUME, m.x, m.z, (hoveredId === m.id ? 4000 : 2500) * dotScale)"
            :fill="iconColor(m)"
            style="cursor: pointer"
            @mouseenter="hoveredId = m.id"
            @mouseleave="hoveredId = null"
            @click.stop="selectMarker(m)"
          />
          <circle
            v-for="(drop, i) in geyserDrops(m.x, m.z, (hoveredId === m.id ? 4000 : 2500) * dotScale)"
            :key="'drop' + i"
            v-bind="drop"
            :fill="iconColor(m)"
            pointer-events="none"
          />
        </template>
        <template v-else-if="m.description === 'trail ruin'">
          <polygon
            :points="ruinPoints(RUIN_WALL, m.x, m.z, (hoveredId === m.id ? 4000 : 2500) * dotScale)"
            :fill="iconColor(m)"
            style="cursor: pointer"
            @mouseenter="hoveredId = m.id"
            @mouseleave="hoveredId = null"
            @click.stop="selectMarker(m)"
          />
          <path
            :d="ruinDoorPath(m.x, m.z, (hoveredId === m.id ? 4000 : 2500) * dotScale)"
            fill="#0a0a18"
            pointer-events="none"
          />
          <polygon
            :points="ruinPoints(RUIN_BLOCK, m.x, m.z, (hoveredId === m.id ? 4000 : 2500) * dotScale)"
            :fill="iconColor(m)"
            style="cursor: pointer"
            @mouseenter="hoveredId = m.id"
            @mouseleave="hoveredId = null"
            @click.stop="selectMarker(m)"
          />
        </template>
        <circle
          v-else
          :cx="m.x" :cy="m.z"
          :r="(hoveredId === m.id ? 4000 : 2500) * dotScale"
          :fill="iconColor(m)"
          style="cursor: pointer"
          @mouseenter="hoveredId = m.id"
          @mouseleave="hoveredId = null"
          @click.stop="selectMarker(m)"
        />
        <!--
          Text grows via a geometric `scale` transform rather than by scaling the
          `font-size` attribute directly: Chromium clamps the *used* value of
          font-size to 10000 (in local units), so pushing textScale into font-size
          silently stops growing glyphs past that point even though the attribute
          keeps climbing. A transform has no such ceiling.

          The group is anchored at the icon's top-right corner (not the marker
          center), and text uses a "hanging" baseline, so the label's top-left
          corner lands on that corner instead of overlapping the icon.
        -->
        <g
          :transform="`translate(${m.x + iconRadius(m)} ${m.z - iconRadius(m)}) scale(${textScale})`"
          pointer-events="none"
        >
          <rect
            v-if="hoveredId === m.id"
            :x="-2000"
            :y="-2000"
            :width="Math.max(m.name.length * 4400, coordText(m).length * 3200, typeText(m).length * 3200 + 2000, 8000) + 4000"
            :height="m.description ? 23600 : 16000"
            fill="#0a0a18"
            fill-opacity="0.92"
            :stroke="markerColor"
            stroke-width="600"
            rx="2000"
          />
          <text
            v-if="showNames || hoveredId === m.id"
            x="0" y="0"
            dominant-baseline="hanging"
            :font-size="hoveredId === m.id ? 7500 : 5000"
            class="place-name"
          >{{ m.name }}</text>
          <text
            v-if="showCoords || hoveredId === m.id"
            x="0" y="7800"
            dominant-baseline="hanging"
            :font-size="hoveredId === m.id ? 6000 : 4000"
            class="place-coord"
          >{{ coordText(m) }}</text>
          <text
            v-if="hoveredId === m.id && m.description"
            x="0" y="15600"
            dominant-baseline="hanging"
            font-size="6000"
            class="place-desc"
          >{{ typeText(m) }}</text>
        </g>
      </g>

      <!-- Custom selection cross (click on empty map) -->
      <g v-if="customSelectionSvg">
        <line
          :x1="customSelectionSvg.x - 3500 * dotScale"
          :y1="customSelectionSvg.z"
          :x2="customSelectionSvg.x + 3500 * dotScale"
          :y2="customSelectionSvg.z"
          stroke="#facc15"
          :stroke-width="700 * dotScale"
          pointer-events="none"
        />
        <line
          :x1="customSelectionSvg.x"
          :y1="customSelectionSvg.z - 3500 * dotScale"
          :x2="customSelectionSvg.x"
          :y2="customSelectionSvg.z + 3500 * dotScale"
          stroke="#facc15"
          :stroke-width="700 * dotScale"
          pointer-events="none"
        />
      </g>
    </svg>

    <!-- ── HUD ── -->
    <div class="map-hud">
      <div class="hud-controls">
        <!-- Font size panel -->
        <div class="hud-panel font-panel">
          <button class="hud-btn" title="Increase font size" @click="fontIncrease">+</button>
          <button class="hud-btn hud-btn-abc" title="Reset font size" @click="fontReset">Abc</button>
          <button class="hud-btn" title="Decrease font size" @click="fontDecrease">&minus;</button>
        </div>

        <!-- Zoom panel -->
        <div class="hud-panel zoom-panel">
          <button class="hud-btn" title="Zoom in"    @click="zoomIn">+</button>
          <button class="hud-btn" title="Reset zoom" @click="zoomReset">1</button>
          <button class="hud-btn" title="Zoom out"   @click="zoomOut">&minus;</button>
        </div>

        <!-- D-pad panel -->
        <div class="hud-panel dpad-panel">
          <button class="hud-btn dpad-up"     title="Pan up"    @click="pan('up')">&#9650;</button>
          <button class="hud-btn dpad-left"   title="Pan left"  @click="pan('left')">&#9664;</button>
          <button class="hud-btn dpad-center" title="Center on 0,0" @click="centerMap">&#8853;</button>
          <button class="hud-btn dpad-right"  title="Pan right" @click="pan('right')">&#9654;</button>
          <button class="hud-btn dpad-down"   title="Pan down"  @click="pan('down')">&#9660;</button>
        </div>
      </div>

      <!-- Toggles -->
      <label class="coord-toggle">
        <input type="checkbox" :checked="showNames"  @change="emit('update:showNames',  $event.target.checked)" />
        <span>Location name</span>
      </label>
      <label class="coord-toggle">
        <input type="checkbox" :checked="showCoords" @change="emit('update:showCoords', $event.target.checked)" />
        <span>Coordinates</span>
      </label>
      <label class="coord-toggle" :class="{ disabled: !showCoords }">
        <input type="checkbox" :checked="showHeight" :disabled="!showCoords" @change="emit('update:showHeight', $event.target.checked)" />
        <span>Height</span>
      </label>

      <!-- Highlight places by type -->
      <div v-if="placeTypes.length" class="hud-panel type-panel">
        <div class="type-panel-header" :class="{ open: highlightPanelOpen }">
          <button
            type="button"
            class="type-toggle"
            :title="highlightPanelOpen ? 'Hide the list' : 'Show the list'"
            :aria-expanded="highlightPanelOpen"
            @click="emit('update:highlightPanelOpen', !highlightPanelOpen)"
          >
            <span class="type-caret">&#9662;</span>
            <span>Highlight</span>
            <span v-if="!highlightPanelOpen && highlightedTypes.length" class="type-count">({{ highlightedTypes.length }})</span>
          </button>
          <button
            v-if="highlightedTypes.length"
            type="button"
            class="type-clear"
            title="Clear all highlights"
            @click="emit('update:highlightedTypes', [])"
          >clear</button>
        </div>
        <label v-for="t in highlightPanelOpen ? placeTypes : []" :key="t.type" class="type-row" :class="{ on: isHighlighted(t.type) }">
          <input type="checkbox" :checked="isHighlighted(t.type)" @change="toggleHighlight(t.type, $event.target.checked)" />
          <span class="type-name">{{ t.type }}</span>
          <span class="type-count">{{ t.count }}</span>
        </label>
      </div>
    </div>
  </div>
</template>

<style scoped>
.map-wrapper {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.world-map {
  display: block;
  width: 100%;
  flex: 1;
  min-height: 0;
}

.axis {
  stroke: rgba(255, 255, 255, 0.15);
  stroke-width: 5;
}

.place-marker {
  cursor: pointer;
}

.place-name  { fill: #e8e8ff; }
.place-coord { fill: #94a3b8; }
.place-desc  { fill: #c4b5fd; }

circle { transition: r 0.15s ease-out; }
text   { transition: font-size 0.15s ease-out; }

/* ── HUD ── */
.map-hud {
  position: absolute;
  top: 12px;
  right: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: flex-end;
  pointer-events: none;
}

.hud-controls {
  display: flex;
  gap: 8px;
  align-items: flex-start;
}

.hud-panel {
  background: rgba(8, 8, 20, 0.82);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 10px;
  padding: 5px;
  backdrop-filter: blur(6px);
  pointer-events: all;
}

/* Zoom / font size: vertical stack */
.zoom-panel,
.font-panel {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.hud-btn-abc {
  font-size: 11px;
}

/* D-pad: sparse 3×3 grid */
.dpad-panel {
  display: grid;
  grid-template-columns: repeat(3, 36px);
  grid-template-rows: repeat(3, 36px);
  gap: 3px;
}

.dpad-up     { grid-column: 2; grid-row: 1; }
.dpad-left   { grid-column: 1; grid-row: 2; }
.dpad-center { grid-column: 2; grid-row: 2; }
.dpad-right  { grid-column: 3; grid-row: 2; }
.dpad-down   { grid-column: 2; grid-row: 3; }

.hud-btn {
  width: 36px;
  height: 36px;
  padding: 0;
  background: rgba(255, 255, 255, 0.07);
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 7px;
  color: #b0b0d8;
  font-size: 13px;
  font-family: inherit;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.12s, color 0.12s, border-color 0.12s;
  user-select: none;
}

.hud-btn:hover {
  background: rgba(255, 255, 255, 0.16);
  border-color: rgba(255, 255, 255, 0.28);
  color: #ffffff;
}

.hud-btn:active {
  background: rgba(255, 255, 255, 0.28);
}

/* ── Coord toggle ── */
.coord-toggle {
  pointer-events: all;
  display: flex;
  align-items: center;
  gap: 6px;
  background: rgba(8, 8, 20, 0.82);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 10px;
  padding: 6px 10px;
  backdrop-filter: blur(6px);
  color: #b0b0d8;
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
  user-select: none;
}

.coord-toggle:hover {
  color: #ffffff;
  border-color: rgba(255, 255, 255, 0.28);
}

.coord-toggle input[type="checkbox"] {
  accent-color: #60a5fa;
  cursor: pointer;
}

.coord-toggle.disabled {
  cursor: default;
  opacity: 0.5;
}

.coord-toggle.disabled:hover {
  color: #b0b0d8;
  border-color: rgba(255, 255, 255, 0.1);
}

.coord-toggle.disabled input[type="checkbox"] {
  cursor: default;
}

/* ── Type highlight panel ── */
.type-panel {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 6px 8px;
  min-width: 170px;
  max-height: 45vh;
  overflow-y: auto;
  color: #b0b0d8;
  font-size: 12px;
  user-select: none;
}

.type-panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 0 2px;
  font-weight: 600;
  color: #ddd8f8;
}

.type-panel-header.open {
  padding-bottom: 4px;
  margin-bottom: 2px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
}

.type-toggle {
  display: flex;
  align-items: center;
  gap: 5px;
  flex: 1;
  background: none;
  border: none;
  padding: 0;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.type-toggle:hover {
  color: #ffffff;
}

.type-caret {
  display: inline-block;
  font-size: 10px;
  transform: rotate(-90deg);
  transition: transform 0.15s;
}

.type-panel-header.open .type-caret {
  transform: none;
}

.type-clear {
  background: none;
  border: none;
  padding: 0;
  color: #6b6b9a;
  font: inherit;
  font-weight: 400;
  cursor: pointer;
}

.type-clear:hover {
  color: #ffffff;
}

.type-row {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 2px;
  border-radius: 5px;
  cursor: pointer;
}

.type-row:hover {
  color: #ffffff;
  background: rgba(255, 255, 255, 0.06);
}

.type-row.on .type-name {
  color: #ff4d4d;
  font-weight: 600;
}

.type-row input[type="checkbox"] {
  accent-color: #ff1f1f;
  cursor: pointer;
  margin: 0;
}

.type-name {
  flex: 1;
}

.type-count {
  color: #6b6b9a;
  font-variant-numeric: tabular-nums;
}
</style>
