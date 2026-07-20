<script setup lang="ts">
import type { Book } from '~/shared/types';
import { useBookCoverUrl } from '../../composables/useBookCover';

const props = withDefaults(
  defineProps<{
    cycleId: string;
    open?: boolean;
    inline?: boolean;
    canSuggest?: boolean;
  }>(),
  { open: true, inline: false, canSuggest: true },
);

const emit = defineEmits<{
  'update:open': [value: boolean];
  close: [];
  submitted: [
    {
      cycleId: string;
      book: Book;
      note: string;
      optionId?: string | null;
    },
  ];
  'auth-required': [];
}>();

const query = ref('');
const note = ref('');
const selectedBook = ref<Book | null>(null);
const searchState = ref<'idle' | 'loading' | 'done'>('idle');
const results = ref<Book[]>([]);
const message = ref('');
const searchTimer = ref<number | null>(null);
const dropdownVisible = ref(false);
const searchWrapRef = ref<HTMLElement | null>(null);

const getBookCoverUrl = (book: Book) => useBookCoverUrl(book);
const coverErrorBookIds = ref<Set<string>>(new Set());
const selectedCoverError = ref(false);

function setResultCoverError(bookId: string) {
  coverErrorBookIds.value = new Set([...coverErrorBookIds.value, bookId]);
}
function hasResultCover(book: Book) {
  return getBookCoverUrl(book) && !coverErrorBookIds.value.has(book.id);
}

function selectBook(book: Book) {
  selectedBook.value = book;
  selectedCoverError.value = false;
  dropdownVisible.value = false;
}

function handleClickOutside(event: MouseEvent) {
  if (searchWrapRef.value && !searchWrapRef.value.contains(event.target as Node)) {
    dropdownVisible.value = false;
  }
}

onMounted(() => {
  document.addEventListener('click', handleClickOutside);
});
onBeforeUnmount(() => {
  document.removeEventListener('click', handleClickOutside);
});

watch(
  () => props.open,
  isOpen => {
    if (!isOpen) {
      query.value = '';
      note.value = '';
      selectedBook.value = null;
      results.value = [];
      message.value = '';
      searchState.value = 'idle';
      dropdownVisible.value = false;
    }
  },
);

async function searchBooks() {
  if (!query.value.trim()) {
    results.value = [];
    searchState.value = 'idle';
    return;
  }

  searchState.value = 'loading';
  const response = await $fetch<{ items: Book[] }>('/api/books/search', {
    params: { q: query.value },
  });
  results.value = response.items;
  searchState.value = 'done';
}

watch(
  query,
  value => {
    if (searchTimer.value !== null) {
      clearTimeout(searchTimer.value);
    }
    if (!value.trim() || value.trim().length < 2) {
      results.value = [];
      searchState.value = 'idle';
      return;
    }
    searchTimer.value = window.setTimeout(() => {
      searchBooks();
    }, 250);
  },
);

async function submitSuggestion() {
  if (!props.canSuggest) {
    message.value = 'Please Login/Signup before suggesting a book.';
    emit('auth-required');
    return;
  }
  if (!selectedBook.value) {
    message.value = 'Select a book to suggest.';
    return;
  }

  const response = await $fetch<{
    ok: boolean;
    suggestion: { id: string; bookId?: string; optionId?: string | null } | null;
  }>('/api/books/suggest', {
    method: 'POST',
    body: {
      cycleId: props.cycleId,
      googleBooksId: selectedBook.value.googleBooksId,
      title: selectedBook.value.title,
      authors: selectedBook.value.authors,
      thumbnailUrl: selectedBook.value.thumbnailUrl,
      description: selectedBook.value.description,
      note: note.value.trim() || undefined,
    },
  });

  message.value = 'Suggestion sent.';
  emit('submitted', {
    cycleId: props.cycleId,
    book: selectedBook.value,
    note: note.value.trim() || '',
    optionId: response.suggestion?.optionId ?? null,
  });
  if (!props.inline) {
    emit('update:open', false);
  } else {
    query.value = '';
    note.value = '';
    selectedBook.value = null;
    results.value = [];
  }
}
</script>

<template>
  <section v-if="open || inline" class="suggestion-panel" :class="{ 'suggestion-panel--inline': inline }">
    <div class="suggestion-panel__header">
      <div>
        <p class="eyebrow">Suggest a book</p>
        <h3 class="serif">Search Google Books</h3>
      </div>
      <button
        class="secondary-button"
        type="button"
        @click="inline ? emit('close') : emit('update:open', false)"
      >
        Close
      </button>
    </div>

    <div class="suggestion-panel__search" ref="searchWrapRef">
      <div class="suggestion-panel__input-wrap">
        <span class="suggestion-panel__search-icon" aria-hidden="true">
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
        </span>
        <input
          v-model="query"
          type="text"
          placeholder="Search by title or author"
          class="suggestion-panel__input"
          autocomplete="off"
          @focus="dropdownVisible = true"
        />
      </div>
      <div
        v-show="dropdownVisible && (results.length > 0 || (searchState === 'done' && query.trim().length >= 2))"
        class="suggestion-panel__dropdown"
      >
        <button
          v-for="book in results"
          :key="book.id"
          type="button"
          class="suggestion-panel__result"
          :class="{ 'suggestion-panel__result--active': selectedBook?.id === book.id }"
          @click="selectBook(book)"
        >
          <img
            v-if="hasResultCover(book)"
            :src="getBookCoverUrl(book)!"
            alt=""
            class="suggestion-panel__thumb suggestion-panel__thumb--img"
            @error="setResultCoverError(book.id)"
          />
          <div v-else class="suggestion-panel__thumb" />
          <div>
            <strong>{{ book.title }}</strong>
            <p>{{ book.authors.join(', ') }}</p>
          </div>
        </button>
        <p v-if="searchState === 'done' && !results.length" class="suggestion-panel__empty">
          No books found for that search yet.
        </p>
      </div>
    </div>

    <div v-if="selectedBook" class="suggestion-panel__selected">
      <div class="suggestion-panel__selected-book">
        <img
          v-if="getBookCoverUrl(selectedBook) && !selectedCoverError"
          :src="getBookCoverUrl(selectedBook)!"
          :alt="selectedBook.title"
          class="suggestion-panel__selected-cover"
          @error="selectedCoverError = true"
        />
        <div v-else class="suggestion-panel__selected-cover suggestion-panel__selected-cover--placeholder" />
        <div class="suggestion-panel__selected-meta">
          <strong class="suggestion-panel__selected-title">{{ selectedBook.title }}</strong>
          <p class="suggestion-panel__selected-authors">{{ selectedBook.authors.join(', ') }}</p>
          <p class="suggestion-panel__selected-description">{{ selectedBook.description }}</p>
        </div>
      </div>
      <textarea
        v-model="note"
        class="suggestion-panel__textarea"
        rows="3"
        placeholder="Why should the club read this? (optional)"
      />
    </div>

    <div class="suggestion-panel__footer">
      <span>{{ message }}</span>
      <button class="primary-button" type="button" @click="submitSuggestion">Submit suggestion</button>
    </div>
  </section>
</template>

<style scoped>
.suggestion-panel {
  margin-top: 1rem;
  padding-top: 1rem;
  border-top: 1px solid rgba(22, 18, 15, 0.12);
  display: grid;
  gap: 0.75rem;
}

.suggestion-panel--inline {
  margin-top: 0;
  padding-top: 0;
  border-top: none;
  margin-bottom: 1.25rem;
  padding-bottom: 1.25rem;
  border-bottom: 1px solid rgba(22, 18, 15, 0.12);
}

.suggestion-panel__header,
.suggestion-panel__search,
.suggestion-panel__footer {
  display: flex;
  gap: 0.75rem;
  align-items: center;
  justify-content: space-between;
}

.suggestion-panel__search {
  margin-top: 0.25rem;
  position: relative;
}

.suggestion-panel__input-wrap {
  display: flex;
  align-items: center;
  width: 100%;
  position: relative;
}

.suggestion-panel__search-icon {
  position: absolute;
  left: 0.9rem;
  top: 50%;
  transform: translateY(-50%);
  color: var(--color-muted);
  pointer-events: none;
  display: flex;
  align-items: center;
  justify-content: center;
}

.suggestion-panel__input {
  flex: 1;
  min-width: 0;
  width: 100%;
  padding-left: 2.75rem;
  padding-right: 0.9rem;
  border: 1px solid rgba(22, 18, 15, 0.14);
  border-radius: 1rem;
  background: rgba(255, 255, 255, 0.5);
  padding-top: 0.65rem;
  padding-bottom: 0.65rem;
}

.suggestion-panel__dropdown {
  position: absolute;
  top: 100%;
  left: 0;
  right: 0;
  margin-top: 0.25rem;
  display: grid;
  gap: 0.25rem;
  max-height: 14rem;
  overflow: auto;
  border-radius: 1rem;
  border: 1px solid rgba(22, 18, 15, 0.12);
  background: rgba(255, 255, 255, 0.98);
  box-shadow: 0 0.5rem 1.5rem rgba(22, 18, 15, 0.12);
  padding: 0.5rem;
  z-index: 10;
}

.suggestion-panel__selected {
  display: flex;
  gap: 1.25rem;
  align-items: flex-start;
}

.suggestion-panel__selected-book {
  display: flex;
  gap: 0.75rem;
  flex: 0 0 auto;
  min-width: 0;
  max-width: 20rem;
}

.suggestion-panel__selected-cover {
  width: 5rem;
  aspect-ratio: 1;
  border-radius: var(--radius-lg);
  object-fit: cover;
  flex-shrink: 0;
}

.suggestion-panel__selected-cover--placeholder {
  background: var(--color-cover-fallback);
}

.suggestion-panel__selected-meta {
  min-width: 0;
}

.suggestion-panel__selected-title {
  display: block;
  font-size: 0.95rem;
  margin: 0 0 0.2rem;
}

.suggestion-panel__selected-authors {
  margin: 0 0 0.4rem;
  font-size: 0.85rem;
  color: var(--color-muted);
}

.suggestion-panel__selected-description {
  margin: 0;
  font-size: 0.8rem;
  line-height: 1.35;
  color: var(--color-muted);
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.suggestion-panel__textarea {
  flex: 1;
  min-width: 0;
  border: 1px solid rgba(22, 18, 15, 0.14);
  border-radius: 1rem;
  background: rgba(255, 255, 255, 0.5);
  padding: 0.65rem 0.9rem;
}

.suggestion-panel__result {
  display: grid;
  grid-template-columns: 2.5rem 1fr;
  gap: 0.6rem;
  text-align: left;
  border: 1px solid rgba(22, 18, 15, 0.08);
  border-radius: 1rem;
  background: rgba(255, 255, 255, 0.4);
  padding: 0.45rem 0.6rem;
}

.suggestion-panel__result--active {
  border-color: var(--color-book-vote);
}

.suggestion-panel__thumb {
  width: 2.5rem;
  aspect-ratio: 1;
  border-radius: 0.6rem;
  background: var(--color-cover-fallback);
  flex-shrink: 0;
}

.suggestion-panel__thumb--img {
  object-fit: cover;
}

.suggestion-panel__result p,
.suggestion-panel__empty {
  margin: 0.1rem 0 0;
  color: var(--color-muted);
}

@media (max-width: 760px) {
  .suggestion-panel__header,
  .suggestion-panel__search,
  .suggestion-panel__footer {
    flex-direction: column;
    align-items: stretch;
  }

  .suggestion-panel__selected {
    flex-direction: column;
  }

  .suggestion-panel__selected-book {
    max-width: none;
  }
}
</style>

