<script setup lang="ts">
const { admin, logout } = useAdminAuth()

const route = useRoute()

const LINKS = [
  { label: 'Submissions', to: '/submissions', icon: 'i-lucide-inbox' },
  { label: 'Claims', to: '/claims', icon: 'i-lucide-badge-check' },
  { label: 'Pantry updates', to: '/pantry-updates', icon: 'i-lucide-pencil-line' },
  { label: 'Crawler updates', to: '/reviews', icon: 'i-lucide-list-checks' },
  { label: 'Pantries', to: '/pantries', icon: 'i-lucide-store' },
  { label: 'Crawler', to: '/crawler', icon: 'i-lucide-bot' },
  { label: 'Change log', to: '/changes', icon: 'i-lucide-history' },
  { label: 'LLM eval', to: '/llm-evals', icon: 'i-lucide-scale' },
  { label: 'Redis', to: '/redis', icon: 'i-lucide-database' },
  { label: 'Messages', to: '/messages', icon: 'i-lucide-mail' },
  { label: 'Settings', to: '/settings', icon: 'i-lucide-settings' },
]
const links = computed(() =>
  LINKS.map((l) => ({ ...l, active: route.path === l.to || route.path.startsWith(`${l.to}/`) })),
)
</script>

<template>
  <div class="min-h-screen bg-(--ui-bg-muted)">
    <header v-if="admin" class="border-b border-(--ui-border) bg-(--ui-bg)">
      <div class="mx-auto max-w-6xl px-4 h-14 flex items-center gap-4">
        <NuxtLink to="/" class="font-bold text-green-800 dark:text-green-500 mr-auto">PantryFinder Admin</NuxtLink>
        <span class="text-sm text-(--ui-text-muted) hidden sm:inline">{{ admin.email }}</span>
        <UButton aria-label="Log out" color="neutral" variant="ghost" icon="i-lucide-log-out" @click="logout" />
      </div>
      <div class="border-t border-(--ui-border)">
        <div class="mx-auto max-w-6xl px-4 overflow-x-auto">
          <UNavigationMenu :items="links" :ui="{ list: 'justify-between', item: 'shrink-0', link: 'px-1.5' }" class="-mx-1.5 *:flex-1" />
        </div>
      </div>
    </header>
    <main class="mx-auto max-w-6xl px-4 py-6">
      <slot />
    </main>
  </div>
</template>
