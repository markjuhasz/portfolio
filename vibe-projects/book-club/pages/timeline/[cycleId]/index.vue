<script setup lang="ts">
import type { Poll, TimelinePayload } from '~/shared/types';

const route = useRoute();
const cycleId = computed(() => route.params.cycleId as string);

const { data } = await useFetch<{
  cycle: TimelinePayload['cycle'];
  books: TimelinePayload['books'];
  polls: Poll[];
  profiles: TimelinePayload['profiles'];
  todayIso: string;
  progress: number;
}>(() => `/api/timeline/${cycleId.value}`);

const payload = computed(() => {
  if (!data.value) {
    return null;
  }

  const { progress, ...rest } = data.value;
  return rest;
});

useSeoMeta({
  title: () => `${data.value?.cycle.label || 'Timeline'} | The Bookclub`,
});
</script>

<template>
  <main>
    <SiteHeader />

    <section class="page-shell timeline-page">
      <div class="timeline-page__header">
        <NuxtLink class="secondary-button" to="/">Back home</NuxtLink>
      </div>

      <TimelineBookmark v-if="payload" :payload="payload" :progress="data?.progress || 0" />
    </section>
  </main>
</template>

<style scoped>
.timeline-page {
  padding: 0.75rem 0 1rem;
}

.timeline-page__header {
  margin-bottom: 0.5rem;
}
</style>

