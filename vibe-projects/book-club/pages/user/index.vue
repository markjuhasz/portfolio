<script setup lang="ts">
const loading = ref(false);

async function logout() {
  loading.value = true;
  try {
    await $fetch('/api/auth/logout', { method: 'POST' });
    await navigateTo('/');
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <main>
    <SiteHeader />

    <section class="page-shell user-page">
      <div class="user-page__copy">
        <h1 class="section-title">Account</h1>
      </div>
      <div class="user-page__actions">
        <button
          type="button"
          class="user-page__logout"
          :disabled="loading"
          @click="logout"
        >
          {{ loading ? 'Logging out…' : 'Log out' }}
        </button>
      </div>
    </section>
  </main>
</template>

<style scoped>
.user-page {
  padding-top: 2rem;
  padding-bottom: 3rem;
}

.user-page__copy {
  margin-bottom: 1.5rem;
}

.user-page__actions {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.75rem;
}

.user-page__logout {
  padding: 0.55rem 1rem;
  border-radius: 999px;
  background: var(--color-text);
  color: var(--color-bg);
  font-weight: 600;
  border: none;
  cursor: pointer;
}

.user-page__logout:hover:not(:disabled),
.user-page__logout:focus-visible {
  opacity: 0.9;
}

.user-page__logout:disabled {
  opacity: 0.7;
  cursor: not-allowed;
}
</style>
