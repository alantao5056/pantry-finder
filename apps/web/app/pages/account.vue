<script setup lang="ts">
import { NAME_MAX, PASSWORD_MAX, PASSWORD_MIN } from '@pantry-finder/shared'

usePageSeo({
  title: 'Account Settings',
  description: 'Update your PantryFinder name and password.',
  path: '/account',
})
useSeoMeta({ robots: 'noindex' })

const { user, isLoggedIn, updateName, changePassword } = useAuth()
const { show: showAuthModal } = useAuthModal()

const profile = reactive({ firstName: '', lastName: '' })
const profileErrors = reactive({ firstName: false, lastName: false })
const profileStatus = reactive({ saving: false, saved: false, error: '' })

const password = reactive({ current: '', next: '', confirm: '' })
const passwordErrors = reactive({ current: '', next: '', confirm: '' })
const passwordStatus = reactive({ saving: false, saved: false, error: '' })
const showPasswords = ref(false)
const passwordType = computed(() => (showPasswords.value ? 'text' : 'password'))

function clearPasswords() {
  Object.assign(password, { current: '', next: '', confirm: '' })
  Object.assign(passwordErrors, { current: '', next: '', confirm: '' })
}

watch(() => user.value?.email, () => {
  profile.firstName = user.value?.firstName ?? ''
  profile.lastName = user.value?.lastName ?? ''
  Object.assign(profileErrors, { firstName: false, lastName: false })
  Object.assign(profileStatus, { saved: false, error: '' })
  Object.assign(passwordStatus, { saved: false, error: '' })
  clearPasswords()
}, { immediate: true })

async function submit(status: typeof profileStatus, action: () => Promise<unknown>) {
  status.saving = true
  try {
    await action()
    status.saved = true
  } catch (err: any) {
    if (err?.status === 401) {
      showAuthModal('login')
      status.error = 'Please sign in again to save your changes.'
    } else {
      status.error = err?.data?.error ?? 'Something went wrong. Please try again.'
    }
  } finally {
    status.saving = false
  }
}

async function onSaveProfile() {
  Object.assign(profileStatus, { saved: false, error: '' })
  const firstName = profile.firstName.trim()
  const lastName = profile.lastName.trim()
  profileErrors.firstName = !firstName
  profileErrors.lastName = !lastName
  if (!firstName || !lastName) return

  await submit(profileStatus, () => updateName(firstName, lastName))
}

async function onChangePassword() {
  Object.assign(passwordStatus, { saved: false, error: '' })
  passwordErrors.current = password.current ? '' : 'Current password is required.'
  passwordErrors.next = password.next.length < PASSWORD_MIN ? `Use at least ${PASSWORD_MIN} characters.` : ''
  passwordErrors.confirm = password.confirm === password.next ? '' : "Passwords don't match."
  if (passwordErrors.current || passwordErrors.next || passwordErrors.confirm) return

  await submit(passwordStatus, async () => {
    await changePassword(password.current, password.next)
    clearPasswords()
  })
}
</script>

<template>
  <div class="min-h-[calc(100dvh-4rem-1px)] bg-[var(--cream-light)] font-sans">
    <div class="crumb-bar">
      <nav class="crumb-row" aria-label="Breadcrumb">
        <NuxtLink to="/" class="crumb-link">Home</NuxtLink>
        <span class="crumb-sep">›</span>
        <span class="crumb-current">Account Settings</span>
      </nav>
    </div>

    <div class="bg-white border-b border-[var(--border-soft)]">
      <div class="max-w-[760px] mx-auto px-6 pt-10 pb-8">
        <h1 class="text-[clamp(26px,3.5vw,32px)] font-bold leading-tight text-[var(--text-dark)]">
          Account Settings
        </h1>
      </div>
    </div>

    <div class="max-w-[760px] mx-auto px-6 pt-8 pb-20">
      <LogoMessage
        v-if="!isLoggedIn"
        class="form-section-card py-12"
        title="Sign in to manage your account"
      >
        <button type="button" class="btn-primary btn--lg mt-7" @click="showAuthModal('login')">Sign In</button>
      </LogoMessage>

      <template v-else>
        <form class="form-section-card" novalidate @submit.prevent="onSaveProfile">
          <h2 class="account-heading">Profile</h2>

          <div class="mb-[18px]">
            <span class="field-label">Email</span>
            <p class="text-sm break-all text-[var(--text-dark)]">{{ user?.email }}</p>
          </div>

          <div class="grid sm:grid-cols-2 gap-x-4">
            <div class="mb-[18px]">
              <label class="field-label field-label-required" for="ac-first">First name</label>
              <input
                id="ac-first"
                v-model="profile.firstName"
                type="text"
                autocomplete="given-name"
                :maxlength="NAME_MAX"
                class="form-input"
                :class="{ 'has-error': profileErrors.firstName }"
                @input="profileErrors.firstName = false; profileStatus.saved = false"
              />
              <p v-if="profileErrors.firstName" class="field-error">First name is required.</p>
            </div>

            <div class="mb-[18px]">
              <label class="field-label field-label-required" for="ac-last">Last name</label>
              <input
                id="ac-last"
                v-model="profile.lastName"
                type="text"
                autocomplete="family-name"
                :maxlength="NAME_MAX"
                class="form-input"
                :class="{ 'has-error': profileErrors.lastName }"
                @input="profileErrors.lastName = false; profileStatus.saved = false"
              />
              <p v-if="profileErrors.lastName" class="field-error">Last name is required.</p>
            </div>
          </div>

          <p v-if="profileStatus.error" class="alert-error text-sm rounded-[12px] px-4 py-3 mb-4">{{ profileStatus.error }}</p>

          <div class="account-actions">
            <p role="status" class="account-saved">{{ profileStatus.saved ? 'Name updated.' : '' }}</p>
            <button
              type="submit"
              :disabled="profileStatus.saving"
              class="btn-primary btn--lg disabled:opacity-50 disabled:cursor-not-allowed"
            >{{ profileStatus.saving ? 'Saving…' : 'Save' }}</button>
          </div>
        </form>

        <form v-if="user?.hasPassword" class="form-section-card" novalidate @submit.prevent="onChangePassword">
          <h2 class="account-heading">Password</h2>

          <!-- For password managers -->
          <input type="text" autocomplete="username" :value="user.email" readonly hidden />

          <div class="mb-[18px]">
            <label class="field-label field-label-required" for="ac-current">Current password</label>
            <input
              id="ac-current"
              v-model="password.current"
              :type="passwordType"
              autocomplete="current-password"
              class="form-input"
              :class="{ 'has-error': passwordErrors.current }"
              @input="passwordErrors.current = ''; passwordStatus.saved = false"
            />
            <p v-if="passwordErrors.current" class="field-error">{{ passwordErrors.current }}</p>
          </div>

          <div class="mb-[18px]">
            <label class="field-label field-label-required" for="ac-new">New password</label>
            <input
              id="ac-new"
              v-model="password.next"
              :type="passwordType"
              autocomplete="new-password"
              :maxlength="PASSWORD_MAX"
              class="form-input"
              :class="{ 'has-error': passwordErrors.next }"
              @input="passwordErrors.next = ''; passwordStatus.saved = false"
            />
            <p v-if="passwordErrors.next" class="field-error">{{ passwordErrors.next }}</p>
            <p v-else class="mt-1 text-xs text-[var(--text-soft)]">At least {{ PASSWORD_MIN }} characters.</p>
          </div>

          <div class="mb-[18px]">
            <label class="field-label field-label-required" for="ac-confirm">Confirm new password</label>
            <input
              id="ac-confirm"
              v-model="password.confirm"
              :type="passwordType"
              autocomplete="new-password"
              :maxlength="PASSWORD_MAX"
              class="form-input"
              :class="{ 'has-error': passwordErrors.confirm }"
              @input="passwordErrors.confirm = ''; passwordStatus.saved = false"
            />
            <p v-if="passwordErrors.confirm" class="field-error">{{ passwordErrors.confirm }}</p>
          </div>

          <label class="inline-flex items-center gap-2 mb-[18px] text-sm cursor-pointer text-[var(--text-mid)]">
            <input v-model="showPasswords" type="checkbox" class="accent-[var(--green-dark)] w-3.5 h-3.5" />
            Show passwords
          </label>

          <p v-if="passwordStatus.error" class="alert-error text-sm rounded-[12px] px-4 py-3 mb-4">{{ passwordStatus.error }}</p>

          <div class="account-actions">
            <p role="status" class="account-saved">{{ passwordStatus.saved ? 'Password changed.' : '' }}</p>
            <button
              type="submit"
              :disabled="passwordStatus.saving"
              class="btn-primary btn--lg disabled:opacity-50 disabled:cursor-not-allowed"
            >{{ passwordStatus.saving ? 'Saving…' : 'Change Password' }}</button>
          </div>
        </form>

        <div v-else class="form-section-card">
          <h2 class="account-heading">Password</h2>
          <p class="text-sm text-[var(--text-mid)]">
            You sign in with Google or Microsoft, so there is no PantryFinder password to change.
          </p>
        </div>
      </template>
    </div>

    <FooterSimple />
  </div>
</template>
