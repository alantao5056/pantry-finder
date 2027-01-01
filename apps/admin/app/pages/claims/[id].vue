<script setup lang="ts">
import type { ClaimReviewDetail } from '@pantry-finder/shared'
import { CLAIM_RELATIONSHIP_LABELS } from '@pantry-finder/shared'

const id = useRoute().params.id as string
const api = useApi()
const toast = useToast()
const pantryUrl = usePantryUrl()

const { data: detail, error, refresh } = await useAsyncData(
  `claim-${id}`,
  () => api<ClaimReviewDetail>(`/admin/claims/${id}`),
)

const status = computed(() => detail.value?.summary.status)
const hasDecision = computed(() => ['approved', 'rejected', 'revoked'].includes(status.value ?? ''))

const busy = ref(false)
const post = async (action: 'approve' | 'resend-email', done: string) => {
  busy.value = true
  try {
    const { emailSent } = await api<{ emailSent: boolean }>(`/admin/claims/${id}/${action}`, { method: 'POST' })
    toast.add(
      emailSent
        ? { title: done, description: 'The user was emailed.', color: 'success' }
        : { title: done, description: 'The email to the user failed.', color: 'warning' },
    )
  } catch (err) {
    toast.add({ title: 'Failed', description: apiErrorMessage(err), color: 'error' })
  } finally {
    busy.value = false
  }
  await refresh()
}

const rejectOpen = ref(false)
const revokeOpen = ref(false)
</script>

<template>
  <div class="flex flex-col gap-4">
    <div>
      <UButton to="/claims" label="Pantry claims" icon="i-lucide-arrow-left" color="neutral" variant="link" class="px-0" />
    </div>
    <UAlert v-if="error" color="error" variant="subtle" :title="apiErrorMessage(error)" />

    <template v-if="detail">
      <div class="flex flex-wrap items-center gap-3">
        <h1 class="text-xl font-semibold">{{ detail.summary.title }}</h1>
        <UBadge :label="detail.summary.status" :color="CLAIM_STATUS_COLORS[detail.summary.status]" variant="subtle" />
        <span class="text-sm text-(--ui-text-muted)">Submitted {{ formatDateTime(detail.summary.createdAt) }}</span>
      </div>

      <UAlert v-if="!detail.pantry" color="warning" variant="subtle" title="This pantry no longer exists." />

      <div class="grid lg:grid-cols-2 gap-4">
        <UCard>
          <template #header>
            <div class="flex flex-wrap items-center gap-3">
              <h2 class="font-semibold">Claimant</h2>
              <UBadge
                v-if="detail.emailMatchesWebsite"
                label="Email matches website"
                icon="i-lucide-badge-check"
                color="success"
                variant="subtle"
              />
            </div>
          </template>
          <dl class="grid grid-cols-[8rem_1fr] gap-y-1 text-sm">
            <dt class="text-(--ui-text-muted)">Name</dt>
            <dd>{{ detail.claimant.name || '—' }}</dd>
            <dt class="text-(--ui-text-muted)">Account email</dt>
            <dd class="break-all">{{ detail.claimant.email }}</dd>
            <dt class="text-(--ui-text-muted)">Relationship</dt>
            <dd>{{ CLAIM_RELATIONSHIP_LABELS[detail.claimant.relationship] }}</dd>
            <dt class="text-(--ui-text-muted)">Job title</dt>
            <dd>{{ detail.claimant.jobTitle }}</dd>
            <dt class="text-(--ui-text-muted)">Phone</dt>
            <dd>{{ detail.claimant.phone }}</dd>
            <dt class="text-(--ui-text-muted)">Explanation</dt>
            <dd class="whitespace-pre-line break-words min-w-0">{{ detail.claimant.explanation }}</dd>
          </dl>
        </UCard>

        <UCard v-if="detail.pantry">
          <template #header>
            <div class="flex flex-wrap items-center gap-3">
              <h2 class="font-semibold">Pantry on file</h2>
              <ExternalLinkButton :to="pantryUrl(detail.pantryId)" label="View on site" class="ml-auto" />
              <UButton :to="`/pantries/${detail.pantryId}`" label="Edit pantry" size="xs" color="neutral" variant="outline" />
            </div>
          </template>
          <dl class="grid grid-cols-[8rem_1fr] gap-y-1 text-sm">
            <dt class="text-(--ui-text-muted)">Name</dt>
            <dd>{{ detail.pantry.name }}</dd>
            <dt class="text-(--ui-text-muted)">Address</dt>
            <dd>{{ detail.pantry.address }}</dd>
            <dt class="text-(--ui-text-muted)">Phone</dt>
            <dd>{{ detail.pantry.phone || '—' }}</dd>
            <dt class="text-(--ui-text-muted)">Email</dt>
            <dd class="break-all">{{ detail.pantry.email || '—' }}</dd>
            <dt class="text-(--ui-text-muted)">Website</dt>
            <dd class="break-all">{{ detail.pantry.website || '—' }}</dd>
            <dt class="text-(--ui-text-muted)">Other claimants</dt>
            <dd class="break-all">{{ detail.otherClaimants.join(', ') || 'None' }}</dd>
          </dl>
        </UCard>
      </div>

      <UCard v-if="status !== 'pending'">
        <template #header><h2 class="font-semibold">Decision</h2></template>
        <dl class="grid grid-cols-[8rem_1fr] gap-y-1 text-sm">
          <dt class="text-(--ui-text-muted)">Status</dt>
          <dd>{{ detail.summary.status }} {{ formatDateTime(detail.summary.resolvedAt) }}</dd>
          <dt class="text-(--ui-text-muted)">By</dt>
          <dd>{{ detail.summary.resolvedBy || '—' }}</dd>
          <template v-if="detail.reason">
            <dt class="text-(--ui-text-muted)">Reason</dt>
            <dd class="whitespace-pre-line">{{ detail.reason }}</dd>
          </template>
          <template v-if="hasDecision">
            <dt class="text-(--ui-text-muted)">Email</dt>
            <dd><DecisionEmailStatus :email="detail.decisionEmail" :busy="busy" @resend="post('resend-email', 'Resend finished')" /></dd>
          </template>
        </dl>
      </UCard>

      <div class="flex justify-end gap-2">
        <template v-if="status === 'pending'">
          <UButton label="Reject" color="error" variant="outline" @click="rejectOpen = true" />
          <UButton label="Approve" :disabled="!detail.pantry" :loading="busy" @click="post('approve', 'Claim approved')" />
        </template>
        <UButton v-else-if="status === 'approved'" label="Revoke" color="error" variant="outline" @click="revokeOpen = true" />
      </div>
    </template>

    <RejectItemModal
      v-model:open="rejectOpen"
      :endpoint="`/admin/claims/${id}/reject`"
      title="Reject claim"
      help="Emailed to the user."
      @rejected="refresh()"
    />
    <RejectItemModal
      v-model:open="revokeOpen"
      :endpoint="`/admin/claims/${id}/revoke`"
      title="Revoke claim"
      help="Emailed to the user."
      action="Revoke"
      @rejected="refresh()"
    />
  </div>
</template>
