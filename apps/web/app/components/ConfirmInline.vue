<script setup lang="ts">
defineProps<{ label: string; question: string; action: string; open: boolean; busy: boolean }>()
const emit = defineEmits<{ toggle: [open: boolean]; confirm: [] }>()
</script>

<template>
  <div class="flex flex-wrap items-center justify-end gap-3">
    <template v-if="open">
      <span class="form-note mr-auto">{{ question }}</span>
      <button type="button" class="btn-ghost btn--sm" @click="emit('toggle', false)">Cancel</button>
      <button type="button" class="btn-primary btn--sm" :disabled="busy" @click="emit('confirm')">{{ action }}</button>
    </template>
    <button v-else type="button" class="btn-ghost btn--sm" @click="emit('toggle', true)">{{ label }}</button>
  </div>
</template>
