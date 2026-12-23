<script setup>
import { ref } from 'vue';
import { supabase } from '../lib/supabase.js';

const email = ref('');
const password = ref('');
const authError = ref('');
const submitting = ref(false);

async function handleLogin() {
  authError.value = '';
  submitting.value = true;
  const { error } = await supabase.auth.signInWithPassword({
    email: email.value.trim(),
    password: password.value,
  });
  if (error) {
    authError.value = error.message;
  }
  submitting.value = false;
}
</script>

<template>
  <section class="login-card">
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
      <button type="submit" class="btn-primary" :disabled="submitting">
        {{ submitting ? 'Signing In...' : 'Sign In' }}
      </button>
    </form>
  </section>
</template>

<style scoped>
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

@media (max-width: 768px) {
  .login-card { margin: 1.5rem auto; padding: 1.25rem; }
}
</style>
