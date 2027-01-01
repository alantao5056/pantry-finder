<script setup lang="ts">
import type { PublishedEmailInfo } from '@pantry-finder/shared'

defineProps<{ email?: PublishedEmailInfo; busy: boolean }>()
const emit = defineEmits<{ resend: [] }>()
</script>

<template>
  <div class="flex flex-wrap items-center gap-2">
    <span v-if="email?.status === 'sent'">Sent {{ formatDateTime(email.at) }}</span>
    <template v-else>
      <span v-if="email">Failed {{ formatDateTime(email.at) }}: {{ email.error }}</span>
      <span v-else>Not sent</span>
      <UButton label="Resend email" size="xs" color="neutral" variant="outline" :loading="busy" @click="emit('resend')" />
    </template>
  </div>
</template>
