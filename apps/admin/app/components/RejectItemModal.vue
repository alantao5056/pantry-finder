<script setup lang="ts">
const props = withDefaults(
  defineProps<{ endpoint: string; title?: string; help?: string; label?: string; action?: 'Reject' | 'Revoke' }>(),
  { action: 'Reject', label: 'Reason' },
)
const emit = defineEmits<{ rejected: [] }>()
const open = defineModel<boolean>('open', { required: true })

const api = useApi()
const toast = useToast()
const reason = ref('')
const rejecting = ref(false)

const reject = async () => {
  rejecting.value = true
  try {
    await api(props.endpoint, { method: 'POST', body: { reason: reason.value } })
    open.value = false
    toast.add({ title: props.action === 'Revoke' ? 'Revoked' : 'Rejected', color: 'success' })
    emit('rejected')
  } catch (err) {
    toast.add({ title: `${props.action} failed`, description: apiErrorMessage(err), color: 'error' })
  } finally {
    rejecting.value = false
  }
}
</script>

<template>
  <UModal v-model:open="open" :title="title ?? action">
    <template #body>
      <UFormField :label="label" :help="help" required>
        <UTextarea v-model="reason" :rows="3" class="w-full" />
      </UFormField>
    </template>
    <template #footer>
      <div class="flex justify-end gap-2 w-full">
        <UButton label="Cancel" color="neutral" variant="ghost" @click="open = false" />
        <UButton :label="action" color="error" :disabled="!reason.trim()" :loading="rejecting" @click="reject" />
      </div>
    </template>
  </UModal>
</template>
