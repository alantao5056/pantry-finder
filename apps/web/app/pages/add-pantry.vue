<script setup lang="ts">
import { US_STATES } from '@pantry-finder/shared'

const api = useApi()
const { user } = useAuth()

usePageSeo({
  title: 'Add a Food Pantry',
  description:
    'Know a food pantry that isn’t listed on PantryFinder yet? Share what you know and our team will review and publish it so more families can find free food near them.',
  path: '/add-pantry',
})

const RELATIONSHIPS = [
  'Pantry Staff / Operator', 'Volunteer', 'Community Member', 'Neighbor / Friend', 'Other',
]

const isValidState = (s: string) => s.trim().toLowerCase() in US_STATES

// ── Form state ────────────────────────────────────────────────────────────
const form = reactive({
  name: '',
  street: '',
  address2: '',
  city: '',
  state: '',
  zipCode: '',
  about: '',
  notes: '',
  phone: '',
  website: '',
  contactName: '',
  firstName: '',
  lastName: '',
  email: '',
  relationship: '',
})

// Pantry-level operating hours (top-level PantryDocument.schedules).
const schedules = ref<ScheduleRow[]>([])

// Services — each with its own foods + schedules (PantryDocument.services).
const services = ref<ServiceRow[]>([])

// Prefill submitter info for logged-in users (still editable + required).
watchEffect(() => {
  if (!user.value) return
  if (!form.firstName) form.firstName = user.value.firstName ?? ''
  if (!form.lastName) form.lastName = user.value.lastName ?? ''
  if (!form.email) form.email = user.value.email ?? ''
})

// ── Validation ────────────────────────────────────────────────────────────
const REQUIRED = ['name', 'street', 'city', 'state', 'zipCode', 'firstName', 'lastName', 'email', 'relationship'] as const
type RequiredField = (typeof REQUIRED)[number]
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const errors = reactive<Record<string, boolean>>({})
const attempted = ref(false)
const submitting = ref(false)
const submitted = ref(false)
const serverError = ref<string | null>(null)

const hasTextErrors = computed(() => Object.values(errors).some(Boolean))

const allSchedulesValid = computed(() =>
  schedules.value.every(isScheduleRowValid) &&
  services.value.every((s) => s.schedules.every(isScheduleRowValid)),
)
// Every added service must be named.
const allServicesValid = computed(() => services.value.every((s) => s.name.trim() !== ''))

const formInvalid = computed(
  () => attempted.value && (hasTextErrors.value || !allSchedulesValid.value || !allServicesValid.value),
)

function clearError(field: string) {
  if (errors[field]) errors[field] = false
}

function validate(): boolean {
  attempted.value = true
  for (const f of REQUIRED) {
    errors[f] = form[f as RequiredField].trim() === ''
  }
  if (!errors.email && !EMAIL_RE.test(form.email.trim())) errors.email = true
  if (!errors.state && !isValidState(form.state)) errors.state = true
  return !hasTextErrors.value && allSchedulesValid.value && allServicesValid.value
}

// ── Submit ────────────────────────────────────────────────────────────────
async function onSubmit() {
  serverError.value = null
  if (!validate()) {
    window.scrollTo({ top: 0, behavior: 'smooth' })
    return
  }

  submitting.value = true
  try {
    await api('/pantries/submissions', {
      method: 'POST',
      body: {
        name: form.name,
        street: form.street,
        address2: form.address2,
        city: form.city,
        state: form.state,
        zipCode: form.zipCode,
        about: form.about,
        notes: form.notes,
        phone: form.phone,
        website: form.website,
        contactName: form.contactName,
        schedules: schedules.value,
        services: services.value.map((s) => ({
          name: s.name,
          category: s.category,
          program: s.program,
          foods: s.foods,
          notes: s.notes,
          schedules: s.schedules,
        })),
        firstName: form.firstName,
        lastName: form.lastName,
        email: form.email,
        relationship: form.relationship,
      },
    })
    submitted.value = true
    window.scrollTo({ top: 0, behavior: 'smooth' })
  } catch (err: any) {
    serverError.value =
      err?.data?.message ?? err?.data?.error ?? 'Something went wrong submitting the pantry. Please try again.'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="min-h-[calc(100dvh-4rem-1px)] flex flex-col" style="background: var(--cream-light);">
    <!-- ── Success state ──────────────────────────────────────────────── -->
    <div
      v-if="submitted"
      class="flex-1 flex items-center justify-center px-6 py-20"
    >
      <LogoMessage
        class="max-w-[520px] w-full"
        title="Thank you for your submission!"
        :message="[
          'We have received the pantry information you provided. Our team will review it and, once approved, publish it on PantryFinder.',
          'This usually takes 3–5 business days. We may reach out using the contact details you provided if we have any questions.',
        ]"
      >
        <NuxtLink to="/" class="btn-primary btn--lg mt-7">Back to Home</NuxtLink>
      </LogoMessage>
    </div>

    <!-- ── Form ──────────────────────────────────────────────────────────── -->
    <template v-else>
      <!-- Header -->
      <div class="bg-white border-b" style="border-color: var(--border-soft);">
        <div class="max-w-[760px] mx-auto px-6 pt-10 pb-8">
          <h1 class="text-[clamp(26px,3.5vw,32px)] font-bold leading-tight mb-2" style="color: var(--text-dark);">
            Add a Pantry
          </h1>
          <p class="text-[15px] leading-relaxed max-w-[540px]" style="color: var(--text-mid);">
            Know a food pantry that isn’t listed yet? Share what you know and our team will
            review and publish it. The more detail you provide, the better.
          </p>
        </div>
      </div>

      <form class="w-full max-w-[760px] mx-auto px-6 pt-8 pb-20" @submit.prevent="onSubmit">
        <!-- Validation banner -->
        <div
          v-if="formInvalid"
          class="alert-error alert-error--outlined flex items-center gap-3 rounded-[14px] px-5 py-3.5 mb-6"
        >
          <UIcon name="i-lucide-info" class="size-[18px] shrink-0 text-[var(--danger)]" />
          <span class="text-sm font-medium">
            Please complete the required fields marked with a red asterisk (*). Each time slot needs a
            day, open, and close time, and each service needs a name.
          </span>
        </div>

        <PantryDetailsFields :details="form" :errors="errors" />

        <!-- Operating Hours (pantry-level) -->
        <section class="form-section-card">
          <div class="form-section-head">
            <div>
              <div class="form-section-title">Operating Hours</div>
              <div class="form-section-sub">General pantry hours. Service-specific hours can be added per service below.</div>
            </div>
          </div>

          <ScheduleRowsEditor v-model="schedules" add-label="Add a time slot" :show-errors="attempted" />

          <div class="mt-3.5 px-4 py-3 rounded-[12px] border border-[var(--accent-border)] bg-[var(--accent-wash)]">
            <p class="text-xs leading-relaxed text-[var(--accent-text)]">
              <strong>Tip:</strong> For appointment-only slots, add a note in the Notes field.
            </p>
          </div>
        </section>

        <!-- Services -->
        <section class="form-section-card">
          <div class="form-section-head">
            <div>
              <div class="form-section-title">Services</div>
              <div class="form-section-sub">Add each service the pantry runs, with its food types and its own hours</div>
            </div>
          </div>
          <PantryServicesEditor v-model="services" :show-errors="attempted" />
        </section>

        <!-- Your Information -->
        <section class="form-section-card">
          <div class="form-section-head">
            <div>
              <div class="form-section-title">Your Information</div>
              <div class="form-section-sub">Required so we can verify the listing and follow up if needed</div>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mb-[18px]">
            <div>
              <label class="field-label field-label-required" for="ap-first">First Name</label>
              <input
                id="ap-first"
                v-model="form.firstName"
                type="text"
                autocomplete="given-name"
                placeholder="Jane"
                class="form-input"
                :class="{ 'has-error': errors.firstName }"
                @input="clearError('firstName')"
              />
              <p v-if="errors.firstName" class="field-error">First name is required.</p>
            </div>
            <div>
              <label class="field-label field-label-required" for="ap-last">Last Name</label>
              <input
                id="ap-last"
                v-model="form.lastName"
                type="text"
                autocomplete="family-name"
                placeholder="Smith"
                class="form-input"
                :class="{ 'has-error': errors.lastName }"
                @input="clearError('lastName')"
              />
              <p v-if="errors.lastName" class="field-error">Last name is required.</p>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label class="field-label field-label-required" for="ap-email">Your Email</label>
              <input
                id="ap-email"
                v-model="form.email"
                type="email"
                autocomplete="email"
                placeholder="jane@example.com"
                class="form-input"
                :class="{ 'has-error': errors.email }"
                @input="clearError('email')"
              />
              <p v-if="errors.email" class="field-error">A valid email address is required.</p>
            </div>
            <div>
              <label class="field-label field-label-required" for="ap-rel">Your Relationship to This Pantry</label>
              <select
                id="ap-rel"
                v-model="form.relationship"
                class="form-select"
                :class="{ 'has-error': errors.relationship }"
                @change="clearError('relationship')"
              >
                <option value="">Select one…</option>
                <option v-for="r in RELATIONSHIPS" :key="r" :value="r">{{ r }}</option>
              </select>
              <p v-if="errors.relationship" class="field-error">Please select your relationship.</p>
            </div>
          </div>
        </section>

        <!-- Submit -->
        <p
          v-if="serverError"
          class="alert-error text-sm rounded-[12px] px-4 py-3 mb-4"
        >{{ serverError }}</p>

        <div class="flex items-center justify-between gap-4 flex-wrap mt-2">
          <p class="text-[13px] leading-relaxed max-w-[400px]" style="color: var(--text-soft);">
            Fields marked <span class="text-[var(--danger)]">*</span> are required. All other information is
            optional but helps us publish accurate listings faster.
          </p>
          <button
            type="submit"
            :disabled="submitting"
            class="btn-primary btn--lg disabled:opacity-50 disabled:cursor-not-allowed"
          >{{ submitting ? 'Submitting…' : 'Submit Pantry' }}</button>
        </div>
      </form>
    </template>

    <FooterSimple />
  </div>
</template>
