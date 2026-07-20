<script setup lang="ts">
import SiteHeader from '../../components/SiteHeader.vue';

const mode = ref<'login' | 'signup'>('login');
const username = ref('');
const password = ref('');
const message = ref('');
const loading = ref(false);

async function submitLogin() {
  const u = username.value.trim();
  const p = password.value;
  if (!u || !p) {
    message.value = 'Enter username and password.';
    return;
  }
  message.value = '';
  loading.value = true;
  try {
    await $fetch('/api/auth/login', {
      method: 'POST',
      body: { username: u, password: p },
    });
    await navigateTo('/');
  } catch (e: any) {
    message.value = e?.data?.statusMessage || e?.message || 'Login failed.';
  } finally {
    loading.value = false;
  }
}

async function submitSignup() {
  const u = username.value.trim();
  const p = password.value;
  if (!u || !p) {
    message.value = 'Enter a username and password (min 8 characters).';
    return;
  }
  if (p.length < 8) {
    message.value = 'Password must be at least 8 characters.';
    return;
  }
  if (!/^[a-zA-Z0-9_-]+$/.test(u)) {
    message.value = 'Username can only use letters, numbers, underscore and hyphen.';
    return;
  }
  message.value = '';
  loading.value = true;
  try {
    await $fetch('/api/auth/register', {
      method: 'POST',
      body: { username: u, password: p },
    });
    await navigateTo('/');
  } catch (e: any) {
    message.value = e?.data?.statusMessage || e?.message || 'Sign up failed.';
  } finally {
    loading.value = false;
  }
}

function submit() {
  if (mode.value === 'login') submitLogin();
  else submitSignup();
}
</script>

<template>
  <main>
    <SiteHeader />

    <section class="page-shell login-page">
      <div class="login-page__copy">
        <p class="eyebrow">Book club</p>
        <h1 class="section-title">
          {{ mode === 'login' ? 'Log in' : 'Create account' }}
        </h1>
        <p class="section-copy">
          Use your username and password. No email required.
        </p>
      </div>

      <form class="login-card surface-card" @submit.prevent="submit">
        <div class="login-card__tabs">
          <button
            type="button"
            class="login-card__tab"
            :class="{ 'login-card__tab--active': mode === 'login' }"
            @click="mode = 'login'; message = ''"
          >
            Log in
          </button>
          <button
            type="button"
            class="login-card__tab"
            :class="{ 'login-card__tab--active': mode === 'signup' }"
            @click="mode = 'signup'; message = ''"
          >
            Sign up
          </button>
        </div>

        <label>
          <span>Username</span>
          <input
            v-model="username"
            type="text"
            placeholder="Your username"
            autocomplete="username"
            required
          />
        </label>
        <label>
          <span>Password</span>
          <input
            v-model="password"
            type="password"
            placeholder="????????"
            :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
            required
          />
        </label>
        <p v-if="mode === 'signup'" class="login-card__hint">
          At least 8 characters. Letters, numbers, _ and - only for username.
        </p>

        <div class="login-card__actions">
          <button class="primary-button" type="submit" :disabled="loading">
            {{ loading ? 'Please wait...' : (mode === 'login' ? 'Log in' : 'Create account') }}
          </button>
        </div>
        <p v-if="message" class="login-card__message">{{ message }}</p>
      </form>
    </section>
  </main>
</template>

<style scoped>
.login-page {
  display: grid;
  gap: 1.5rem;
  padding: 1rem 0 3rem;
}

.login-card {
  display: grid;
  gap: 1rem;
  padding: 1.25rem;
}

.login-card__tabs {
  display: flex;
  gap: 0.25rem;
}

.login-card__tab {
  padding: 0.5rem 0.9rem;
  border: 1px solid rgba(22, 18, 15, 0.12);
  border-radius: 0.6rem;
  background: transparent;
  font: inherit;
  cursor: pointer;
  color: var(--color-muted);
}

.login-card__tab--active {
  background: var(--color-book-vote);
  color: white;
  border-color: var(--color-book-vote);
}

.login-card label {
  display: grid;
  gap: 0.35rem;
}

.login-card input {
  border: 1px solid rgba(22, 18, 15, 0.14);
  border-radius: 0.9rem;
  background: rgba(255, 255, 255, 0.5);
  padding: 0.8rem 0.95rem;
}

.login-card__hint {
  font-size: 0.85rem;
  color: var(--color-muted);
  margin: 0;
}

.login-card__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
}

.login-card__message {
  margin: 0;
  color: var(--color-book-vote);
  font-size: 0.9rem;
}

@media (min-width: 900px) {
  .login-page {
    grid-template-columns: 1.1fr 0.9fr;
    align-items: start;
  }
}
</style>
