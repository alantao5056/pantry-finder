<script setup lang="ts">
import type { SubmittedFieldStatus } from '~/utils/format'

defineProps<{ status: SubmittedFieldStatus }>()

const BADGES = {
  provided: { label: 'Provided', color: 'success' },
  missing: { label: 'Not provided', color: 'neutral' },
  edited: { label: 'Edited', color: 'info' },
  not_on_form: { label: 'Not on form', color: 'neutral' },
} as const satisfies Record<SubmittedFieldStatus, { label: string; color: string }>
</script>

<template>
  <UBadge :label="BADGES[status].label" :color="BADGES[status].color" size="sm" variant="subtle" />
</template>
