// 'verify': entering the emailed code. 'sent': reset link requested.
type AuthStep = 'form' | 'verify' | 'forgot' | 'sent'

export const useAuthModal = () => {
  const open = useState<boolean>('auth-modal-open', () => false)
  const tab = useState<'login' | 'register'>('auth-modal-tab', () => 'login')
  const step = useState<AuthStep>('auth-modal-step', () => 'form')

  const show = (t: 'login' | 'register' = 'login', s: AuthStep = 'form') => {
    tab.value = t
    step.value = s
    open.value = true
  }

  const hide = () => {
    open.value = false
  }

  return { open, tab, step, show, hide }
}
