<script setup lang="ts">
const route = useRoute();
const profile = ref<{ displayName: string; role?: string } | null>(null);
const isMobileMenuOpen = ref(false);

const navLinks = computed(() => {
  const base = [
    { to: '/', label: 'Home' },
    { to: '/deadlines', label: 'Deadlines' },
    { to: '/votes', label: 'Votes' },
    { to: '/events', label: 'Events' },
  ];
  if (profile.value?.role === 'owner') {
    base.splice(1, 0, { to: '/admin', label: 'Admin' });
  }
  return base;
});

onMounted(async () => {
  if (import.meta.client) {
    try {
      const data = await $fetch<{ profile: { displayName: string; role?: string } | null }>('/api/auth/session');
      profile.value = data.profile;
    } catch {
      profile.value = null;
    }
  }
});

function closeMobileMenu() {
  isMobileMenuOpen.value = false;
}

function toggleMobileMenu() {
  isMobileMenuOpen.value = !isMobileMenuOpen.value;
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    isMobileMenuOpen.value = false;
  }
}

const initials = computed(() =>
  profile.value?.displayName ? profile.value.displayName.charAt(0).toUpperCase() : '',
);
</script>

<template>
  <header class="site-header">
    <div class="page-shell site-header__inner">
      <div class="site-header__left">
        <NuxtLink to="/" class="site-header__brand serif">The Bookclub</NuxtLink>
      </div>

      <div class="site-header__right">
        <nav aria-label="Primary" class="site-header__nav">
          <NuxtLink
            v-for="link in navLinks"
            :key="link.to"
            :to="link.to"
            class="site-header__nav-link"
            :class="{ 'site-header__nav-link--active': route.path === link.to }"
          >
            {{ link.label }}
          </NuxtLink>
          <NuxtLink
            v-if="!profile"
            to="/login"
            class="site-header__nav-link site-header__nav-link--primary"
            :class="{ 'site-header__nav-link--active': route.path === '/login' }"
          >
            Login/Signup
          </NuxtLink>
        </nav>

        <button
          class="site-header__menu-toggle"
          type="button"
          aria-label="Toggle navigation"
          :aria-expanded="isMobileMenuOpen"
          @click="toggleMobileMenu"
        >
          <span class="site-header__menu-icon" />
        </button>

        <NuxtLink
          v-if="profile"
          to="/user"
          class="site-header__profile"
          aria-label="Member profile"
        >
          <div class="site-header__avatar">
            <span>{{ initials }}</span>
          </div>
          <span class="site-header__name">{{ profile.displayName }}</span>
        </NuxtLink>
      </div>
    </div>
    <div class="page-shell site-header__segment-row">
      <div class="site-header__segment">
        <slot name="segment" />
      </div>
    </div>

    <Transition name="site-header-menu-fade">
      <div
        v-if="isMobileMenuOpen"
        class="site-header__mobile-menu-backdrop"
        role="presentation"
        @click="closeMobileMenu"
        @keydown="onKeydown"
      >
        <nav
          class="site-header__mobile-menu"
          aria-label="Mobile primary"
          @click.stop
        >
          <button
            class="site-header__mobile-menu-close"
            type="button"
            aria-label="Close navigation"
            @click="closeMobileMenu"
          >
            ×
          </button>
          <div class="site-header__mobile-menu-links">
            <NuxtLink
              v-for="link in navLinks"
              :key="link.to"
              :to="link.to"
              class="site-header__mobile-nav-link"
              :class="{ 'site-header__mobile-nav-link--active': route.path === link.to }"
              @click="closeMobileMenu"
            >
              {{ link.label }}
            </NuxtLink>
            <NuxtLink
              v-if="profile"
              to="/user"
              class="site-header__mobile-nav-link"
              :class="{ 'site-header__mobile-nav-link--active': route.path === '/user' }"
              @click="closeMobileMenu"
            >
              {{ profile.displayName }}
            </NuxtLink>
            <NuxtLink
              v-if="!profile"
              to="/login"
              class="site-header__mobile-nav-link site-header__mobile-nav-link--primary"
              :class="{ 'site-header__mobile-nav-link--active': route.path === '/login' }"
              @click="closeMobileMenu"
            >
              Login/Signup
            </NuxtLink>
          </div>
        </nav>
      </div>
    </Transition>
  </header>
</template>

<style scoped>
.site-header {
  position: sticky;
  top: 0;
  z-index: 20;
  padding: 1rem 0 0.75rem;
  background: var(--color-bg);
}

.site-header__inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

.site-header__left {
  display: flex;
  align-items: center;
}

.site-header__brand {
  font-size: 36px;
  font-weight: 700;
  line-height: 1;
}

.site-header__nav {
  display: none;
  align-items: center;
  gap: 0.9rem;
}

.site-header__nav-link {
  padding: 0.55rem 0.8rem;
  border-radius: 999px;
  color: var(--color-muted);
}

.site-header__nav-link--active,
.site-header__nav-link:hover,
.site-header__nav-link:focus-visible {
  color: var(--color-text);
  background: rgba(255, 255, 255, 0.45);
}

.site-header__nav-link--primary {
  background: var(--color-text);
  color: var(--color-bg);
}

.site-header__segment-row {
  padding-top: 0.5rem;
}

.site-header__segment-row:has(.site-header__segment:empty) {
  display: none;
}

.site-header__segment {
  display: flex;
  align-items: center;
  min-height: 2.25rem;
}

.site-header__segment:empty {
  display: none;
}

.site-header__right {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.site-header__menu-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 999px;
  border: none;
  background: rgba(255, 255, 255, 0.7);
  padding: 0;
}

.site-header__menu-icon {
  position: relative;
  width: 1.15rem;
  height: 0.09rem;
  background: var(--color-text);
}

.site-header__menu-icon::before,
.site-header__menu-icon::after {
  content: '';
  position: absolute;
  left: 0;
  width: 100%;
  height: 0.09rem;
  background: var(--color-text);
}

.site-header__menu-icon::before {
  top: -0.28rem;
}

.site-header__menu-icon::after {
  top: 0.28rem;
}

.site-header__profile {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  color: inherit;
  text-decoration: none;
}

.site-header__profile:hover,
.site-header__profile:focus-visible {
  color: var(--color-text);
}

.site-header__avatar {
  width: 2rem;
  height: 2rem;
  border-radius: 999px;
  background: var(--color-book-vote);
  color: var(--color-bg);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
}

.site-header__name {
  font-weight: 500;
}

.site-header__mobile-menu-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.4);
  display: flex;
  justify-content: flex-end;
  z-index: 19;
}

.site-header__mobile-menu {
  width: min(16rem, 70vw);
  height: 100%;
  background: var(--color-bg);
  padding: 1rem 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.site-header__mobile-menu-close {
  align-self: flex-end;
  border: none;
  background: transparent;
  font-size: 1.6rem;
  line-height: 1;
}

.site-header__mobile-menu-links {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.site-header__mobile-nav-link {
  padding: 0.6rem 0.8rem;
  border-radius: 999px;
  color: var(--color-muted);
}

.site-header__mobile-nav-link--active,
.site-header__mobile-nav-link:hover,
.site-header__mobile-nav-link:focus-visible {
  color: var(--color-text);
  background: rgba(255, 255, 255, 0.45);
}

.site-header__mobile-nav-link--primary {
  background: var(--color-text);
  color: var(--color-bg);
}

.site-header-menu-fade-enter-active,
.site-header-menu-fade-leave-active {
  transition: opacity 160ms ease;
}

.site-header-menu-fade-enter-from,
.site-header-menu-fade-leave-to {
  opacity: 0;
}

@media (max-width: 639px) {
  .site-header__nav {
    display: none;
  }

  .site-header__profile {
    display: none;
  }
}

@media (min-width: 900px) {
  .site-header__nav {
    display: inline-flex;
  }

  .site-header__menu-toggle {
    display: none;
  }
}
</style>

