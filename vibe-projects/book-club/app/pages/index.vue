<script setup lang="ts">
import type { Poll, TimelinePayload } from '~/shared/types';
import SiteHeader from '../../components/SiteHeader.vue';
import TimelineBookmark from '../../components/TimelineBookmark.vue';

type CycleOption = { id: string; shortLabel: string };

const route = useRoute();
const { data: timelineResponse } = await useFetch<{
  cycle: TimelinePayload['cycle'];
  books: TimelinePayload['books'];
  polls: Poll[];
  profiles: TimelinePayload['profiles'];
  todayIso: string;
  progress: number;
  currentCycleId?: string;
  year?: number;
  cyclesInYear?: CycleOption[];
}>('/api/timeline/current');

const currentCycleId = computed(() => timelineResponse.value?.currentCycleId ?? null);
const cyclesInYear = computed(() => timelineResponse.value?.cyclesInYear ?? []);
const displayYear = computed(() => timelineResponse.value?.year ?? new Date().getFullYear());

const selectedCycleId = ref<string | null>((route.query.cycleId as string) || null);
const viewMode = ref<'range' | 'year'>(route.query.view === 'year' ? 'year' : 'range');
watch(
  currentCycleId,
  (id) => {
    if (id != null && selectedCycleId.value === null) selectedCycleId.value = id;
  },
  { immediate: true },
);

const { data: selectedCycleResponse } = await useAsyncData(
  'selected-cycle-payload',
  async () => {
    if (!selectedCycleId.value || selectedCycleId.value === currentCycleId.value) {
      return null;
    }
    return await $fetch(`/api/timeline/${selectedCycleId.value}`);
  },
  { watch: [selectedCycleId, currentCycleId] },
);

/** Year view payload is fetched on demand (only when user selects year view) to keep initial load fast */
const { data: yearResponse } = await useAsyncData(
  'year-view-payload',
  async () => {
    if (viewMode.value !== 'year') {
      return null;
    }
    return await $fetch(`/api/timeline/current-year?year=${displayYear.value}`);
  },
  { watch: [viewMode, displayYear] },
);
const yearPayloadData = computed(() => {
  if (viewMode.value !== 'year' || !yearResponse.value) return null;
  const y = yearResponse.value;
  const { progress: _p, ...rest } = y;
  return rest;
});
const yearProgress = computed(() => yearResponse.value?.progress ?? 0);

const payload = computed(() => {
  if (!timelineResponse.value) return null;
  const { progress: _p, currentCycleId: _c, year: _yr, cyclesInYear: _cy, ...rest } = timelineResponse.value;
  return rest;
});

const selectedCyclePayload = computed(() => {
  if (!selectedCycleResponse.value) return null;
  const { progress: _p, ...rest } = selectedCycleResponse.value;
  return rest;
});

const displayPayload = computed(() => {
  if (viewMode.value === 'year') return yearPayloadData.value;
  if (selectedCycleId.value === currentCycleId.value) return payload.value;
  return selectedCyclePayload.value;
});

const progress = computed(() => {
  if (viewMode.value === 'year') return yearProgress.value;
  if (selectedCycleId.value === currentCycleId.value) return timelineResponse.value?.progress ?? 0;
  return selectedCycleResponse.value?.progress ?? 0;
});

const currentBookVote = computed(() => timelineResponse.value?.polls.find(poll => poll.type === 'book_vote'));

const YEAR_OPTION_VALUE = '__year__';

const timelineSelectValue = computed(() =>
  viewMode.value === 'year'
    ? YEAR_OPTION_VALUE
    : selectedCycleId.value ?? currentCycleId.value ?? '',
);

const rangeLabel = computed(() => {
  const id = selectedCycleId.value;
  if (!id) return '';
  const option = cyclesInYear.value.find((c: CycleOption) => c.id === id);
  return option?.shortLabel ?? '';
});

const router = useRouter();
function onTimelineSelect(event: Event) {
  const target = event.target as HTMLSelectElement;
  const value = target.value;
  if (value === YEAR_OPTION_VALUE) {
    viewMode.value = 'year';
    router.replace({ path: '/', query: { view: 'year' } });
  } else if (value) {
    viewMode.value = 'range';
    selectedCycleId.value = value;
    router.replace({
      path: '/',
      query: value === currentCycleId.value ? {} : { cycleId: value },
    });
  }
}

useSeoMeta({
  title: 'The Bookclub',
  description: 'Bookmark-shaped timeline for a single book club with voting and events.',
});
</script>

<template>
  <main>
    <SiteHeader>
      <template #segment>
        <div v-if="cyclesInYear.length" class="timeline-segment" role="group" aria-label="Timeline view">
          <select
            class="timeline-segment__select"
            :value="timelineSelectValue"
            aria-label="Select timeline view"
            @change="onTimelineSelect"
          >
            <option v-for="opt in cyclesInYear" :key="opt.id" :value="opt.id">
              {{ opt.shortLabel }}{{ opt.id === currentCycleId ? ' (current)' : '' }}
            </option>
            <option :value="YEAR_OPTION_VALUE">{{ displayYear }} (full year)</option>
          </select>
        </div>
      </template>
    </SiteHeader>

    <section class="page-shell timeline-section">
      <TimelineBookmark
        v-if="displayPayload"
        :payload="displayPayload"
        :progress="progress"
        v-model:view-mode="viewMode"
      />
    </section>
  </main>
</template>

<style scoped>
.timeline-segment {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.timeline-segment__select {
  appearance: none;
  background-color: rgba(22, 18, 15, 0.06);
  border: none;
  padding: 0.6rem 1.75rem 0.6rem 1rem;
  border-radius: 999px;
  color: var(--color-text);
  font: inherit;
  font-weight: 500;
  cursor: pointer;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12' fill='none' stroke='currentColor' stroke-width='2'%3E%3Cpath d='M2 4l4 4 4-4'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 0.6rem center;
}

.timeline-segment__select:hover,
.timeline-segment__select:focus {
  outline: none;
  background-color: rgba(22, 18, 15, 0.14);
}

.timeline-section {
  padding: 0.5rem 0 1rem;
}

@media (min-width: 900px) {
}
</style>
