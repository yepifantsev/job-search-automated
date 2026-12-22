<script setup>
import { ref, computed, onMounted } from 'vue';
import { supabase } from './lib/supabase.js';
import SettingsTab from './components/SettingsTab.vue';
import TemplatesEditor from './components/TemplatesEditor.vue';

const session = ref(null);
const authLoading = ref(true);
const email = ref('');
const password = ref('');
const authError = ref('');

const tenant = ref(null);
const jobs = ref([]);
const loadingJobs = ref(false);
const savingId = ref(null);

const statusFilter = ref('all');
const searchQuery = ref('');
const sortBy = ref('matched_at');
const sortDir = ref('desc');

const activeView = ref('matches');

const STATUS_OPTIONS = ['matched', 'applied', 'interview', 'rejected', 'skipped'];

onMounted(async () => {
  const { data } = await supabase.auth.getSession();
  session.value = data.session;
  authLoading.value = false;

  if (session.value) {
    await loadTenantAndJobs();
  }

  supabase.auth.onAuthStateChange(async (_event, newSession) => {
    session.value = newSession;
    if (newSession) {
      await loadTenantAndJobs();
    } else {
      tenant.value = null;
      jobs.value = [];
    }
  });
});

async function handleLogin() {
  authError.value = '';
  const { error } = await supabase.auth.signInWithPassword({
    email: email.value.trim(),
    password: password.value,
  });
  if (error) {
    authError.value = error.message;
  }
}

async function handleLogout() {
  await supabase.auth.signOut();
}

async function loadTenantAndJobs() {
  loadingJobs.value = true;
  try {
    const { data: tenantRow, error: tenantErr } = await supabase
      .from('tenants')
      .select('id, user_id, file_prefix, min_score')
      .single();

    if (tenantErr) throw tenantErr;
    tenant.value = tenantRow;

    const { data: jobRows, error: jobsErr } = await supabase
      .from('job_records')
      .select('id, job_id, source, company, title, url, score, reason, status, matched_at, applied_at, notes, docs_generated')
      .neq('status', 'seen')
      .order('matched_at', { ascending: false, nullsFirst: false })
      .limit(500);

    if (jobsErr) throw jobsErr;
    jobs.value = jobRows || [];
  } catch (err) {
    console.error('Failed to load dashboard data:', err.message);
  } finally {
    loadingJobs.value = false;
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
  const counts = { all: jobs.value.length };
  for (const s of STATUS_OPTIONS) counts[s] = 0;
  for (const j of jobs.value) {
    if (counts[j.status] !== undefined) counts[j.status]++;
  }
  return counts;
});

const filteredAndSortedJobs = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();

  return jobs.value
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
  <main class="container">
    <div v-if="authLoading" class="center-box">Loading session...</div>

    <!-- Login View -->
    <section v-else-if="!session" class="login-card">
      <h1>Job Match Tracker</h1>
      <p class="subtitle">Sign in to review and manage your tailored job matches.</p>
      <form @submit.prevent="handleLogin">
        <label>
          Email
          <input v-model="email" type="email" required autocomplete="email" />
        </label>
        <label>
          Password
          <input v-model="password" type="password" required autocomplete="current-password" />
        </label>
        <p v-if="authError" class="error">{{ authError }}</p>
        <button type="submit" class="btn-primary">Sign In</button>
      </form>
    </section>

    <!-- Authenticated Dashboard -->
    <section v-else>
      <header class="topbar">
        <div>
          <h1>Job Match Tracker</h1>
          <span v-if="tenant" class="badge">Tenant: {{ tenant.user_id }}</span>
        </div>
        <div class="actions">
          <button
            :class="['tab', { active: activeView === 'matches' }]"
            @click="activeView = 'matches'"
          >
            Matches
          </button>
          <button
            :class="['tab', { active: activeView === 'targets' }]"
            @click="activeView = 'targets'"
          >
            Targets
          </button>
          <button
            v-if="tenant"
            :class="['tab', { active: activeView === 'templates' }]"
            @click="activeView = 'templates'"
          >
            Templates
          </button>
          <button
            :class="['tab', { active: activeView === 'settings' }]"
            @click="activeView = 'settings'"
          >
            Settings
          </button>
          <button @click="handleLogout" class="btn-secondary">Sign Out</button>
        </div>
      </header>

      <template v-if="activeView === 'matches'">
        <!-- Filter Tabs & Search -->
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
              :disabled="loadingJobs"
              @click="loadTenantAndJobs"
            >
              {{ loadingJobs ? 'Refreshing...' : 'Refresh' }}
            </button>
          </div>
        </div>

        <!-- Matches Table -->
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th @click="toggleSort('score')" class="sortable">
                  Score {{ sortBy === 'score' ? (sortDir === 'asc' ? '▲' : '▼') : '' }}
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
                <td colspan="6" class="empty">No job matches found for the current filter.</td>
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
      </template>

      <SettingsTab
        v-else-if="activeView === 'settings' || activeView === 'targets'"
        :mode="activeView"
        @updated="loadTenantAndJobs"
      />
      
      <TemplatesEditor v-else-if="activeView === 'templates' && tenant" :tenant-id="tenant.id" />

    </section>
  </main>
</template>

<style>
  :root {
    color-scheme: light;
    font-family: system-ui, -apple-system, sans-serif;
    color: #1e293b;
    background: #f8fafc;
  }
  body {
    margin: 0;
    background: #f8fafc;
    color: #1e293b;
  }
  button, input, select {
    font: inherit;
    color: #1e293b;
    background-color: #ffffff;
  }
  .container { max-width: 1200px; margin: 0 auto; padding: 1.5rem; }
  .center-box { text-align: center; padding: 4rem; color: #64748b; }
  .login-card {
    max-width: 380px; margin: 4rem auto; background: #fff; padding: 2rem;
    border-radius: 10px; box-shadow: 0 2px 10px rgba(0, 0, 0, 0.06);
  }
  .login-card label { display: block; margin-bottom: 1rem; font-size: 0.9rem; font-weight: 600; }
  .login-card input {
    width: 100%; box-sizing: border-box; margin-top: 0.35rem; padding: 0.6rem;
    border: 1px solid #cbd5e1; border-radius: 6px;
  }
  .subtitle { color: #64748b; font-size: 0.9rem; margin-bottom: 1.5rem; }
  .error { color: #dc2626; font-size: 0.85rem; }
  .topbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.25rem; }
  .topbar h1 { margin: 0; font-size: 1.5rem; }
  .badge {
    display: inline-block; margin-top: 0.25rem; font-size: 0.8rem;
    background: #e2e8f0; padding: 0.15rem 0.5rem; border-radius: 4px;
  }
  .actions { display: flex; gap: 0.5rem; }
  .btn-primary {
    background-color: #2563eb;
    color: #ffffff;
  }
  .btn-secondary {
    padding: 0.5rem 0.9rem; background: #fff; border: 1px solid #cbd5e1;
    border-radius: 6px; cursor: pointer;
  }
  .toolbar { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.75rem; margin-bottom: 1rem; }
  .toolbar-right { display: flex; gap: 0.5rem; align-items: center; }
  .tabs { display: flex; flex-wrap: wrap; gap: 0.4rem; }
  .tab {
    padding: 0.4rem 0.75rem; border: 1px solid #cbd5e1; background: #fff;
    border-radius: 6px; font-size: 0.8rem; cursor: pointer;
  }
  .tab.active {
    background-color: #1e293b;
    color: #ffffff;
    border-color: #1e293b;
  }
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
  .notes-input { width: 100%; min-width: 150px; padding: 0.35rem 0.5rem; border: 1px solid #cbd5e1; border-radius: 4px; }
  .empty { text-align: center; color: #64748b; padding: 2rem; }
  tr.row-matched { background-color: transparent; }
  tr.row-skipped { background-color: #f1f5f9; color: #64748b; }
  tr.row-rejected { background-color: #fee2e2; }
  tr.row-applied { background-color: #dcfce7; }
  tr.row-interview { background-color: #dbeafe; }

  @media (max-width: 768px) {
    .container { padding: 0.85rem; }
    .login-card { margin: 1.5rem auto; padding: 1.25rem; }
    input, select, textarea { font-size: 16px; }

    .topbar { flex-direction: column; align-items: flex-start; gap: 0.75rem; }
    .topbar h1 { font-size: 1.3rem; }
    .actions { width: 100%; flex-wrap: wrap; }
    .actions .tab, .actions .btn-secondary { flex: 1 1 auto; text-align: center; padding: 0.5rem 0.65rem; }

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
    tbody td {
      border-bottom: none;
      padding: 0.3rem 0;
    }
    tbody td[data-label="Score"],
    tbody td[data-label="Company"],
    tbody td[data-label="Matched"] {
      display: inline-block;
      width: auto;
      margin-right: 0.5rem;
      vertical-align: middle;
    }
    tbody td[data-label="Matched"] {
      font-size: 0.8rem;
      color: #64748b;
    }
    tbody td[data-label="Status"] select,
    tbody td[data-label="Notes"] .notes-input {
      width: 100%;
      min-width: 0;
      padding: 0.5rem 0.6rem;
      margin-top: 0.2rem;
    }
  }

</style>
