<script setup lang="ts">
import type { ListReviewItemsResponse, ReviewItemStatus } from '@pantry-finder/shared'

const api = useApi()
const load = async (status: ReviewItemStatus, cursor?: string) => {
  const { items, nextCursor } = await api<ListReviewItemsResponse>('/admin/review-items', { query: { status, cursor } })
  return { rows: items, nextCursor }
}
</script>

<template>
  <ReviewList title="Crawler updates" base-path="/reviews" show-type :load="load" />
</template>
