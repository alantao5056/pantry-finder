<script setup lang="ts">
import type { ClaimListFilter, ListClaimsResponse } from '@pantry-finder/shared'

const api = useApi()
const load = async (status: ClaimListFilter, cursor?: string) => {
  const { claims, nextCursor } = await api<ListClaimsResponse>('/admin/claims', { query: { status, cursor } })
  return { rows: claims, nextCursor }
}
</script>

<template>
  <ReviewList title="Pantry claims" base-path="/claims" show-ended :load="load" />
</template>
