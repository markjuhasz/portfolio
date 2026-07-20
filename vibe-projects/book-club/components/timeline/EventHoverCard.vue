<script setup lang="ts">
import type { Milestone } from '~/shared/types';

const DEFAULT_EVENT_IMAGE = '/images/events/main_event.svg';
const DEFAULT_VOTE_IMAGE = '/images/votes/main_vote.svg';

const props = defineProps<{
  milestone: Milestone;
  typeColor: string;
  align?: 'left' | 'center' | 'right';
  interactive?: boolean;
  coverImageUrl?: string | null;
}>();

const href = computed(() => {
  const raw = props.milestone.card?.ctaHref;
  if (typeof raw === 'string' && raw !== 'null' && raw !== 'undefined' && raw.startsWith('/')) return raw;
  return '';
});
const hasLink = computed(() => href.value.length > 0);
const isInteractive = computed(() => props.interactive !== false);

const coverStyle = computed(() => {
  const base: Record<string, string> = {};
  if (props.milestone.type === 'deadline' && !props.coverImageUrl) {
    base.backgroundColor = 'var(--color-deadline)';
    base.backgroundImage = 'none';
    base.backgroundSize = 'cover';
    base.backgroundPosition = 'center';
    return base;
  }
  const fallback =
    props.milestone.type === 'book_vote' ? DEFAULT_VOTE_IMAGE : DEFAULT_EVENT_IMAGE;
  const imageUrl = props.coverImageUrl || fallback;
  base.backgroundImage = `url(${imageUrl})`;
  base.backgroundSize = 'cover';
  base.backgroundPosition = 'center';
  return base;
});
</script>

<template>
  <article
    class="event-card surface-card"
    :class="[`event-card--${align || 'center'}`, { 'event-card--interactive': isInteractive }]"
    :data-type="milestone.type"
  >
    <NuxtLink v-if="hasLink" :to="href as string" class="event-card__link-area">
      <div class="event-card__cover-wrap">
        <div class="event-card__cover" :style="coverStyle" />
      </div>
      <div class="event-card__body">
        <p class="event-card__kicker serif">{{ milestone.card.kicker }}</p>
        <h3 class="event-card__title">{{ milestone.card.title }}</h3>
        <p v-for="line in milestone.card.lines" :key="line" class="event-card__line">
          {{ line }}
        </p>
      </div>
    </NuxtLink>
    <template v-else>
      <div class="event-card__cover-wrap">
        <div class="event-card__cover" :style="coverStyle" />
      </div>
      <div class="event-card__body">
        <p class="event-card__kicker serif">{{ milestone.card.kicker }}</p>
        <h3 class="event-card__title">{{ milestone.card.title }}</h3>
        <p v-for="line in milestone.card.lines" :key="line" class="event-card__line">
          {{ line }}
        </p>
      </div>
    </template>
  </article>
</template>

<style scoped>
.event-card {
  position: relative;
  z-index: 1;
  width: min(11rem, 58vw);
  overflow: hidden;
  background: rgba(232, 226, 215, 0.88);
  border-radius: var(--radius-lg);
  pointer-events: none;
}

.event-card--interactive {
  pointer-events: auto;
}

.event-card__link-area {
  display: block;
  color: inherit;
  pointer-events: auto;
}

.event-card__cover-wrap {
  padding: 0.5rem 0.5rem 0 0.5rem;
}

.event-card__cover {
  aspect-ratio: 1;
  width: 100%;
  border-radius: var(--radius-lg);
}

.event-card__body {
  padding: 0.7rem 0.75rem 0.8rem;
}

.event-card__kicker {
  margin: 0 0 0.2rem;
  color: v-bind(typeColor);
  font-size: 0.95rem;
}

.event-card__title {
  margin: 0 0 0.3rem;
  font-size: 1.05rem;
  line-height: 0.95;
}

.event-card__line {
  margin: 0;
  font-size: 0.95rem;
  line-height: 1;
}

.event-card--left {
  transform-origin: left bottom;
}

.event-card--center {
  transform-origin: center bottom;
}

.event-card--right {
  transform-origin: right bottom;
}
</style>

