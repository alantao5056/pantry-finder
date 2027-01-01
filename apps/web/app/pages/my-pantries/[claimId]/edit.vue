<script setup lang="ts">
import type { PantryUpdateDraft, PantryUpdateForm } from '@pantry-finder/shared'
import { US_STATES } from '@pantry-finder/shared'

const claimId = String(useRoute().params.claimId)
const api = useApi()
const { isLoggedIn } = useAuth()
const { show: showAuthModal } = useAuthModal()

usePageSeo({
  title: 'Update Pantry',
  description: 'Update the information of a pantry you claimed on PantryFinder.',
  path: `/my-pantries/${claimId}/edit`,
})
useSeoMeta({ robots: 'noindex' })

const { data, error, status, refresh } = await useAsyncData(
  `pantry-update-${claimId}`,
  async () => (isLoggedIn.value ? await api<PantryUpdateForm>(`/claims/${claimId}/update`) : null),
  { watch: [isLoggedIn] },
)
const loadError = computed(() => {
  const code = (error.value as { statusCode?: number } | null)?.statusCode
  if (code === 404) return 'We could not find this pantry'
  return code === 409 ? 'You can only update a pantry with an approved claim' : 'Could not load this pantry'
})

const form = ref<PantryForm | null>(null)
// Remounts the editors when the form is replaced.
const formKey = ref(0)
const errors = reactive<Record<string, boolean>>({})
const attempted = ref(false)
const submitting = ref(false)
const submitted = ref(false)
const serverError = ref('')

function load(draft: PantryUpdateDraft) {
  form.value = draftToForm(draft)
  formKey.value++
  for (const field of Object.keys(errors)) errors[field] = false
  attempted.value = false
  serverError.value = ''
}
watch(data, (d) => { if (d) load(d.draft) }, { immediate: true })

const invalid = computed(() => {
  if (!form.value) return false
  const { schedules, services } = form.value
  return (
    Object.values(errors).some(Boolean) ||
    !schedules.every(isScheduleRowValid) ||
    !services.every((s) => s.name.trim() && s.schedules.every(isScheduleRowValid))
  )
})

function validate(): boolean {
  attempted.value = true
  const { details } = form.value!
  for (const field of ['name', 'street', 'city', 'zipCode'] as const) errors[field] = !details[field].trim()
  errors.state = !(details.state.trim().toLowerCase() in US_STATES)
  return !invalid.value
}

const FORM_FIELDS: Record<string, string> = { address1: 'street', email: 'publicEmail' }
const API_FIELD_LABELS: Record<string, string> = {
  name: 'name', address1: 'street address', address2: 'suite', city: 'city', state: 'state', zipCode: 'ZIP code',
  phone: 'phone', email: 'email', website: 'website', aboutUs: 'about', contactName: 'contact person',
  notes: 'notes', schedules: 'operating hours', services: 'services',
}
const DETAIL_FIELDS = ['name', 'address1', 'city', 'state', 'zipCode', 'email', 'website']

async function onSubmit() {
  serverError.value = ''
  if (!validate()) {
    window.scrollTo({ top: 0, behavior: 'smooth' })
    return
  }
  submitting.value = true
  try {
    await api(`/claims/${claimId}/update`, {
      method: 'PUT',
      body: { draft: formToDraft(form.value!), baseUpdatedAt: data.value?.baseUpdatedAt },
    })
    submitted.value = true
    window.scrollTo({ top: 0, behavior: 'smooth' })
  } catch (err: any) {
    const fields: string[] = err?.data?.fields ?? []
    for (const f of fields) if (DETAIL_FIELDS.includes(f)) errors[FORM_FIELDS[f] ?? f] = true
    if (err?.status === 401) {
      showAuthModal('login')
      serverError.value = 'Please sign in again to submit your update.'
    } else if (fields.length) {
      serverError.value = `Please check: ${fields.map((f) => API_FIELD_LABELS[f] ?? f).join(', ')}. Values may be too long or not valid.`
    } else {
      serverError.value = err?.data?.error ?? 'Something went wrong. Please try again.'
    }
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="page-shell">
    <div class="crumb-bar">
      <nav class="crumb-row" aria-label="Breadcrumb">
        <NuxtLink to="/" class="crumb-link">Home</NuxtLink>
        <span class="crumb-sep">›</span>
        <NuxtLink to="/my-pantries" class="crumb-link">My Pantries</NuxtLink>
        <span class="crumb-sep">›</span>
        <span class="crumb-current">Update</span>
      </nav>
    </div>

    <div class="page-band">
      <div class="page-column pt-10 pb-8">
        <h1 class="page-title mb-2">Update {{ data?.pantryName ?? 'pantry' }}</h1>
        <p class="detail-body">We review every update before it goes live.</p>
      </div>
    </div>

    <div class="page-column pt-8 pb-20">
      <LogoMessage
        v-if="submitted"
        class="form-section-card py-12"
        title="Thanks, we received your update"
        message="We will review it and email you once a decision is made."
      >
        <NuxtLink to="/my-pantries" class="btn-primary btn--lg mt-7">Go to My Pantries</NuxtLink>
      </LogoMessage>

      <LogoMessage v-else-if="!isLoggedIn" class="form-section-card py-12" title="Sign in to update your pantry">
        <button type="button" class="btn-primary btn--lg mt-7" @click="showAuthModal('login')">Sign In</button>
      </LogoMessage>

      <LogoMessage v-else-if="error" class="form-section-card py-12" :title="loadError">
        <div class="flex gap-3 mt-7">
          <button type="button" class="btn-secondary btn--lg" @click="refresh()">Try Again</button>
          <NuxtLink to="/my-pantries" class="btn-primary btn--lg">My Pantries</NuxtLink>
        </div>
      </LogoMessage>

      <LogoMessage v-else-if="!form || !data" class="form-section-card py-12" :title="status === 'pending' ? 'Loading…' : 'Could not load this pantry'" />

      <form v-else :key="formKey" novalidate @submit.prevent="onSubmit">
        <section v-if="data.update" class="detail-callout mb-5">
          <h2 class="detail-callout-title">
            {{ data.update.status === 'rejected' ? 'Your last update needs changes' : 'Your update is under review' }}
          </h2>
          <p class="detail-body whitespace-pre-line">{{
            data.update.status === 'rejected'
              ? data.update.message
              : 'This form shows what you submitted. Submitting again replaces it.'
          }}</p>
          <button type="button" class="btn-secondary btn--sm mt-3" @click="load(data.current)">
            Start over from the live information
          </button>
        </section>

        <p v-if="attempted && invalid" class="alert-error text-sm rounded-[12px] px-4 py-3 mb-4">
          Please complete the fields marked in red. Each time slot needs a day, open, and close time, and each service
          needs a name.
        </p>

        <PantryDetailsFields :details="form.details" :errors="errors" with-email tall-text />

        <section class="form-section-card">
          <div class="form-section-head">
            <div>
              <div class="form-section-title">Operating Hours</div>
              <div class="form-section-sub">General pantry hours. Service-specific hours go with each service below.</div>
            </div>
          </div>
          <ScheduleRowsEditor v-model="form.schedules" add-label="Add a time slot" :show-errors="attempted" />
        </section>

        <section class="form-section-card">
          <div class="form-section-head">
            <div>
              <div class="form-section-title">Services</div>
              <div class="form-section-sub">Each service the pantry runs, with its food types and its own hours</div>
            </div>
          </div>
          <PantryServicesEditor v-model="form.services" :show-errors="attempted" />
        </section>

        <p v-if="serverError" class="alert-error text-sm rounded-[12px] px-4 py-3 mb-4">{{ serverError }}</p>

        <div class="flex justify-end">
          <button
            type="submit"
            :disabled="submitting"
            class="btn-primary btn--lg disabled:opacity-50 disabled:cursor-not-allowed"
          >{{ submitting ? 'Submitting…' : 'Submit for Review' }}</button>
        </div>
      </form>
    </div>

    <FooterSimple />
  </div>
</template>
