<script setup lang="ts">
import type { Pantry } from '@pantry-finder/shared'

const props = defineProps<{
  pantry: Pantry
  variant: 'popup' | 'detail'
}>()

const { feedback, burstKey, sendThanks } = useHearts(() => props.pantry)
</script>

<template>
  <span class="thanks">
    <button type="button" class="thanks-btn" :class="`${variant}-action`" @click="sendThanks">
      <UIcon name="i-heroicons-heart" class="thanks-btn-icon" />
      Send thanks
    </button>
    <span v-if="burstKey" :key="burstKey" class="thanks-burst" aria-hidden="true">+1 ♥</span>
    <span
      v-if="feedback"
      role="status"
      class="thanks-feedback"
      :class="`thanks-feedback--${feedback.tone}`"
    >{{ feedback.text }}</span>
  </span>
</template>
