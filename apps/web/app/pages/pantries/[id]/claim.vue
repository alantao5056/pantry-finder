<script setup lang="ts">
import {
  CLAIM_EXPLANATION_MAX,
  CLAIM_JOB_TITLE_MAX,
  CLAIM_PHONE_MAX,
  CLAIM_RELATIONSHIPS,
  CLAIM_RELATIONSHIP_LABELS,
  type ClaimRelationship,
  type Pantry,
} from '@pantry-finder/shared'

const route = useRoute()
const api = useApi()
const { user, isLoggedIn } = useAuth()
const { show: showAuthModal } = useAuthModal()

const id = extractPantryId(String(route.params.id))
const { data: pantry, error } = await useAsyncData(`claim-pantry-${id}`, () => api<Pantry>(`/pantries/${id}`))
if (!pantry.value) {
  const statusCode = (error.value as { statusCode?: number } | null)?.statusCode === 429 ? 429 : 404
  throw createError({
    statusCode,
    statusMessage: statusCode === 429 ? 'Too many requests' : 'Pantry not found',
    fatal: true,
  })
}

usePageSeo({
  title: () => `Claim ${pantry.value?.name ?? 'a Pantry'}`,
  description: 'Claim the pantry you run on PantryFinder.',
  path: () => `/pantries/${route.params.id}/claim`,
})
useSeoMeta({ robots: 'noindex' })

onMounted(() => { if (!isLoggedIn.value) showAuthModal('login') })

const form = reactive({
  relationship: '' as ClaimRelationship | '',
  jobTitle: '',
  phone: '',
  explanation: '',
})
const errors = reactive({ relationship: false, jobTitle: false, phone: false, explanation: false })
const submitting = ref(false)
const submitted = ref(false)
const serverError = ref('')

function validate(): boolean {
  errors.relationship = !form.relationship
  errors.jobTitle = !form.jobTitle.trim()
  errors.phone = form.phone.replace(/\D/g, '').length < 10
  errors.explanation = !form.explanation.trim()
  return !Object.values(errors).some(Boolean)
}

async function onSubmit() {
  serverError.value = ''
  if (!validate()) return

  submitting.value = true
  try {
    await api('/claims', { method: 'POST', body: { pantryId: id, ...form } })
    submitted.value = true
    if (user.value) user.value.hasClaims = true
    window.scrollTo({ top: 0, behavior: 'smooth' })
  } catch (err: any) {
    if (err?.status === 401) {
      showAuthModal('login')
      serverError.value = 'Please sign in again to submit your claim.'
    } else {
      serverError.value = err?.data?.error ?? 'Something went wrong. Please try again.'
    }
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div v-if="pantry" class="page-shell">
    <div class="crumb-bar">
      <nav class="crumb-row" aria-label="Breadcrumb">
        <NuxtLink to="/" class="crumb-link">Home</NuxtLink>
        <span class="crumb-sep">›</span>
        <NuxtLink :to="pantryPath(pantry)" class="crumb-link">{{ pantry.name }}</NuxtLink>
        <span class="crumb-sep">›</span>
        <span class="crumb-current">Claim</span>
      </nav>
    </div>

    <div class="page-band">
      <div class="page-column pt-10 pb-8">
        <h1 class="page-title mb-2">Claim {{ pantry.name }}</h1>
        <p class="detail-body">{{ pantry.address }}</p>
      </div>
    </div>

    <div class="page-column pt-8 pb-20">
      <LogoMessage
        v-if="submitted"
        class="form-section-card py-12"
        title="Thanks, we received your claim"
        message="We will review it and email you once a decision is made."
      >
        <NuxtLink to="/my-pantries" class="btn-primary btn--lg mt-7">Go to My Pantries</NuxtLink>
      </LogoMessage>

      <LogoMessage
        v-else-if="!isLoggedIn"
        class="form-section-card py-12"
        title="Sign in to claim this pantry"
        message="You need a free account so we can link the pantry to you."
      >
        <button type="button" class="btn-primary btn--lg mt-7" @click="showAuthModal('login')">Sign In</button>
      </LogoMessage>

      <form v-else class="form-section-card" novalidate @submit.prevent="onSubmit">
        <p class="form-note mb-[18px]">
          Tell us how you are connected to this pantry. We only use these details to review your claim; they are not
          shown publicly.
        </p>

        <div class="mb-[18px]">
          <label class="field-label field-label-required" for="cl-relationship">Your relationship to this pantry</label>
          <select
            id="cl-relationship"
            v-model="form.relationship"
            class="form-select"
            :class="{ 'has-error': errors.relationship }"
            @change="errors.relationship = false"
          >
            <option value="">Select one…</option>
            <option v-for="r in CLAIM_RELATIONSHIPS" :key="r" :value="r">{{ CLAIM_RELATIONSHIP_LABELS[r] }}</option>
          </select>
          <p v-if="errors.relationship" class="field-error">Please select your relationship.</p>
        </div>

        <div class="grid sm:grid-cols-2 gap-x-4">
          <div class="mb-[18px]">
            <label class="field-label field-label-required" for="cl-title">Job title or role</label>
            <input
              id="cl-title"
              v-model="form.jobTitle"
              type="text"
              autocomplete="organization-title"
              :maxlength="CLAIM_JOB_TITLE_MAX"
              class="form-input"
              :class="{ 'has-error': errors.jobTitle }"
              @input="errors.jobTitle = false"
            />
            <p v-if="errors.jobTitle" class="field-error">Job title or role is required.</p>
          </div>

          <div class="mb-[18px]">
            <label class="field-label field-label-required" for="cl-phone">Contact phone</label>
            <input
              id="cl-phone"
              v-model="form.phone"
              type="tel"
              autocomplete="tel"
              :maxlength="CLAIM_PHONE_MAX"
              class="form-input"
              :class="{ 'has-error': errors.phone }"
              @input="errors.phone = false"
            />
            <p v-if="errors.phone" class="field-error">Enter a phone number with area code.</p>
          </div>
        </div>

        <div class="mb-[18px]">
          <label class="field-label field-label-required" for="cl-explanation">How can we confirm this?</label>
          <textarea
            id="cl-explanation"
            v-model="form.explanation"
            rows="6"
            :maxlength="CLAIM_EXPLANATION_MAX"
            class="form-textarea"
            :class="{ 'has-error': errors.explanation }"
            placeholder="For example: a staff page that lists you, or the best way to reach you through the pantry."
            @input="errors.explanation = false"
          />
          <p v-if="errors.explanation" class="field-error">Please tell us how we can confirm your claim.</p>
        </div>

        <p v-if="serverError" class="alert-error text-sm rounded-[12px] px-4 py-3 mb-4">{{ serverError }}</p>

        <div class="flex justify-end">
          <button
            type="submit"
            :disabled="submitting"
            class="btn-primary btn--lg disabled:opacity-50 disabled:cursor-not-allowed"
          >{{ submitting ? 'Submitting…' : 'Submit Claim' }}</button>
        </div>
      </form>
    </div>

    <FooterSimple />
  </div>
</template>
