<script setup lang="ts">
import type { Book, Poll } from '~/shared/types';
import InnerBookVoteCard from './books/BookVoteCard.vue';

const props = defineProps<{
  poll: Poll;
  books: Book[];
  profiles?: import('~/shared/types').Profile[];
  cycleId: string;
  currentUserId?: string;
}>();
</script>

<template>
  <InnerBookVoteCard v-bind="props" />
</template>

