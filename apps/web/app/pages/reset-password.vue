<script setup lang="ts">
import { PASSWORD_MAX, PASSWORD_MIN } from '@pantry-finder/shared'

usePageSeo({
  title: 'Reset Password',
  description: 'Choose a new PantryFinder password.',
  path: '/reset-password',
})
useSeoMeta({ robots: 'noindex' })

const { fetchMe, resetPassword } = useAuth()
const { fetchHearts } = useHearts()
const { show: showAuthModal } = useAuthModal()

const token = ref('')
const state = ref<'form' | 'invalid' | 'done'>('form')
const password = reactive({ next: '', confirm: '' })
const errors = reactive({ next: '', confirm: '', submit: '' })
const saving = ref(false)
const showPasswords = ref(false)
const passwordType = computed(() => (showPasswords.value ? 'text' : 'password'))

// SSR can't see the fragment.
function readToken() {
  token.value = new URLSearchParams(window.location.hash.slice(1)).get('token') ?? ''
  state.value = token.value ? 'form' : 'invalid'
}

onMounted(() => {
  readToken()
  window.addEventListener('hashchange', readToken)
})
onUnmounted(() => window.removeEventListener('hashchange', readToken))

async function onSubmit() {
  errors.submit = ''
  errors.next = password.next.length < PASSWORD_MIN ? `Use at least ${PASSWORD_MIN} characters.` : ''
  errors.confirm = password.confirm === password.next ? '' : "Passwords don't match."
  if (errors.next || errors.confirm) return

  saving.value = true
  try {
    await resetPassword(token.value, password.next)
    state.value = 'done'
    await fetchMe()
    await fetchHearts()
  } catch (err: any) {
    if (err?.data?.reason === 'INVALID_TOKEN') state.value = 'invalid'
    else errors.submit = err?.data?.error ?? 'Something went wrong. Please try again.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="min-h-[calc(100dvh-4rem-1px)] bg-[var(--cream-light)] font-sans">
    <div class="max-w-[480px] mx-auto px-6 pt-12 pb-20">
      <LogoMessage
        v-if="state === 'invalid'"
        class="form-section-card py-12"
        title="This link is invalid or has expired"
      >
        <button type="button" class="btn-primary btn--lg mt-7" @click="showAuthModal('login', 'forgot')">Request a New Link</button>
      </LogoMessage>

      <LogoMessage
        v-else-if="state === 'done'"
        class="form-section-card py-12"
        title="Your password is reset and you're signed in"
      >
        <NuxtLink to="/" class="btn-primary btn--lg mt-7">Find Pantries</NuxtLink>
      </LogoMessage>

      <form v-else class="form-section-card" novalidate @submit.prevent="onSubmit">
        <h1 class="account-heading">Choose a new password</h1>

        <div class="mb-[18px]">
          <label class="field-label field-label-required" for="rp-new">New password</label>
          <input
            id="rp-new"
            v-model="password.next"
            :type="passwordType"
            autocomplete="new-password"
            :maxlength="PASSWORD_MAX"
            class="form-input"
            :class="{ 'has-error': errors.next }"
            @input="errors.next = ''"
          />
          <p v-if="errors.next" class="field-error">{{ errors.next }}</p>
          <p v-else class="mt-1 text-xs text-[var(--text-soft)]">At least {{ PASSWORD_MIN }} characters.</p>
        </div>

        <div class="mb-[18px]">
          <label class="field-label field-label-required" for="rp-confirm">Confirm new password</label>
          <input
            id="rp-confirm"
            v-model="password.confirm"
            :type="passwordType"
            autocomplete="new-password"
            :maxlength="PASSWORD_MAX"
            class="form-input"
            :class="{ 'has-error': errors.confirm }"
            @input="errors.confirm = ''"
          />
          <p v-if="errors.confirm" class="field-error">{{ errors.confirm }}</p>
        </div>

        <label class="inline-flex items-center gap-2 mb-[18px] text-sm cursor-pointer text-[var(--text-mid)]">
          <input v-model="showPasswords" type="checkbox" class="accent-[var(--green-dark)] w-3.5 h-3.5" />
          Show passwords
        </label>

        <p v-if="errors.submit" class="alert-error text-sm rounded-[12px] px-4 py-3 mb-4">{{ errors.submit }}</p>

        <div class="account-actions">
          <button
            type="submit"
            :disabled="saving"
            class="btn-primary btn--lg disabled:opacity-50 disabled:cursor-not-allowed"
          >{{ saving ? 'Saving…' : 'Reset Password' }}</button>
        </div>
      </form>
    </div>

    <FooterSimple />
  </div>
</template>
