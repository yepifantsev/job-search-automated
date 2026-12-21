<script setup>
const form = defineModel({ type: Object, required: true });
</script>

<template>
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
</template>
