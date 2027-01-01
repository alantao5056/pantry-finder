<script setup lang="ts">
import type { ClaimListFilter, ReviewItemSummary, ReviewSummary } from '@pantry-finder/shared'
import type { TableColumn, TableRow } from '@nuxt/ui'

// The review columns beyond ReviewSummary exist only for crawler items.
type Row = Omit<ReviewSummary, 'status'> & Partial<Omit<ReviewItemSummary, 'status'>>

const props = defineProps<{
  title: string
  basePath: string
  showType?: boolean
  showEnded?: boolean
  load(status: ClaimListFilter, cursor?: string): Promise<{ rows: Row[]; nextCursor?: string }>
}>()
const route = useRoute()
const router = useRouter()
const toast = useToast()

const tabs = [
  { label: 'Pending', value: 'pending' },
  { label: 'Approved', value: 'approved' },
  { label: 'Rejected', value: 'rejected' },
  ...(props.showEnded ? [{ label: 'Ended', value: 'ended' }] : []),
]

const status = computed<ClaimListFilter>({
  get: () => (tabs.some((t) => t.value === route.query.status)
    ? route.query.status as ClaimListFilter
    : 'pending'),
  set: (value) => router.replace({ query: { status: value } }),
})

const items = ref<Row[]>([])
const nextCursor = ref<string | undefined>()
const loadingMore = ref(false)

const { pending, error, refresh } = await useAsyncData(
  `review-list-${props.basePath}`,
  async () => {
    const res = await props.load(status.value)
    items.value = res.rows
    nextCursor.value = res.nextCursor
    return true
  },
  { watch: [status] },
)

const loadMore = async () => {
  loadingMore.value = true
  try {
    const res = await props.load(status.value, nextCursor.value)
    items.value.push(...res.rows)
    nextCursor.value = res.nextCursor
  } catch (err) {
    toast.add({ title: 'Load failed', description: apiErrorMessage(err), color: 'error' })
  } finally {
    loadingMore.value = false
  }
}

const columns: TableColumn<Row>[] = [
  { accessorKey: 'title', header: 'Pantry' },
  ...(props.showType ? [{ accessorKey: 'type', header: 'Type' }] : []),
  { accessorKey: 'createdAt', header: 'Created' },
  { accessorKey: 'resolvedBy', header: 'Resolved by' },
]

const open = (_e: Event, row: TableRow<Row>) => navigateTo(`${props.basePath}/${row.original.id}`)
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="flex items-center justify-between">
      <h1 class="text-xl font-semibold">{{ title }}</h1>
      <UButton icon="i-lucide-refresh-cw" color="neutral" variant="ghost" :loading="pending" @click="refresh()" />
    </div>

    <UTabs v-model="status" :items="tabs" :content="false" />

    <UAlert v-if="error" color="error" variant="subtle" :title="apiErrorMessage(error)" />

    <UCard :ui="{ body: 'p-0 sm:p-0' }">
      <UTable
        :data="items"
        :columns="columns"
        :loading="pending"
        empty="Nothing here."
        class="cursor-pointer"
        :on-select="open"
      >
        <template #title-cell="{ row }">
          <div class="flex items-center gap-2">
            <span class="font-medium">{{ row.original.title }}</span>
            <UBadge
              v-if="row.original.addressCheck"
              :label="ADDRESS_CHECK_LABELS[row.original.addressCheck]"
              :color="SITE_CHECK_COLORS[row.original.addressCheck]"
              variant="subtle"
              size="sm"
            />
            <UBadge
              v-if="row.original.phoneCheck"
              :label="PHONE_CHECK_LABELS[row.original.phoneCheck]"
              :color="SITE_CHECK_COLORS[row.original.phoneCheck]"
              variant="subtle"
              size="sm"
            />
          </div>
          <div class="text-xs text-(--ui-text-muted)">{{ row.original.subtitle }}</div>
        </template>
        <template #type-cell="{ row }">
          <UBadge v-if="row.original.type" :label="REVIEW_TYPE_LABELS[row.original.type]" color="neutral" variant="subtle" />
        </template>
        <template #createdAt-cell="{ row }">
          {{ formatDateTime(row.original.createdAt) }}
        </template>
        <template #resolvedBy-cell="{ row }">
          <span v-if="row.original.resolvedBy">
            {{ row.original.resolvedBy }}
            <span class="text-xs text-(--ui-text-muted)">· {{ formatDateTime(row.original.resolvedAt) }}</span>
          </span>
          <span v-else class="text-(--ui-text-dimmed)">—</span>
        </template>
      </UTable>
    </UCard>

    <div v-if="nextCursor" class="flex justify-center">
      <UButton label="Load more" color="neutral" variant="outline" :loading="loadingMore" @click="loadMore" />
    </div>
  </div>
</template>
