<script setup lang="ts">
import type { ServiceDraft } from '@pantry-finder/shared'
import { isEmpty } from '@pantry-finder/shared'

const services = defineModel<ServiceDraft[]>({ required: true })
// `fixed`: no adding or removing services.
const props = defineProps<{ fixed?: boolean; showMissing?: boolean }>()

const missingHint = (value: unknown) => (props.showMissing && isEmpty(value) ? 'Not provided' : undefined)

const addService = () => {
  services.value.push({ name: '', categoryDescription: '', foodOfferings: [], schedules: [] })
}
const removeService = (i: number) => services.value.splice(i, 1)
</script>

<template>
  <div class="flex flex-col gap-3">
    <div
      v-for="(service, i) in services"
      :key="i"
      class="rounded-lg border border-(--ui-border) p-3 flex flex-col gap-3"
    >
      <div class="grid md:grid-cols-3 gap-2">
        <UFormField label="Service name" :hint="missingHint(service.name)">
          <UInput v-model="service.name" class="w-full" />
        </UFormField>
        <UFormField label="Category" :hint="missingHint(service.categoryDescription)">
          <UInput v-model="service.categoryDescription" class="w-full" />
        </UFormField>
        <UFormField label="Program type" :hint="missingHint(service.foodProgramTypeDescription)">
          <UInput v-model="service.foodProgramTypeDescription" class="w-full" />
        </UFormField>
      </div>
      <UFormField label="Food offerings" :hint="missingHint(service.foodOfferings)">
        <UInputTags v-model="service.foodOfferings" placeholder="Type and press Enter" class="w-full" />
      </UFormField>
      <UFormField label="Notes" :hint="missingHint(service.notes)">
        <UInput v-model="service.notes" class="w-full" />
      </UFormField>
      <UFormField label="Schedules" :hint="missingHint(service.schedules)">
        <ScheduleEditor v-model="service.schedules" />
      </UFormField>
      <UButton
        v-if="!fixed"
        label="Remove service"
        icon="i-lucide-trash-2"
        color="error"
        variant="ghost"
        size="sm"
        class="self-end"
        @click="removeService(i)"
      />
    </div>
    <UButton
      v-if="!fixed"
      label="Add service"
      icon="i-lucide-plus"
      color="neutral"
      variant="outline"
      size="sm"
      class="self-start"
      @click="addService"
    />
  </div>
</template>
