<script setup lang="ts">
import { CONTACT_REPLY_MAX } from '@pantry-finder/shared'
import type { ContactMessageSummary, ContactReplyResponse } from '@pantry-finder/shared'

const message = defineModel<ContactMessageSummary | null>('message', { required: true })
const emit = defineEmits<{ updated: [message: ContactMessageSummary] }>()

const api = useApi()
const toast = useToast()

const open = computed({
  get: () => message.value !== null,
  set: (value) => { if (!value && !busy.value) message.value = null },
})

const body = ref('')
watch(() => message.value?.id, () => { body.value = '' })

/** 'new', or the id of the reply being retried. */
const busy = ref<string | null>(null)

const submit = async (replyId?: string) => {
  const target = message.value
  if (!target || busy.value) return
  busy.value = replyId ?? 'new'
  const base = `/admin/contact-messages/${target.id}/replies`
  try {
    const res = replyId
      ? await api<ContactReplyResponse>(`${base}/${replyId}/resend`, { method: 'POST' })
      : await api<ContactReplyResponse>(base, { method: 'POST', body: { body: body.value } })
    if (!replyId) body.value = ''
    emit('updated', res.message)
    if (res.emailSent) {
      toast.add({ title: 'Reply sent', color: 'success' })
      if (!body.value.trim()) message.value = null
    } else {
      toast.add({ title: 'Email not sent', description: 'The reply is saved. Retry it below.', color: 'error' })
    }
  } catch (err) {
    toast.add({ title: 'Reply failed', description: apiErrorMessage(err), color: 'error' })
  } finally {
    busy.value = null
  }
}
</script>

<template>
  <UModal v-model:open="open" :title="`Re: ${message?.subject ?? ''}`" :description="message?.userEmail">
    <template #body>
      <div v-if="message" class="flex flex-col gap-4">
        <p class="text-sm whitespace-pre-wrap break-words">{{ message.message }}</p>

        <div v-for="r in message.replies" :key="r.id" class="border-l-2 border-(--ui-border) pl-3">
          <div class="flex items-center gap-2 text-xs text-(--ui-text-muted)">
            <span>{{ r.sentBy }} · {{ formatDateTime(r.emailedAt ?? r.createdAt) }}</span>
            <template v-if="!r.emailedAt">
              <UBadge label="Not sent" color="error" variant="subtle" size="sm" />
              <UButton
                label="Retry"
                size="xs"
                color="neutral"
                variant="outline"
                :loading="busy === r.id"
                :disabled="busy !== null"
                @click="submit(r.id)"
              />
            </template>
          </div>
          <p class="text-sm whitespace-pre-wrap break-words">{{ r.body }}</p>
        </div>

        <UFormField label="Reply" help="The greeting and “PantryFinder Team” signature are added automatically.">
          <UTextarea v-model="body" :rows="6" :maxlength="CONTACT_REPLY_MAX" autoresize class="w-full" />
        </UFormField>
      </div>
    </template>
    <template #footer>
      <div class="flex justify-end gap-2 w-full">
        <UButton label="Cancel" color="neutral" variant="ghost" :disabled="busy !== null" @click="open = false" />
        <UButton
          label="Send"
          :disabled="!body.trim() || busy !== null"
          :loading="busy === 'new'"
          @click="submit()"
        />
      </div>
    </template>
  </UModal>
</template>
