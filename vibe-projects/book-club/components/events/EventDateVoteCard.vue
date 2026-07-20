<script setup lang="ts">
import type { Cycle, Poll, Profile } from '~/shared/types';

const props = defineProps<{
  poll: Poll;
  cycle: Cycle;
  profiles: Profile[];
  currentUserId?: string;
}>();

const emit = defineEmits<{
  'update:poll': [poll: Poll];
  'auth-required': [];
}>();

const currentUserId = computed(() => props.currentUserId || '');
const isLoggedIn = computed(() => !!currentUserId.value);

const today = new Date();

const deadlineMilestone = computed(() =>
  props.cycle.milestones.find(m => m.type === 'deadline' && m.milestoneDate),
);

const baseMonthDate = computed(() => {
  const sourceIso = deadlineMilestone.value?.milestoneDate || props.cycle.endDate;
  const d = new Date(sourceIso);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
});

const monthOffset = ref(0);

const activeMonthDate = computed(() => {
  const base = baseMonthDate.value;
  const next = new Date(base);
  next.setUTCMonth(next.getUTCMonth() + monthOffset.value);
  return next;
});

function startOfMonth(d: Date) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}

function endOfMonth(d: Date) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
}

const monthLabel = computed(() =>
  activeMonthDate.value.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
);

function previousMonth() {
  monthOffset.value -= 1;
}

function nextMonth() {
  monthOffset.value += 1;
}

type DayCell = {
  date: Date;
  inCurrentMonth: boolean;
};

const dayCells = computed<DayCell[]>(() => {
  const start = startOfMonth(activeMonthDate.value);
  const end = endOfMonth(activeMonthDate.value);
  const startWeekday = start.getUTCDay(); // 0-6, Sunday-based

  const cells: DayCell[] = [];
  for (let i = 0; i < startWeekday; i += 1) {
    const d = new Date(start);
    d.setUTCDate(d.getUTCDate() - (startWeekday - i));
    cells.push({ date: d, inCurrentMonth: false });
  }

  let d = new Date(start);
  while (d <= end) {
    cells.push({ date: new Date(d), inCurrentMonth: true });
    d.setUTCDate(d.getUTCDate() + 1);
  }

  while (cells.length % 7 !== 0) {
    const last = cells[cells.length - 1]!.date;
    const extra = new Date(last);
    extra.setUTCDate(extra.getUTCDate() + 1);
    cells.push({ date: extra, inCurrentMonth: false });
  }

  return cells;
});

function toDateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

const votesByOptionId = computed(() => {
  const map = new Map<string, { total: number; userVote: boolean }>();
  for (const v of props.poll.votes) {
    const key = v.optionId;
    const existing = map.get(key) || { total: 0, userVote: false };
    existing.total += 1;
    if (v.userId === currentUserId.value) existing.userVote = true;
    map.set(key, existing);
  }
  return map;
});

const dateBuckets = computed(() => {
  const buckets = new Map<
    string,
    {
      optionId: string;
      date: string;
      totalVotes: number;
      userVoted: boolean;
    }
  >();

  for (const option of props.poll.options) {
    if (!option.eventDate) continue;
    const d = new Date(option.eventDate);
    const key = toDateKey(d);
    const stats = votesByOptionId.value.get(option.id) || { total: 0, userVote: false };
    const existing = buckets.get(key);
    if (!existing) {
      buckets.set(key, {
        optionId: option.id,
        date: key,
        totalVotes: stats.total,
        userVoted: stats.userVote,
      });
    } else {
      existing.totalVotes += stats.total;
      existing.userVoted = existing.userVoted || stats.userVote;
    }
  }

  return buckets;
});

function getBucketForDate(d: Date) {
  return dateBuckets.value.get(toDateKey(d)) || null;
}

const submittingDateKeys = ref<Set<string>>(new Set());
const errorMessage = ref('');

function isPastDay(d: Date) {
  return d.getTime() < new Date(today.toISOString().slice(0, 10)).getTime();
}

async function toggleDate(day: DayCell) {
  errorMessage.value = '';
  const key = toDateKey(day.date);
  if (!isLoggedIn.value) {
    errorMessage.value = 'Login/Signup to vote on dates.';
    emit('auth-required');
    return;
  }
  if (props.poll.status !== 'open') return;
  if (!day.inCurrentMonth || isPastDay(day.date)) return;

  const current = new Set(submittingDateKeys.value);
  if (current.has(key)) return;
  current.add(key);
  submittingDateKeys.value = current;

  try {
    const bucket = getBucketForDate(day.date);
    if (!bucket || !bucket.userVoted) {
      const res = await $fetch<{ ok: boolean; poll: Poll }>('/api/polls/' + props.poll.id + '/event-votes', {
        method: 'POST',
        body: {
          eventDate: day.date.toISOString(),
        },
      });
      if (res.ok) emit('update:poll', res.poll);
    } else {
      const res = await $fetch<{ ok: boolean; poll: Poll }>('/api/polls/' + props.poll.id + '/event-votes', {
        method: 'DELETE',
        body: {
          optionId: bucket.optionId,
        },
      });
      if (res.ok) emit('update:poll', res.poll);
    }
  } catch (e: any) {
    const status = e?.data?.statusCode ?? e?.statusCode;
    const msg = e?.data?.statusMessage || e?.message;
    if (status === 401) {
      errorMessage.value = 'You must Login/Signup to vote on dates.';
    } else {
      errorMessage.value = msg || 'Could not update your date vote.';
    }
  } finally {
    const next = new Set(submittingDateKeys.value);
    next.delete(key);
    submittingDateKeys.value = next;
  }
}
</script>

<template>
  <section class="surface-card event-date-vote">
    <header class="event-date-vote__header">
      <div>
        <p class="eyebrow">Pick a meetup date</p>
        <h2 class="serif event-date-vote__title">{{ poll.title }}</h2>
      </div>
      <p class="event-date-vote__hint">
        You can select multiple days that work for you. The host will confirm one final date later.
      </p>
      <button
        v-if="!isLoggedIn"
        type="button"
        class="primary-button event-date-vote__login-cta"
        @click="emit('auth-required')"
      >
        Login/Signup to vote on dates
      </button>
    </header>

    <div class="event-date-vote__calendar">
      <div class="event-date-vote__month-row">
        <div class="event-date-vote__month-nav">
          <button
            type="button"
            class="event-date-vote__month-button"
            aria-label="Show previous month"
            @click="previousMonth"
          >
            ‹
          </button>
          <h3 class="event-date-vote__month">{{ monthLabel }}</h3>
          <button
            type="button"
            class="event-date-vote__month-button"
            aria-label="Show next month"
            @click="nextMonth"
          >
            ›
          </button>
        </div>
        <span class="event-date-vote__status">Status: {{ poll.status }}</span>
      </div>

      <div class="event-date-vote__grid event-date-vote__weekdays">
        <span v-for="label in ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']" :key="label">
          {{ label }}
        </span>
      </div>

      <div class="event-date-vote__grid event-date-vote__days">
        <button
          v-for="cell in dayCells"
          :key="cell.date.toISOString()"
          type="button"
          class="event-date-vote__day"
          :class="{
            'event-date-vote__day--muted': !cell.inCurrentMonth || isPastDay(cell.date),
            'event-date-vote__day--selected': getBucketForDate(cell.date)?.userVoted,
          }"
          :disabled="!cell.inCurrentMonth || isPastDay(cell.date) || poll.status !== 'open' || submittingDateKeys.has(toDateKey(cell.date))"
          @click="toggleDate(cell)"
        >
          <span class="event-date-vote__day-number">
            {{ cell.date.getUTCDate() }}
          </span>
          <span v-if="getBucketForDate(cell.date)" class="event-date-vote__day-votes">
            {{ getBucketForDate(cell.date)!.totalVotes }} vote{{ getBucketForDate(cell.date)!.totalVotes === 1 ? '' : 's' }}
          </span>
        </button>
      </div>
    </div>

    <p v-if="errorMessage" class="event-date-vote__error">
      {{ errorMessage }}
    </p>
  </section>
</template>

<style scoped>
.event-date-vote {
  padding: 1.25rem;
  display: grid;
  gap: 1rem;
}

.event-date-vote__header {
  display: grid;
  gap: 0.5rem;
}

.event-date-vote__title {
  margin: 0;
  font-size: clamp(1.4rem, 3vw, 2rem);
}

.event-date-vote__hint {
  margin: 0;
  font-size: 0.9rem;
  color: var(--color-muted);
}

.event-date-vote__login-cta {
  margin-top: 0.25rem;
}

.event-date-vote__calendar {
  border-radius: var(--radius-lg);
  border: 1px solid rgba(22, 18, 15, 0.08);
  background: rgba(255, 255, 255, 0.6);
  padding: 0.75rem 0.9rem 0.9rem;
  display: grid;
  gap: 0.5rem;
}

.event-date-vote__month-row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 0.5rem;
}

.event-date-vote__month-nav {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.event-date-vote__month {
  margin: 0;
  font-size: 1rem;
  font-weight: 600;
}

.event-date-vote__month-button {
  border: none;
  background: transparent;
  padding: 0.1rem 0.35rem;
  font: inherit;
  font-size: 1.25rem;
  line-height: 1;
  color: var(--color-text);
  cursor: pointer;
}

.event-date-vote__month-button:hover,
.event-date-vote__month-button:focus-visible {
  color: var(--color-cover-fallback);
}

.event-date-vote__status {
  font-size: 0.8rem;
  color: var(--color-muted);
}

.event-date-vote__grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 0.15rem;
}

.event-date-vote__weekdays span {
  text-align: center;
  font-size: 0.75rem;
  color: var(--color-muted);
}

.event-date-vote__days {
  margin-top: 0.25rem;
}

.event-date-vote__day {
  position: relative;
  border: none;
  border-radius: 0.6rem;
  padding: 0.25rem 0.2rem;
  background: transparent;
  cursor: pointer;
  min-height: 2.4rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  font: inherit;
}

.event-date-vote__day-number {
  font-size: 0.8rem;
}

.event-date-vote__day-votes {
  margin-top: 0.1rem;
  font-size: 0.7rem;
  color: var(--color-muted);
}

.event-date-vote__day--muted {
  color: rgba(22, 18, 15, 0.28);
}

.event-date-vote__day--selected {
  background: rgba(120, 187, 234, 0.5);
  color: var(--color-text);
  font-weight: 600;
}

.event-date-vote__day:not(:disabled):hover,
.event-date-vote__day:not(:disabled):focus-visible {
  background: rgba(250, 106, 33, 0.16);
}

.event-date-vote__day:disabled {
  cursor: default;
  opacity: 0.7;
}

.event-date-vote__error {
  margin: 0;
  font-size: 0.85rem;
  color: var(--color-book-vote);
}

@media (max-width: 640px) {
  .event-date-vote {
    padding: 1rem;
  }
}
</style>

