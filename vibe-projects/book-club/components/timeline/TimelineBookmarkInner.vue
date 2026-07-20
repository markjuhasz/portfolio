<script setup lang="ts">
import type { Milestone, TimelinePayload } from '~/shared/types';

const props = withDefaults(
  defineProps<{
    payload: TimelinePayload;
    progress: number;
    viewMode?: 'range' | 'year';
  }>(),
  { viewMode: 'range' },
);

const emit = defineEmits<{
  'update:viewMode': [value: 'range' | 'year'];
}>();

const viewMode = computed({
  get: () => props.viewMode ?? 'range',
  set: (v: 'range' | 'year') => emit('update:viewMode', v),
});

const { dayLabel, monthLabel, progressBetween } = useTimelineProgress();

const shortMonthFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  timeZone: 'UTC',
});

const activeMilestoneId = ref(props.payload.cycle.milestones[0]?.id || '');
const trackRef = ref<HTMLElement | null>(null);

function onDesktopMouseMove(e: MouseEvent) {
  const track = trackRef.value;
  if (!track) return;
  const rect = track.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const pct = x / rect.width;
  if (pct < 0 || pct > 1) return;
  const milestones = desktopMilestones.value;
  if (milestones.length === 0) return;
  let best = milestones[0];
  let bestDist = Math.abs(best.position - pct);
  for (let i = 1; i < milestones.length; i += 1) {
    const d = Math.abs(milestones[i].position - pct);
    if (d < bestDist) {
      bestDist = d;
      best = milestones[i];
    }
  }
  activeMilestoneId.value = best.milestone.id;
}

const startMonth = computed(() => monthLabel(props.payload.cycle.startDate));
const endMonth = computed(() => monthLabel(props.payload.cycle.endDate));
const rangeLabel = computed(() =>
  startMonth.value === endMonth.value ? startMonth.value : `${startMonth.value} – ${endMonth.value}`,
);

const cycleYear = computed(() => new Date(props.payload.cycle.startDate).getUTCFullYear());
const yearStartIso = computed(() => new Date(Date.UTC(cycleYear.value, 0, 1)).toISOString());
const yearEndIso = computed(() => new Date(Date.UTC(cycleYear.value, 11, 31, 23, 59, 59, 999)).toISOString());

const rangeMonthTicks = computed(() => {
  const ticks: { label: string; position: number }[] = [];
  const cycleStart = new Date(props.payload.cycle.startDate);
  const cycleEnd = new Date(props.payload.cycle.endDate);
  const startYear = cycleStart.getUTCFullYear();
  const startMonthIndex = cycleStart.getUTCMonth();
  const endMonthIndex = cycleEnd.getUTCMonth();

  for (let monthIndex = startMonthIndex; monthIndex <= endMonthIndex; monthIndex += 1) {
    const iso = new Date(Date.UTC(startYear, monthIndex, 1)).toISOString();
    ticks.push({
      label: monthLabel(iso),
      position: progressBetween(props.payload.cycle.startDate, props.payload.cycle.endDate, iso),
    });
  }

  return ticks;
});

const yearMonthTicks = computed(() => {
  const ticks: { label: string; position: number }[] = [];

  for (let monthIndex = 0; monthIndex < 12; monthIndex += 1) {
    const iso = new Date(Date.UTC(cycleYear.value, monthIndex, 1)).toISOString();
    ticks.push({
      label: shortMonthFormatter.format(new Date(iso)),
      position: progressBetween(yearStartIso.value, yearEndIso.value, iso),
    });
  }

  return ticks;
});

const rangeMonthDividers = computed(() => rangeMonthTicks.value.slice(1).map(tick => tick.position));
const yearMonthDividers = computed(() => yearMonthTicks.value.slice(1).map(tick => tick.position));

function eventSyntheticDateForRange(milestone: Milestone): string | null {
  if (milestone.type !== 'event' || milestone.milestoneDate) return null;
  const start = new Date(props.payload.cycle.startDate);
  const year = start.getUTCFullYear();
  const month = start.getUTCMonth();
  return new Date(Date.UTC(year, month, 5)).toISOString();
}

/** ISO date used to order milestones by actual date (mobile timeline). */
function orderDateForMilestone(m: Milestone): string {
  if (m.milestoneDate) return m.milestoneDate;
  const synthetic = eventSyntheticDateForRange(m);
  if (synthetic) return synthetic;
  return props.payload.cycle.endDate;
}

const desktopMilestonesRange = computed(() =>
  props.payload.cycle.milestones
    .slice()
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map((milestone, index) => {
      const synthetic = eventSyntheticDateForRange(milestone);
      const dateForPosition = milestone.milestoneDate || synthetic;
      const raw = dateForPosition
        ? progressBetween(props.payload.cycle.startDate, props.payload.cycle.endDate, dateForPosition)
        : 0.96;
      const position = Math.min(raw, 0.98);

      return {
        milestone,
        index,
        position,
      };
    }),
);

const mobileMilestones = computed(() =>
  props.payload.cycle.milestones
    .slice()
    .sort((left, right) => {
      const a = orderDateForMilestone(left);
      const b = orderDateForMilestone(right);
      const byDate = a.localeCompare(b);
      return byDate !== 0 ? byDate : left.sortOrder - right.sortOrder;
    })
    .map((milestone, index) => ({
      milestone,
      index,
    })),
);

const desktopMilestonesYear = computed(() =>
  props.payload.cycle.milestones
    .slice()
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map((milestone, index) => {
      const synthetic = eventSyntheticDateForRange(milestone);
      const dateForPosition = milestone.milestoneDate || synthetic;
      const raw = dateForPosition
        ? progressBetween(yearStartIso.value, yearEndIso.value, dateForPosition)
        : 0.96;
      const position = Math.min(raw, 0.98);

      return {
        milestone,
        index,
        position,
      };
    }),
);

const desktopMilestones = computed(() =>
  viewMode.value === 'year' ? desktopMilestonesYear.value : desktopMilestonesRange.value,
);

/** Consecutive milestones in the same month with dates < 4 days apart form a cluster (desktop only). */
function sameMonthAndWithin4Days(iso1: string | undefined, iso2: string | undefined): boolean {
  if (!iso1 || !iso2) return false;
  const d1 = new Date(iso1);
  const d2 = new Date(iso2);
  if (d1.getUTCMonth() !== d2.getUTCMonth()) return false;
  const dayDiff = Math.abs(d1.getUTCDate() - d2.getUTCDate());
  return dayDiff < 4;
}

const clustersByIndex = computed(() => {
  const items = desktopMilestones.value;
  const clusters: number[][] = [];
  if (items.length === 0) return clusters;
  let current: number[] = [0];
  for (let i = 1; i < items.length; i += 1) {
    const prev = items[i - 1].milestone.milestoneDate;
    const curr = items[i].milestone.milestoneDate;
    if (sameMonthAndWithin4Days(prev, curr)) {
      current.push(i);
    } else {
      if (current.length > 0) clusters.push(current);
      current = [i];
    }
  }
  if (current.length > 0) clusters.push(current);
  return clusters;
});

/** Desktop only: in a close pair, show only the hovered milestone's number. */
const showDayLabelForIndex = computed(() => {
  const items = desktopMilestones.value;
  const clusters = clustersByIndex.value;
  const activeId = activeMilestoneId.value;
  const activeIndex = items.findIndex(item => item.milestone.id === activeId);

  const show = (index: number): boolean => {
    const cluster = clusters.find(c => c.includes(index));
    if (!cluster || cluster.length <= 1) return true;
    if (activeIndex >= 0 && cluster.includes(activeIndex)) return index === activeIndex;
    return cluster[0] === index;
  };

  return (index: number) => show(index);
});

const yearProgress = computed(() => progressBetween(yearStartIso.value, yearEndIso.value, props.payload.todayIso));
const displayProgress = computed(() => (viewMode.value === 'year' ? yearProgress.value : props.progress));

const mobileTrackStyle = computed(() => ({
  '--mobile-progress-stop': `${Math.max(10, displayProgress.value * 100)}%`,
}));

const typeColors: Record<string, string> = {
  deadline: 'var(--color-deadline)',
  event: 'var(--color-event)',
  book_vote: 'var(--color-book-vote)',
};

function activateMilestone(id: string) {
  if (import.meta.client && window.innerWidth < 960 && activeMilestoneId.value === id) {
    activeMilestoneId.value = '';
    return;
  }

  activeMilestoneId.value = id;
}

function cardAlignment(index: number) {
  if (index === 0) {
    return 'left';
  }

  if (index === desktopMilestones.value.length - 1) {
    return 'right';
  }

  return 'center';
}

function milestoneColor(milestone: Milestone) {
  return typeColors[milestone.type];
}

function bookCoverForMilestone(milestone: Milestone) {
  if (milestone.type !== 'deadline' || !milestone.relatedBookId) return null;
  const book = props.payload.books.find(b => b.id === milestone.relatedBookId);
  return book?.thumbnailUrl ?? null;
}
</script>

<template>
  <section class="timeline-bookmark">
    <div
      class="timeline-bookmark__desktop"
      aria-label="Current cycle timeline"
      @mousemove="onDesktopMouseMove"
    >
      <div
        v-for="item in desktopMilestones"
        :key="item.milestone.id"
        class="timeline-bookmark__marker"
        :style="{ left: `${item.position * 100}%` }"
      >
        <EventHoverCard
          v-if="activeMilestoneId === item.milestone.id"
          :id="`milestone-card-${item.milestone.id}`"
          :milestone="item.milestone"
          :type-color="milestoneColor(item.milestone)"
          :align="cardAlignment(item.index)"
          :interactive="viewMode !== 'year'"
          :cover-image-url="bookCoverForMilestone(item.milestone)"
        />

        <TimelineMilestone
          :milestone="item.milestone"
          :index="item.index"
          :type-color="milestoneColor(item.milestone)"
          :day-label="item.milestone.type === 'event' && !item.milestone.milestoneDate ? '??' : dayLabel(item.milestone.milestoneDate)"
          :is-active="activeMilestoneId === item.milestone.id"
          :compact="viewMode === 'year'"
          :show-day-label="showDayLabelForIndex(item.index)"
          @activate="activateMilestone"
        />
      </div>

      <div ref="trackRef" class="timeline-bookmark__track">
        <TimelineProgressFill :progress="displayProgress" />
        <div
          v-for="pos in viewMode === 'year' ? yearMonthDividers : rangeMonthDividers"
          :key="`divider-${viewMode}-${pos}`"
          class="timeline-bookmark__month-divider"
          :style="{ left: `${pos * 100}%` }"
        />
      </div>

      <div
        class="timeline-bookmark__months serif"
        :class="{ 'timeline-bookmark__months--year': viewMode === 'year' }"
      >
        <template v-if="viewMode === 'year'">
          <span
            v-for="month in yearMonthTicks"
            :key="month.label"
            class="timeline-bookmark__month-label"
            :style="{ left: `${month.position * 100}%` }"
          >
            {{ month.label }}
          </span>
        </template>
        <template v-else>
          <span
            v-for="month in rangeMonthTicks"
            :key="month.label"
            class="timeline-bookmark__month-label"
            :style="{ left: `${month.position * 100}%` }"
          >
            {{ month.label }}
          </span>
        </template>
      </div>
    </div>

    <div class="timeline-bookmark__mobile" :style="mobileTrackStyle" aria-label="Mobile timeline">
      <div class="timeline-bookmark__mobile-track" />
      <div class="timeline-bookmark__mobile-list">
        <div
          v-for="item in mobileMilestones"
          :key="item.milestone.id"
          class="timeline-bookmark__mobile-row"
        >
          <TimelineMilestone
            :milestone="item.milestone"
            :index="item.index"
            :type-color="milestoneColor(item.milestone)"
            :day-label="
              item.milestone.type === 'event' && !item.milestone.milestoneDate
                ? '??'
                : `${monthLabel(item.milestone.milestoneDate)} ${dayLabel(item.milestone.milestoneDate)}`
            "
            :is-active="activeMilestoneId === item.milestone.id"
            :compact="viewMode === 'year'"
            style-mode="mobile"
            @activate="activateMilestone"
          />

          <EventHoverCard
            :id="`milestone-card-${item.milestone.id}`"
            :milestone="item.milestone"
            :type-color="milestoneColor(item.milestone)"
            align="left"
            :cover-image-url="bookCoverForMilestone(item.milestone)"
          />
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.timeline-bookmark {
  position: relative;
  padding-top: 0;
}

.timeline-bookmark__desktop {
  display: none;
  position: relative;
  min-height: 28rem;
}

.timeline-bookmark__marker {
  position: absolute;
  bottom: 5.75rem;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.6rem;
}

.timeline-bookmark__track {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 1.25rem;
  height: 4rem;
  background: var(--color-neutral-track);
  border-radius: 12px;
  overflow: hidden;
}

.timeline-bookmark__months {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0.15rem;
  line-height: 0.9;
}

.timeline-bookmark__months.serif {
  font-size: clamp(2rem, 3vw, 3rem);
}

.timeline-bookmark__months.timeline-bookmark__months--year {
  font-size: clamp(0.85rem, 1.4vw, 1.1rem);
}

.timeline-bookmark__month-label {
  position: absolute;
  white-space: nowrap;
}

.timeline-bookmark__month-divider {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  background: #E3DDD2;
  pointer-events: none;
}

.timeline-bookmark__mobile {
  position: relative;
  padding-left: 1.35rem;
}

.timeline-bookmark__mobile-track {
  position: absolute;
  left: 0.38rem;
  top: 0;
  bottom: 0;
  width: 0.28rem;
  border-radius: 999px;
  background: var(--color-timeline-fill);
}

.timeline-bookmark__mobile-list {
  display: grid;
  gap: 1rem;
  padding: 0.8rem 0;
}

.timeline-bookmark__mobile-row {
  position: relative;
  display: grid;
  gap: 0.9rem;
}

.timeline-bookmark__mobile-row :deep(.event-card) {
  width: 100%;
}

.fade-card-enter-active,
.fade-card-leave-active {
  transition: opacity 180ms ease, transform 180ms ease;
}

.fade-card-enter-from,
.fade-card-leave-to {
  opacity: 0;
  transform: translateY(0.4rem);
}

@media (min-width: 960px) {
  .timeline-bookmark__desktop {
    display: block;
  }

  .timeline-bookmark__mobile {
    display: none;
  }
}
</style>

