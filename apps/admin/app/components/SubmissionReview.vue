<script setup lang="ts">
import type {
  ApproveSubmissionResponse,
  PantryDraft,
  SendPublishedEmailResponse,
  SubmissionReviewDetail,
} from '@pantry-finder/shared'
import { isEmpty, stableStringify } from '@pantry-finder/shared'
import type { SubmittedFieldStatus } from '~/utils/format'

const props = defineProps<{ id: string }>()
const api = useApi()
const toast = useToast()
const pantryUrl = usePantryUrl()
const id = props.id

const { data: detail, error, refresh } = await useAsyncData(
  `submission-${id}`,
  () => api<SubmissionReviewDetail>(`/admin/submissions/${id}`),
)

// Editable working copy of the submitted pantry; reset whenever the detail reloads.
const draft = ref<PantryDraft | null>(null)
watch(detail, (d) => {
  draft.value = d ? JSON.parse(JSON.stringify(d.draft)) : null
}, { immediate: true })

const isPending = computed(() => detail.value?.summary.status === 'pending')

const FORM_FIELDS = [
  'name', 'address1', 'address2', 'city', 'state', 'zipCode', 'phone', 'website', 'contactName',
  'aboutUs', 'notes', 'schedules', 'services',
] as const satisfies readonly (keyof PantryDraft)[]

const providedCount = computed(() => FORM_FIELDS.filter((f) => !isEmpty(detail.value?.draft[f])).length)

const fieldStatus = (field: keyof PantryDraft): SubmittedFieldStatus => {
  const submitted = detail.value?.draft[field]
  const current = draft.value?.[field]
  const same = (isEmpty(submitted) && isEmpty(current)) || stableStringify(submitted) === stableStringify(current)
  if (!same) return 'edited'
  if (field === 'email') return 'not_on_form'
  return isEmpty(submitted) ? 'missing' : 'provided'
}

const systemFields = computed<{ label: string; value: string }[]>(() => {
  const d = detail.value
  if (!d) return []
  const s = d.system
  const onPublish = 'Set on publish'
  const crawl = s
    ? s.lastCrawledAt ? formatDateTime(s.lastCrawledAt) : s.lastCrawledAt === null ? 'Queued, not crawled yet' : 'Not in the crawl queue'
    : draft.value?.website ? 'Queued for crawling on publish' : 'Not queued (no website)'
  const sources = Object.entries(s?.fieldSources ?? {}).map(([field, p]) => `${field}: ${p!.source}`).join(', ')
  return [
    { label: 'Geohash', value: s ? s.geohash ?? '—' : onPublish },
    { label: 'Source', value: s ? s.source ?? '—' : 'user_submission (set on publish)' },
    { label: 'Submission ID', value: d.summary.id },
    { label: 'Pantry ID', value: d.pantryId ?? onPublish },
    { label: 'Import source ID', value: 'Not collected (bulk imports only)' },
    { label: 'Hours contact message', value: 'Not collected (bulk imports only)' },
    { label: 'Thanks count', value: String(s?.heartCount ?? 0) },
    { label: 'Field sources', value: s ? sources || '—' : onPublish },
    { label: 'Last crawled', value: crawl },
    { label: 'Created', value: s ? formatDateTime(s.createdAt) : onPublish },
    { label: 'Updated', value: s ? formatDateTime(s.updatedAt) : onPublish },
  ]
})

const coordinates = computed(() => detail.value?.system?.coordinates ?? detail.value?.location ?? null)
const mapUrl = computed(() =>
  coordinates.value
    ? `https://www.google.com/maps/search/?api=1&query=${coordinates.value.latitude},${coordinates.value.longitude}`
    : '',
)

const addressMapUrl = computed(() => {
  const d = draft.value
  if (!d) return ''
  const address = `${d.address1}, ${d.city}, ${d.state} ${d.zipCode}`
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
})

const approving = ref(false)

const approve = async () => {
  if (!draft.value) return
  approving.value = true
  try {
    const res = await api<ApproveSubmissionResponse>(`/admin/submissions/${id}/approve`, {
      method: 'POST',
      body: { draft: draft.value },
    })
    toast.add(
      res.emailSent
        ? { title: 'Pantry created', description: 'The submitter was emailed.', color: 'success' }
        : { title: 'Pantry created', description: 'The email to the submitter failed.', color: 'warning' },
    )
    await refresh()
  } catch (err) {
    toast.add({ title: 'Approve failed', description: apiErrorMessage(err), color: 'error' })
  } finally {
    approving.value = false
  }
}

const sendingEmail = ref(false)

const sendEmail = async () => {
  sendingEmail.value = true
  try {
    const res = await api<SendPublishedEmailResponse>(`/admin/submissions/${id}/send-published-email`, { method: 'POST' })
    toast.add(res.emailSent ? { title: 'Email sent', color: 'success' } : { title: 'Email failed', color: 'error' })
  } catch (err) {
    toast.add({ title: 'Email failed', description: apiErrorMessage(err), color: 'error' })
  } finally {
    sendingEmail.value = false
  }
  await refresh()
}

const rejectOpen = ref(false)
</script>

<template>
  <div class="flex flex-col gap-4">
    <UAlert v-if="error" color="error" variant="subtle" :title="apiErrorMessage(error)" />

    <template v-if="detail && draft">
      <div class="flex flex-wrap items-center gap-3">
        <h1 class="text-xl font-semibold">{{ detail.summary.title }}</h1>
        <UBadge :label="detail.summary.status" :color="REVIEW_STATUS_COLORS[detail.summary.status]" variant="subtle" />
        <span class="text-sm text-(--ui-text-muted)">Submitted {{ formatDateTime(detail.summary.createdAt) }}</span>
      </div>

      <UAlert
        v-if="detail.pantryId"
        color="success"
        variant="subtle"
        title="Pantry created"
        description="Re-run tools/sitemap so the new pantry shows up on the browse-by-city pages."
      >
        <template #actions>
          <ExternalLinkButton :to="pantryUrl(detail.pantryId)" label="View on site" />
          <UButton :to="`/pantries/${detail.pantryId}`" label="Edit pantry" size="xs" color="neutral" variant="outline" />
        </template>
      </UAlert>
      <UCard v-if="detail.pantryId">
        <template #header><h2 class="font-semibold">Approval</h2></template>
        <dl class="grid grid-cols-[8rem_1fr] gap-y-1 text-sm">
          <dt class="text-(--ui-text-muted)">Approved</dt>
          <dd>{{ formatDateTime(detail.summary.resolvedAt) }}</dd>
          <dt class="text-(--ui-text-muted)">Approved by</dt>
          <dd>{{ detail.summary.resolvedBy || '—' }}</dd>
          <dt class="text-(--ui-text-muted)">Submitter email</dt>
          <dd class="flex flex-wrap items-center gap-2">
            <span v-if="detail.publishedEmail?.status === 'sent'">Sent {{ formatDateTime(detail.publishedEmail.at) }}</span>
            <template v-else>
              <span v-if="detail.publishedEmail">
                Failed {{ formatDateTime(detail.publishedEmail.at) }}: {{ detail.publishedEmail.error }}
              </span>
              <span v-else>Not sent</span>
              <UButton
                :label="detail.publishedEmail ? 'Resend email' : 'Send email'"
                size="xs"
                color="neutral"
                variant="outline"
                :loading="sendingEmail"
                @click="sendEmail"
              />
            </template>
          </dd>
        </dl>
      </UCard>
      <UAlert
        v-if="detail.rejectionReason"
        color="neutral"
        variant="subtle"
        title="Rejected"
        :description="detail.rejectionReason"
      />

      <div class="grid lg:grid-cols-2 gap-4">
        <UCard>
          <template #header><h2 class="font-semibold">Submitter</h2></template>
          <dl class="grid grid-cols-[8rem_1fr] gap-y-1 text-sm">
            <dt class="text-(--ui-text-muted)">Name</dt>
            <dd>{{ detail.submitter.firstName }} {{ detail.submitter.lastName }}</dd>
            <dt class="text-(--ui-text-muted)">Email</dt>
            <dd>{{ detail.submitter.email }}</dd>
            <dt class="text-(--ui-text-muted)">Relationship</dt>
            <dd>{{ detail.submitter.relationship }}</dd>
            <dt class="text-(--ui-text-muted)">Account</dt>
            <dd>{{ detail.submitter.accountEmail || 'Not logged in' }}</dd>
          </dl>
        </UCard>

        <UCard>
          <template #header><h2 class="font-semibold">Possible duplicates</h2></template>
          <UAlert
            v-if="!detail.location"
            color="warning"
            variant="subtle"
            title="The submitted address could not be geocoded."
            description="Approving will fail until the address is corrected."
          />
          <p v-else-if="detail.nearby.length === 0" class="text-sm text-(--ui-text-muted)">
            No existing pantry within 100 m.
          </p>
          <ul v-else class="flex flex-col gap-2 text-sm">
            <li v-for="p in detail.nearby" :key="p.id">
              <ULink :to="pantryUrl(p.id)" target="_blank" class="font-medium">{{ p.name }}</ULink>
              <div class="text-(--ui-text-muted)">{{ p.address }} · {{ p.distanceMeters }} m</div>
            </li>
          </ul>
        </UCard>
      </div>

      <UCard>
        <template #header>
          <div class="flex flex-wrap items-center gap-3">
            <h2 class="font-semibold">Pantry</h2>
            <span class="text-sm text-(--ui-text-muted)">Provided {{ providedCount }} of {{ FORM_FIELDS.length }} form fields</span>
            <ExternalLinkButton :to="addressMapUrl" label="Address on Google Maps" class="ml-auto" />
          </div>
        </template>
        <fieldset :disabled="!isPending" class="flex flex-col gap-4">
          <div class="grid md:grid-cols-3 gap-3">
            <UFormField v-for="f in PANTRY_TEXT_FIELDS" :key="f.key" :label="f.label" :required="f.required">
              <template #hint><SubmittedFieldBadge :status="fieldStatus(f.key)" /></template>
              <UInput v-model="draft[f.key]" class="w-full" />
            </UFormField>
          </div>
          <UFormField label="About">
            <template #hint><SubmittedFieldBadge :status="fieldStatus('aboutUs')" /></template>
            <UTextarea v-model="draft.aboutUs" :rows="3" autoresize class="w-full" />
          </UFormField>
          <UFormField label="Notes" help="Shown publicly as &quot;Good to Know&quot;. Remove anything meant only for reviewers.">
            <template #hint><SubmittedFieldBadge :status="fieldStatus('notes')" /></template>
            <UTextarea v-model="draft.notes" :rows="2" autoresize class="w-full" />
          </UFormField>
          <UFormField label="Operating hours (pantry-level)">
            <template #hint><SubmittedFieldBadge :status="fieldStatus('schedules')" /></template>
            <ScheduleEditor v-model="draft.schedules" />
          </UFormField>
          <UFormField label="Services">
            <template #hint><SubmittedFieldBadge :status="fieldStatus('services')" /></template>
            <ServicesEditor v-model="draft.services" show-missing />
          </UFormField>
        </fieldset>
      </UCard>

      <UCard>
        <template #header><h2 class="font-semibold">System fields</h2></template>
        <dl class="grid grid-cols-[11rem_1fr] gap-y-1 text-sm">
          <dt class="text-(--ui-text-muted)">Coordinates</dt>
          <dd>
            <template v-if="coordinates">
              <ULink :to="mapUrl" target="_blank" class="font-medium">
                {{ coordinates.latitude }}, {{ coordinates.longitude }}
              </ULink>
            </template>
            <template v-else>Not found</template>
            <p v-if="isPending" class="text-xs text-(--ui-text-muted)">
              From the submitted address; recalculated from the final address on approval.
            </p>
          </dd>
          <template v-for="f in systemFields" :key="f.label">
            <dt class="text-(--ui-text-muted)">{{ f.label }}</dt>
            <dd class="break-words min-w-0">{{ f.value }}</dd>
          </template>
        </dl>
      </UCard>

      <div v-if="isPending" class="flex justify-end gap-2">
        <UButton label="Reject" color="error" variant="outline" @click="rejectOpen = true" />
        <UButton label="Approve & create pantry" :loading="approving" @click="approve" />
      </div>
    </template>

    <RejectItemModal v-model:open="rejectOpen" :endpoint="`/admin/submissions/${id}/reject`" title="Reject submission" @rejected="refresh()" />
  </div>
</template>
