<script setup>
import { ref, computed } from 'vue';
import { supabase } from '../lib/supabase.js';

import JobQaModal from './JobQaModal.vue';

const props = defineProps({
  tenantId: { type: String, default: '' },
  jobs: { type: Array, required: true },
  loading: { type: Boolean, default: false },
});

const emit = defineEmits(['refresh']);

const STATUS_OPTIONS = ['matched', 'applied', 'interview', 'rejected', 'skipped'];

const savingId = ref(null);
const statusFilter = ref('all');
const searchQuery = ref('');
const sortBy = ref('matched_at');
const sortDir = ref('desc');
const activeQaJob = ref(null);
const ingestUrl = ref('');
const ingesting = ref(false);
const ingestError = ref('');
const ingestNotice = ref('');

async function handleIngestUrl() {
  const url = ingestUrl.value.trim();
  if (!url || !props.tenantId) return;

  ingesting.value = true;
  ingestError.value = '';
  ingestNotice.value = '';

  try {
    const { data, error } = await supabase.functions.invoke('ingest-job-url', {
      body: { url, tenantId: props.tenantId },
    });

    if (error) {
      const detail = await error.context?.json?.().catch(() => null);
      throw new Error(detail?.error || error.message || 'Failed to ingest URL');
    }
    if (data?.error) throw new Error(data.error);

    ingestUrl.value = '';

    if (data?.matched === false && data?.job) {
      const label = [data.job.title, data.job.company].filter(Boolean).join(' at ');
      ingestNotice.value = `${label ? `${label}: ` : ''}Scored ${data.job.score}% (below your ${data.minScore}% threshold) — saved as seen.`;
    } else {
      statusFilter.value = 'all';
      emit('refresh');
    }
  } catch (err) {
    ingestError.value = err.message || 'Could not import job URL.';
  } finally {
    ingesting.value = false;
  }
}

const buildingDocIds = ref(new Set());
const queuedDocIds = ref(new Set());

async function triggerBuildDocs(job) {
  if (!props.tenantId || !job.job_id) return;

  buildingDocIds.value.add(job.id);
  ingestError.value = '';

  try {
    const { data, error } = await supabase.functions.invoke('trigger-build-docs', {
      body: { tenantId: props.tenantId, jobId: job.job_id },
    });

    if (error) {
      const detail = await error.context?.json?.().catch(() => null);
      throw new Error(detail?.error || error.message || 'Failed to queue PDF build');
    }
    if (data?.error) throw new Error(data.error);

    queuedDocIds.value.add(job.id);
  } catch (err) {
    ingestError.value = err.message || 'Could not trigger PDF build.';
  } finally {
    buildingDocIds.value.delete(job.id);
  }
}

async function updateStatus(job, newStatus) {
  savingId.value = job.id;
  const appliedAt =
    newStatus === 'applied' && !job.applied_at ? new Date().toISOString() : job.applied_at;

  const { error } = await supabase
    .from('job_records')
    .update({ status: newStatus, applied_at: appliedAt })
    .eq('id', job.id);

  if (!error) {
    job.status = newStatus;
    job.applied_at = appliedAt;
  }
  savingId.value = null;
}

async function saveNotes(job) {
  savingId.value = job.id;
  await supabase
    .from('job_records')
    .update({ notes: job.notes || '' })
    .eq('id', job.id);
  savingId.value = null;
}

function toggleSort(column) {
  if (sortBy.value === column) {
    sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc';
  } else {
    sortBy.value = column;
    sortDir.value = column === 'company' || column === 'title' ? 'asc' : 'desc';
  }
}

const statusCounts = computed(() => {
  const counts = { all: props.jobs.length };
  for (const s of STATUS_OPTIONS) counts[s] = 0;
  for (const j of props.jobs) {
    if (counts[j.status] !== undefined) counts[j.status]++;
  }
  return counts;
});

const filteredAndSortedJobs = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();

  return props.jobs
    .filter((j) => {
      if (statusFilter.value !== 'all' && j.status !== statusFilter.value) return false;
      if (!q) return true;
      return (
        (j.company || '').toLowerCase().includes(q) ||
        (j.title || '').toLowerCase().includes(q) ||
        (j.reason || '').toLowerCase().includes(q) ||
        (j.notes || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      const col = sortBy.value;
      let valA = a[col] ?? '';
      let valB = b[col] ?? '';
      if (col === 'score') {
        valA = Number(valA) || 0;
        valB = Number(valB) || 0;
      } else {
        valA = String(valA).toLowerCase();
        valB = String(valB).toLowerCase();
      }
      if (valA < valB) return sortDir.value === 'asc' ? -1 : 1;
      if (valA > valB) return sortDir.value === 'asc' ? 1 : -1;
      return 0;
    });
});
</script>

<template>
  <div>
      
    <form class="ingest-bar" @submit.prevent="handleIngestUrl">
      <input
        v-model="ingestUrl"
        type="url"
        required
        placeholder="Paste external job URL (e.g. Rippling, SmartRecruiters, company career page)..."
        class="ingest-input"
        :disabled="ingesting || !tenantId"
      />
      <button type="submit" class="btn-primary" :disabled="ingesting || !ingestUrl.trim() || !tenantId">
        {{ ingesting ? 'Scoring...' : '+ Add & Score URL' }}
      </button>
    </form>
    <div v-if="ingestError" class="ingest-error">{{ ingestError }}</div>
    <div v-if="ingestNotice" class="ingest-notice">
      <span>{{ ingestNotice }}</span>
      <button type="button" class="notice-dismiss" @click="ingestNotice = ''" aria-label="Dismiss">✕</button>
    </div>

    <div class="toolbar">
      <div class="tabs">
        <button
          v-for="tab in ['all', ...STATUS_OPTIONS]"
          :key="tab"
          :class="['tab', { active: statusFilter === tab }]"
          @click="statusFilter = tab"
        >
          {{ tab.toUpperCase() }} ({{ statusCounts[tab] || 0 }})
        </button>
      </div>
      <div class="toolbar-right">
        <input
          v-model="searchQuery"
          type="search"
          placeholder="Search company, title, reason, or notes..."
          class="search-input"
        />
        <button
          type="button"
          class="btn-secondary"
          :disabled="loading"
          @click="emit('refresh')"
        >
          {{ loading ? 'Refreshing...' : 'Refresh' }}
        </button>
      </div>
    </div>

    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th @click="toggleSort('score')" class="sortable">
              Score {{ sortBy === 'score' ? (sortDir === 'asc' ? '▲' : '▼') : '' }}
            </th>
            <th @click="toggleSort('salary')" class="sortable">
              Pay {{ sortBy === 'salary' ? (sortDir === 'asc' ? '▲' : '▼') : '' }}
            </th>
            <th @click="toggleSort('company')" class="sortable">
              Company {{ sortBy === 'company' ? (sortDir === 'asc' ? '▲' : '▼') : '' }}
            </th>
            <th @click="toggleSort('title')" class="sortable">
              Role {{ sortBy === 'title' ? (sortDir === 'asc' ? '▲' : '▼') : '' }}
            </th>
            <th @click="toggleSort('matched_at')" class="sortable">
              Matched {{ sortBy === 'matched_at' ? (sortDir === 'asc' ? '▲' : '▼') : '' }}
            </th>
            <th @click="toggleSort('status')" class="sortable">
              Status {{ sortBy === 'status' ? (sortDir === 'asc' ? '▲' : '▼') : '' }}
            </th>
            <th>Notes</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="filteredAndSortedJobs.length === 0">
            <td colspan="7" class="empty">No job matches found for the current filter.</td>
          </tr>
          <tr
            v-for="job in filteredAndSortedJobs"
            :key="job.id"
            :class="`row-${job.status}`"
          >
            <td data-label="Score">
              <span :class="['score-pill', job.score >= 90 ? 'high' : 'mid']">
                {{ job.score ?? '--' }}%
              </span>
            </td>
            <td data-label="Pay" class="nowrap pay-cell">
              {{ job.salary || 'N/A' }}
            </td>
            <td data-label="Company" class="bold">{{ job.company }}</td>
            <td data-label="Role">
              <div class="role-header">
                <a v-if="job.url" :href="job.url" target="_blank" rel="noopener">{{ job.title }}</a>
                <span v-else>{{ job.title }}</span>
                <span
                  v-if="job.docs_generated !== null"
                  :class="['doc-pill', job.docs_generated ? 'ready' : 'missing']"
                  :title="job.docs_generated ? 'Tailored Resume & Cover Letter PDFs sent to Discord' : 'PDFs were not generated — run npm run tailor locally'"
                >
                  {{ job.docs_generated ? '📄 PDFs' : '⚠️ No PDF' }}
                </span>
                <button
                  v-if="job.docs_generated === false"
                  type="button"
                  class="qa-btn"
                  :disabled="buildingDocIds.has(job.id) || queuedDocIds.has(job.id)"
                  @click="triggerBuildDocs(job)"
                >
                  {{
                    buildingDocIds.has(job.id)
                      ? 'Queueing...'
                      : queuedDocIds.has(job.id)
                        ? '⏳ Building (~60s)'
                        : '⚙️ Build PDFs'
                  }}
                </button>
                <button type="button" class="qa-btn" @click="activeQaJob = job">
                💬 Q&amp;A
                </button>
              </div>
              <div class="reason">{{ job.reason }}</div>
            </td>
            <td data-label="Matched" class="nowrap">{{ (job.matched_at || '').slice(0, 10) }}</td>
            <td data-label="Status">
              <select
                :value="job.status"
                :disabled="savingId === job.id"
                @change="updateStatus(job, $event.target.value)"
              >
                <option v-for="st in STATUS_OPTIONS" :key="st" :value="st">
                  {{ st }}
                </option>
              </select>
            </td>
            <td data-label="Notes">
              <input
                v-model="job.notes"
                type="text"
                placeholder="Add note..."
                class="notes-input"
                @blur="saveNotes(job)"
                @keyup.enter="$event.target.blur()"
              />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>

  <JobQaModal
    v-if="activeQaJob && tenantId"
    :job="activeQaJob"
    :tenant-id="tenantId"
    @close="activeQaJob = null"
    />

</template>

<style scoped>
.ingest-bar {
  display: flex;
  gap: 0.5rem;
  margin-bottom: 0.85rem;
}
.ingest-input {
  flex: 1;
  min-width: 0;
  padding: 0.5rem 0.75rem;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  font-size: 0.9rem;
  background: #fff;
}
.ingest-error {
  color: #b91c1c;
  background: #fee2e2;
  border: 1px solid #fecaca;
  padding: 0.45rem 0.75rem;
  border-radius: 6px;
  font-size: 0.85rem;
  margin-bottom: 0.85rem;
}
.ingest-notice {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
  color: #92400e;
  background: #fef3c7;
  border: 1px solid #fde68a;
  padding: 0.45rem 0.75rem;
  border-radius: 6px;
  font-size: 0.85rem;
  margin-bottom: 0.85rem;
}
.notice-dismiss {
  background: transparent;
  border: none;
  color: inherit;
  font-weight: 700;
  cursor: pointer;
  padding: 0 0.25rem;
}

.toolbar { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.75rem; margin-bottom: 1rem; }
.toolbar-right { display: flex; gap: 0.5rem; align-items: center; }
.tabs { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.search-input { padding: 0.45rem 0.75rem; border: 1px solid #cbd5e1; border-radius: 6px; min-width: 260px; }
.table-wrap { background: #fff; border-radius: 8px; box-shadow: 0 1px 4px rgba(0,0,0,0.05); overflow-x: auto; }
table { width: 100%; border-collapse: collapse; text-align: left; font-size: 0.9rem; }
th, td { padding: 0.75rem; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
th.sortable { cursor: pointer; user-select: none; white-space: nowrap; background: #f1f5f9; }
.score-pill { font-weight: 700; padding: 0.2rem 0.45rem; border-radius: 4px; font-size: 0.8rem; }
.score-pill.high { background: #dcfce7; color: #166534; }
.score-pill.mid { background: #dbeafe; color: #1e40af; }
.role-header { display: flex; flex-wrap: wrap; align-items: center; gap: 0.45rem; }
.doc-pill {
  font-size: 0.72rem; font-weight: 600; padding: 0.12rem 0.45rem;
  border-radius: 999px; white-space: nowrap;
}
.doc-pill.ready { background: #dcfce7; color: #166534; }
.doc-pill.missing { background: #fef3c7; color: #92400e; }
.bold { font-weight: 600; }
.reason { font-size: 0.8rem; color: #64748b; margin-top: 0.25rem; }
.nowrap { white-space: nowrap; }
.notes-input {
  width: 100%;
  max-width: 180px;
  min-width: 110px;
  box-sizing: border-box;
  padding: 0.35rem 0.5rem;
  border: 1px solid #cbd5e1;
  border-radius: 4px;
}
.empty { text-align: center; color: #64748b; padding: 2rem; }
.qa-btn{ font-size: 0.72rem; padding: 0.12rem 0.5rem; border: 1px solid #cbd5e1; border-radius: 999px; background: #fff; cursor: pointer; }
.pay-cell { font-size: 0.85rem; color: #334155; font-weight: 500; }

tr.row-matched { background-color: transparent; }
tr.row-skipped { background-color: #f1f5f9; color: #64748b; }
tr.row-rejected { background-color: #fee2e2; }
tr.row-applied { background-color: #dcfce7; }
tr.row-interview { background-color: #dbeafe; }

@media (max-width: 768px) {
  .ingest-bar { flex-direction: column; }
  .ingest-bar button { width: 100%; }

  .toolbar-right { width: 100%; flex-wrap: wrap; }
  .search-input { min-width: 0; width: 100%; flex: 1 1 100%; }

  .table-wrap { background: transparent; box-shadow: none; overflow-x: visible; }
  table, tbody, tr, td { display: block; width: 100%; box-sizing: border-box; }
  thead { display: none; }

  tbody tr {
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    padding: 0.75rem;
    margin-bottom: 0.75rem;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
  }
  tbody tr.row-skipped { background-color: #f1f5f9; }
  tbody tr.row-rejected { background-color: #fee2e2; }
  tbody tr.row-applied { background-color: #dcfce7; }
  tbody tr.row-interview { background-color: #dbeafe; }

  tbody td { border-bottom: none; padding: 0.3rem 0; }
  tbody td[data-label="Score"],
  tbody td[data-label="Pay"],
  tbody td[data-label="Company"],
  tbody td[data-label="Matched"] {
    display: inline-block;
    width: auto;
    margin-right: 0.5rem;
    vertical-align: middle;
  }
  tbody td[data-label="Matched"] { font-size: 0.8rem; color: #64748b; }
  tbody td[data-label="Status"] select,
  tbody td[data-label="Notes"] .notes-input {
    max-width: none;
    width: 100%;
    min-width: 0;
    padding: 0.5rem 0.6rem;
    margin-top: 0.2rem;
  }
}
</style>
