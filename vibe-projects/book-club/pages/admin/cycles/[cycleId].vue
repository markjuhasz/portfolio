<script setup lang="ts">
import type { Profile } from '~/shared/types';

const route = useRoute();
const cycleId = computed(() => route.params.cycleId as string);

const [{ data: timelineData }, { data: usersData }] = await Promise.all([
  useFetch(`/api/timeline/${cycleId.value}`),
  useFetch<{ items: Profile[] }>('/api/admin/users'),
]);
</script>

<template>
  <main>
    <SiteHeader />

    <section class="page-shell admin-cycle-page">
      <div class="admin-cycle-page__header">
        <div>
          <p class="eyebrow">Cycle editor</p>
          <h1 class="section-title">{{ timelineData?.cycle?.label }}</h1>
        </div>
        <NuxtLink class="secondary-button" to="/admin">Back to dashboard</NuxtLink>
      </div>

      <AdminCycleEditor
        v-if="timelineData?.cycle && usersData?.items"
        :cycle="timelineData.cycle"
        :users="usersData.items"
      />
    </section>
  </main>
</template>

<style scoped>
.admin-cycle-page {
  padding: 1rem 0 3rem;
}

.admin-cycle-page__header {
  display: grid;
  gap: 1rem;
  margin-bottom: 1rem;
}

@media (min-width: 900px) {
  .admin-cycle-page__header {
    grid-template-columns: 1fr auto;
    align-items: start;
  }
}
</style>

