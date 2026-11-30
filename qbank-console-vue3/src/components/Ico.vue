<script setup>
import { computed } from 'vue'
import { iconShapes } from './iconShapes.js'
const props = defineProps({ d: { type: String, default: '' }, sw: { type: [Number, String], default: 2 } })
const shapes = computed(() => iconShapes(props.d))
</script>
<template>
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" :stroke-width="sw" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><component :is="shape.tag" v-for="(shape, i) in shapes" :key="i" v-bind="shape.attrs" /></svg>
</template>
