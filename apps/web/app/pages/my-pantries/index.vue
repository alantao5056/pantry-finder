<script setup lang="ts">
import type { ClaimStatus, ListMyClaimsResponse, MyClaim, MyPantryUpdate, PantryUpdateStatus } from '@pantry-finder/shared'
import { UPDATE_TARGET_LABELS } from '@pantry-finder/shared'

usePageSeo({
  title: 'My Pantries',
  description: 'Food pantries you claimed on PantryFinder.',
  path: '/my-pantries',
})
useSeoMeta({ robots: 'noindex' })

const api = useApi()
const { isLoggedIn } = useAuth()
const { show: showAuthModal } = useAuthModal()

const { data, status, error, refresh } = await useAsyncData(
  'my-claims',
  async () => (isLoggedIn.value ? await api<ListMyClaimsResponse>('/claims') : null),
  { watch: [isLoggedIn] },
)
const claims = computed(() => data.value?.claims ?? [])
const updatesOf = (c: MyClaim) => (data.value?.updates ?? []).filter((u) => u.claimId === c.id)

const STATUS: Record<ClaimStatus, { label: string; tone: string }> = {
  pending: { label: 'Under review', tone: 'tag-pill--warm' },
  approved: { label: 'Approved', tone: 'tag-pill--green' },
  rejected: { label: 'Not approved', tone: 'tag-pill--muted' },
  withdrawn: { label: 'Withdrawn', tone: 'tag-pill--muted' },
  released: { label: 'Given up', tone: 'tag-pill--muted' },
  revoked: { label: 'Ended', tone: 'tag-pill--muted' },
}

const UPDATE_STATUS: Record<PantryUpdateStatus, { label: string; tone: string }> = {
  pending: { label: 'Under review', tone: 'tag-pill--warm' },
  approved: { label: 'Live', tone: 'tag-pill--green' },
  rejected: { label: 'Needs changes', tone: 'tag-pill--warm' },
  withdrawn: { label: 'Withdrawn', tone: 'tag-pill--muted' },
  void: { label: 'Cancelled', tone: 'tag-pill--muted' },
}

const changedFields = (u: MyPantryUpdate) => u.targets.map((t) => UPDATE_TARGET_LABELS[t]).join(', ')
const editLabel = (c: MyClaim) => {
  const latest = updatesOf(c)[0]?.status
  if (latest === 'pending') return 'Edit pending update'
  return latest === 'rejected' ? 'Edit and resubmit' : 'Update pantry info'
}

const isActive = (c: MyClaim) => c.status === 'pending' || c.status === 'approved'
const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'America/New_York' })

// Hold the path to DELETE.
const confirming = ref('')
const ending = ref('')
const endError = ref('')

async function end(path: string) {
  endError.value = ''
  ending.value = path
  try {
    await api(path, { method: 'DELETE' })
  } catch (err: any) {
    if (err?.status === 401) showAuthModal('login')
    endError.value = err?.data?.error ?? 'Something went wrong. Please try again.'
  } finally {
    ending.value = ''
    confirming.value = ''
  }
  await refresh()
}
</script>

<template>
  <div class="page-shell">
    <div class="crumb-bar">
      <nav class="crumb-row" aria-label="Breadcrumb">
        <NuxtLink to="/" class="crumb-link">Home</NuxtLink>
        <span class="crumb-sep">›</span>
        <span class="crumb-current">My Pantries</span>
      </nav>
    </div>

    <div class="page-band">
      <div class="page-column pt-10 pb-8">
        <h1 class="page-title">My Pantries</h1>
      </div>
    </div>

    <div class="page-column pt-8 pb-20">
      <LogoMessage v-if="!isLoggedIn" class="form-section-card py-12" title="Sign in to see your pantries">
        <button type="button" class="btn-primary btn--lg mt-7" @click="showAuthModal('login')">Sign In</button>
      </LogoMessage>

      <LogoMessage v-else-if="error" class="form-section-card py-12" title="Could not load your pantries">
        <button type="button" class="btn-primary btn--lg mt-7" @click="refresh()">Try Again</button>
      </LogoMessage>

      <LogoMessage
        v-else-if="!claims.length"
        class="form-section-card py-12"
        :title="status === 'pending' ? 'Loading your pantries…' : 'No pantries yet'"
        :message="status === 'pending' ? undefined : 'Do you run a pantry? Open its page and choose “Claim this pantry”.'"
      >
        <NuxtLink v-if="status !== 'pending'" to="/search" class="btn-primary btn--lg mt-7">Find Your Pantry</NuxtLink>
      </LogoMessage>

      <template v-else>
        <p v-if="endError" class="alert-error text-sm rounded-[12px] px-4 py-3 mb-4">{{ endError }}</p>

        <article v-for="c in claims" :key="c.id" class="form-section-card">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="min-w-0">
              <h2 class="text-[17px] font-semibold">
                <NuxtLink :to="`/pantries/${c.pantryId}`" class="btn-link-accent">{{ c.pantryName }}</NuxtLink>
              </h2>
              <p class="form-note">{{ c.pantryLocation }} · Claimed {{ formatDate(c.createdAt) }}</p>
            </div>
            <span class="tag-pill" :class="STATUS[c.status].tone">{{ STATUS[c.status].label }}</span>
          </div>

          <p v-if="c.reason" class="form-note mt-3 whitespace-pre-line"><strong>Reason:</strong> {{ c.reason }}</p>

          <ul v-if="updatesOf(c).length" class="mt-4 border-t border-[var(--border-soft)]">
            <li v-for="u in updatesOf(c)" :key="u.id" class="py-3 border-b border-[var(--border-soft)]">
              <div class="flex flex-wrap items-center justify-between gap-3">
                <p class="form-note"><strong>{{ changedFields(u) }}</strong> · {{ formatDate(u.createdAt) }}</p>
                <span class="tag-pill" :class="UPDATE_STATUS[u.status].tone">{{ UPDATE_STATUS[u.status].label }}</span>
              </div>
              <p v-if="u.message" class="form-note mt-2 whitespace-pre-line"><strong>From our reviewer:</strong> {{ u.message }}</p>
              <ConfirmInline
                v-if="u.status === 'pending' && c.status === 'approved'"
                class="mt-2"
                label="Withdraw update"
                question="Withdraw this update?"
                action="Withdraw"
                :open="confirming === `/claims/${c.id}/update`"
                :busy="ending === `/claims/${c.id}/update`"
                @toggle="confirming = $event ? `/claims/${c.id}/update` : ''"
                @confirm="end(`/claims/${c.id}/update`)"
              />
            </li>
          </ul>

          <div v-if="isActive(c)" class="flex flex-wrap items-center justify-end gap-3 mt-4">
            <ConfirmInline
              :class="{ 'flex-1': confirming === `/claims/${c.id}` }"
              :label="c.status === 'pending' ? 'Withdraw claim' : 'Give up pantry'"
              :question="c.status === 'pending' ? 'Withdraw this claim?' : 'Give up this pantry? You would need to claim it again.'"
              :action="c.status === 'pending' ? 'Withdraw' : 'Give up'"
              :open="confirming === `/claims/${c.id}`"
              :busy="ending === `/claims/${c.id}`"
              @toggle="confirming = $event ? `/claims/${c.id}` : ''"
              @confirm="end(`/claims/${c.id}`)"
            />
            <NuxtLink
              v-if="c.status === 'approved' && confirming !== `/claims/${c.id}`"
              :to="`/my-pantries/${c.id}/edit`"
              class="btn-primary btn--sm"
            >{{ editLabel(c) }}</NuxtLink>
          </div>
        </article>
      </template>
    </div>

    <FooterSimple />
  </div>
</template>
