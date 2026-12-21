<script setup>
import { ref } from 'vue';

const form = defineModel({ type: Object, required: true });

const ALL_WORK_MODES = ['remote', 'hybrid', 'onsite'];
const KEYWORD_FIELDS = [
  { key: 'include_title_keywords', label: 'Include Title Keywords (require at least one)' },
  { key: 'exclude_title_keywords', label: 'Exclude Title Keywords (skip if title matches)' },
  { key: 'exclude_keywords', label: 'Exclude Description Keywords (skip if body matches)' },
];

const newItem = ref({
  allowed_locations: '',
  include_title_keywords: '',
  exclude_title_keywords: '',
  exclude_keywords: '',
});

function toggleWorkMode(mode) {
  const idx = form.value.work_modes.indexOf(mode);
  if (idx === -1) form.value.work_modes.push(mode);
  else form.value.work_modes.splice(idx, 1);
}

function addArrayItem(field) {
  const val = (newItem.value[field] || '').trim();
  if (!val) return;
  if (!form.value[field].includes(val)) form.value[field].push(val);
  newItem.value[field] = '';
}

function removeArrayItem(field, index) {
  form.value[field].splice(index, 1);
}
</script>

<template>
  <section class="card">
    <h2>Location &amp; Work Mode Filters</h2>
    <div class="work-modes">
      <span class="field-label">Allowed Work Modes:</span>
      <label v-for="mode in ALL_WORK_MODES" :key="mode" class="checkbox-pill">
        <input type="checkbox" :checked="form.work_modes.includes(mode)" @change="toggleWorkMode(mode)" />
        {{ mode }}
      </label>
    </div>

    <div class="tag-section">
      <span class="field-label">Allowed Locations (City, ST pairs):</span>
      <div class="chips">
        <span v-for="(loc, idx) in form.allowed_locations" :key="loc" class="chip">
          {{ loc }}
          <button type="button" @click="removeArrayItem('allowed_locations', idx)">×</button>
        </span>
      </div>
      <div class="inline-add">
        <input
          v-model="newItem.allowed_locations"
          type="text"
          placeholder="e.g. Jacksonville, FL"
          @keydown.enter.prevent="addArrayItem('allowed_locations')"
        />
        <button type="button" class="btn-secondary" @click="addArrayItem('allowed_locations')">Add Location</button>
      </div>
    </div>
  </section>

  <section class="card">
    <h2>Keyword Pre-Filters</h2>
    <div v-for="field in KEYWORD_FIELDS" :key="field.key" class="tag-section">
      <span class="field-label">{{ field.label }}:</span>
      <div class="chips">
        <span v-for="(kw, idx) in form[field.key]" :key="kw" class="chip">
          {{ kw }}
          <button type="button" @click="removeArrayItem(field.key, idx)">×</button>
        </span>
      </div>
      <div class="inline-add">
        <input
          v-model="newItem[field.key]"
          type="text"
          placeholder="Add keyword..."
          @keydown.enter.prevent="addArrayItem(field.key)"
        />
        <button type="button" class="btn-secondary" @click="addArrayItem(field.key)">Add</button>
      </div>
    </div>
  </section>
</template>
