<script setup lang="ts">
import type { TimelinePayload } from '~/shared/types';
import InnerTimelineBookmark from './timeline/TimelineBookmarkInner.vue';

const props = defineProps<{
  payload: TimelinePayload;
  progress: number;
  viewMode?: 'range' | 'year';
}>();

const emit = defineEmits<{
  'update:viewMode': [value: 'range' | 'year'];
}>();
</script>

<template>
  <InnerTimelineBookmark
    v-bind="props"
    :view-mode="props.viewMode ?? 'range'"
    @update:view-mode="(v: 'range' | 'year') => emit('update:viewMode', v)"
  />
</template>

