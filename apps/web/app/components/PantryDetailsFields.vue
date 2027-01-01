<script setup lang="ts">
import { US_STATES } from '@pantry-finder/shared'

// Edits `details` and `errors` in place.
const props = defineProps<{
  details: PantryDetailsForm
  errors: Record<string, boolean>
  withEmail?: boolean
  tallText?: boolean
}>()

const STATE_CODES = Object.keys(US_STATES).map((c) => c.toUpperCase()).sort()

function clearError(field: string) {
  if (props.errors[field]) props.errors[field] = false
}
</script>

<template>
  <div>
    <section class="form-section-card">
      <div class="form-section-head">
        <div>
          <div class="form-section-title">Pantry Information</div>
          <div class="form-section-sub">Required details to identify and locate the pantry</div>
        </div>
      </div>

      <div class="mb-[18px]">
        <label class="field-label field-label-required" for="pf-name">Pantry Name</label>
        <input
          id="pf-name"
          v-model="details.name"
          type="text"
          placeholder="e.g. Newton Community Food Pantry"
          class="form-input"
          :class="{ 'has-error': errors.name }"
          @input="clearError('name')"
        />
        <p v-if="errors.name" class="field-error">Pantry name is required.</p>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-[2fr_1fr] gap-3.5 mb-[18px]">
        <div>
          <label class="field-label field-label-required" for="pf-street">Street Address</label>
          <input
            id="pf-street"
            v-model="details.street"
            type="text"
            placeholder="e.g. 1000 Commonwealth Avenue"
            class="form-input"
            :class="{ 'has-error': errors.street }"
            @input="clearError('street')"
          />
          <p v-if="errors.street" class="field-error">Street address is required.</p>
        </div>
        <div>
          <label class="field-label" for="pf-addr2">Suite / Unit</label>
          <input id="pf-addr2" v-model="details.address2" type="text" placeholder="Suite 200" class="form-input" />
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-[2fr_1fr_1fr] gap-3.5 mb-[18px]">
        <div>
          <label class="field-label field-label-required" for="pf-city">City</label>
          <input
            id="pf-city"
            v-model="details.city"
            type="text"
            placeholder="e.g. Newton"
            class="form-input"
            :class="{ 'has-error': errors.city }"
            @input="clearError('city')"
          />
          <p v-if="errors.city" class="field-error">City is required.</p>
        </div>
        <div>
          <label class="field-label field-label-required" for="pf-state">State</label>
          <select
            id="pf-state"
            v-model="details.state"
            class="form-select"
            :class="{ 'has-error': errors.state }"
            @change="clearError('state')"
          >
            <option value="">State</option>
            <option v-for="c in STATE_CODES" :key="c" :value="c">{{ c }}</option>
          </select>
          <p v-if="errors.state" class="field-error">State is required.</p>
        </div>
        <div>
          <label class="field-label field-label-required" for="pf-zip">ZIP Code</label>
          <input
            id="pf-zip"
            v-model="details.zipCode"
            type="text"
            placeholder="02459"
            class="form-input"
            :class="{ 'has-error': errors.zipCode }"
            @input="clearError('zipCode')"
          />
          <p v-if="errors.zipCode" class="field-error">ZIP code is required.</p>
        </div>
      </div>

      <div class="mb-[18px]">
        <label class="field-label" for="pf-about">About this Pantry</label>
        <textarea
          id="pf-about"
          v-model="details.about"
          :rows="tallText ? 8 : 3"
          placeholder="Any helpful context: parking, entrance location, languages spoken, eligibility requirements…"
          class="form-textarea"
        />
      </div>

      <div>
        <label class="field-label" for="pf-notes">Additional Notes</label>
        <textarea id="pf-notes" v-model="details.notes" :rows="tallText ? 5 : 2" placeholder="Shown publicly on the pantry page, e.g. bring an ID" class="form-textarea" />
      </div>
    </section>

    <section class="form-section-card">
      <div class="form-section-head">
        <div>
          <div class="form-section-title">Contact Information</div>
          <div class="form-section-sub">Optional. Helps visitors reach the pantry</div>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mb-[18px]">
        <div>
          <label class="field-label" for="pf-phone">Phone Number</label>
          <input id="pf-phone" v-model="details.phone" type="tel" placeholder="617-555-0100" class="form-input" />
        </div>
        <div>
          <label class="field-label" for="pf-contact">Contact Person</label>
          <input id="pf-contact" v-model="details.contactName" type="text" placeholder="e.g. Maria Lopez" class="form-input" />
        </div>
      </div>
      <div v-if="withEmail" class="mb-[18px]">
          <label class="field-label" for="pf-email">Public Email</label>
          <input
            id="pf-email"
            v-model="details.publicEmail"
            type="email"
            placeholder="info@example.org"
            class="form-input"
            :class="{ 'has-error': errors.publicEmail }"
            @input="clearError('publicEmail')"
          />
          <p v-if="errors.publicEmail" class="field-error">Enter a valid email address.</p>
        </div>
        <div>
        <label class="field-label" for="pf-website">Website</label>
        <input
            id="pf-website"
            v-model="details.website"
            type="url"
            placeholder="https://www.example.org"
            class="form-input"
            :class="{ 'has-error': errors.website }"
            @input="clearError('website')"
          />
          <p v-if="errors.website" class="field-error">Enter a valid web address.</p>
      </div>
    </section>
  </div>
</template>
