// The fixed camera and the ground: projection from world meters to screen
// pixels (and back, for click-to-walk), bounds and the fire's collision.
import {
  X_MAX, Z_MIN, Z_MAX, PIT_RADIUS, SCREEN_W, CAMERA_HEIGHT, CAMERA_BACK, FOCAL, HORIZON_Y
} from './config.js'

export const CAMERA_Z = Z_MIN - CAMERA_BACK
const CX = SCREEN_W / 2

// World point (x, height y, z) → { sx, sy, k } (k = pixels per meter there).
export function project(x, y, z) {
  const d = Math.max(0.1, z - CAMERA_Z)
  const k = FOCAL / d
  return { sx: CX + x * k, sy: HORIZON_Y + (CAMERA_HEIGHT - y) * k, k }
}

// Screen point on the ground → world { x, z }, or null above the horizon.
export function unproject(sx, sy) {
  if (sy <= HORIZON_Y + 1) return null
  const d = (CAMERA_HEIGHT * FOCAL) / (sy - HORIZON_Y)
  return { x: ((sx - CX) * d) / FOCAL, z: CAMERA_Z + d }
}

export const clampToWorld = (x, z) => ({
  x: Math.max(-X_MAX, Math.min(X_MAX, x)),
  z: Math.max(Z_MIN, Math.min(Z_MAX, z))
})

// How close to the center of the fire a man may stand.
export const KEEP_OUT = PIT_RADIUS + 0.35

// Moves from (x, z) by (dx, dz), sliding around the fire pit instead of
// walking into it, and staying inside the world.
export function step(x, z, dx, dz) {
  let nx = x + dx
  let nz = z + dz
  const r = Math.hypot(nx, nz)
  if (r < KEEP_OUT) {
    // Keep the sideways part of the step, so he shuffles around the ring.
    const ux = x / (Math.hypot(x, z) || 1)
    const uz = z / (Math.hypot(x, z) || 1)
    const inward = dx * ux + dz * uz
    let tx = dx - inward * ux
    let tz = dz - inward * uz
    if (Math.hypot(tx, tz) < 1e-4) { tx = -uz * 0.3 * Math.hypot(dx, dz); tz = ux * 0.3 * Math.hypot(dx, dz) }
    nx = x + tx
    nz = z + tz
    const r2 = Math.hypot(nx, nz) || 1
    if (r2 < KEEP_OUT) { nx = (nx / r2) * KEEP_OUT; nz = (nz / r2) * KEEP_OUT }
  }
  return clampToWorld(nx, nz)
}
