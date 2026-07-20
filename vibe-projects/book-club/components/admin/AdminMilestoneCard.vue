<script setup lang="ts">
import type { Milestone } from '~/shared/types';

const DEFAULT_EVENT_IMAGE = '/images/events/main_event.svg';
const DEFAULT_VOTE_IMAGE = '/images/votes/main_vote.svg';

const props = withDefaults(
  defineProps<{
    milestone: Milestone & { cycleLabel: string; cycleId: string; coverImageUrl?: string | null };
    typeColor: string;
    horizontal?: boolean;
  }>(),
  { horizontal: true },
);

const href = computed(() => {
  const raw = props.milestone.card?.ctaHref;
  if (typeof raw === 'string' && raw !== 'null' && raw !== 'undefined' && raw.startsWith('/')) return raw;
  return '';
});
const hasLink = computed(() => href.value.length > 0);

const coverStyle = computed(() => {
  const base: Record<string, string> = {};
  const fallback =
    props.milestone.type === 'book_vote' ? DEFAULT_VOTE_IMAGE : DEFAULT_EVENT_IMAGE;
  const imageUrl = props.milestone.coverImageUrl || fallback;
  base.backgroundImage = `url(${imageUrl})`;
  base.backgroundSize = 'cover';
  base.backgroundPosition = 'center';
  return base;
});

const eventDateLabel = computed(() => {
  if (props.milestone.type !== 'event' || !props.milestone.milestoneDate) return '';
  const date = new Date(props.milestone.milestoneDate);
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
});
</script>

<template>
  <article
    class="admin-milestone-card admin-milestone-card--horizontal surface-card"
    :data-type="milestone.type"
  >
    <NuxtLink v-if="hasLink" :to="href as string" class="admin-milestone-card__link">
      <div class="admin-milestone-card__cover-wrap">
        <div class="admin-milestone-card__cover" :style="coverStyle" />
      </div>
      <div class="admin-milestone-card__body">
        <p class="admin-milestone-card__kicker serif">
          {{ milestone.card.kicker }}
          <span v-if="eventDateLabel" class="admin-milestone-card__date">
            · {{ eventDateLabel }}
          </span>
        </p>
        <h3 class="admin-milestone-card__title">{{ milestone.card.title }}</h3>
        <p v-for="line in milestone.card.lines" :key="line" class="admin-milestone-card__line">
          {{ line }}
        </p>
        <p class="admin-milestone-card__cycle">{{ milestone.cycleLabel }}</p>
      </div>
    </NuxtLink>
    <template v-else>
      <div class="admin-milestone-card__cover-wrap">
        <div class="admin-milestone-card__cover" :style="coverStyle" />
      </div>
      <div class="admin-milestone-card__body">
        <p class="admin-milestone-card__kicker serif">{{ milestone.card.kicker }}</p>
        <h3 class="admin-milestone-card__title">{{ milestone.card.title }}</h3>
        <p v-for="line in milestone.card.lines" :key="line" class="admin-milestone-card__line">
          {{ line }}
        </p>
        <p class="admin-milestone-card__cycle">{{ milestone.cycleLabel }}</p>
      </div>
    </template>
  </article>
</template>

<style scoped>
.admin-milestone-card {
  overflow: hidden;
  border-radius: var(--radius-lg);
  background: rgba(232, 226, 215, 0.88);
  width: 100%;
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: row;
}

.admin-milestone-card__link {
  display: flex;
  flex-direction: row;
  flex: 1;
  min-height: 0;
  min-width: 0;
  color: inherit;
}

.admin-milestone-card__cover-wrap {
  position: relative;
  flex-shrink: 0;
  height: 100%;
  aspect-ratio: 1;
  padding: 0.5rem;
  box-sizing: border-box;
}

.admin-milestone-card__cover {
  position: absolute;
  inset: 0.5rem;
  border-radius: 12px;
  background-repeat: no-repeat;
  background-position: center;
  background-size: cover;
}

.admin-milestone-card__body {
  padding: 0.5rem 0.6rem 0.5rem 0.4rem;
  flex: 1;
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
}

.admin-milestone-card__kicker {
  margin: 0 0 0.05rem;
  color: v-bind(typeColor);
  font-size: 0.9rem;
}

.admin-milestone-card__date {
  margin-left: 0.25rem;
  font-size: 0.8rem;
  color: var(--color-muted);
}

.admin-milestone-card__title {
  margin: 0 0 0.08rem;
  font-size: 1rem;
  line-height: 1.15;
}

.admin-milestone-card__line {
  margin: 0;
  font-size: 0.9rem;
  line-height: 1.2;
}

.admin-milestone-card__cycle {
  margin: 0.2rem 0 0;
  font-size: 0.8rem;
  color: var(--color-muted);
}
</style>
