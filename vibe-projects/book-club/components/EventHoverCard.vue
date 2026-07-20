<script setup lang="ts">
import type { Milestone } from '~/shared/types';
import InnerEventHoverCard from './timeline/EventHoverCard.vue';

const props = defineProps<{
  milestone: Milestone;
  typeColor: string;
  align?: 'left' | 'center' | 'right';
}>();
</script>

<template>
  <InnerEventHoverCard v-bind="props" />
</template>

