<script setup lang="ts">
import type { Poll, TimelinePayload } from '~/shared/types';
import AuthRequiredModal from '../../../components/AuthRequiredModal.vue';

const route = useRoute();
const cycleId = computed(() => route.params.cycleId as string);

const { data } = await useFetch<{
  cycle: TimelinePayload['cycle'];
  books: TimelinePayload['books'];
  polls: Poll[];
  profiles: TimelinePayload['profiles'];
  suggestions?: BookSuggestion[];
  todayIso: string;
  progress: number;
}>(() => `/api/timeline/${cycleId.value}`);

const { data: session } = await useFetch<{ profile: { id: string } | null }>('/api/auth/session');

const authModalOpen = ref(false);
const authReason = ref<string | null>(null);

function openAuthModal(reason: string) {
  authReason.value = reason;
  authModalOpen.value = true;
}

const payload = computed(() => {
  if (!data.value) {
    return null;
  }

  const { progress, ...rest } = data.value;
  return rest;
});

const bookVote = computed(() => data.value?.polls.find(poll => poll.type === 'book_vote'));

useSeoMeta({
  title: () => `${data.value?.cycle.label || 'Book vote'} | The Bookclub`,
});
</script>

<template>
  <main>
    <SiteHeader />

    <section class="page-shell vote-page" v-if="payload && bookVote">
      <div class="vote-page__toolbar">
        <NuxtLink class="secondary-button" :to="`/?cycleId=${payload.cycle.id}`">Back to home</NuxtLink>
      </div>

      <BookVoteCard
        :poll="bookVote"
        :books="payload.books"
        :profiles="payload.profiles"
        :cycle-id="payload.cycle.id"
        :current-user-id="session?.profile?.id"
        :suggestions="data?.suggestions?.map(s => ({ cycleId: s.cycleId, bookId: s.bookId, suggestedByUserId: s.suggestedByUserId, note: s.note }))"
        @auth-required="openAuthModal"
      />

      <AuthRequiredModal
        :open="authModalOpen"
        :reason="authReason || 'to vote and suggest books.'"
        @close="authModalOpen = false"
        @go-to-login="navigateTo('/login')"
      />
    </section>
  </main>
</template>

<style scoped>
.vote-page {
  padding: 1rem 0 3rem;
}

.vote-page__toolbar {
  margin-bottom: 1rem;
}
</style>

