<script setup lang="ts">
import type { EditValue } from '@pantry-finder/shared'

defineProps<{ label?: string; oldValue: EditValue; newValue: EditValue }>()
</script>

<template>
  <div class="grid grid-cols-2 gap-4">
    <div class="min-w-0 break-words">
      <div class="text-xs text-(--ui-text-muted)">{{ label ? `${label} · old` : 'Old' }}</div>
      <div class="text-(--ui-text-muted)"><TargetValueView :value="oldValue" /></div>
    </div>
    <div class="min-w-0 break-words">
      <div class="text-xs text-(--ui-text-muted)">{{ label ? `${label} · new` : 'New' }}</div>
      <TargetValueView :value="newValue" />
    </div>
  </div>
</template>
