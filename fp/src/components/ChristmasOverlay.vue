<template>
  <aside v-if="show" class="xmas" :class="{ wide }" aria-label="Season's greetings">
    <button class="close" title="Bah, humbug (hide until next visit)" aria-label="Hide" @click="hide">×</button>
    <svg class="lights" viewBox="0 0 240 26" aria-hidden="true">
      <path d="M0 6 Q20 18 40 6 T80 6 T120 6 T160 6 T200 6 T240 6" fill="none" stroke="#2e7d32" stroke-width="2" />
      <g v-for="(c, i) in BULBS" :key="i" :transform="`translate(${10 + i * 20} ${i % 2 ? 7 : 12})`">
        <rect x="-2" y="-2" width="4" height="4" fill="#555" />
        <ellipse class="bulb" :style="{ animationDelay: `${(i % 3) * 0.4}s` }" cy="7" rx="4" ry="6" :fill="c" />
      </g>
    </svg>

    <svg class="scene" viewBox="0 0 240 230" aria-hidden="true">
      <!-- night sky and snow on the ground -->
      <rect width="240" height="230" rx="12" fill="url(#sky)" />
      <circle cx="205" cy="30" r="14" fill="#fff8d6" />
      <circle cx="211" cy="25" r="13" fill="#16244a" />
      <path d="M0 190 Q60 172 120 186 T240 182 V230 H0 Z" fill="#f4f8ff" />

      <!-- the tree -->
      <rect x="62" y="172" width="14" height="18" fill="#7b4a26" />
      <polygon points="69,40 34,100 104,100" fill="#1f7a3a" />
      <polygon points="69,70 26,138 112,138" fill="#1b6e34" />
      <polygon points="69,104 18,178 120,178" fill="#176330" />
      <path d="M44 92 Q69 104 96 90 M36 130 Q70 146 104 128 M28 170 Q70 186 112 168" fill="none" stroke="#ffd54f" stroke-width="2.5" stroke-dasharray="2 4" />
      <circle v-for="(o, i) in ORNAMENTS" :key="i" class="orn" :style="{ animationDelay: `${i * 0.25}s` }" :cx="o[0]" :cy="o[1]" r="4.5" :fill="o[2]" />
      <polygon class="star" points="69,24 74,36 87,37 77,45 80,58 69,51 58,58 61,45 51,37 64,36" fill="#ffd54f" stroke="#fff3b0" stroke-width="1.5" />

      <!-- presents -->
      <g transform="translate(14 178)">
        <rect width="26" height="22" fill="#e53935" /><rect x="11" width="4" height="22" fill="#ffd54f" />
        <path d="M13 0 C5 -10 0 -2 13 0 C26 -2 21 -10 13 0" fill="#ffd54f" />
      </g>
      <g transform="translate(96 182)">
        <rect width="30" height="18" fill="#1e88e5" /><rect x="13" width="4" height="18" fill="#fff" /><rect y="7" width="30" height="4" fill="#fff" />
        <path d="M15 0 C7 -9 3 -1 15 0 C27 -1 23 -9 15 0" fill="#fff" />
      </g>

      <!-- Santa, waving -->
      <g transform="translate(176 150)">
        <ellipse cy="40" rx="30" ry="32" fill="#d32f2f" />
        <rect x="-30" y="34" width="60" height="9" fill="#3e2723" />
        <rect x="-6" y="33" width="12" height="11" rx="2" fill="#ffd54f" />
        <path d="M-30 52 Q0 66 30 52 L30 60 Q0 74 -30 60 Z" fill="#fff" />
        <g class="wave">
          <path d="M22 18 Q40 4 44 -14" stroke="#d32f2f" stroke-width="11" stroke-linecap="round" fill="none" />
          <circle cx="45" cy="-17" r="7" fill="#fff" />
        </g>
        <path d="M-22 18 Q-36 32 -32 46" stroke="#d32f2f" stroke-width="11" stroke-linecap="round" fill="none" />
        <circle cx="-31" cy="48" r="6.5" fill="#fff" />
        <circle cy="-6" r="20" fill="#ffd7b8" />
        <path d="M-21 -4 Q-24 26 0 30 Q24 26 21 -4 Q12 6 0 4 Q-12 6 -21 -4" fill="#fff" />
        <path d="M-9 4 Q0 0 9 4 Q0 9 -9 4" fill="#fff" stroke="#e0e0e0" stroke-width="0.8" />
        <circle cx="0" cy="0" r="4" fill="#ff8a80" />
        <circle cx="-7" cy="-9" r="2.2" fill="#3e2723" /><circle cx="7" cy="-9" r="2.2" fill="#3e2723" />
        <circle cx="-6.3" cy="-9.8" r="0.7" fill="#fff" /><circle cx="7.7" cy="-9.8" r="0.7" fill="#fff" />
        <circle cx="-13" cy="-2" r="3.5" fill="#ff8a80" opacity="0.5" /><circle cx="13" cy="-2" r="3.5" fill="#ff8a80" opacity="0.5" />
        <path d="M-21 -14 Q-8 -50 26 -40 Q14 -30 18 -20 Z" fill="#d32f2f" />
        <rect x="-23" y="-20" width="46" height="9" rx="4.5" fill="#fff" />
        <circle cx="27" cy="-40" r="6" fill="#fff" />
      </g>

      <!-- a snowman, because why not -->
      <g transform="translate(136 176)">
        <circle cy="10" r="11" fill="#fff" stroke="#dde6f5" />
        <circle cy="-6" r="8" fill="#fff" stroke="#dde6f5" />
        <circle cx="-3" cy="-8" r="1.2" fill="#333" /><circle cx="3" cy="-8" r="1.2" fill="#333" />
        <path d="M0 -5 L7 -4 L0 -3 Z" fill="#ff9800" />
        <path d="M-8 0 Q0 4 8 0" stroke="#e53935" stroke-width="3" fill="none" />
        <rect x="-6" y="-19" width="12" height="7" fill="#333" /><rect x="-9" y="-13" width="18" height="2" fill="#333" />
      </g>

      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#0d1838" /><stop offset="1" stop-color="#24366e" />
        </linearGradient>
      </defs>
    </svg>

    <div class="snow" aria-hidden="true">
      <span v-for="i in 24" :key="i" :style="flake(i)">❄</span>
    </div>

    <p class="greeting">
      <span v-for="(w, i) in WORDS" :key="i" :class="i % 2 ? 'g' : 'r'">{{ w }}</span>
    </p>
    <p class="sub">🎄 🎅 🎁 ⛄ 🔔 ✨</p>
  </aside>
</template>

<script setup>
import { onMounted, onUnmounted, ref } from 'vue'

// Stolen, with pride, from Zigbee Wars (zw/src/components/ChristmasOverlay.vue)
// and kept identical except: its own sessionStorage key, the fonts (Rajdhani
// headings, system-ui text) and button reset that zw's App.vue gives it globally, and the "wide"
// check, which also makes sure it fits left of the fire (the `avoid` prop).
//
// Shown on the join screen from December 18 to January 2 (local date), unless
// the visitor closed it this visit. In dev, ?xmas=1 / ?xmas=0 forces it on/off.
const props = defineProps({
  // CSS selector of what the wide panel must not cover (the fire picture).
  avoid: { type: String, default: '' }
})
const HIDE_KEY = 'fp-xmas-hidden'
function inSeason(d = new Date()) {
  if (import.meta.env.DEV) {
    const f = new URLSearchParams(location.search).get('xmas')
    if (f !== null) return f === '1'
  }
  const m = d.getMonth()
  const day = d.getDate()
  return (m === 11 && day >= 18) || (m === 0 && day <= 2)
}

const WORDS = ['Merry', 'Christmas', 'and', 'Happy', 'New', 'Year!']
const BULBS = ['#ff5252', '#ffd740', '#69f0ae', '#40c4ff', '#ff4081', '#ffab40', '#ff5252', '#ffd740', '#69f0ae', '#40c4ff', '#ff4081', '#ffab40']
const ORNAMENTS = [
  [56, 88, '#ff5252'], [82, 92, '#40c4ff'], [69, 76, '#ffd740'],
  [44, 128, '#ffd740'], [70, 120, '#ff4081'], [96, 126, '#69f0ae'],
  [34, 168, '#40c4ff'], [58, 160, '#ff5252'], [84, 164, '#ffd740'], [106, 168, '#ff4081']
]

const show = ref(inSeason() && !sessionStorage.getItem(HIDE_KEY))
// Wide enough for the panel (12 px + 240 px + a gap) to sit in the empty
// margin left of the fire picture; otherwise it's a card at the bottom.
const wide = ref(false)
function measure() {
  const el = props.avoid && document.querySelector(props.avoid)
  wide.value = window.innerWidth >= 1360 && (!el || el.getBoundingClientRect().left >= 264)
}

// Snowflakes: spread out, each with its own speed and drift.
const flake = (i) => ({
  left: `${(i * 37) % 100}%`,
  fontSize: `${8 + ((i * 7) % 9)}px`,
  animationDuration: `${6 + ((i * 13) % 7)}s`,
  animationDelay: `${-((i * 1.7) % 9)}s`
})

function hide() {
  sessionStorage.setItem(HIDE_KEY, '1')
  show.value = false
}

onMounted(() => {
  measure()
  window.addEventListener('resize', measure)
})
onUnmounted(() => window.removeEventListener('resize', measure))
</script>

<style scoped>
.xmas {
  --heading: 'Rajdhani', system-ui, sans-serif;
  font-family: system-ui, sans-serif;
  position: relative; overflow: hidden; box-sizing: border-box;
  width: 100%; max-width: 20rem; margin: 2rem auto 0; padding: 0.5rem 0.7rem 0.8rem;
  text-align: center; border-radius: 16px;
  background: repeating-linear-gradient(45deg, #c62828 0 10px, #fff 10px 20px);
  box-shadow: 0 0 30px #ff525255;
}
/* Inside the candy-cane frame */
.xmas::before { content: ''; position: absolute; inset: 7px; border-radius: 11px; background: #0d1838; }
.xmas > * { position: relative; }
.xmas.wide {
  position: fixed; z-index: 5; left: 12px; top: 80px; width: 240px; margin: 0;
  max-height: calc(100vh - 100px); overflow-y: auto;
}
.close {
  position: absolute; top: 10px; right: 12px; z-index: 2; width: 24px; height: 24px; padding: 0;
  font: 700 16px/24px system-ui; border-radius: 50%; color: #fff; background: #c62828;
  border: 0; cursor: pointer;
}
.close:hover { filter: brightness(1.15); }
.lights { display: block; width: 100%; margin-top: 4px; }
.bulb { animation: twinkle 1.2s ease-in-out infinite alternate; }
@keyframes twinkle { from { opacity: 0.35; } to { opacity: 1; filter: drop-shadow(0 0 3px currentColor); } }
.scene { display: block; width: 100%; height: auto; margin-top: 2px; }
.orn { animation: twinkle 1.6s ease-in-out infinite alternate; }
.star { transform-origin: 69px 41px; animation: shine 2s ease-in-out infinite; }
@keyframes shine { 50% { transform: scale(1.15) rotate(8deg); filter: drop-shadow(0 0 6px #ffd54f); } }
.wave { transform-origin: 22px 18px; transform-box: view-box; animation: wave 1s ease-in-out infinite alternate; }
@keyframes wave { from { transform: rotate(-10deg); } to { transform: rotate(14deg); } }
.snow { position: absolute; inset: 7px; pointer-events: none; overflow: hidden; border-radius: 11px; }
.snow span { position: absolute; top: -20px; color: #fff; opacity: 0.85; animation: fall linear infinite; }
@keyframes fall {
  to { transform: translate(18px, 420px) rotate(240deg); }
}
.greeting {
  margin: 0.5rem 0 0.1rem; font: 700 1.45rem/1.15 var(--heading); letter-spacing: 0.03em;
  text-shadow: 0 2px 0 #0008;
}
.greeting span { display: inline-block; margin: 0 0.14em; }
.greeting .r { color: #ff5252; }
.greeting .g { color: #69f0ae; }
.sub { margin: 0; font-size: 1.05rem; letter-spacing: 0.15em; }
@media (prefers-reduced-motion: reduce) {
  .bulb, .orn, .star, .wave, .snow span { animation: none; }
  .snow { display: none; }
}
</style>
