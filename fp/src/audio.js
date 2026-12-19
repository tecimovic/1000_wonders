// The crackling fire, synthesized with Web Audio (no sound files): a low,
// filtered roar plus short noise pops, triggered by the scene (each pop also
// throws visible sparks). Browsers only allow sound after a click, so start()
// is called from one.
let ctx = null
let master = null
let pops = []

function noiseBuffer(seconds, color) {
  const len = Math.floor(ctx.sampleRate * seconds)
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const d = buf.getChannelData(0)
  let last = 0
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1
    if (color === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5 } else d[i] = w
  }
  return buf
}

export function start() {
  if (ctx) return ctx.resume()
  const AC = window.AudioContext || window.webkitAudioContext
  if (!AC) return
  ctx = new AC()
  master = ctx.createGain()
  master.gain.value = 0.7
  master.connect(ctx.destination)

  // The roar: looped brown noise through a low-pass filter.
  const roar = ctx.createBufferSource()
  roar.buffer = noiseBuffer(4, 'brown')
  roar.loop = true
  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 500
  const rg = ctx.createGain()
  rg.gain.value = 0.35
  roar.connect(lp).connect(rg).connect(master)
  roar.start()

  // Pops: short bursts of noise with a sharp decay, a few variants.
  pops = Array.from({ length: 6 }, (_, v) => {
    const len = Math.floor(ctx.sampleRate * (0.004 + v * 0.006))
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp((-6 * i) / len)
    return buf
  })
}

export function setMuted(muted) {
  if (master) master.gain.value = muted ? 0 : 0.7
}

// One crackle; strength 0..1.
export function pop(strength = 0.5) {
  if (!ctx || !pops.length || ctx.state !== 'running') return
  const src = ctx.createBufferSource()
  src.buffer = pops[Math.floor(Math.random() * pops.length)]
  const bp = ctx.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.value = 900 + Math.random() * 3500
  bp.Q.value = 0.8
  const g = ctx.createGain()
  g.gain.value = 0.25 + strength * 0.9
  src.connect(bp).connect(g).connect(master)
  src.start()
}
