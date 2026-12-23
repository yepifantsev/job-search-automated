<script setup>
import { ref, onMounted } from 'vue';
import { supabase } from './lib/supabase.js';
import LoginForm from './components/LoginForm.vue';
import MatchesTab from './components/MatchesTab.vue';
import SettingsTab from './components/SettingsTab.vue';
import TemplatesEditor from './components/TemplatesEditor.vue';

const session = ref(null);
const authLoading = ref(true);
const tenant = ref(null);
const jobs = ref([]);
const loadingJobs = ref(false);
const activeView = ref('matches');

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
      .select('id, job_id, source, company, title, url, description, salary, score, reason, status, matched_at, applied_at, notes, docs_generated')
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
</script>

<template>
  <main class="container">
    <div v-if="authLoading" class="center-box">Loading session...</div>

    <LoginForm v-else-if="!session" />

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

      <MatchesTab
        v-if="activeView === 'matches'"
        :tenant-id="tenant?.id"
        :jobs="jobs"
        :loading="loadingJobs"
        @refresh="loadTenantAndJobs"
      />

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
  body { margin: 0; background: #f8fafc; color: #1e293b; }
  button, input, select { font: inherit; color: #1e293b; background-color: #ffffff; }
  .container { max-width: 1200px; margin: 0 auto; padding: 1.5rem; }
  .center-box { text-align: center; padding: 4rem; color: #64748b; }
  .topbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.25rem; }
  .topbar h1 { margin: 0; font-size: 1.5rem; }
  .badge {
    display: inline-block; margin-top: 0.25rem; font-size: 0.8rem;
    background: #e2e8f0; padding: 0.15rem 0.5rem; border-radius: 4px;
  }
  .actions { display: flex; gap: 0.5rem; }
  .btn-primary {
    background-color: #2563eb; color: #ffffff; border: none;
    padding: 0.6rem 1.2rem; border-radius: 6px; cursor: pointer;
  }
  .btn-secondary {
    padding: 0.5rem 0.9rem; background: #fff; border: 1px solid #cbd5e1;
    border-radius: 6px; cursor: pointer;
  }
  .tab {
    padding: 0.4rem 0.75rem; border: 1px solid #cbd5e1; background: #fff;
    border-radius: 6px; font-size: 0.8rem; cursor: pointer;
  }
  .tab.active {
    background-color: #1e293b; color: #ffffff; border-color: #1e293b;
  }

  @media (max-width: 768px) {
    .container { padding: 0.85rem; }
    input, select, textarea { font-size: 16px; }
    .topbar { flex-direction: column; align-items: flex-start; gap: 0.75rem; }
    .topbar h1 { font-size: 1.3rem; }
    .actions { width: 100%; flex-wrap: wrap; }
    .actions .tab, .actions .btn-secondary { flex: 1 1 auto; text-align: center; padding: 0.5rem 0.65rem; }
  }
</style>
