<script setup lang="ts">
import { PASSWORD_MAX, PASSWORD_MIN } from '@pantry-finder/shared'

const api = useApi()
const { open, tab, step, hide } = useAuthModal()
const { fetchMe, requestPasswordReset } = useAuth()
const { fetchHearts } = useHearts()
const { renderGoogleButton, enabled: googleEnabled } = useGoogleAuth()
const { signIn: microsoftSignIn, enabled: microsoftEnabled } = useMicrosoftAuth()

const email = ref('')
const password = ref('')
const firstName = ref('')
const lastName = ref('')
const error = ref<string | null>(null)
const submitting = ref(false)
const showPassword = ref(false)
const googleBtn = ref<HTMLElement | null>(null)
const code = ref('')
const notice = ref<string | null>(null)
const resendIn = ref(0)
let resendTimer: ReturnType<typeof setInterval> | null = null

const RESEND_COOLDOWN_SEC = 60

// Social provider matching the typed email's domain.
const emailProvider = computed<'google' | 'microsoft' | null>(() => {
  const domain = email.value.trim().toLowerCase().split('@')[1] ?? ''
  if (domain === 'gmail.com') return 'google'
  if (/^(outlook|hotmail|live)\.|^msn\.com$/.test(domain)) return 'microsoft'
  return null
})

// The verify step only offers the matching provider.
const showGoogle = computed(() => googleEnabled && (step.value === 'form' || (step.value === 'verify' && emailProvider.value === 'google')))
const showMicrosoft = computed(() => microsoftEnabled && (step.value === 'form' || (step.value === 'verify' && emailProvider.value === 'microsoft')))

const submitLabel = computed(() => {
  if (step.value === 'verify') return submitting.value ? 'Verifying…' : 'Verify'
  if (step.value === 'forgot') return submitting.value ? 'Sending…' : 'Send Reset Link'
  if (submitting.value) {
    return tab.value === 'login' ? 'Signing in…' : 'Creating account…'
  }
  return tab.value === 'login' ? 'Sign In' : 'Create Account'
})

const heading = computed(() => {
  if (step.value === 'verify' || step.value === 'sent') return 'Check your email'
  if (step.value === 'forgot') return 'Reset your password'
  return tab.value === 'login' ? 'Welcome back' : 'Join the community'
})

const subheading = computed(() => {
  if (step.value === 'verify') return `Enter the 6-digit code we sent to ${email.value}`
  if (step.value === 'forgot') return "We'll email you a link to choose a new one"
  if (step.value === 'sent') return `If ${email.value} has an account, we sent a reset link to it`
  return tab.value === 'login' ? 'Sign in to save pantries & leave reviews' : 'Free forever, no strings attached'
})

function stopResendTimer() {
  if (resendTimer) clearInterval(resendTimer)
  resendTimer = null
}

function startResendTimer() {
  stopResendTimer()
  resendIn.value = RESEND_COOLDOWN_SEC
  resendTimer = setInterval(() => {
    resendIn.value -= 1
    if (resendIn.value <= 0) stopResendTimer()
  }, 1000)
}

function enterEmailedStep(next: 'verify' | 'sent') {
  step.value = next
  code.value = ''
  error.value = null
  notice.value = null
  startResendTimer()
}

function goToStep(next: 'form' | 'forgot') {
  step.value = next
  code.value = ''
  error.value = null
  notice.value = null
  stopResendTimer()
}

async function onResend() {
  if (resendIn.value > 0) return
  error.value = null
  try {
    if (step.value === 'sent') {
      await requestPasswordReset(email.value)
      notice.value = 'If the account exists, a new link is on its way.'
    } else {
      await api('/auth/resend-verification', { method: 'POST', body: { email: email.value } })
      notice.value = 'A new code is on its way.'
    }
    startResendTimer()
  } catch (err: any) {
    error.value = err?.data?.error ?? 'Could not resend the email'
  }
}

async function onSignedIn() {
  close()
  await fetchMe()
  await fetchHearts()
}

function resetForm() {
  email.value = ''
  password.value = ''
  firstName.value = ''
  lastName.value = ''
  error.value = null
  submitting.value = false
  showPassword.value = false
  step.value = 'form'
  code.value = ''
  notice.value = null
  stopResendTimer()
}

function switchTab(next: 'login' | 'register') {
  if (tab.value === next) return
  tab.value = next
  error.value = null
  submitting.value = false
}

function close() {
  hide()
}

async function onGoogleCredential(idToken: string) {
  error.value = null
  submitting.value = true
  try {
    await api('/auth/google', { method: 'POST', body: { idToken } })
    await onSignedIn()
  } catch (err: any) {
    error.value = err?.data?.error ?? 'Google sign-in failed'
  } finally {
    submitting.value = false
  }
}

async function onMicrosoftClick() {
  error.value = null
  submitting.value = true
  try {
    const idToken = await microsoftSignIn()
    if (!idToken) return
    await api('/auth/microsoft', { method: 'POST', body: { idToken } })
    await onSignedIn()
  } catch (err: any) {
    error.value = err?.data?.error ?? 'Microsoft sign-in failed'
  } finally {
    submitting.value = false
  }
}

watch(open, (isOpen) => {
  if (!isOpen) resetForm()
})

// Render the Google button whenever its container (v-if) is mounted.
watch(googleBtn, (el) => {
  if (el) renderGoogleButton(el, onGoogleCredential)
})

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') close()
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
})
onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  stopResendTimer()
})

async function onSubmit() {
  error.value = null
  notice.value = null
  submitting.value = true
  try {
    if (step.value === 'verify') {
      await api('/auth/verify-email', {
        method: 'POST',
        body: { email: email.value, code: code.value },
      })
      await onSignedIn()
    } else if (step.value === 'forgot') {
      await requestPasswordReset(email.value)
      enterEmailedStep('sent')
    } else if (tab.value === 'login') {
      await api('/auth/login', {
        method: 'POST',
        body: { email: email.value, password: password.value },
      })
      await onSignedIn()
    } else {
      await api('/auth/register', {
        method: 'POST',
        body: {
          email: email.value,
          firstName: firstName.value,
          lastName: lastName.value,
          password: password.value,
        },
      })
      enterEmailedStep('verify')
    }
  } catch (err: any) {
    if (err?.data?.reason === 'EMAIL_NOT_VERIFIED') {
      enterEmailedStep('verify')
      return
    }
    const fallback = step.value === 'verify' ? 'Verification failed' : step.value === 'forgot' ? 'Could not send the link' : tab.value === 'login' ? 'Login failed' : 'Registration failed'
    error.value = err?.data?.error ?? fallback
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="modal-backdrop">
      <div
        class="modal-card max-w-[400px] animate-pop-in"
        role="dialog"
        aria-modal="true"
      >
        <!-- Close button -->
        <button
          type="button"
          aria-label="Close"
          class="btn-icon modal-close"
          @click="close"
        >×</button>

        <div class="px-8 pt-9 pb-8">
          <!-- Header -->
          <div class="flex items-center gap-4 mb-7">
            <img src="/logo.png" alt="PantryFinder logo" class="w-16 h-16 object-contain shrink-0" />
            <div>
              <h2 class="font-semibold text-[22px] mb-1.5" style="color: var(--text-dark);">
                {{ heading }}
              </h2>
              <p class="text-[14px]" style="color: var(--text-soft);">
                {{ subheading }}
              </p>
            </div>
          </div>

          <!-- Social sign-in -->
          <template v-if="showGoogle || showMicrosoft">
            <p v-if="step === 'verify'" class="form-note text-center mb-3">
              Using {{ showGoogle ? 'Gmail' : 'Outlook' }}? Sign in directly, no code needed.
            </p>
            <div class="flex flex-col gap-2.5">
              <div v-if="showGoogle" ref="googleBtn" class="flex justify-center [color-scheme:light]" />
              <button
                v-if="showMicrosoft"
                type="button"
                :disabled="submitting"
                class="btn-social"
                @click="onMicrosoftClick"
              >
                <svg width="18" height="18" viewBox="0 0 21 21" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                  <rect x="1" y="1" width="9" height="9" fill="#f25022" />
                  <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
                  <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
                  <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
                </svg>
                Continue with Microsoft
              </button>
            </div>
            <div class="or-divider">or</div>
          </template>

          <!-- Form -->
          <form class="flex flex-col gap-3" @submit.prevent="onSubmit">
            <input
              v-if="step === 'verify'"
              v-model="code"
              type="text"
              inputmode="numeric"
              autocomplete="one-time-code"
              pattern="[0-9]{6}"
              maxlength="6"
              required
              placeholder="6-digit code"
              class="form-input text-center tracking-[0.4em]"
            />
            <p v-if="step === 'verify' || step === 'sent'" class="form-note">
              Don't see the email? Check your <strong>spam</strong> or <strong>junk</strong> folder.
            </p>

            <template v-if="step === 'form' && tab === 'register'">
              <input
                v-model="firstName"
                type="text"
                autocomplete="given-name"
                required
                placeholder="First name"
                class="form-input"
              />
              <input
                v-model="lastName"
                type="text"
                autocomplete="family-name"
                required
                placeholder="Last name"
                class="form-input"
              />
            </template>

            <input
              v-if="step === 'form' || step === 'forgot'"
              v-model="email"
              type="email"
              autocomplete="email"
              required
              placeholder="Email address"
              class="form-input"
            />

            <template v-if="step === 'form'">
              <div class="relative">
                <input
                  v-model="password"
                  :type="showPassword ? 'text' : 'password'"
                  :autocomplete="tab === 'login' ? 'current-password' : 'new-password'"
                  required
                  :minlength="tab === 'register' ? PASSWORD_MIN : undefined"
                  :maxlength="tab === 'register' ? PASSWORD_MAX : undefined"
                  :placeholder="tab === 'login' ? 'Password' : `Create a password (${PASSWORD_MIN}+ characters)`"
                  class="form-input pr-11"
                />
                <button
                  type="button"
                  :aria-label="showPassword ? 'Hide password' : 'Show password'"
                  :aria-pressed="showPassword"
                  tabindex="-1"
                  class="btn-icon absolute inset-y-0 right-0 px-3"
                  @click="showPassword = !showPassword"
                >
                  <UIcon :name="showPassword ? 'i-lucide-eye-off' : 'i-lucide-eye'" class="size-[18px]" />
                </button>
              </div>

              <a
                v-if="tab === 'login'"
                href="#"
                class="btn-link-accent self-end text-[13px]"
                @click.prevent="goToStep('forgot')"
              >Forgot password?</a>
            </template>

            <p v-if="notice" class="form-note">{{ notice }}</p>

            <p
              v-if="error"
              class="alert-error text-sm rounded-md px-3 py-2"
            >{{ error }}</p>

            <button
              v-if="step !== 'sent'"
              type="submit"
              :disabled="submitting"
              class="btn-primary w-full mt-1 disabled:opacity-50 disabled:cursor-not-allowed"
            >{{ submitLabel }}</button>
          </form>

          <p class="text-center text-[13px] mt-5" style="color: var(--text-soft);">
            <template v-if="step === 'verify' || step === 'sent'">
              <span v-if="resendIn > 0">Resend {{ step === 'sent' ? 'link' : 'code' }} in {{ resendIn }}s</span>
              <a v-else href="#" class="btn-link-accent" @click.prevent="onResend">Resend {{ step === 'sent' ? 'link' : 'code' }}</a>
              ·
              <a href="#" class="btn-link-accent" @click.prevent="goToStep('form')">Back</a>
            </template>
            <a
              v-else-if="step === 'forgot'"
              href="#"
              class="btn-link-accent"
              @click.prevent="goToStep('form')"
            >Back to sign in</a>
            <template v-else-if="tab === 'login'">
              No account?
              <a href="#" class="btn-link-accent" @click.prevent="switchTab('register')">Create one free →</a>
            </template>
            <template v-else>
              Already have an account?
              <a href="#" class="btn-link-accent" @click.prevent="switchTab('login')">Sign in →</a>
            </template>
          </p>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
input:-webkit-autofill,
input:-webkit-autofill:hover,
input:-webkit-autofill:focus,
input:-webkit-autofill:active {
  -webkit-box-shadow: 0 0 0 1000px white inset;
  -webkit-text-fill-color: var(--text-dark);
  caret-color: var(--text-dark);
  transition: background-color 9999s ease-in-out 0s;
}
</style>
