import type { Pantry } from '@pantry-finder/shared'

const FEEDBACK_MS = 3000

/** Latest heart counts seen this session, so every view of a pantry agrees. */
const useHeartCounts = () => useState<Record<string, number>>('heart-counts', () => ({}))

export const useHeartCount = (pantry: () => Pantry | null | undefined) => {
  const counts = useHeartCounts()
  return computed(() => {
    const p = pantry()
    return p ? counts.value[p.id] ?? p.heartCount ?? 0 : 0
  })
}

export const useHearts = (pantry: () => Pantry | null | undefined) => {
  const api = useApi()
  const { isLoggedIn } = useAuth()
  const { show: showAuthModal } = useAuthModal()
  const counts = useHeartCounts()

  const count = useHeartCount(pantry)
  const feedback = ref<{ tone: 'sent' | 'error'; text: string } | null>(null)
  const burstKey = ref(0)
  let feedbackTimer: ReturnType<typeof setTimeout> | undefined

  watch(() => pantry()?.id, () => { feedback.value = null })

  const showFeedback = (tone: 'sent' | 'error', text: string) => {
    feedback.value = { tone, text }
    clearTimeout(feedbackTimer)
    feedbackTimer = setTimeout(() => { feedback.value = null }, FEEDBACK_MS)
  }
  onBeforeUnmount(() => clearTimeout(feedbackTimer))

  const sendThanks = async () => {
    const p = pantry()
    if (!p) return
    if (!isLoggedIn.value) {
      showAuthModal('login')
      return
    }
    const before = count.value
    counts.value = { ...counts.value, [p.id]: before + 1 }
    burstKey.value += 1
    try {
      const res = await api<{ heartCount: number }>(`/hearts/${p.id}`, { method: 'POST' })
      counts.value = { ...counts.value, [p.id]: res.heartCount }
      showFeedback('sent', 'Thanks sent!')
    } catch (err: any) {
      counts.value = { ...counts.value, [p.id]: before }
      if (err?.status === 401) showAuthModal('login')
      else showFeedback('error', err?.data?.error ?? 'Could not send thanks. Please try again.')
    }
  }

  return { feedback, burstKey, sendThanks }
}
