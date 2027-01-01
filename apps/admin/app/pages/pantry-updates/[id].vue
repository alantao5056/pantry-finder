<script setup lang="ts">
import type { PantryUpdateReviewDetail, ServiceChange } from '@pantry-finder/shared'
import { UPDATE_TARGET_LABELS } from '@pantry-finder/shared'

const id = useRoute().params.id as string
const api = useApi()
const toast = useToast()
const pantryUrl = usePantryUrl()

const { data: detail, error, refresh } = await useAsyncData(
  `pantry-update-${id}`,
  () => api<PantryUpdateReviewDetail>(`/admin/pantry-updates/${id}`),
)

const status = computed(() => detail.value?.summary.status)
const hasDecision = computed(() => status.value === 'approved' || status.value === 'rejected')
const hasConflicts = computed(() => detail.value?.changes.some((c) => c.liveValue !== undefined) ?? false)
// Approved name or address changes aren't on the browse-by-city pages until the index is rebuilt.
const browseIndexStale = computed(
  () => status.value === 'approved' && detail.value!.changes.some((c) => c.target === 'name' || c.target === 'address'),
)

const SERVICE_CHANGE_COLORS: Record<ServiceChange['kind'], 'success' | 'error' | 'info'> = {
  added: 'success',
  removed: 'error',
  changed: 'info',
}
const SERVICE_FIELD_LABELS: Record<ServiceChange['fields'][number]['field'], string> = {
  name: 'Name',
  categoryDescription: 'Category',
  foodProgramTypeDescription: 'Program type',
  foodOfferings: 'Food offerings',
  notes: 'Notes',
  schedules: 'Hours',
}

const busy = ref(false)
const post = async (action: 'approve' | 'resend-email', done: string) => {
  busy.value = true
  try {
    const { emailSent } = await api<{ emailSent: boolean }>(`/admin/pantry-updates/${id}/${action}`, {
      method: 'POST',
      body: action === 'approve'
        ? { revision: detail.value!.revision, pantryUpdatedAt: detail.value!.pantryUpdatedAt }
        : undefined,
    })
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
</script>

<template>
  <div class="flex flex-col gap-4">
    <div>
      <UButton to="/pantry-updates" label="Pantry updates" icon="i-lucide-arrow-left" color="neutral" variant="link" class="px-0" />
    </div>
    <UAlert v-if="error" color="error" variant="subtle" :title="apiErrorMessage(error)" />

    <template v-if="detail">
      <div class="flex flex-wrap items-center gap-3">
        <h1 class="text-xl font-semibold">{{ detail.summary.title }}</h1>
        <UBadge :label="detail.summary.status" :color="UPDATE_STATUS_COLORS[detail.summary.status]" variant="subtle" />
        <ExternalLinkButton :to="pantryUrl(detail.pantryId)" label="View on site" />
        <UButton :to="`/claims/${detail.claimId}`" label="View claim" size="xs" color="neutral" variant="outline" />
      </div>
      <p class="text-sm text-(--ui-text-muted)">
        Submitted {{ formatDateTime(detail.summary.createdAt) }} by {{ detail.submitter.name }} · {{ detail.submitter.email }}
      </p>

      <UAlert v-if="!detail.pantryExists" color="warning" variant="subtle" title="This pantry no longer exists." />
      <UAlert
        v-if="detail.addressNotFound"
        color="warning"
        variant="subtle"
        title="The new address could not be geocoded."
        description="Approving will fail. Reject the update and ask for a corrected address."
      />
      <UAlert
        v-if="hasConflicts"
        color="warning"
        variant="subtle"
        title="The pantry changed after this update was submitted"
        description="Approving overwrites the live values shown below."
      />
      <UAlert
        v-if="browseIndexStale"
        color="warning"
        variant="subtle"
        title="Name or address changed"
        description="Re-run tools/sitemap so the browse-by-city pages show it."
      />

      <UCard v-for="c in detail.changes" :key="c.target">
        <template #header>
          <div class="flex items-center gap-3">
            <h2 class="font-semibold">{{ UPDATE_TARGET_LABELS[c.target] }}</h2>
            <UBadge v-if="c.liveValue !== undefined" label="Live value changed" color="warning" variant="subtle" />
          </div>
        </template>
        <div class="flex flex-col gap-5">
          <template v-if="c.services">
            <div v-for="(s, i) in c.services" :key="i" class="flex flex-col gap-2">
              <div class="flex items-center gap-2">
                <UBadge :label="s.kind" :color="SERVICE_CHANGE_COLORS[s.kind]" variant="subtle" size="sm" />
                <span class="text-sm font-medium">{{ s.name }}</span>
              </div>
              <OldNewValue
                v-for="f in s.fields"
                :key="f.field"
                :label="SERVICE_FIELD_LABELS[f.field]"
                :old-value="f.oldValue"
                :new-value="f.newValue"
              />
            </div>
          </template>
          <OldNewValue v-else :old-value="c.oldValue" :new-value="c.newValue" />
          <div v-if="c.liveValue !== undefined" class="flex flex-col gap-1">
            <div class="text-xs text-(--ui-text-muted)">Live now</div>
            <TargetValueView :value="c.liveValue" />
          </div>
        </div>
      </UCard>

      <UCard v-if="status !== 'pending'">
        <template #header><h2 class="font-semibold">Decision</h2></template>
        <dl class="grid grid-cols-[8rem_1fr] gap-y-1 text-sm">
          <dt class="text-(--ui-text-muted)">Status</dt>
          <dd>
            {{ detail.summary.status }} {{ formatDateTime(detail.summary.resolvedAt) }}
            <template v-if="status === 'void'">(the claim ended)</template>
          </dd>
          <dt class="text-(--ui-text-muted)">By</dt>
          <dd>{{ detail.summary.resolvedBy || '—' }}</dd>
          <template v-if="detail.message">
            <dt class="text-(--ui-text-muted)">Message</dt>
            <dd class="whitespace-pre-line">{{ detail.message }}</dd>
          </template>
          <template v-if="hasDecision">
            <dt class="text-(--ui-text-muted)">Email</dt>
            <dd><DecisionEmailStatus :email="detail.decisionEmail" :busy="busy" @resend="post('resend-email', 'Resend finished')" /></dd>
          </template>
        </dl>
      </UCard>

      <div v-if="status === 'pending'" class="flex justify-end gap-2">
        <UButton label="Reject" color="error" variant="outline" @click="rejectOpen = true" />
        <UButton label="Approve & publish" :disabled="!detail.pantryExists" :loading="busy" @click="post('approve', 'Update published')" />
      </div>
    </template>

    <RejectItemModal
      v-model:open="rejectOpen"
      :endpoint="`/admin/pantry-updates/${id}/reject`"
      title="Reject update"
      label="Reason or requested changes"
      help="Emailed to the user, who can edit the update and submit it again."
      @rejected="refresh()"
    />
  </div>
</template>
