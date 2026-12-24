<script setup lang="ts">
import type { Pantry } from '@pantry-finder/shared'

const props = defineProps<{
  pantry: Pantry
  /** One line per group (location, then contact) instead of a single wrapping row. */
  lines?: boolean
}>()

const heartCount = useHeartCount(() => props.pantry)
</script>

<template>
  <div class="meta-row" :class="{ 'meta-row--lines': lines }">
    <span class="meta-group">
      <span class="meta-item">
        <UIcon name="i-lucide-map-pin" class="meta-item-icon" />
        {{ pantry.address }}
      </span>
      <span v-if="pantry.distance !== undefined" class="meta-item">
        <UIcon name="i-lucide-navigation" class="meta-item-icon" />
        {{ pantry.distance.toFixed(1) }} mi away
      </span>
    </span>
    <span class="meta-group">
      <span v-if="pantry.phone" class="meta-item">
        <UIcon name="i-lucide-phone" class="meta-item-icon" />
        {{ pantry.phone }}
      </span>
      <slot name="contact" />
      <span class="meta-item">
        <UIcon name="i-heroicons-heart-solid" class="meta-item-icon meta-item-icon--heart" />
        {{ thanksLabel(heartCount) }}
      </span>
    </span>
  </div>
</template>
