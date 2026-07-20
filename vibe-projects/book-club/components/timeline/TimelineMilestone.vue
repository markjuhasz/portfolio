<script setup lang="ts">
import type { Milestone } from '~/shared/types';

const props = withDefaults(
  defineProps<{
    milestone: Milestone;
    index: number;
    typeColor: string;
    dayLabel: string;
    isActive: boolean;
    styleMode?: 'desktop' | 'mobile';
    compact?: boolean;
    showDayLabel?: boolean;
  }>(),
  { showDayLabel: true },
);

const emit = defineEmits<{
  activate: [id: string];
}>();

const cardId = computed(() => `milestone-card-${props.milestone.id}`);

function activateMilestone() {
  emit('activate', props.milestone.id);
}
</script>

<template>
  <button
    class="timeline-milestone"
    :class="[
      `timeline-milestone--${styleMode || 'desktop'}`,
      {
        'timeline-milestone--active': isActive,
        'timeline-milestone--unset': !milestone.milestoneDate,
        'timeline-milestone--compact': compact,
      },
    ]"
    type="button"
    :style="{ '--milestone-color': typeColor }"
    :aria-controls="cardId"
    :aria-expanded="isActive"
    @mouseenter="activateMilestone"
    @focus="activateMilestone"
    @click="activateMilestone"
  >
    <span v-if="showDayLabel" class="timeline-milestone__day serif">{{ dayLabel }}</span>
    <span
      v-if="styleMode !== 'mobile'"
      class="timeline-milestone__dot"
      aria-hidden="true"
    />
    <span class="sr-only">
      Open {{ milestone.card.kicker }} details for {{ milestone.card.title }}
    </span>
  </button>
</template>

<style scoped>
.timeline-milestone {
  appearance: none;
  position: relative;
  z-index: 2;
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  border: none;
  background: transparent;
  color: var(--color-text);
  padding: 0;
}

.timeline-milestone__day {
  font-size: clamp(1.4rem, 2.2vw, 2rem);
  line-height: 0.9;
}

.timeline-milestone--compact .timeline-milestone__day {
  font-size: clamp(1rem, 1.5vw, 1.35rem);
}

.timeline-milestone__dot {
  width: 0.55rem;
  height: 0.55rem;
  border-radius: 999px;
  background: var(--milestone-color);
}

.timeline-milestone--active .timeline-milestone__day {
  color: var(--milestone-color);
}

.timeline-milestone--mobile {
  width: 100%;
  align-items: flex-start;
}

.timeline-milestone--unset .timeline-milestone__day {
  letter-spacing: -0.06em;
}
</style>

