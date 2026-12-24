<script setup lang="ts">
const props = defineProps<{
  pantryId: string
  variant: 'popup' | 'detail' | 'icon'
}>()

const { isSaved, toggleSave } = useSaves()
const saved = computed(() => isSaved(props.pantryId))
</script>

<template>
  <button
    type="button"
    class="save-btn"
    :class="[variant === 'icon' ? 'save-btn--icon' : `${variant}-action`, { 'is-saved': saved }]"
    :aria-pressed="saved"
    :aria-label="variant === 'icon' ? (saved ? 'Remove from saved pantries' : 'Save pantry') : undefined"
    :title="variant === 'icon' ? (saved ? 'Saved' : 'Save') : undefined"
    @click.stop.prevent="toggleSave(pantryId)"
  >
    <UIcon :name="saved ? 'i-heroicons-bookmark-solid' : 'i-heroicons-bookmark'" class="save-btn-icon" />
    <template v-if="variant !== 'icon'">{{ saved ? 'Saved' : 'Save' }}</template>
  </button>
</template>
