<script setup lang="ts">
const id = useRoute().params.id as string
</script>

<template>
  <div class="flex flex-col gap-4">
    <div>
      <UButton to="/submissions" label="User submissions" icon="i-lucide-arrow-left" color="neutral" variant="link" class="px-0" />
    </div>
    <SubmissionReview :id="id" />
  </div>
</template>
