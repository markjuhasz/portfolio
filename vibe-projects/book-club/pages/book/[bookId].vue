<script setup lang="ts">
import type { Book, BookSuggestion, Cycle, Poll } from '~/shared/types';
import { useBookCoverUrl } from '../../composables/useBookCover';

const route = useRoute();
const bookId = computed(() => route.params.bookId as string);

const { data } = await useFetch<{
  book: Book;
  cycleHistory: Cycle[];
  suggestions: BookSuggestion[];
  polls: Poll[];
}>(() => `/api/books/${bookId.value}`);

const bookCoverUrl = computed(() => useBookCoverUrl(data.value?.book ?? null));
const coverError = ref(false);

useSeoMeta({
  title: () => `${data.value?.book.title || 'Book'} | The Bookclub`,
});
</script>

<template>
  <main>
    <SiteHeader />

    <section class="page-shell book-page" v-if="data?.book">
      <div class="book-page__grid">
        <img
          v-if="bookCoverUrl && !coverError"
          :src="bookCoverUrl"
          :alt="`Cover of ${data.book.title}`"
          class="book-page__cover surface-card"
          @error="coverError = true"
        />
        <div
          v-else
          class="book-page__cover book-page__cover--fallback surface-card"
        />

        <div class="stack">
          <p class="eyebrow">Winning book</p>
          <h1 class="section-title">{{ data.book.title }}</h1>
          <p class="section-copy">{{ data.book.authors.join(', ') }}</p>
          <p class="book-page__description">{{ data.book.description }}</p>

          <div class="book-page__meta">
            <span v-if="data.book.publishedDate">Published {{ data.book.publishedDate }}</span>
            <span v-if="data.book.categories?.length">{{ data.book.categories.join(', ') }}</span>
          </div>
        </div>
      </div>

      <div class="book-page__sections">
        <section class="surface-card book-page__panel">
          <p class="eyebrow">Vote history</p>
          <div class="stack">
            <div v-for="poll in data.polls" :key="poll.id">
              <strong>{{ poll.title }}</strong>
              <p>{{ poll.status }} · closes {{ new Date(poll.closesAt).toLocaleDateString('en-US') }}</p>
            </div>
          </div>
        </section>

        <section class="surface-card book-page__panel">
          <p class="eyebrow">Cycle history</p>
          <div class="stack">
            <div v-for="cycle in data.cycleHistory" :key="cycle.id">
              <strong>{{ cycle.label }}</strong>
              <p>{{ cycle.theme || 'Reading cycle' }}</p>
            </div>
          </div>
        </section>

        <section class="surface-card book-page__panel">
          <p class="eyebrow">Suggestion notes</p>
          <div class="stack">
            <div v-for="suggestion in data.suggestions" :key="suggestion.id">
              <p>{{ suggestion.note }}</p>
            </div>
          </div>
        </section>
      </div>
    </section>
  </main>
</template>

<style scoped>
.book-page {
  padding: 1rem 0 3rem;
}

.book-page__grid {
  display: grid;
  gap: 1.5rem;
  align-items: start;
}

.book-page__cover {
  min-height: 24rem;
  width: 100%;
  object-fit: cover;
  background: var(--color-cover-fallback);
  background-size: cover;
  background-position: center;
}

.book-page__cover--fallback {
  background: var(--color-cover-fallback);
}

.book-page__description {
  font-size: 1.1rem;
  max-width: 60ch;
}

.book-page__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  color: var(--color-muted);
}

.book-page__sections {
  display: grid;
  gap: 1rem;
  margin-top: 2rem;
}

.book-page__panel {
  padding: 1.1rem;
}

.book-page__panel p {
  margin: 0;
}

@media (min-width: 900px) {
  .book-page__grid {
    grid-template-columns: 18rem 1fr;
  }

  .book-page__sections {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
</style>

