<script setup>
import { ref, onMounted } from 'vue';
import { supabase } from '../lib/supabase.js';
import TargetsSection from './settings/TargetsSection.vue';
import FiltersSection from './settings/FiltersSection.vue';
import ProfileSection from './settings/ProfileSection.vue';

const props = defineProps({
  mode: { type: String, default: 'settings' },
});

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
    hn: [],
  },
  include_title_keywords: [],
  exclude_title_keywords: [],
  exclude_keywords: [],
  allowed_locations: [],
  work_modes: [],
});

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
        hn: [...(rawTargets.hn || [])],
        bamboohr: [...(rawTargets.bamboohr || [])],
        teamtailor: [...(rawTargets.teamtailor || [])],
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

async function saveSettings() {
  saving.value = true;
  message.value = '';
  errorMsg.value = '';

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

    <template v-if="props.mode === 'settings'">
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

      <FiltersSection v-model="form" />
      <ProfileSection v-model="form" />
    </template>

    <TargetsSection
      v-else-if="props.mode === 'targets'"
      v-model="form.targets"
      @error="errorMsg = $event"
    />

    <div class="save-bar">
      <button type="submit" class="btn-primary save-btn" :disabled="saving">
        {{ saving ? 'Saving...' : 'Save Settings' }}
      </button>
    </div>
  </form>
</template>

<style scoped>
.settings-grid { display: flex; flex-direction: column; gap: 1.25rem; padding-bottom: 3rem; }
.row-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 1rem; }
.alert { padding: 0.75rem 1rem; border-radius: 6px; font-size: 0.9rem; font-weight: 500; }
.alert.error { background: #fee2e2; color: #991b1b; }
.alert.success { background: #dcfce7; color: #166534; }
.save-bar { display: flex; justify-content: flex-end; }
.save-btn { width: auto; padding: 0.65rem 1.75rem; }

:deep(.card) {
  background: #ffffff; padding: 1.25rem 1.5rem; border-radius: 8px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.05);
}
:deep(.card h2) { margin: 0 0 1rem; font-size: 1.1rem; color: #0f172a; }
:deep(label), :deep(.field-label) { display: block; font-size: 0.85rem; font-weight: 600; color: #334155; }
:deep(.block-label) { margin-bottom: 1rem; }
:deep(input[type='text']), :deep(input[type='number']), :deep(input[type='url']), :deep(textarea) {
  width: 100%; box-sizing: border-box; margin-top: 0.35rem; padding: 0.55rem 0.65rem;
  border: 1px solid #cbd5e1; border-radius: 6px; background: #ffffff; color: #1e293b; font: inherit;
}
:deep(.work-modes) { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; margin-bottom: 1rem; }
:deep(.checkbox-pill) {
  display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.3rem 0.65rem;
  border: 1px solid #cbd5e1; border-radius: 6px; cursor: pointer; font-weight: 500;
}
:deep(.tag-section) { margin-top: 1rem; padding-top: 0.75rem; border-top: 1px solid #f1f5f9; }
:deep(.chips) { display: flex; flex-wrap: wrap; gap: 0.4rem; margin: 0.5rem 0; }
:deep(.chip) {
  display: inline-flex; align-items: center; gap: 0.35rem; background: #f1f5f9;
  border: 1px solid #cbd5e1; padding: 0.2rem 0.55rem; border-radius: 999px; font-size: 0.8rem;
}
:deep(.chip button) {
  border: none; background: transparent; color: #64748b; font-weight: 700;
  cursor: pointer; padding: 0 0.15rem;
}
:deep(.inline-add) { display: flex; gap: 0.5rem; max-width: 680px; }
:deep(.inline-add input) { margin-top: 0; }

@media (max-width: 768px) {
  :deep(.work-modes .field-label) {
    flex: 1 1 100%;
    width: 100%;
  }
}
</style>
