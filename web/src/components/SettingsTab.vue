<script setup>
import { ref, onMounted } from 'vue';
import { supabase } from '../lib/supabase.js';
import { buildWorkdaySlug, formatWorkdayDisplay } from '../lib/targets.js';

const emit = defineEmits(['updated']);

const loading = ref(true);
const saving = ref(false);
const message = ref('');
const errorMsg = ref('');

const form = ref({
  id: '',
  user_id: '',
  file_prefix: '',
  min_score: 75,
  discord_webhook_url: '',
  resume_summary: '',
  tailoring_notes: '',
  targets: {
    greenhouse: [],
    lever: [],
    ashby: [],
    workday: [],
    himalayas: [],
    remotive: [],
  },
  include_title_keywords: [],
  exclude_title_keywords: [],
  exclude_keywords: [],
  allowed_locations: [],
  work_modes: [],
});

const newSlugs = ref({
  greenhouse: '',
  lever: '',
  ashby: '',
  himalayas: '',
  remotive: '',
});

const workdayUrlInput = ref('');
const workdayQueryInput = ref('');

const newKeyword = ref({
  include_title_keywords: '',
  exclude_title_keywords: '',
  exclude_keywords: '',
  allowed_locations: '',
});

const ALL_WORK_MODES = ['remote', 'hybrid', 'onsite'];

onMounted(loadSettings);

async function loadSettings() {
  loading.value = true;
  errorMsg.value = '';
  try {
    const { data, error } = await supabase
      .from('tenants')
      .select(
        'id, user_id, file_prefix, min_score, discord_webhook_url, resume_summary, tailoring_notes, targets, include_title_keywords, exclude_title_keywords, exclude_keywords, allowed_locations, work_modes'
      )
      .single();

    if (error) throw error;

    const rawTargets = data.targets || {};
    form.value = {
      id: data.id,
      user_id: data.user_id,
      file_prefix: data.file_prefix || '',
      min_score: data.min_score ?? 75,
      discord_webhook_url: data.discord_webhook_url || '',
      resume_summary: data.resume_summary || '',
      tailoring_notes: data.tailoring_notes || '',
      targets: {
        greenhouse: [...(rawTargets.greenhouse || [])],
        lever: [...(rawTargets.lever || [])],
        ashby: [...(rawTargets.ashby || [])],
        workday: [...(rawTargets.workday || [])],
        himalayas: [...(rawTargets.himalayas || [])],
        remotive: [...(rawTargets.remotive || [])],
      },
      include_title_keywords: [...(data.include_title_keywords || [])],
      exclude_title_keywords: [...(data.exclude_title_keywords || [])],
      exclude_keywords: [...(data.exclude_keywords || [])],
      allowed_locations: [...(data.allowed_locations || [])],
      work_modes: [...(data.work_modes || [])],
    };
  } catch (err) {
    errorMsg.value = `Failed to load settings: ${err.message}`;
  } finally {
    loading.value = false;
  }
}

function addBoardSlug(ats) {
  const val = (newSlugs.value[ats] || '').trim().toLowerCase();
  if (!val) return;
  if (!form.value.targets[ats].includes(val)) {
    form.value.targets[ats].push(val);
  }
  newSlugs.value[ats] = '';
}

function removeBoardSlug(ats, index) {
  form.value.targets[ats].splice(index, 1);
}

function addWorkdayTarget() {
  errorMsg.value = '';
  const slug = buildWorkdaySlug(workdayUrlInput.value, workdayQueryInput.value);
  if (!slug) {
    errorMsg.value =
      'Invalid Workday URL or slug. Paste a URL like https://myworkdayjobs.com';
    return;
  }
  if (!form.value.targets.workday.includes(slug)) {
    form.value.targets.workday.push(slug);
  }
  workdayUrlInput.value = '';
  workdayQueryInput.value = '';
}

function addArrayItem(field) {
  const val = (newKeyword.value[field] || '').trim();
  if (!val) return;
  if (!form.value[field].includes(val)) {
    form.value[field].push(val);
  }
  newKeyword.value[field] = '';
}

function removeArrayItem(field, index) {
  form.value[field].splice(index, 1);
}

function toggleWorkMode(mode) {
  const idx = form.value.work_modes.indexOf(mode);
  if (idx === -1) form.value.work_modes.push(mode);
  else form.value.work_modes.splice(idx, 1);
}

async function saveSettings() {
  saving.value = true;
  message.value = '';
  errorMsg.value = '';

  // Clean empty ATS arrays so targets JSON stays tidy
  const cleanedTargets = {};
  for (const [ats, list] of Object.entries(form.value.targets)) {
    if (list.length > 0) cleanedTargets[ats] = list;
  }

  try {
    const { error } = await supabase
      .from('tenants')
      .update({
        file_prefix: form.value.file_prefix.trim() || form.value.user_id,
        min_score: Number(form.value.min_score) || 75,
        discord_webhook_url: form.value.discord_webhook_url.trim() || null,
        resume_summary: form.value.resume_summary.trim(),
        tailoring_notes: form.value.tailoring_notes.trim() || null,
        targets: cleanedTargets,
        include_title_keywords: form.value.include_title_keywords,
        exclude_title_keywords: form.value.exclude_title_keywords,
        exclude_keywords: form.value.exclude_keywords,
        allowed_locations: form.value.allowed_locations,
        work_modes: form.value.work_modes,
      })
      .eq('id', form.value.id);

    if (error) throw error;
    message.value = 'Settings saved! Changes take effect on the next scan.';
    emit('updated');
  } catch (err) {
    errorMsg.value = `Save failed: ${err.message}`;
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div v-if="loading" class="center-box">Loading settings...</div>

  <form v-else class="settings-grid" @submit.prevent="saveSettings">
    <div v-if="errorMsg" class="alert error">{{ errorMsg }}</div>
    <div v-if="message" class="alert success">{{ message }}</div>

    <!-- General & Notifications -->
    <section class="card">
      <h2>General &amp; Notifications</h2>
      <div class="row-3">
        <label>
          PDF Filename Prefix
          <input v-model="form.file_prefix" type="text" placeholder="Jane_Doe" />
        </label>
        <label>
          Minimum Match Score (%)
          <input v-model.number="form.min_score" type="number" min="0" max="100" />
        </label>
        <label>
          Discord Webhook URL
          <input v-model="form.discord_webhook_url" type="url" placeholder="https://discord.com..." />
        </label>
      </div>
    </section>

    <!-- Location & Work Modes -->
    <section class="card">
      <h2>Location &amp; Work Mode Filters</h2>
      <div class="work-modes">
        <span class="field-label">Allowed Work Modes:</span>
        <label v-for="mode in ALL_WORK_MODES" :key="mode" class="checkbox-pill">
          <input
            type="checkbox"
            :checked="form.work_modes.includes(mode)"
            @change="toggleWorkMode(mode)"
          />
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
            v-model="newKeyword.allowed_locations"
            type="text"
            placeholder="e.g. Jacksonville, FL"
            @keydown.enter.prevent="addArrayItem('allowed_locations')"
          />
          <button type="button" class="btn-secondary" @click="addArrayItem('allowed_locations')">
            Add Location
          </button>
        </div>
      </div>
    </section>

    <!-- ATS Company Targets -->
    <section class="card">
      <h2>Tracked Companies &amp; Job Boards</h2>

      <div v-for="ats in ['greenhouse', 'lever', 'ashby', 'himalayas', 'remotive']" :key="ats" class="tag-section">
        <span class="field-label">{{ ats.toUpperCase() }} Slugs / Categories:</span>
        <div class="chips">
          <span v-for="(slug, idx) in form.targets[ats]" :key="slug" class="chip">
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

      <!-- Workday URL + Search Query Builder -->
      <div class="tag-section">
        <span class="field-label">WORKDAY Career Portals:</span>
        <div class="chips">
          <span v-for="(wdSlug, idx) in form.targets.workday" :key="wdSlug" class="chip">
            <strong>{{ formatWorkdayDisplay(wdSlug).tenant.toUpperCase() }}</strong>
            &nbsp;({{ formatWorkdayDisplay(wdSlug).query }})
            <button type="button" @click="removeBoardSlug('workday', idx)">×</button>
          </span>
        </div>
        <div class="inline-add">
          <input
            v-model="workdayUrlInput"
            type="text"
            placeholder="Workday career URL or tenant|wdX|site"
            style="flex: 2"
          />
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
    </section>

    <!-- Keyword Filters -->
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
            v-model="newKeyword[field.key]"
            type="text"
            placeholder="Add keyword..."
            @keydown.enter.prevent="addArrayItem(field.key)"
          />
          <button type="button" class="btn-secondary" @click="addArrayItem(field.key)">Add</button>
        </div>
      </div>
    </section>

    <!-- Candidate Profile & AI Tailoring -->
    <section class="card">
      <h2>Candidate Profile &amp; AI Tailoring</h2>
      <label class="block-label">
        Resume Summary (used by Gemini to score fit &amp; tailor summaries)
        <textarea v-model="form.resume_summary" rows="5" required></textarea>
      </label>
      <label class="block-label">
        Custom Cover Letter Tailoring Notes (optional)
        <textarea v-model="form.tailoring_notes" rows="3"></textarea>
      </label>
    </section>

    <div class="save-bar">
      <button type="submit" class="btn-primary save-btn" :disabled="saving">
        {{ saving ? 'Saving...' : 'Save Settings' }}
      </button>
    </div>
  </form>
</template>

<style scoped>
.settings-grid { display: flex; flex-direction: column; gap: 1.25rem; padding-bottom: 3rem; }
.card {
  background: #ffffff; padding: 1.25rem 1.5rem; border-radius: 8px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.05);
}
.card h2 { margin: 0 0 1rem; font-size: 1.1rem; color: #0f172a; }
.row-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 1rem; }
label, .field-label { display: block; font-size: 0.85rem; font-weight: 600; color: #334155; }
.block-label { margin-bottom: 1rem; }
input[type='text'], input[type='number'], input[type='url'], textarea {
  width: 100%; box-sizing: border-box; margin-top: 0.35rem; padding: 0.55rem 0.65rem;
  border: 1px solid #cbd5e1; border-radius: 6px; background: #ffffff; color: #1e293b; font: inherit;
}
.work-modes { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; margin-bottom: 1rem; }
.checkbox-pill {
  display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.3rem 0.65rem;
  border: 1px solid #cbd5e1; border-radius: 6px; cursor: pointer; font-weight: 500;
}
.tag-section { margin-top: 1rem; padding-top: 0.75rem; border-top: 1px solid #f1f5f9; }
.chips { display: flex; flex-wrap: wrap; gap: 0.4rem; margin: 0.5rem 0; }
.chip {
  display: inline-flex; align-items: center; gap: 0.35rem; background: #f1f5f9;
  border: 1px solid #cbd5e1; padding: 0.2rem 0.55rem; border-radius: 999px; font-size: 0.8rem;
}
.chip button {
  border: none; background: transparent; color: #64748b; font-weight: 700;
  cursor: pointer; padding: 0 0.15rem;
}
.inline-add { display: flex; gap: 0.5rem; max-width: 680px; }
.inline-add input { margin-top: 0; }
.alert { padding: 0.75rem 1rem; border-radius: 6px; font-size: 0.9rem; font-weight: 500; }
.alert.error { background: #fee2e2; color: #991b1b; }
.alert.success { background: #dcfce7; color: #166534; }
.save-bar { display: flex; justify-content: flex-end; }
.save-btn { width: auto; padding: 0.65rem 1.75rem; }
</style>
