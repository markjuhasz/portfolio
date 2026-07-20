<script setup lang="ts">
import type { Poll, Profile, TimelinePayload } from '~/shared/types';
import SiteHeader from '../../../components/SiteHeader.vue';
import AdminCycleEditor from '../../../components/admin/AdminCycleEditor.vue';

const [{ data: timelineData }, { data: usersData }] = await Promise.all([
  useFetch<{
    cycle: TimelinePayload['cycle'];
    books: TimelinePayload['books'];
    polls: Poll[];
    profiles: TimelinePayload['profiles'];
    todayIso: string;
    progress: number;
  }>('/api/timeline/current'),
  useFetch<{ items: Profile[] }>('/api/admin/users'),
]);

useSeoMeta({
  title: 'Admin | The Bookclub',
});
</script>

<template>
  <main>
    <SiteHeader />

    <section class="page-shell admin-page">
      <div>
        <p class="eyebrow">Owner dashboard</p>
        <h1 class="section-title">Manage users, deadlines, polls, and host assignment.</h1>
      </div>

      <nav class="admin-page__nav" aria-label="Admin sections">
        <NuxtLink to="/deadlines" class="admin-page__nav-link">Deadlines</NuxtLink>
        <NuxtLink to="/votes" class="admin-page__nav-link">Votes</NuxtLink>
        <NuxtLink to="/events" class="admin-page__nav-link">Events</NuxtLink>
      </nav>

      <AdminCycleEditor v-if="timelineData && usersData" :cycle="timelineData.cycle" :users="usersData.items" />

      <section class="admin-page__grid">
        <article class="surface-card admin-page__panel">
          <p class="eyebrow">Users</p>
          <div class="stack">
            <div v-for="user in usersData?.items || []" :key="user.id">
              <strong>{{ user.displayName }}</strong>
              <p>{{ user.role }} ? {{ user.email }}</p>
            </div>
          </div>
        </article>

        <article class="surface-card admin-page__panel">
          <p class="eyebrow">Open polls</p>
          <div class="stack">
            <div v-for="poll in timelineData?.polls || []" :key="poll.id">
              <strong>{{ poll.title }}</strong>
              <p>{{ poll.status }}</p>
            </div>
          </div>
        </article>
      </section>
    </section>
  </main>
</template>

<style scoped>
.admin-page {
  display: grid;
  gap: 1rem;
  padding: 1rem 0 3rem;
}

.admin-page__nav {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.admin-page__nav-link {
  padding: 0.5rem 1rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.45);
  border: 1px solid rgba(22, 18, 15, 0.18);
  color: var(--color-text);
}

.admin-page__nav-link:hover,
.admin-page__nav-link:focus-visible {
  background: rgba(255, 255, 255, 0.7);
}

.admin-page__grid {
  display: grid;
  gap: 1rem;
}

.admin-page__panel {
  padding: 1rem;
}

.admin-page__panel p {
  margin: 0;
}

@media (min-width: 900px) {
  .admin-page__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
