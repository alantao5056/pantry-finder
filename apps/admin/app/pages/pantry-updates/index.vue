<script setup lang="ts">
import type { ListPantryUpdatesResponse, UpdateListFilter } from '@pantry-finder/shared'

const api = useApi()
const load = async (status: UpdateListFilter, cursor?: string) => {
  const { updates, nextCursor } = await api<ListPantryUpdatesResponse>('/admin/pantry-updates', { query: { status, cursor } })
  return { rows: updates, nextCursor }
}
</script>

<template>
  <ReviewList title="Pantry updates" base-path="/pantry-updates" show-ended :load="load" />
</template>
