export interface AuthUser {
  email: string
  firstName: string
  lastName: string
  picture?: string
  hasPassword: boolean
  hasClaims: boolean
}

export const useAuth = () => {
  const api = useApi()
  const user = useState<AuthUser | null>('auth-user', () => null)

  const fetchMe = async () => {
    try {
      user.value = await api<AuthUser>('/auth/me')
    } catch {
      user.value = null
    }
  }

  const logout = async () => {
    try {
      await api('/auth/logout', { method: 'POST' })
    } finally {
      user.value = null
    }
  }

  const updateName = async (firstName: string, lastName: string) => {
    user.value = await api<AuthUser>('/auth/me', { method: 'PATCH', body: { firstName, lastName } })
  }

  const changePassword = (currentPassword: string, newPassword: string) =>
    api('/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } })

  const requestPasswordReset = (email: string) =>
    api('/auth/forgot-password', { method: 'POST', body: { email } })

  const resetPassword = (token: string, newPassword: string) =>
    api('/auth/reset-password', { method: 'POST', body: { token, newPassword } })

  const isLoggedIn = computed(() => user.value !== null)

  const initials = computed(() => {
    const u = user.value
    if (!u) return ''
    const first = u.firstName?.[0] ?? ''
    const last = u.lastName?.[0] ?? ''
    return (first + last).toUpperCase() || u.email[0]?.toUpperCase() || '?'
  })

  return {
    user,
    isLoggedIn,
    initials,
    fetchMe,
    logout,
    updateName,
    changePassword,
    requestPasswordReset,
    resetPassword,
  }
}
