<script setup>
import { ref, computed, onMounted } from 'vue';
import { supabase } from '../lib/supabase.js';
import {
  validateLatexTemplate,
  STARTER_RESUME_TEX,
  STARTER_COVER_LETTER_TEX,
} from '../lib/latex-validator.js';

const props = defineProps({
  tenantId: { type: String, required: true },
});

const activeDoc = ref('resume');
const loading = ref(true);
const saving = ref(false);
const statusMsg = ref('');
const errorMsg = ref('');

const resumeTex = ref('');
const coverLetterTex = ref('');
const savedSnapshot = ref({ resume_tex: '', cover_letter_tex: '' });

onMounted(loadTemplates);

async function loadTemplates() {
  loading.value = true;
  errorMsg.value = '';
  try {
    const { data, error } = await supabase
      .from('tenant_templates')
      .select('resume_tex, cover_letter_tex')
      .eq('tenant_id', props.tenantId)
      .maybeSingle();

    if (error) throw error;

    resumeTex.value = data?.resume_tex || STARTER_RESUME_TEX;
    coverLetterTex.value = data?.cover_letter_tex || STARTER_COVER_LETTER_TEX;
    savedSnapshot.value = {
      resume_tex: resumeTex.value,
      cover_letter_tex: coverLetterTex.value,
    };
  } catch (err) {
    errorMsg.value = `Failed to load LaTeX templates: ${err.message}`;
  } finally {
    loading.value = false;
  }
}

const resumeValidation = computed(() =>
  validateLatexTemplate(resumeTex.value, ['%%TAILORED_SUMMARY%%'])
);

const coverValidation = computed(() =>
  validateLatexTemplate(coverLetterTex.value, ['%%COMPANY_NAME%%', '%%COVER_LETTER_BODY%%'])
);

const hasUnsavedChanges = computed(
  () =>
    resumeTex.value !== savedSnapshot.value.resume_tex ||
    coverLetterTex.value !== savedSnapshot.value.cover_letter_tex
);

function revertToSaved() {
  resumeTex.value = savedSnapshot.value.resume_tex;
  coverLetterTex.value = savedSnapshot.value.cover_letter_tex;
  statusMsg.value = 'Reverted to last saved version.';
  errorMsg.value = '';
}

function loadStarter() {
  if (activeDoc.value === 'resume') {
    resumeTex.value = STARTER_RESUME_TEX;
  } else {
    coverLetterTex.value = STARTER_COVER_LETTER_TEX;
  }
  statusMsg.value = 'Loaded starter template (click Save Templates to persist).';
}

async function saveTemplates() {
  statusMsg.value = '';
  errorMsg.value = '';

  if (!resumeValidation.value.valid || !coverValidation.value.valid) {
    errorMsg.value = 'Fix the LaTeX validation errors above before saving.';
    return;
  }

  saving.value = true;
  try {
    const { error } = await supabase.from('tenant_templates').upsert(
      {
        tenant_id: props.tenantId,
        resume_tex: resumeTex.value,
        cover_letter_tex: coverLetterTex.value,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'tenant_id' }
    );

    if (error) throw error;

    savedSnapshot.value = {
      resume_tex: resumeTex.value,
      cover_letter_tex: coverLetterTex.value,
    };
    statusMsg.value = 'LaTeX templates saved! Run GitHub Actions with test_docs=true to verify PDF output.';
  } catch (err) {
    errorMsg.value = `Save failed: ${err.message}`;
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <section class="card">
    <div class="tpl-header">
      <div>
        <h2>LaTeX PDF Templates</h2>
        <p v-if="activeDoc === 'resume'" class="hint">
          Required placeholder: <code>%%TAILORED_SUMMARY%%</code>
        </p>
        <p v-else class="hint">
          Required placeholders: <code>%%COMPANY_NAME%%</code>, <code>%%COVER_LETTER_BODY%%</code>
        </p>
      </div>
      <div class="tpl-tabs">
        <button
          type="button"
          :class="['tab', { active: activeDoc === 'resume' }]"
          @click="activeDoc = 'resume'"
        >
          Resume (.tex)
          <span v-if="!resumeValidation.valid" class="warn-dot">!</span>
        </button>
        <button
          type="button"
          :class="['tab', { active: activeDoc === 'cover' }]"
          @click="activeDoc = 'cover'"
        >
          Cover Letter (.tex)
          <span v-if="!coverValidation.valid" class="warn-dot">!</span>
        </button>
      </div>
    </div>

    <div v-if="loading" class="muted">Loading templates...</div>

    <div v-else>
      <div v-if="errorMsg" class="alert error">{{ errorMsg }}</div>
      <div v-if="statusMsg" class="alert success">{{ statusMsg }}</div>

      <!-- Validation Errors Banner -->
      <ul
        v-if="(activeDoc === 'resume' ? resumeValidation.errors : coverValidation.errors).length > 0"
        class="validation-list"
      >
        <li
          v-for="err in activeDoc === 'resume' ? resumeValidation.errors : coverValidation.errors"
          :key="err"
        >
          {{ err }}
        </li>
      </ul>

      <textarea
        v-if="activeDoc === 'resume'"
        v-model="resumeTex"
        rows="20"
        spellcheck="false"
        class="code-editor"
      ></textarea>
      <textarea
        v-else
        v-model="coverLetterTex"
        rows="20"
        spellcheck="false"
        class="code-editor"
      ></textarea>

      <div class="tpl-actions">
        <div class="left-actions">
          <button
            type="button"
            class="btn-secondary"
            :disabled="!hasUnsavedChanges"
            @click="revertToSaved"
          >
            Revert to Saved
          </button>
          <button type="button" class="btn-secondary" @click="loadStarter">
            Reset to Starter
          </button>
        </div>
        <button
          type="button"
          class="btn-primary save-btn"
          :disabled="saving || !resumeValidation.valid || !coverValidation.valid || !hasUnsavedChanges"
          @click="saveTemplates"
        >
          {{ saving ? 'Saving Templates...' : 'Save Templates' }}
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.card {
  background: #ffffff; padding: 1.25rem 1.5rem; border-radius: 8px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.05);
}
.tpl-header {
  display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start;
  gap: 0.75rem; margin-bottom: 1rem;
}
.tpl-header h2 { margin: 0; font-size: 1.1rem; color: #0f172a; }
.hint { margin: 0.25rem 0 0; font-size: 0.8rem; color: #64748b; }
.hint code { background: #f1f5f9; padding: 0.1rem 0.35rem; border-radius: 4px; color: #0f172a; }
.tpl-tabs { display: flex; gap: 0.4rem; }
.warn-dot {
  display: inline-block; margin-left: 0.3rem; padding: 0 0.35rem;
  background: #dc2626; color: #fff; border-radius: 999px; font-size: 0.7rem; font-weight: 700;
}
.code-editor {
  width: 100%; box-sizing: border-box; padding: 0.75rem;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.82rem; line-height: 1.45; border: 1px solid #cbd5e1;
  border-radius: 6px; background: #f8fafc; color: #0f172a; tab-size: 2;
}
.validation-list {
  margin: 0 0 0.75rem; padding: 0.65rem 1.25rem; background: #fef2f2;
  border: 1px solid #fecaca; border-radius: 6px; color: #991b1b; font-size: 0.85rem;
}
.tpl-actions {
  display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center;
  gap: 0.75rem; margin-top: 0.85rem;
}
.left-actions { display: flex; gap: 0.5rem; }
.save-btn { width: auto; padding: 0.6rem 1.5rem; }
.save-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.alert { padding: 0.65rem 0.9rem; border-radius: 6px; font-size: 0.85rem; margin-bottom: 0.75rem; }
.alert.error { background: #fee2e2; color: #991b1b; }
.alert.success { background: #dcfce7; color: #166534; }
.muted { color: #64748b; font-size: 0.9rem; }

@media (max-width: 768px) {
  .card { padding: 1rem; }
  .tpl-tabs { width: 100%; }
  .tpl-tabs .tab { flex: 1; text-align: center; padding: 0.5rem; }
  .code-editor { font-size: 14px; rows: 14; min-height: 280px; }
  .tpl-actions { flex-direction: column; align-items: stretch; }
  .left-actions { width: 100%; }
  .left-actions button { flex: 1; }
  .save-btn { width: 100%; }
}

</style>
