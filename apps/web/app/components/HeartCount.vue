<script setup lang="ts">
defineProps<{ count: number }>()
</script>

<template>
  <span class="heart-count">
    <UIcon name="i-heroicons-heart-solid" class="meta-item-icon meta-item-icon--heart" />
    {{ thanksLabel(count) }}
  </span>
</template>
