<script setup lang="ts">
import type { ListSubmissionsResponse, ReviewItemStatus } from '@pantry-finder/shared'

const api = useApi()
const load = async (status: ReviewItemStatus, cursor?: string) => {
  const { submissions, nextCursor } = await api<ListSubmissionsResponse>('/admin/submissions', { query: { status, cursor } })
  return { rows: submissions, nextCursor }
}
</script>

<template>
  <ReviewList title="User submissions" base-path="/submissions" :load="load" />
</template>
