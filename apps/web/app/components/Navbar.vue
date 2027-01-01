<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'

const { show } = useAuthModal()
const { user, isLoggedIn, initials, logout } = useAuth()
const { fetchSaves } = useSaves()

const onLogout = async () => {
  await logout()
  await fetchSaves()
}

const fullName = computed(() =>
  [user.value?.firstName, user.value?.lastName].filter(Boolean).join(' ')
)

const accountItems = computed<DropdownMenuItem[][]>(() => [
  [{ type: 'label', slot: 'account' as const }],
  ...(user.value?.hasClaims ? [[{ label: 'My Pantries', icon: 'i-lucide-store', to: '/my-pantries' }]] : []),
  [{ label: 'Account Settings', icon: 'i-lucide-settings', to: '/account' }],
  [{ label: 'Contact Us', icon: 'i-lucide-mail', to: '/contact' }],
  [{ label: 'Sign out', icon: 'i-lucide-log-out', onSelect: onLogout }],
])

const navLinks = computed(() => [
  { label: 'Find Pantries', href: '/search', type: 'route' as const },
  { label: 'Browse by City', href: '/food-pantries', type: 'route' as const },
  { label: 'Add a Pantry',  href: '/add-pantry', type: 'route' as const },
  ...(isLoggedIn.value ? [{ label: 'Saved Pantries', href: '/saved', type: 'route' as const }] : []),
])
</script>

<template>
  <header
    class="sticky top-0 z-50 border-b"
    style="background: color-mix(in srgb, var(--cream-light) 88%, transparent); backdrop-filter: blur(12px); border-color: var(--border-soft);"
  >
    <div class="max-w-[1120px] mx-auto h-16 flex items-center justify-between">

      <!-- Logo -->
      <NuxtLink to="/" class="flex items-center gap-2 no-underline">
        <img src="/logo.png" alt="PantryFinder logo" class="w-10 h-10 object-contain" />
        <span class="font-semibold text-[20px]" style="color: var(--text-dark);">PantryFinder</span>
      </NuxtLink>

      <!-- Nav -->
      <nav class="hidden md:flex items-center gap-8">
        <template v-for="link in navLinks" :key="link.label">
          <NuxtLink
            v-if="link.type === 'route'"
            :to="link.href"
            class="nav-link text-sm font-medium no-underline"
            style="color: var(--text-mid);"
          >{{ link.label }}</NuxtLink>
          <a
            v-else
            :href="link.href"
            class="nav-link text-sm font-medium no-underline"
            style="color: var(--text-mid);"
          >{{ link.label }}</a>
        </template>
      </nav>

      <!-- Auth -->
      <div class="flex items-center gap-2">
        <UDropdownMenu
          v-if="isLoggedIn"
          :items="accountItems"
          :modal="false"
          :content="{ align: 'center' }"
          :ui="{ content: 'account-menu' }"
        >
          <button type="button" class="account-trigger" aria-label="Account menu">
            <img
              v-if="user?.picture"
              :src="user.picture"
              alt=""
              referrerpolicy="no-referrer"
              class="w-full h-full object-cover"
            />
            <template v-else>{{ initials }}</template>
          </button>

          <template #account>
            <div class="min-w-0 font-normal">
              <p v-if="fullName" class="truncate font-semibold">{{ fullName }}</p>
              <p class="truncate text-xs text-muted">{{ user?.email }}</p>
            </div>
          </template>
        </UDropdownMenu>

        <template v-else>
          <button
            type="button"
            class="btn-ghost btn--sm"
            @click="show('login')"
          >Sign in</button>
          <button
            type="button"
            class="btn-primary btn--sm"
            @click="show('register')"
          >Register free</button>
        </template>
      </div>
    </div>
  </header>
</template>
