<script setup lang="ts">
import type { Poll, TimelinePayload } from '~/shared/types';
import { useBookCoverUrl } from '../../../composables/useBookCover';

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

const cycle = computed(() => data.value?.cycle);
const deadlineMilestone = computed(() =>
  data.value?.cycle.milestones.find(milestone => milestone.type === 'deadline'),
);
const book = computed(() =>
  deadlineMilestone.value?.relatedBookId
    ? data.value?.books.find(item => item.id === deadlineMilestone.value?.relatedBookId)
    : undefined,
);
const coverError = ref(false);
const bookCoverUrl = computed(() => useBookCoverUrl(book.value));

useSeoMeta({
  title: () => `${cycle.value?.label || 'Deadline'} | The Bookclub`,
});
</script>

<template>
  <main>
    <SiteHeader />

    <section class="page-shell deadline-page" v-if="cycle && deadlineMilestone">
      <header class="deadline-page__header">
        <div>
          <p class="eyebrow">Reading deadline</p>
          <h1 class="section-title">{{ cycle.label }}</h1>
          <p class="section-copy">
            Finish the current book before the deadline to be ready for the meetup.
          </p>
        </div>

        <NuxtLink class="secondary-button" :to="`/?cycleId=${cycle.id}`">Back to home</NuxtLink>
      </header>

      <article class="surface-card deadline-page__card">
        <div class="deadline-page__grid">
          <div v-if="book" class="deadline-page__cover-wrap">
            <img
              v-if="bookCoverUrl && !coverError"
              :src="bookCoverUrl"
              :alt="`Cover of ${book.title}`"
              class="deadline-page__cover-img"
              @error="coverError = true"
            />
            <div v-else class="deadline-page__cover-fallback">
              <span class="serif">{{ book.title.charAt(0) }}</span>
            </div>
          </div>

          <div class="deadline-page__body">
            <p class="eyebrow">Deadline</p>
            <h2 class="serif deadline-page__title">
              {{ book?.title || 'Current book' }}
            </h2>
            <p v-if="book?.authors?.length">{{ book.authors.join(', ') }}</p>
            <p>
              <strong>Due:</strong>
              {{ new Date(deadlineMilestone.milestoneDate || cycle.endDate).toLocaleDateString('en-US', { dateStyle: 'medium' }) }}
            </p>
          </div>
        </div>
      </article>
    </section>
  </main>
</template>

<style scoped>
.deadline-page {
  padding: 1rem 0 3rem;
}

.deadline-page__header {
  display: grid;
  gap: 1rem;
  margin-bottom: 1rem;
}

.deadline-page__card {
  padding: 1.25rem;
}

.deadline-page__title {
  margin-top: 0;
}

.deadline-page__grid {
  display: grid;
  gap: 1rem;
}

.deadline-page__cover-wrap {
  width: 9rem;
}

.deadline-page__cover-img {
  display: block;
  width: 100%;
  border-radius: 0.9rem;
}

.deadline-page__cover-fallback {
  width: 100%;
  aspect-ratio: 0.7;
  border-radius: 0.9rem;
  background: var(--color-cover-fallback);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 2.4rem;
}

.deadline-page__body {
  display: grid;
  gap: 0.25rem;
}

@media (min-width: 900px) {
  .deadline-page__header {
    grid-template-columns: 1fr auto;
    align-items: start;
  }
}
</style>

