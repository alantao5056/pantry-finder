<script setup lang="ts">
import type { Pantry } from '@pantry-finder/shared'

usePageSeo({
  title: 'Saved Pantries',
  description: 'Food pantries you saved on PantryFinder.',
  path: '/saved',
})
useSeoMeta({ robots: 'noindex' })

const api = useApi()
const { isLoggedIn } = useAuth()
const { show: showAuthModal } = useAuthModal()
const { savedIds, isSaved } = useSaves()

const { data, status, error, refresh } = await useAsyncData(
  'saved-pantries',
  async () => {
    if (!isLoggedIn.value) return []
    const { pantries } = await api<{ pantries: Pantry[] }>('/saves/pantries')
    // Keeps the list right even if the saved ids failed to load at sign-in.
    savedIds.value = [...new Set([...savedIds.value, ...pantries.map((p) => p.id)])]
    return pantries
  },
  { watch: [isLoggedIn] },
)

// Unsaving here drops the card right away.
const pantries = computed(() => (data.value ?? []).filter((p) => isSaved(p.id)))
</script>

<template>
  <div class="min-h-[calc(100dvh-4rem-1px)] bg-[var(--cream-light)] font-sans">
    <div class="crumb-bar">
      <nav class="crumb-row" aria-label="Breadcrumb">
        <NuxtLink to="/" class="crumb-link">Home</NuxtLink>
        <span class="crumb-sep">›</span>
        <span class="crumb-current">Saved Pantries</span>
      </nav>
    </div>

    <div class="bg-white border-b border-[var(--border-soft)]">
      <div class="max-w-[1100px] mx-auto px-6 pt-10 pb-8">
        <h1 class="text-[clamp(26px,3.5vw,32px)] font-bold leading-tight text-[var(--text-dark)]">
          Saved Pantries
        </h1>
      </div>
    </div>

    <div class="max-w-[1100px] mx-auto px-6 pt-8 pb-20">
      <LogoMessage
        v-if="!isLoggedIn"
        class="form-section-card py-12"
        title="Sign in to see your saved pantries"
      >
        <button type="button" class="btn-primary btn--lg mt-7" @click="showAuthModal('login')">Sign In</button>
      </LogoMessage>

      <div v-else-if="status === 'pending'" class="flex items-center justify-center py-20 text-gray-500 gap-3">
        <UIcon name="i-lucide-loader-2" class="size-6 animate-spin text-[var(--green-mid)]" />
        <span class="text-[15px]">Loading saved pantries…</span>
      </div>

      <LogoMessage
        v-else-if="error"
        class="form-section-card py-12"
        title="Could not load your saved pantries"
      >
        <button type="button" class="btn-primary btn--lg mt-7" @click="refresh()">Try Again</button>
      </LogoMessage>

      <LogoMessage
        v-else-if="pantries.length === 0"
        class="form-section-card py-12"
        title="No saved pantries yet"
        message="Tap the bookmark on any pantry to save it here."
      >
        <NuxtLink to="/search" class="btn-primary btn--lg mt-7">Find Pantries</NuxtLink>
      </LogoMessage>

      <div v-else class="pantry-card-grid">
        <NuxtLink
          v-for="p in pantries"
          :key="p.id"
          :to="pantryPath(p)"
          class="block no-underline"
          :aria-label="`View details for ${p.name}`"
        >
          <PantryCard :pantry="p" class="h-full" />
        </NuxtLink>
      </div>
    </div>
  </div>
</template>
