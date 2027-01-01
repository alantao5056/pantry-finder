<script setup lang="ts">
const services = defineModel<ServiceRow[]>({ required: true })
defineProps<{ showErrors?: boolean }>()

const FOOD_OPTIONS = [
  'Dairy', 'Eggs', 'Fruits & Vegetables', 'Meat',
  'Shelf Stable/Non-Perishable Goods', 'Prepared Food / Grab and Go',
  'Household Products', 'Toiletries / Hygiene Products',
  'Pet Food / Supplies', 'Diapers', 'Bread & Bakery', 'Other',
]

// Categories match the buckets the pantry detail page colour-codes.
const SERVICE_CATEGORIES = [
  'Food Program',
  'Healthcare Screenings/Referrals',
  'Housing Assistance',
  'Tax/Financial Support',
  'Other',
]

// Name hints, each with the category it auto-fills.
const SERVICE_NAME_CATEGORY: Record<string, string> = {
  'Food Distribution': 'Food Program',
  'Hot/Cold Meal Program': 'Food Program',
  'Mobile Pantry': 'Food Program',
  'Senior Box Program': 'Food Program',
  'Healthcare Screenings/Referrals': 'Healthcare Screenings/Referrals',
  'Housing Assistance': 'Housing Assistance',
  'Tax/Financial Support': 'Tax/Financial Support',
  'SNAP Assistance': 'Other',
}
const SERVICE_NAME_OPTIONS = Object.keys(SERVICE_NAME_CATEGORY)

// Imported pantries hold values the lists lack; keep showing them.
const withCurrent = (options: string[], current: string[]) => [
  ...options,
  ...current.filter((c) => c && !options.includes(c)),
]
const loadedFoods = [...new Set(services.value.flatMap((s) => s.foods))]
const foodOptions = (service: ServiceRow) =>
  withCurrent(FOOD_OPTIONS, [...new Set([...loadedFoods, ...service.foods])])
const categoryOptions = (service: ServiceRow) => withCurrent(SERVICE_CATEGORIES, [service.category])

const addService = () =>
  services.value.push({ name: '', category: '', program: '', foods: [], notes: '', schedules: [] })
const removeService = (i: number) => services.value.splice(i, 1)

function onServiceNameChange(service: ServiceRow) {
  const known = SERVICE_NAME_CATEGORY[service.name.trim()]
  if (known && !service.category) service.category = known
}

function toggleFood(service: ServiceRow, food: string) {
  const i = service.foods.indexOf(food)
  if (i === -1) service.foods.push(food)
  else service.foods.splice(i, 1)
}
</script>

<template>
  <div>
    <p v-if="services.length === 0" class="text-[13px] mb-4" style="color: var(--text-soft);">
      No services added yet. Add a service (e.g. “Food Distribution”) to describe what the
      pantry offers and when.
    </p>

    <div
      v-for="(service, si) in services"
      :key="si"
      class="rounded-[10px] border p-4 sm:p-5 mb-4"
      style="border-color: var(--border-soft); background: var(--green-light);"
    >
      <div class="flex items-center justify-between gap-3 mb-4">
        <span class="font-semibold text-[14px]" style="color: var(--text-dark);">Service {{ si + 1 }}</span>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 text-[12px] font-medium"
          style="color: var(--danger);"
          @click="removeService(si)"
        >
          <UIcon name="i-lucide-trash-2" class="size-3.5" /> Remove
        </button>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mb-[18px]">
        <div>
          <label class="field-label field-label-required" :for="`svc-name-${si}`">Service Name</label>
          <input
            :id="`svc-name-${si}`"
            v-model="service.name"
            type="text"
            list="svc-name-options"
            placeholder="e.g. Food Distribution"
            class="form-input"
            :class="{ 'has-error': showErrors && !service.name.trim() }"
            @change="onServiceNameChange(service)"
          />
          <p v-if="showErrors && !service.name.trim()" class="field-error">Service name is required.</p>
        </div>
        <div>
          <label class="field-label" :for="`svc-cat-${si}`">Category</label>
          <select :id="`svc-cat-${si}`" v-model="service.category" class="form-select">
            <option value="">Select a category…</option>
            <option v-for="c in categoryOptions(service)" :key="c" :value="c">{{ c }}</option>
          </select>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mb-[18px]">
        <div>
          <label class="field-label" :for="`svc-prog-${si}`">Program Type</label>
          <input
            :id="`svc-prog-${si}`"
            v-model="service.program"
            type="text"
            placeholder="e.g. Choice Pantry, Pre-packed box"
            class="form-input"
          />
        </div>
        <div>
          <label class="field-label" :for="`svc-notes-${si}`">Service Notes</label>
          <textarea
            :id="`svc-notes-${si}`"
            v-model="service.notes"
            rows="2"
            placeholder="e.g. ID required, residents only"
            class="form-textarea"
          />
        </div>
      </div>

      <div class="mb-[18px]">
        <label class="field-label">Food Available</label>
        <div class="flex flex-wrap gap-2.5">
          <label
            v-for="f in foodOptions(service)"
            :key="f"
            class="check-pill"
            :class="{ 'is-checked': service.foods.includes(f) }"
          >
            <input
              type="checkbox"
              :checked="service.foods.includes(f)"
              class="accent-[var(--green-dark)] w-3.5 h-3.5"
              @change="toggleFood(service, f)"
            />
            {{ f }}
          </label>
        </div>
      </div>

      <div>
        <label class="field-label">Service Hours</label>
        <ScheduleRowsEditor v-model="service.schedules" add-label="Add a time slot" :show-errors="showErrors" />
      </div>
    </div>

    <button
      type="button"
      class="btn-dashed"
      @click="addService"
    >
      <span class="text-base leading-none">+</span> Add a service
    </button>

    <datalist id="svc-name-options">
      <option v-for="n in SERVICE_NAME_OPTIONS" :key="n" :value="n" />
    </datalist>
  </div>
</template>
