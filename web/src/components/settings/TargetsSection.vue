<script setup>
import { ref, computed } from 'vue';
import { buildWorkdaySlug, formatWorkdayDisplay } from '../../lib/targets.js';

const targets = defineModel({ type: Object, required: true });
const emit = defineEmits(['error']);

const STANDARD_ATS = ['greenhouse', 'lever', 'ashby', 'bamboohr', 'teamtailor', 'himalayas', 'remotive'];
const newSlugs = ref({ greenhouse: '', lever: '', ashby: '', bamboohr: '', teamtailor: '', himalayas: '', remotive: '' });
const workdayUrlInput = ref('');
const workdayQueryInput = ref('');

const hnEnabled = computed({
  get: () => Array.isArray(targets.value.hn) && targets.value.hn.length > 0,
  set: (val) => {
    targets.value.hn = val ? ['whoishiring'] : [];
  },
});

const hnKeyword = computed({
  get: () => {
    const first = targets.value.hn?.[0] || '';
    return first === 'whoishiring' ? '' : first;
  },
  set: (val) => {
    const clean = String(val || '').trim().toLowerCase();
    targets.value.hn = [clean || 'whoishiring'];
  },
});

function addBoardSlug(ats) {
  const val = (newSlugs.value[ats] || '').trim().toLowerCase();
  if (!val) return;
  if (!targets.value[ats].includes(val)) targets.value[ats].push(val);
  newSlugs.value[ats] = '';
}

function removeBoardSlug(ats, index) {
  targets.value[ats].splice(index, 1);
}

function addWorkdayTarget() {
  emit('error', '');
  const slug = buildWorkdaySlug(workdayUrlInput.value, workdayQueryInput.value);
  if (!slug) {
    emit('error', 'Invalid Workday URL or slug. Expected format: tenant|wdX|site');
    return;
  }
  if (!targets.value.workday.includes(slug)) targets.value.workday.push(slug);
  workdayUrlInput.value = '';
  workdayQueryInput.value = '';
}
</script>

<template>
  <section class="card">
    <h2>Tracked Companies &amp; Job Boards</h2>

    <div v-for="ats in STANDARD_ATS" :key="ats" class="tag-section">
      <span class="field-label">{{ ats.toUpperCase() }} Slugs / Categories:</span>
      <div class="chips">
        <span v-for="(slug, idx) in targets[ats]" :key="slug" class="chip">
          {{ slug }}
          <button type="button" @click="removeBoardSlug(ats, idx)">×</button>
        </span>
      </div>
      <div class="inline-add">
        <input
          v-model="newSlugs[ats]"
          type="text"
          :placeholder="`Add ${ats} slug...`"
          @keydown.enter.prevent="addBoardSlug(ats)"
        />
        <button type="button" class="btn-secondary" @click="addBoardSlug(ats)">Add</button>
      </div>
    </div>

    <div class="tag-section">
      <span class="field-label">WORKDAY Career Portals:</span>
      <div class="chips">
        <span
          v-for="(wdSlug, idx) in targets.workday"
          :key="wdSlug"
          class="chip"
          :title="formatWorkdayDisplay(wdSlug).query"
        >
          <strong>{{ formatWorkdayDisplay(wdSlug).tenant.toUpperCase() }}</strong>
          <span v-if="wdSlug.split('|')[3]?.trim()">
            &nbsp;({{ wdSlug.split('|')[3].trim() }})
          </span>
          <button type="button" @click="removeBoardSlug('workday', idx)">×</button>
        </span>
      </div>
      <div class="inline-add">
        <input v-model="workdayUrlInput" type="text" placeholder="Workday URL or tenant|wdX|site" style="flex: 2" />
        <input
          v-model="workdayQueryInput"
          type="text"
          placeholder="Search text (e.g. software engineer)"
          style="flex: 1"
          @keydown.enter.prevent="addWorkdayTarget"
        />
        <button type="button" class="btn-secondary" @click="addWorkdayTarget">Add Workday</button>
      </div>
    </div>

    <div class="tag-section">
      <span class="field-label">HACKER NEWS ("Who is Hiring?" Monthly Thread):</span>
      <div class="inline-add" style="align-items: center; margin-top: 0.45rem">
        <label class="checkbox-pill">
          <input v-model="hnEnabled" type="checkbox" />
          Enable HN
        </label>
        <input
          v-if="hnEnabled"
          v-model="hnKeyword"
          type="text"
          placeholder="Optional pre-filter keyword (e.g. remote, typescript)"
        />
      </div>
    </div>
  </section>
</template>
