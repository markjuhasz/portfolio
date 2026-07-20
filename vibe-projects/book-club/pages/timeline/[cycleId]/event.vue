<script setup lang="ts">
import type { Poll, TimelinePayload } from '~/shared/types';
import EventDateVoteCard from '../../../components/events/EventDateVoteCard.vue';
import AuthRequiredModal from '../../../components/AuthRequiredModal.vue';

const route = useRoute();
const cycleId = computed(() => route.params.cycleId as string);

const { data } = await useFetch<{
  cycle: TimelinePayload['cycle'];
  books: TimelinePayload['books'];
  polls: Poll[];
  profiles: TimelinePayload['profiles'];
  todayIso: string;
  progress: number;
}>(() => `/api/timeline/${cycleId.value}`);

const { data: session } = await useFetch<{ profile: { id: string; role?: string } | null }>(
  '/api/auth/session',
);

const payload = computed(() => data.value?.cycle);
const eventDetails = computed(() => data.value?.cycle.eventDetails);
const eventDatePoll = computed(() => data.value?.polls.find(p => p.type === 'event_date_vote'));

const cycleBookTitle = computed(() => {
  const cycle = payload.value;
  const books = data.value?.books ?? [];
  if (!cycle?.winningBookId) return null;
  return books.find(b => b.id === cycle.winningBookId)?.title ?? null;
});

const eventPageTitle = computed(() => cycleBookTitle.value ?? payload.value?.label ?? 'Event');

const locationMapsUrl = computed(() => {
  const details = eventDetails.value;
  if (details?.locationUrl) return details.locationUrl;
  if (details?.locationText) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(details.locationText)}`;
  }
  return null;
});

const hasLocation = computed(() => !!(eventDetails.value?.locationText ?? eventDetails.value?.locationUrl));

const isFinalized = computed(() => !!eventDetails.value?.meetingDate);
const showDateVoteSection = computed(() => !isFinalized.value);

const authModalOpen = ref(false);
const authReason = ref<string | null>(null);

function openAuthModal(reason = 'to vote on dates.') {
  authReason.value = reason;
  authModalOpen.value = true;
}

const isHost = computed(() => {
  if (!payload.value || !session.value?.profile) return false;
  return payload.value.hostUserId === session.value.profile.id;
});

const isAdmin = computed(() => {
  const role = session.value?.profile?.role;
  return role === 'owner' || role === 'admin';
});

const isHostOrAdmin = computed(() => isHost.value || isAdmin.value);

const workingEventPoll = ref<Poll | null>(null);
watch(
  eventDatePoll,
  poll => {
    if (poll) workingEventPoll.value = structuredClone(poll);
  },
  { immediate: true },
);

const confirmTime = ref('18:00');
const confirmLocation = ref('');
const confirmTheme = ref('');
const confirmOptionId = ref<string>('');
const confirmMessage = ref('');
const confirming = ref(false);

watch(
  [eventDetails, () => eventDatePoll.value],
  ([details, poll]) => {
    if (details?.meetingDate) {
      const d = new Date(details.meetingDate);
      const hh = String(d.getUTCHours()).padStart(2, '0');
      const mm = String(d.getUTCMinutes()).padStart(2, '0');
      confirmTime.value = `${hh}:${mm}`;
    }
    if (details?.locationText) confirmLocation.value = details.locationText;
    if (details?.theme) confirmTheme.value = details.theme;
    if (poll?.resultOptionId) confirmOptionId.value = poll.resultOptionId;
  },
  { immediate: true },
);

const eventDateOptions = computed(() =>
  (workingEventPoll.value?.options || []).filter(opt => !!opt.eventDate),
);

async function confirmEvent() {
  if (!payload.value || !workingEventPoll.value || !confirmOptionId.value) return;
  confirmMessage.value = '';
  confirming.value = true;
  try {
    const res = await $fetch<{
      ok: boolean;
      cycle: TimelinePayload['cycle'];
      poll: Poll;
    }>(`/api/events/${payload.value.id}/confirm`, {
      method: 'POST',
      body: {
        optionId: confirmOptionId.value,
        time: confirmTime.value,
        locationText: confirmLocation.value || undefined,
        theme: confirmTheme.value || undefined,
      },
    });
    if (res.ok) {
      if (data.value) {
        data.value.cycle = res.cycle;
        const polls = data.value.polls.filter(p => p.id !== res.poll.id);
        polls.push(res.poll);
        data.value.polls = polls;
      }
      confirmMessage.value = 'Event confirmed.';
    } else {
      confirmMessage.value = 'Could not confirm event.';
    }
  } catch (e: any) {
    confirmMessage.value = e?.data?.statusMessage || e?.message || 'Could not confirm event.';
  } finally {
    confirming.value = false;
  }
}

useSeoMeta({
  title: () => `${eventPageTitle.value || 'Event'} | The Bookclub`,
});
</script>

<template>
  <main>
    <SiteHeader />

    <section class="page-shell event-page" v-if="payload">
      <header class="event-page__header">
        <div>
          <p class="event-page__eyebrow eyebrow">Event</p>
          <h1 class="section-title">{{ eventPageTitle }}</h1>
        </div>

        <NuxtLink class="secondary-button" :to="`/?cycleId=${payload.id}`">Back to home</NuxtLink>
      </header>

      <div class="event-page__layout">
        <div class="event-page__left">
          <article class="surface-card event-page__card">
            <p class="eyebrow">Details</p>
            <h2 class="serif event-page__title">{{ eventDetails?.theme || 'Theme to be confirmed' }}</h2>
            <p v-if="hasLocation" class="event-page__location-line">
              <span class="event-page__location-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="currentColor" width="18" height="18">
                  <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/>
                </svg>
              </span>
              {{ eventDetails?.locationText || 'Location' }}
              <a
                v-if="locationMapsUrl"
                :href="locationMapsUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="event-page__maps-link"
              >
                View on Google Maps
              </a>
            </p>
            <p v-if="eventDetails?.meetingDate">
              <strong>Date:</strong>
              {{ new Date(eventDetails.meetingDate).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) }}
            </p>
            <p v-else>
              <strong>Date:</strong> To be decided
            </p>
          </article>
        </div>

        <div v-if="showDateVoteSection" class="event-page__right">
          <EventDateVoteCard
            v-if="eventDatePoll"
            class="event-page__calendar-card"
            :poll="workingEventPoll || eventDatePoll"
            :cycle="payload"
            :profiles="data?.profiles || []"
            :current-user-id="session?.profile?.id"
            @update:poll="(poll) => (workingEventPoll = poll)"
            @auth-required="openAuthModal"
          />
          <p v-else class="event-page__no-poll">Date voting will appear here when a poll is set up for this cycle.</p>

          <section
            v-if="eventDatePoll && isHostOrAdmin"
            class="surface-card event-page__host-card"
          >
          <header class="event-page__host-header">
            <p class="eyebrow">Host tools</p>
            <h2 class="serif">Confirm the meetup</h2>
          </header>

          <p class="event-page__host-copy">
            Choose the final date, time, and location for the event.
          </p>

          <label class="event-page__field">
            <span>Pick final date</span>
            <select v-model="confirmOptionId">
              <option value="">Select a date</option>
              <option v-for="opt in eventDateOptions" :key="opt.id" :value="opt.id">
                {{ new Date(opt.eventDate!).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) }}
              </option>
            </select>
          </label>

          <label class="event-page__field">
            <span>Time (HH:MM)</span>
            <input v-model="confirmTime" type="time" />
          </label>

          <label class="event-page__field">
            <span>Location</span>
            <input v-model="confirmLocation" type="text" placeholder="Where will you meet?" />
          </label>

          <label class="event-page__field">
            <span>Theme</span>
            <input
              v-model="confirmTheme"
              type="text"
              placeholder="Optional meetup theme, e.g. Water, memory, and migration"
            />
          </label>

          <div class="event-page__host-actions">
            <button
              type="button"
              class="primary-button"
              :disabled="!confirmOptionId || confirming"
              @click="confirmEvent"
            >
              {{ confirming ? 'Confirming…' : 'Confirm event' }}
            </button>
            <p v-if="confirmMessage" class="event-page__host-message">
              {{ confirmMessage }}
            </p>
          </div>
        </section>
        </div>
      </div>

      <AuthRequiredModal
        :open="authModalOpen"
        :reason="authReason || 'to vote on dates.'"
        @close="authModalOpen = false"
        @go-to-login="() => navigateTo('/login')"
      />
    </section>
  </main>
</template>

<style scoped>
.event-page {
  padding: 1rem 0 3rem;
}

.event-page__header {
  display: grid;
  gap: 1rem;
  margin-bottom: 1rem;
}

.event-page__card {
  padding: 1.25rem;
}

.event-page__eyebrow {
  color: var(--color-event);
}

.event-page__title {
  margin-top: 0;
}

.event-page__location-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem 0.5rem;
  margin: 0;
}

.event-page__location-icon {
  color: var(--color-event);
  display: inline-flex;
  flex-shrink: 0;
}

.event-page__maps-link {
  font-size: 0.9rem;
  color: var(--color-event);
  margin-left: 0.15rem;
}

.event-page__maps-link:hover,
.event-page__maps-link:focus-visible {
  text-decoration: underline;
}

.event-page__layout {
  display: grid;
  gap: 1.5rem;
}

.event-page__left {
  min-width: 0;
}

.event-page__right {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  min-width: 0;
}

.event-page__calendar-card {
  margin-top: 0;
}

.event-page__no-poll {
  margin: 0;
  font-size: 0.9rem;
  color: var(--color-muted);
}

.event-page__host-card {
  padding: 1.1rem 1.2rem 1.2rem;
  display: grid;
  gap: 0.75rem;
}

.event-page__host-header {
  display: grid;
  gap: 0.15rem;
}

.event-page__host-copy {
  margin: 0;
  font-size: 0.9rem;
  color: var(--color-muted);
}

.event-page__field {
  display: grid;
  gap: 0.25rem;
  font-size: 0.9rem;
}

.event-page__field span {
  color: var(--color-muted);
}

.event-page__field input,
.event-page__field select {
  border-radius: 0.75rem;
  border: 1px solid rgba(22, 18, 15, 0.14);
  padding: 0.45rem 0.6rem;
  font: inherit;
}

.event-page__host-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
  align-items: center;
}

.event-page__host-message {
  margin: 0;
  font-size: 0.85rem;
  color: var(--color-book-vote);
}

@media (min-width: 900px) {
  .event-page__header {
    grid-template-columns: 1fr auto;
    align-items: start;
  }

  .event-page__layout {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    align-items: start;
  }
}
</style>

