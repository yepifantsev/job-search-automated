<script setup>
import { ref, onMounted } from 'vue';
import { supabase } from '../lib/supabase.js';

const props = defineProps({
  job: { type: Object, required: true },
  tenantId: { type: String, required: true },
});

const emit = defineEmits(['close']);

const items = ref([]);
const loading = ref(true);
const newQuestion = ref('');
const drafting = ref(false);
const savingId = ref(null);
const copiedId = ref(null);
const errorMsg = ref('');

onMounted(loadQaItems);

async function loadQaItems() {
  loading.value = true;
  errorMsg.value = '';
  const { data, error } = await supabase
    .from('job_qa')
    .select('id, question, answer, updated_at')
    .eq('job_record_id', props.job.id)
    .order('created_at', { ascending: true });

  if (error) {
    errorMsg.value = `Failed to load Q&A: ${error.message}`;
  } else {
    items.value = data || [];
  }
  loading.value = false;
}

async function addAndDraftQuestion() {
  const q = newQuestion.value.trim();
  if (!q) return;

  drafting.value = true;
  errorMsg.value = '';

  try {
    const { data: fnData, error: fnErr } = await supabase.functions.invoke(
      'draft-application-answer',
      {
        body: {
          company: props.job.company,
          title: props.job.title,
          description: props.job.description || '',
          question: q,
        },
      }
    );

    if (fnErr) {
      let detail = fnErr.message;
      try {
        const body = await fnErr.context?.json();
        if (body?.error) detail = body.error;
      } catch {}
      throw new Error(detail);
    }

    const draftedAnswer = fnData?.answer || '';

    const { data: inserted, error: insErr } = await supabase
      .from('job_qa')
      .insert({
        tenant_id: props.tenantId,
        job_record_id: props.job.id,
        question: q,
        answer: draftedAnswer,
      })
      .select('id, question, answer, updated_at')
      .single();

    if (insErr) throw insErr;

    items.value.push(inserted);
    newQuestion.value = '';
  } catch (err) {
    errorMsg.value = `Draft failed: ${err.message}`;
  } finally {
    drafting.value = false;
  }
}

async function regenerateAnswer(item) {
  savingId.value = item.id;
  errorMsg.value = '';
  try {
    const { data: fnData, error: fnErr } = await supabase.functions.invoke(
      'draft-application-answer',
      {
        body: {
          company: props.job.company,
          title: props.job.title,
          description: props.job.description || '',
          question: item.question,
        },
      }
    );
    
    if (fnErr) {
      let detail = fnErr.message;
      try {
        const body = await fnErr.context?.json();
        if (body?.error) detail = body.error;
      } catch {}
      throw new Error(detail);
    }

    item.answer = fnData?.answer || '';
    await saveAnswer(item);
  } catch (err) {
    errorMsg.value = `Regenerate failed: ${err.message}`;
  } finally {
    savingId.value = null;
  }
}

async function saveAnswer(item) {
  savingId.value = item.id;
  const { error } = await supabase
    .from('job_qa')
    .update({ answer: item.answer, updated_at: new Date().toISOString() })
    .eq('id', item.id);

  if (error) {
    errorMsg.value = `Save failed: ${error.message}`;
  }
  savingId.value = null;
}

async function deleteItem(id, index) {
  const { error } = await supabase.from('job_qa').delete().eq('id', id);
  if (!error) items.value.splice(index, 1);
}

async function copyText(item) {
  await navigator.clipboard.writeText(item.answer || '');
  copiedId.value = item.id;
  setTimeout(() => {
    if (copiedId.value === item.id) copiedId.value = null;
  }, 1500);
}
</script>

<template>
  <div class="modal-backdrop" @click.self="emit('close')">
    <div class="modal-panel">
      <header class="modal-header">
        <div>
          <h3>Application Q&amp;A Assistant</h3>
          <p class="job-meta">{{ job.company }} &mdash; {{ job.title }}</p>
        </div>
        <button type="button" class="close-btn" @click="emit('close')">×</button>
      </header>

      <div class="modal-body">
        <div v-if="errorMsg" class="alert error">{{ errorMsg }}</div>

        <form class="ask-box" @submit.prevent="addAndDraftQuestion">
          <label class="field-label">Paste Application Question</label>
          <textarea
            v-model="newQuestion"
            rows="3"
            placeholder="e.g. Describe an example where you improved developer velocity while improving security posture."
            required
          ></textarea>
          <div class="ask-actions">
            <span v-if="!job.description" class="hint-warn">
              Legacy match (no stored description — drafting from role title &amp; resume)
            </span>
            <button type="submit" class="btn-primary" :disabled="drafting || !newQuestion.trim()">
              {{ drafting ? 'Drafting with AI...' : 'Draft Answer with AI' }}
            </button>
          </div>
        </form>

        <div v-if="loading" class="muted">Loading saved answers...</div>
        <div v-else-if="items.length === 0" class="muted">
          No application questions saved for this role yet.
        </div>

        <div v-else class="qa-list">
          <article v-for="(item, idx) in items" :key="item.id" class="qa-card">
            <div class="qa-q">
              <strong>Q: {{ item.question }}</strong>
              <button type="button" class="del-btn" title="Delete" @click="deleteItem(item.id, idx)">
                Delete
              </button>
            </div>
            <textarea v-model="item.answer" rows="6" class="answer-box"></textarea>
            <div class="qa-actions">
              <button
                type="button"
                class="btn-secondary"
                :disabled="savingId === item.id"
                @click="regenerateAnswer(item)"
              >
                Regenerate
              </button>
              <button type="button" class="btn-secondary" @click="copyText(item)">
                {{ copiedId === item.id ? 'Copied!' : 'Copy Answer' }}
              </button>
              <button
                type="button"
                class="btn-primary"
                :disabled="savingId === item.id"
                @click="saveAnswer(item)"
              >
                {{ savingId === item.id ? 'Saving...' : 'Save' }}
              </button>
            </div>
          </article>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.modal-backdrop {
  position: fixed; inset: 0; background: rgba(15, 23, 42, 0.55);
  display: flex; justify-content: center; align-items: flex-start;
  padding: 2rem 1rem; overflow-y: auto; z-index: 50;
}
.modal-panel {
  background: #ffffff; width: 100%; max-width: 720px; border-radius: 10px;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.2); overflow: hidden;
}
.modal-header {
  display: flex; justify-content: space-between; align-items: flex-start;
  padding: 1rem 1.25rem; border-bottom: 1px solid #e2e8f0; background: #f8fafc;
}
.modal-header h3 { margin: 0; font-size: 1.1rem; }
.job-meta { margin: 0.2rem 0 0; font-size: 0.85rem; color: #475569; font-weight: 600; }
.close-btn {
  border: none; background: transparent; font-size: 1.5rem; line-height: 1;
  cursor: pointer; color: #64748b; padding: 0 0.25rem;
}
.modal-body { padding: 1.25rem; display: flex; flex-direction: column; gap: 1rem; }
.field-label { display: block; font-size: 0.85rem; font-weight: 600; margin-bottom: 0.35rem; }
textarea {
  width: 100%; box-sizing: border-box; padding: 0.6rem; border: 1px solid #cbd5e1;
  border-radius: 6px; font: inherit; line-height: 1.45;
}
.ask-actions {
  display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center;
  gap: 0.5rem; margin-top: 0.5rem;
}
.hint-warn { font-size: 0.78rem; color: #92400e; }
.qa-list { display: flex; flex-direction: column; gap: 1rem; }
.qa-card {
  border: 1px solid #e2e8f0; border-radius: 8px; padding: 0.9rem; background: #f8fafc;
}
.qa-q { display: flex; justify-content: space-between; gap: 0.5rem; margin-bottom: 0.5rem; font-size: 0.9rem; }
.del-btn { border: none; background: transparent; color: #dc2626; font-size: 0.8rem; cursor: pointer; }
.answer-box { background: #ffffff; }
.qa-actions { display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 0.5rem; }
.alert.error { background: #fee2e2; color: #991b1b; padding: 0.65rem; border-radius: 6px; font-size: 0.85rem; }
.muted { color: #64748b; font-size: 0.9rem; text-align: center; padding: 1rem 0; }

@media (max-width: 768px) {
  .modal-backdrop { padding: 0.5rem; }
  .modal-body { padding: 0.9rem; }
  .qa-actions { flex-wrap: wrap; }
  .qa-actions button { flex: 1 1 auto; }
}
</style>
