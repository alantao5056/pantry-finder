export const useSaves = () => {
  const api = useApi()
  const { isLoggedIn } = useAuth()
  const { show: showAuthModal } = useAuthModal()
  const savedIds = useState<string[]>('saved-ids', () => [])

  const fetchSaves = async () => {
    if (!isLoggedIn.value) {
      savedIds.value = []
      return
    }
    try {
      const res = await api<{ pantryIds: string[] }>('/saves')
      savedIds.value = res.pantryIds
    } catch {
      savedIds.value = []
    }
  }

  const isSaved = (pantryId: string) => savedIds.value.includes(pantryId)

  const setSaved = (pantryId: string, saved: boolean) => {
    savedIds.value = saved
      ? [pantryId, ...savedIds.value.filter((id) => id !== pantryId)]
      : savedIds.value.filter((id) => id !== pantryId)
  }

  const toggleSave = async (pantryId: string) => {
    if (!isLoggedIn.value) {
      showAuthModal('login')
      return
    }
    const wasSaved = isSaved(pantryId)
    setSaved(pantryId, !wasSaved)
    try {
      await api(`/saves/${pantryId}`, { method: wasSaved ? 'DELETE' : 'POST' })
    } catch {
      setSaved(pantryId, wasSaved)
    }
  }

  return { savedIds, isSaved, fetchSaves, toggleSave }
}
