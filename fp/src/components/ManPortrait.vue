<script setup>
// One man, big and pixelated: the "character select" picture.
import { ref, watch, onMounted } from 'vue'
import { paintMan, SPRITE_W, SPRITE_H } from '../man.js'

const props = defineProps({ look: { type: Object, required: true } })
const cv = ref(null)

function paint() {
  const ctx = cv.value.getContext('2d')
  ctx.clearRect(0, 0, SPRITE_W, SPRITE_H)
  paintMan(ctx, props.look, 'front', 0)
}
onMounted(paint)
watch(() => props.look, paint, { deep: true })
</script>

<template>
  <canvas ref="cv" class="portrait" :width="SPRITE_W" :height="SPRITE_H" aria-label="Your man" role="img"></canvas>
</template>

<style scoped>
.portrait {
  width: 96px;
  height: 192px;
  image-rendering: pixelated;
}
</style>
