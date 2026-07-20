<script setup lang="ts">
import type { Milestone } from '~/shared/types';

type MilestoneWithCycle = Milestone & { cycleLabel: string; cycleId: string; coverImageUrl?: string | null };

const { data } = await useFetch<{ items: MilestoneWithCycle[] }>('/api/admin/milestones?type=deadline', {
  default: () => ({ items: [] }),
});

const expandedId = ref<string | null>(null);
const typeColor = 'var(--color-deadline)';

useSeoMeta({ title: 'Deadlines | Admin | The Bookclub' });
</script>

<template>
  <main>
    <SiteHeader />
    <section class="page-shell admin-list-page">
      <div class="admin-list-page__header">
        <h1 class="admin-list-page__title">Deadlines</h1>
      </div>
      <div
        class="admin-list-page__grid"
        :class="{ 'admin-list-page__grid--three': (data?.items?.length ?? 0) === 3 }"
        @mouseleave="expandedId = null"
      >
        <div
          v-for="item in data?.items ?? []"
          :key="item.id"
          class="admin-list-page__column"
          :class="{ 'admin-list-page__column--expanded': expandedId === item.id }"
          @mouseenter="expandedId = item.id"
        >
          <AdminMilestoneCard
            :milestone="item"
            :type-color="typeColor"
            :horizontal="(data?.items?.length ?? 0) === 3"
          />
        </div>
      </div>
    </section>
  </main>
</template>

<style scoped>
.admin-list-page {
  padding: 1rem 0 3rem;
}

.admin-list-page__header {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  margin-bottom: 1.5rem;
}

.admin-list-page__title {
  font-size: 36px;
  margin: 0;
}

.admin-list-page__grid {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
}

.admin-list-page__column {
  flex: 1 1 22%;
  min-width: 18%;
  max-width: 100%;
  height: 140px;
  min-height: 140px;
  display: flex;
  transition: flex 280ms ease;
}

.admin-list-page__column--expanded {
  flex: 4 1 22%;
}

.admin-list-page__grid--three .admin-list-page__column {
  flex: 1 1 28%;
  min-width: 24%;
}

.admin-list-page__grid--three .admin-list-page__column--expanded {
  flex: 4 1 28%;
}

@media (max-width: 900px) {
  .admin-list-page__column {
    flex: 1 1 48%;
    min-width: 40%;
  }

  .admin-list-page__column--expanded {
    flex: 2 1 48%;
  }
}

@media (max-width: 560px) {
  .admin-list-page__column {
    flex: 1 1 100%;
    min-width: 0;
  }

  .admin-list-page__column--expanded {
    flex: 1 1 100%;
    min-width: 0;
  }
}
</style>
