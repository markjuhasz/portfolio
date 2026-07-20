<script setup lang="ts">
import type { Book, Poll, Profile } from '~/shared/types';
import { useBookCoverUrl } from '../../composables/useBookCover';

const DEFAULT_VOTE_IMAGE = '/images/votes/main_vote.svg';

const props = withDefaults(
  defineProps<{
    poll: Poll;
    books: Book[];
    profiles?: Profile[];
    cycleId: string;
    currentUserId?: string;
    suggestions?: {
      cycleId: string;
      bookId: string;
      suggestedByUserId: string;
      note: string;
    }[];
  }>(),
  { currentUserId: undefined, profiles: () => [], suggestions: () => [] },
);
const emit = defineEmits<{
  'auth-required': [reason: string];
}>();
const currentUserId = computed(() => props.currentUserId);

const suggestionExpanded = ref(false);
const submitting = ref(false);
const pendingDeletionOptionId = ref('');
const isLoggedIn = computed(() => !!currentUserId.value);
const canSuggest = computed(() => props.poll.status !== 'finalized');

// Single source of truth: vote counts derived from votes array (avoids drift)
const localVotes = ref<{ pollId: string; optionId: string; userId: string }[]>(
  props.poll.votes.map(v => ({ pollId: v.pollId, optionId: v.optionId, userId: v.userId })),
);
watch(
  () => props.poll.votes,
  (votes) => {
    localVotes.value = votes.map(v => ({ pollId: v.pollId, optionId: v.optionId, userId: v.userId }));
  },
  { deep: true },
);

const hasVoted = computed(() =>
  localVotes.value.some(v => v.userId === currentUserId.value),
);
const userVoteOptionId = computed(() =>
  localVotes.value.find(v => v.userId === currentUserId.value)?.optionId,
);
const selectedOptionId = ref(
  props.poll.votes.find(v => v.userId === props.currentUserId)?.optionId ||
    props.poll.options[0]?.id ||
    '',
);
watch(
  [userVoteOptionId, () => props.poll.options[0]?.id],
  ([voteId, firstId]) => {
    const target = voteId || firstId || '';
    if (target) selectedOptionId.value = target;
  },
  { immediate: true },
);
const expandedOptionId = ref('');
const expandedContentOptionId = ref('');
const expandContentTimer = ref<ReturnType<typeof setTimeout> | null>(null);
watch(expandedOptionId, (id) => {
  if (expandContentTimer.value) {
    clearTimeout(expandContentTimer.value);
    expandContentTimer.value = null;
  }
  if (id) {
    expandContentTimer.value = setTimeout(() => {
      expandedContentOptionId.value = id;
      expandContentTimer.value = null;
    }, 280);
  } else {
    expandedContentOptionId.value = '';
  }
});
const coverErrorOptionIds = ref<Set<string>>(new Set());
function setCoverError(optionId: string) {
  coverErrorOptionIds.value = new Set([...coverErrorOptionIds.value, optionId]);
}
function hasCover(option: (typeof rankedOptions.value)[0]) {
  const url = useBookCoverUrl(option.book);
  if (!url) return false;
  if (coverErrorOptionIds.value.has(option.id)) return false;
  return true;
}

const voteMessage = ref('');
const localOptions = ref(props.poll.options.map(opt => ({ ...opt })));
watch(
  () => props.poll.options,
  (opts) => {
    localOptions.value = opts.map(opt => ({ ...opt }));
  },
  { deep: true },
);

const suggestions = ref<
  {
    cycleId: string;
    book: Book;
    note: string;
    suggestedByUserId?: string;
    optionId?: string | null;
  }[]
>([]);
const suggestedBooks = ref<Book[]>([]);

// Hydrate suggestions from server payload on mount
onMounted(() => {
  if (!props.suggestions?.length) return;
  const byBookId = new Map<string, { cycleId: string; book: Book; note: string; suggestedByUserId?: string }>();
  for (const s of props.suggestions) {
    const book = props.books.find(b => b.id === s.bookId);
    if (!book) continue;
    byBookId.set(s.bookId, {
      cycleId: s.cycleId,
      book,
      note: s.note,
      suggestedByUserId: s.suggestedByUserId,
    });
  }
  suggestions.value = Array.from(byBookId.values());
  suggestedBooks.value = suggestions.value.map(s => s.book);
});

function getVoteCountForOption(optionId: string) {
  return localVotes.value.filter(v => v.optionId === optionId).length;
}

const rankedOptions = computed(() =>
  localOptions.value
    .map(option => ({
      ...option,
      voteCount: getVoteCountForOption(option.id),
      book:
        props.books.find(book => book.id === option.bookId) ||
        suggestedBooks.value.find(book => book.id === option.bookId),
    }))
    .sort((left, right) => (right.voteCount || 0) - (left.voteCount || 0)),
);

const maxVotes = computed(() =>
  rankedOptions.value.reduce((current, option) => Math.max(current, option.voteCount || 0), 0),
);

const suggestionCount = computed(() => {
  // Count how many distinct books in the *current poll options*
  // were suggested by the current user.
  const byUser = suggestions.value.filter(s => s.suggestedByUserId === currentUserId.value);
  const optionBookIds = new Set(localOptions.value.map(o => o.bookId).filter(Boolean) as string[]);
  const bookIds = new Set<string>();
  for (const s of byUser) {
    if (optionBookIds.has(s.book.id)) {
      bookIds.add(s.book.id);
    }
  }
  return Math.min(bookIds.size, 3);
});
const suggestionCountLabel = computed(() => `${suggestionCount.value}/3 suggestions`);

function getSuggestedByDisplayName(bookId: string) {
  const s = suggestions.value.find(s => s.book.id === bookId);
  if (!s?.suggestedByUserId) return null;
  return props.profiles.find(p => p.id === s.suggestedByUserId)?.displayName ?? null;
}

watch(
  () => rankedOptions.value[0]?.id,
  firstId => {
    if (firstId && !expandedOptionId.value) {
      expandedOptionId.value = firstId;
    }
  },
  { immediate: true },
);

async function castVote(optionId: string) {
  if (!optionId || submitting.value) return;
  if (!isLoggedIn.value) {
    voteMessage.value = 'Login/Signup to vote.';
    emit('auth-required', 'to vote on the next book.');
    return;
  }
  if (userVoteOptionId.value === optionId) {
    voteMessage.value = 'You already voted for this book.';
    return;
  }

  submitting.value = true;
  voteMessage.value = '';

  try {
    await $fetch(`/api/polls/${props.poll.id}/votes`, {
      method: 'POST',
      body: {
        userId: currentUserId.value,
        optionId,
      },
    });
    const uid = currentUserId.value;
    localVotes.value = localVotes.value.filter(v => v.userId !== uid).concat([
      { pollId: props.poll.id, optionId, userId: uid },
    ]);
    voteMessage.value = 'Vote saved.';
  } catch (e: any) {
    const status = e?.data?.statusCode ?? e?.statusCode;
    const message = e?.data?.statusMessage || e?.message;
    if (status === 401) {
      voteMessage.value = 'You must Login/Signup to vote.';
      emit('auth-required', 'to vote on the next book.');
    } else {
      voteMessage.value = message || 'Could not save vote.';
    }
  } finally {
    submitting.value = false;
  }
}

function selectAndVote(optionId: string) {
  if (!isLoggedIn.value) {
    voteMessage.value = 'Login/Signup to vote.';
    emit('auth-required', 'to vote on the next book.');
    return;
  }
  selectedOptionId.value = optionId;
  castVote(optionId);
}

function canDelete(option: (typeof rankedOptions.value)[0]) {
  return suggestions.value.some(
    s => s.book.id === option.bookId && s.suggestedByUserId === currentUserId.value,
  );
}

function openSuggestion() {
  if (!isLoggedIn.value) {
    voteMessage.value = 'Login/Signup to suggest books.';
    emit('auth-required', 'to suggest a book.');
    return;
  }
  if (!canSuggest.value) return;
  if (!suggestionExpanded.value) {
    suggestionExpanded.value = true;
  }
}

const pendingDeletionOption = computed(
  () => rankedOptions.value.find(option => option.id === pendingDeletionOptionId.value) ?? null,
);

function promptDelete(option: (typeof rankedOptions.value)[0]) {
  pendingDeletionOptionId.value = option.id;
}

function closeDeleteConfirm() {
  pendingDeletionOptionId.value = '';
}

async function confirmDeleteSuggestion() {
  const option = pendingDeletionOption.value;
  if (!option) return;
  const s = suggestions.value.find(
    s => s.book.id === option.bookId && s.suggestedByUserId === currentUserId.value,
  );
  if (!s) return;

  try {
    await $fetch('/api/books/suggest', {
      method: 'DELETE',
      body: {
        cycleId: props.cycleId,
        bookId: s.book.id,
      },
    });

    // Update local state
    suggestions.value = suggestions.value.filter(x => x !== s);
    suggestedBooks.value = suggestedBooks.value.filter(b => b.id !== s.book.id);
    localOptions.value = localOptions.value.filter(o => o.id !== option.id);
    localVotes.value = localVotes.value.filter(v => v.optionId !== option.id);
    if (selectedOptionId.value === option.id) {
      selectedOptionId.value = localOptions.value[0]?.id || '';
    }
    if (expandedOptionId.value === option.id) {
      expandedOptionId.value = localOptions.value[0]?.id || '';
    }
    voteMessage.value = 'Suggestion removed.';
    closeDeleteConfirm();
  } catch (e: any) {
    voteMessage.value = e?.data?.statusMessage || 'Could not delete suggestion.';
  }
}

function getBookDetailsUrl(book: Book | undefined): string | null {
  if (!book) return null;
  if (book.infoLink) return book.infoLink;
  if (book.googleBooksId) return `https://books.google.com/books?id=${book.googleBooksId}`;
  return null;
}

function handleSuggestion(payload: {
  cycleId: string;
  book: Book;
  note: string;
  suggestedByUserId?: string;
  optionId?: string | null;
}) {
  // Enforce per-user, per-poll 3-suggestion limit
  if (suggestionCount.value >= 3) {
    voteMessage.value = 'You’ve already suggested three books for this cycle.';
    return;
  }

  const withAuthor = { ...payload, suggestedByUserId: payload.suggestedByUserId ?? currentUserId.value };
  suggestions.value.push(withAuthor);
  if (!suggestedBooks.value.some(b => b.id === payload.book.id)) {
    suggestedBooks.value.push(payload.book);
  }
  voteMessage.value = 'Suggestion submitted.';

  if (!localOptions.value.some(option => option.bookId === payload.book.id)) {
    const optionId = payload.optionId ?? `suggestion-${Date.now()}`;
    localOptions.value.push({
      id: optionId,
      pollId: props.poll.id,
      label: payload.book.title,
      bookId: payload.book.id,
      eventDate: undefined,
      metadata: { suggested: true },
      voteCount: 0,
      created_at: '',
    } as any);
  }
}
</script>

<template>
  <section id="book-vote" class="book-vote surface-card">
    <div class="book-vote__header">
      <div>
        <p class="eyebrow">Book vote</p>
        <h2 class="serif book-vote__title">{{ poll.title }}</h2>
      </div>
      <div v-if="canSuggest" class="book-vote__header-actions">
        <span class="book-vote__suggestion-count" aria-label="Suggestions made">{{ suggestionCountLabel }}</span>
        <p class="book-vote__auth-hint" v-if="!isLoggedIn">
          Login/Signup to vote and suggest books.
        </p>
        <button
          v-if="!suggestionExpanded"
          class="secondary-button"
          type="button"
          :disabled="suggestionCount >= 3"
          @click="openSuggestion"
        >
          Suggest a book
        </button>
      </div>
    </div>

    <BookSuggestionModal
      v-if="canSuggest"
      v-show="suggestionExpanded"
      :cycle-id="cycleId"
      inline
      :can-suggest="isLoggedIn"
      @close="suggestionExpanded = false"
      @submitted="handleSuggestion"
      @auth-required="emit('auth-required', 'to suggest a book.')"
    />

    <div
      class="book-vote__grid"
      :class="{
        'book-vote__grid--three': rankedOptions.length === 3,
        'book-vote__grid--four': rankedOptions.length === 4,
      }"
    >
      <div
        v-for="option in rankedOptions"
        :key="option.id"
        class="book-vote__column"
        :class="{ 'book-vote__column--expanded': option.id === expandedOptionId }"
        @mouseenter="expandedOptionId = option.id"
      >
        <button
          v-if="canDelete(option)"
          class="book-vote__delete"
          type="button"
          :aria-label="`Delete your suggestion for ${option.book?.title || option.label}`"
          @click.stop="promptDelete(option)"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" class="book-vote__delete-icon">
            <path
              d="M9 3.75h6a1 1 0 0 1 1 1V6h3.25a.75.75 0 0 1 0 1.5h-1.02l-.8 10.85A2.5 2.5 0 0 1 14.94 21H9.06a2.5 2.5 0 0 1-2.49-2.65L5.77 7.5H4.75a.75.75 0 0 1 0-1.5H8V4.75a1 1 0 0 1 1-1Zm5.5 2.25v-.75h-5V6h5ZM8.07 7.5l.8 10.74a1 1 0 0 0 1 .76h4.26a1 1 0 0 0 1-.76l.8-10.74H8.07Zm2.68 2.25a.75.75 0 0 1 .75.75v5.5a.75.75 0 0 1-1.5 0v-5.5a.75.75 0 0 1 .75-.75Zm2.5 0a.75.75 0 0 1 .75.75v5.5a.75.75 0 0 1-1.5 0v-5.5a.75.75 0 0 1 .75-.75Z"
              fill="currentColor"
            />
          </svg>
        </button>
        <button
          type="button"
          class="book-vote__option"
          :class="{
            'book-vote__option--selected': option.id === selectedOptionId,
          }"
          :disabled="submitting"
          @click="selectAndVote(option.id)"
        >
          <div class="book-vote__option-top">
            <div class="book-vote__cover-wrap">
              <div class="book-vote__cover-inner">
                <img
                  v-if="hasCover(option)"
                  :src="useBookCoverUrl(option.book)!"
                  :alt="(option.book?.title || option.label) + ' cover'"
                  class="book-vote__cover book-vote__cover--img"
                  @error="setCoverError(option.id)"
                />
                <img
                  v-else
                  :src="DEFAULT_VOTE_IMAGE"
                  :alt="(option.book?.title || option.label) + ' cover'"
                  class="book-vote__cover book-vote__cover--img book-vote__cover--fallback"
                />
              </div>
              <div class="book-vote__votes">
                <strong>{{ option.voteCount ?? 0 }}</strong> votes
              </div>
            </div>
            <div class="book-vote__copy">
              <h3>{{ option.book?.title || option.label }}</h3>
              <p>{{ option.book?.authors?.join(', ') || 'Unknown author' }}</p>
              <p v-if="getSuggestedByDisplayName(option.bookId)" class="book-vote__suggested-by">
                Suggested by {{ getSuggestedByDisplayName(option.bookId) }}
              </p>
              <p v-if="suggestions.find(s => s.book.id === option.bookId)?.note" class="book-vote__suggestion-note">
                “{{ suggestions.find(s => s.book.id === option.bookId)?.note }}”
              </p>
              <div class="book-vote__expandable">
                <p v-if="option.id === expandedContentOptionId && option.book?.description" class="book-vote__description">
                  {{ option.book.description }}
                </p>
                <a
                  v-if="getBookDetailsUrl(option.book) && option.id === expandedContentOptionId"
                  :href="getBookDetailsUrl(option.book)!"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="book-vote__details-link"
                  @click.stop
                >
                  View full details
                </a>
              </div>
            </div>
          </div>
        </button>
      </div>
    </div>

    <div class="book-vote__footer">
      <div>
        <strong>Status:</strong> {{ poll.status }}
        <span class="book-vote__message">{{ voteMessage }}</span>
      </div>
    </div>

    <div
      v-if="pendingDeletionOption"
      class="book-vote__confirm-backdrop"
      role="presentation"
      @click="closeDeleteConfirm"
    >
      <div
        class="book-vote__confirm-modal surface-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-suggestion-title"
        @click.stop
      >
        <p id="delete-suggestion-title" class="book-vote__confirm-title">Delete your suggestion?</p>
        <p class="book-vote__confirm-copy">
          Remove <strong>{{ pendingDeletionOption.book?.title || pendingDeletionOption.label }}</strong> from this vote?
        </p>
        <p class="book-vote__confirm-copy">
          <template v-if="(pendingDeletionOption.voteCount ?? 0) > 0">
            It currently has {{ pendingDeletionOption.voteCount }} vote{{ pendingDeletionOption.voteCount === 1 ? '' : 's' }}.
          </template>
          <template v-else>
            It currently has no votes.
          </template>
        </p>
        <div class="book-vote__confirm-actions">
          <button type="button" class="secondary-button" @click="closeDeleteConfirm">Cancel</button>
          <button type="button" class="primary-button" @click="confirmDeleteSuggestion">Delete suggestion</button>
        </div>
      </div>
    </div>

  </section>
</template>

<style scoped>
.book-vote {
  padding: 1.25rem;
}

.book-vote__header,
.book-vote__footer {
  display: flex;
  gap: 1rem;
  justify-content: space-between;
  align-items: center;
}

.book-vote__header-actions {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.book-vote__suggestion-count {
  font-size: 0.875rem;
  color: var(--color-muted);
  white-space: nowrap;
}

.book-vote__suggested-by {
  margin-top: 0.08rem !important;
  font-size: 0.8rem;
  color: var(--color-event);
}

.book-vote__title {
  margin: 0;
  font-size: clamp(1.6rem, 3vw, 2.4rem);
}

.book-vote__grid {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin: 1.25rem 0;
  max-width: 100%;
}

.book-vote__column {
  flex: 1 1 22%;
  min-width: 20%;
  max-width: 100%;
  display: flex;
  flex-direction: column;
  transition: flex 280ms ease;
  position: relative;
}

.book-vote__column--expanded {
  flex: 4 1 22%;
}

/* Exactly 4 cards: proportional, expanded wider on hover */
.book-vote__grid--four .book-vote__column {
  flex: 1 1 22%;
}

.book-vote__grid--four .book-vote__column--expanded {
  flex: 4 1 22%;
}

/* Exactly 3 cards: proportional thirds, expanded wider on hover */
.book-vote__grid--three .book-vote__column {
  flex: 1 1 28%;
}

.book-vote__grid--three .book-vote__column--expanded {
  flex: 4 1 28%;
}

@media (max-width: 900px) {
  .book-vote__column {
    flex: 1 1 48%;
    min-width: 0;
  }

  .book-vote__column--expanded {
    flex: 2 1 48%;
  }
}

@media (max-width: 480px) {
  .book-vote__column {
    flex: 1 1 100%;
    min-width: 0;
  }

  .book-vote__column--expanded {
    flex: 1 1 100%;
    min-width: 0;
  }
}

.book-vote__option {
  position: relative;
  width: 100%;
  min-width: 0;
  height: 180px;
  min-height: 180px;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  border-radius: var(--radius-lg);
  border: 1px solid rgba(22, 18, 15, 0.08);
  padding: 0.8rem 0.8rem 0.5rem 0.8rem;
  background: rgba(255, 255, 255, 0.38);
  cursor: pointer;
  font: inherit;
  text-align: left;
  color: inherit;
  overflow: hidden;
}

.book-vote__option-top {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 0.5rem;
  align-items: start;
  min-height: 0;
  flex: 1 1 0;
}

/* Horizontal layout when exactly 3 cards: fixed height so hover doesn't change it */
.book-vote__grid--three .book-vote__option {
  flex-direction: row;
  height: 180px;
  min-height: 180px;
}

.book-vote__grid--three .book-vote__option-top {
  display: flex;
  flex: 1;
  flex-direction: row;
  gap: 0.5rem;
  align-items: stretch;
  min-width: 0;
}

.book-vote__grid--three .book-vote__cover-wrap {
  flex-shrink: 0;
  width: 26%;
  padding: 0;
  display: flex;
  align-items: stretch;
}

.book-vote__grid--three .book-vote__cover,
.book-vote__grid--three .book-vote__cover--img {
  width: 100%;
  aspect-ratio: 1;
  min-height: 0;
  object-fit: cover;
  border-radius: 12px;
}

.book-vote__grid--three .book-vote__copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.book-vote__option:disabled {
  cursor: not-allowed;
  opacity: 0.8;
}

.book-vote__option--selected {
  border-color: var(--color-book-vote);
}

.book-vote__cover-wrap {
  padding: 0.25rem 0.25rem 0 0.25rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.25rem;
}

.book-vote__cover-inner {
  display: flex;
  align-items: stretch;
}

.book-vote__cover {
  width: 4rem;
  aspect-ratio: 2 / 3;
  border-radius: 12px;
  background: var(--color-neutral-track);
  flex-shrink: 0;
}

.book-vote__cover--fallback {
  background: var(--color-cover-fallback);
}

.book-vote__cover--img {
  object-fit: cover;
  display: block;
  border-radius: 12px;
}

.book-vote__votes {
  font-size: 0.8rem;
  color: var(--color-muted);
}

.book-vote__votes strong {
  color: var(--color-book-vote);
}

.book-vote__copy {
  min-width: 0;
  transition: none;
}

.book-vote__copy * {
  transition: none;
}

.book-vote__copy h3,
.book-vote__copy p {
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.book-vote__copy h3 {
  font-size: 0.95rem;
  line-height: 1.2;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.book-vote__copy > p:not(.book-vote__description) {
  margin-top: 0.05rem;
  font-size: 0.875rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.book-vote__suggestion-note {
  margin-top: 0.1rem !important;
  font-size: 0.8rem;
  line-height: 1.25;
  color: var(--color-event);
  font-style: italic;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* Fixed-height slot so description + link never change card height on hover */
.book-vote__expandable {
  height: 4.8rem;
  min-height: 4.8rem;
  margin-top: 0.08rem;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: 0.08rem;
}

.book-vote__description {
  margin: 0;
  font-size: 0.8rem;
  line-height: 1.2;
  color: var(--color-muted);
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  flex-shrink: 1;
  min-height: 0;
}

.book-vote__details-link {
  display: inline-block;
  margin: 0.1rem 0 0;
  font-size: 0.8rem;
  font-weight: 500;
  color: var(--color-book-vote);
  flex-shrink: 0;
}

.book-vote__details-link:hover,
.book-vote__details-link:focus-visible {
  text-decoration: underline;
}

.book-vote__copy strong {
  color: var(--color-book-vote);
  font-size: 0.9rem;
}

.book-vote__message {
  margin-left: 0.65rem;
  color: var(--color-muted);
}

.book-vote__delete {
  position: absolute;
  top: 0.75rem;
  right: 0.75rem;
  z-index: 2;
  border: none;
  background: transparent;
  color: var(--color-book-vote);
  cursor: pointer;
  padding: 0.15rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  transition: background-color 140ms ease, color 140ms ease;
}

.book-vote__delete:hover,
.book-vote__delete:focus-visible {
  color: var(--color-text);
  background-color: rgba(0, 0, 0, 0.1);
}

.book-vote__delete-icon {
  width: 1.35rem;
  height: 1.35rem;
}

.book-vote__confirm-backdrop {
  position: fixed;
  inset: 0;
  z-index: 40;
  background: rgba(17, 14, 12, 0.46);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
}

.book-vote__confirm-modal {
  width: min(28rem, 100%);
  padding: 1.25rem;
  display: grid;
  gap: 0.8rem;
}

.book-vote__confirm-title {
  margin: 0;
  font-size: 1.15rem;
  font-weight: 700;
}

.book-vote__confirm-copy {
  margin: 0;
  line-height: 1.45;
}

.book-vote__confirm-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.75rem;
}

@media (max-width: 760px) {
  .book-vote__header,
  .book-vote__footer {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>

