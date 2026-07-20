import type {
  ArchiveItem,
  Book,
  BookSuggestion,
  Cycle,
  EventDetails,
  Milestone,
  Poll,
  Profile,
  TimelinePayload,
} from '~/shared/types';

const profiles: Profile[] = [
  {
    id: 'user-owner',
    displayName: 'Mara',
    email: 'mara@bookclub.test',
    role: 'owner',
    isActive: true,
  },
  {
    id: 'user-host',
    displayName: 'Istvan',
    email: 'istvan@bookclub.test',
    role: 'member',
    isActive: true,
  },
  {
    id: 'user-member',
    displayName: 'Iris',
    email: 'iris@bookclub.test',
    role: 'member',
    isActive: true,
  },
];

const books: Book[] = [
  {
    id: 'book-rivers',
    googleBooksId: 'KqZ8EAAAQBAJ',
    title: 'There Are Rivers in the Sky',
    authors: ['Elif Shafak'],
    description:
      'A richly layered novel about memory, migration, water, and the lives that keep flowing into one another.',
    thumbnailUrl:
      'https://books.google.com/books/content?id=KqZ8EAAAQBAJ&printsec=frontcover&img=1&zoom=1',
    categories: ['Fiction'],
    publishedDate: '2024-08-20',
  },
  {
    id: 'book-junk',
    googleBooksId: 'Q98OAQAAMAAJ',
    title: 'Junk',
    authors: ['Melvin Burgess'],
    description:
      'A classic novel following a group of teenagers pushed to the edges of belonging and survival.',
    thumbnailUrl:
      'https://books.google.com/books/content?id=Q98OAQAAMAAJ&printsec=frontcover&img=1&zoom=1',
    categories: ['Young Adult'],
    publishedDate: '1996-01-01',
  },
  {
    id: 'book-piranesi',
    googleBooksId: '-xBbEAAAQBAJ',
    title: 'Piranesi',
    authors: ['Susanna Clarke'],
    description:
      'A dreamlike novel set inside a mysterious house of statues, tides, and fragmented memory.',
    thumbnailUrl:
      'https://books.google.com/books/content?id=-xBbEAAAQBAJ&printsec=frontcover&img=1&zoom=1',
    categories: ['Fantasy'],
    publishedDate: '2020-09-15',
  },
];

const currentEventDetails: EventDetails = {
  cycleId: 'cycle-2026-mar-apr',
  hostUserId: 'user-host',
  theme: 'Water, memory, and migration',
  locationText: 'St. Istvan Park',
  locationUrl: 'https://maps.google.com/?q=St+Istvan+Park',
  meetingDate: '2026-04-09T18:00:00.000Z',
  finalizedAt: '2026-03-30T10:00:00.000Z',
};

const currentCycle: Cycle = {
  id: 'cycle-2026-mar-apr',
  label: 'March - April 2026',
  startDate: '2026-03-01T00:00:00.000Z',
  endDate: '2026-04-30T23:59:59.000Z',
  status: 'active',
  winningBookId: 'book-rivers',
  hostUserId: 'user-host',
  theme: currentEventDetails.theme,
  locationText: currentEventDetails.locationText,
  notes: 'Reading cycle focused on books that travel across borders and generations.',
  eventDetails: currentEventDetails,
  milestones: [
    {
      id: 'milestone-deadline',
      cycleId: 'cycle-2026-mar-apr',
      type: 'deadline',
      title: 'Reading deadline',
      description: 'Finish the winning book before the meetup.',
      milestoneDate: '2026-03-26T12:00:00.000Z',
      sortOrder: 1,
      displayState: 'scheduled',
      relatedBookId: 'book-rivers',
      card: {
        kicker: 'Deadline',
        title: 'There Are Rivers in the Sky',
        lines: ['Elif Shafak', 'Reading deadline on March 26'],
        ctaLabel: 'View deadline details',
        ctaHref: '/timeline/cycle-2026-mar-apr/deadline',
      },
    },
    {
      id: 'milestone-event',
      cycleId: 'cycle-2026-mar-apr',
      type: 'event',
      title: 'Club event',
      description: 'Meetup hosted by the randomly selected member.',
      milestoneDate: '2026-04-09T18:00:00.000Z',
      sortOrder: 2,
      displayState: 'scheduled',
      card: {
        kicker: 'Event',
        title: 'There Are Rivers in the Sky',
        lines: ['18:00', 'St. Istvan Park', 'Host: Istvan'],
        ctaLabel: 'View event details',
        ctaHref: '/timeline/cycle-2026-mar-apr/event',
      },
    },
    {
      id: 'milestone-book-vote',
      cycleId: 'cycle-2026-mar-apr',
      type: 'book_vote',
      title: 'Next book vote',
      description: 'Suggest one to three books and cast your vote.',
      milestoneDate: '2026-04-19T18:00:00.000Z',
      sortOrder: 3,
      displayState: 'scheduled',
      relatedPollId: 'poll-book-vote',
      card: {
        kicker: 'Book vote',
        title: 'Books for May - June',
        lines: ['3 votes casted', 'Suggestions open now'],
        ctaLabel: 'Open book vote',
        ctaHref: '/timeline/cycle-2026-mar-apr/book-vote',
      },
    },
  ],
};

const upcomingCycle: Cycle = {
  id: 'cycle-2026-may-jun',
  label: 'May - June 2026',
  startDate: '2026-05-01T00:00:00.000Z',
  endDate: '2026-06-30T23:59:59.000Z',
  status: 'upcoming',
  notes: 'Pending winner and event date.',
  milestones: [
    {
      id: 'milestone-deadline-upcoming',
      cycleId: 'cycle-2026-may-jun',
      type: 'deadline',
      title: 'Reading deadline',
      description: 'Book winner will set the deadline.',
      milestoneDate: '2026-05-24T12:00:00.000Z',
      sortOrder: 1,
      displayState: 'scheduled',
      card: {
        kicker: 'Deadline',
        title: 'Winner pending',
        lines: ['This milestone updates once voting closes.'],
      },
    },
    {
      id: 'milestone-book-vote-upcoming',
      cycleId: 'cycle-2026-may-jun',
      type: 'book_vote',
      title: 'Book vote',
      description: 'Vote on the next book for the club.',
      milestoneDate: '2026-05-24T10:00:00.000Z',
      sortOrder: 2,
      displayState: 'scheduled',
      relatedPollId: 'poll-book-vote-upcoming',
      card: {
        kicker: 'Book vote',
        title: 'Books for May - June',
        lines: ['3 suggestions', 'Voting closes May 24'],
        ctaLabel: 'Open book vote',
        ctaHref: '/timeline/cycle-2026-may-jun/book-vote',
      },
    },
    {
      id: 'milestone-event-upcoming',
      cycleId: 'cycle-2026-may-jun',
      type: 'event',
      title: 'Meetup pending',
      description: 'Date to be chosen by poll after deadline.',
      sortOrder: 3,
      displayState: 'unset',
      card: {
        kicker: 'Event',
        title: 'Date not set yet',
        lines: ['A host will be selected after the deadline.'],
      },
    },
  ],
};

const pastEventDetails: EventDetails = {
  cycleId: 'cycle-2026-jan-feb',
  hostUserId: 'user-owner',
  theme: 'Dream architectures',
  locationText: 'Madal Cafe',
  locationUrl: 'https://maps.google.com/?q=Madal+Cafe',
  meetingDate: '2026-02-26T18:00:00.000Z',
  finalizedAt: '2026-02-20T10:00:00.000Z',
};

const archivedCycles: Cycle[] = [
  {
    id: 'cycle-2026-jan-feb',
    label: 'January - February 2026',
    startDate: '2026-01-01T00:00:00.000Z',
    endDate: '2026-02-28T23:59:59.000Z',
    status: 'archived',
    winningBookId: 'book-piranesi',
    hostUserId: 'user-owner',
    theme: pastEventDetails.theme,
    locationText: pastEventDetails.locationText,
    eventDetails: pastEventDetails,
    milestones: [
      {
        id: 'milestone-deadline-jan-feb',
        cycleId: 'cycle-2026-jan-feb',
        type: 'deadline',
        title: 'Reading deadline',
        description: 'Finish the winning book before the meetup.',
        milestoneDate: '2026-02-12T12:00:00.000Z',
        sortOrder: 1,
        displayState: 'scheduled',
        relatedBookId: 'book-piranesi',
        card: {
          kicker: 'Deadline',
          title: 'Piranesi',
          lines: ['Susanna Clarke', 'Reading deadline on February 12'],
          ctaLabel: 'View deadline details',
          ctaHref: '/timeline/cycle-2026-jan-feb/deadline',
        },
      },
      {
        id: 'milestone-event-jan-feb',
        cycleId: 'cycle-2026-jan-feb',
        type: 'event',
        title: 'Club event',
        description: 'Meetup hosted by the randomly selected member.',
        milestoneDate: '2026-02-26T18:00:00.000Z',
        sortOrder: 2,
        displayState: 'scheduled',
        card: {
          kicker: 'Event',
          title: 'Piranesi',
          lines: ['18:00', 'Madal Cafe', 'Host: Mara'],
          ctaLabel: 'View event details',
          ctaHref: '/timeline/cycle-2026-jan-feb/event',
        },
      },
      {
        id: 'milestone-book-vote-jan-feb',
        cycleId: 'cycle-2026-jan-feb',
        type: 'book_vote',
        title: 'Next book vote',
        description: 'Suggest one to three books and cast your vote.',
        milestoneDate: '2026-01-19T18:00:00.000Z',
        sortOrder: 3,
        displayState: 'scheduled',
        relatedPollId: 'poll-book-vote-jan-feb',
        card: {
          kicker: 'Book vote',
          title: 'Books for March - April',
          lines: ['Vote closed', 'Winner: There Are Rivers in the Sky'],
          ctaLabel: 'Open book vote',
          ctaHref: '/timeline/cycle-2026-jan-feb/book-vote',
        },
      },
    ],
  },
];

const polls: Poll[] = [
  {
    id: 'poll-book-vote-jan-feb',
    cycleId: 'cycle-2026-jan-feb',
    type: 'book_vote',
    title: 'Choose the January - February book',
    status: 'finalized',
    opensAt: '2025-12-10T09:00:00.000Z',
    closesAt: '2026-01-18T18:00:00.000Z',
    resultOptionId: 'option-piranesi-jan-feb',
    options: [
      { id: 'option-piranesi-jan-feb', pollId: 'poll-book-vote-jan-feb', label: 'Piranesi', bookId: 'book-piranesi', voteCount: 2 },
      { id: 'option-rivers-jan-feb', pollId: 'poll-book-vote-jan-feb', label: 'There Are Rivers in the Sky', bookId: 'book-rivers', voteCount: 1 },
      { id: 'option-junk-jan-feb', pollId: 'poll-book-vote-jan-feb', label: 'Junk', bookId: 'book-junk', voteCount: 0 },
    ],
    votes: [
      { id: 'vote-jf-1', pollId: 'poll-book-vote-jan-feb', optionId: 'option-piranesi-jan-feb', userId: 'user-owner' },
      { id: 'vote-jf-2', pollId: 'poll-book-vote-jan-feb', optionId: 'option-piranesi-jan-feb', userId: 'user-host' },
      { id: 'vote-jf-3', pollId: 'poll-book-vote-jan-feb', optionId: 'option-rivers-jan-feb', userId: 'user-member' },
    ],
  },
  {
    id: 'poll-book-vote',
    cycleId: 'cycle-2026-mar-apr',
    type: 'book_vote',
    title: 'Choose the May - June book',
    status: 'open',
    opensAt: '2026-04-15T09:00:00.000Z',
    closesAt: '2026-04-24T18:00:00.000Z',
    options: [
      { id: 'option-junk', pollId: 'poll-book-vote', label: 'Junk', bookId: 'book-junk', voteCount: 3 },
      { id: 'option-piranesi', pollId: 'poll-book-vote', label: 'Piranesi', bookId: 'book-piranesi', voteCount: 2 },
      {
        id: 'option-rivers',
        pollId: 'poll-book-vote',
        label: 'There Are Rivers in the Sky',
        bookId: 'book-rivers',
        voteCount: 1,
      },
    ],
    votes: [
      { id: 'vote-1', pollId: 'poll-book-vote', optionId: 'option-junk', userId: 'user-owner' },
      { id: 'vote-2', pollId: 'poll-book-vote', optionId: 'option-junk', userId: 'user-host' },
      { id: 'vote-3', pollId: 'poll-book-vote', optionId: 'option-junk', userId: 'user-member' },
    ],
  },
  {
    id: 'poll-event-date',
    cycleId: 'cycle-2026-mar-apr',
    type: 'event_date_vote',
    title: 'Choose the April meetup date',
    status: 'finalized',
    opensAt: '2026-03-27T09:00:00.000Z',
    closesAt: '2026-03-31T18:00:00.000Z',
    resultOptionId: 'option-apr-09',
    options: [
      { id: 'option-apr-09', pollId: 'poll-event-date', label: '09 April 18:00', eventDate: '2026-04-09T18:00:00.000Z', voteCount: 4 },
      { id: 'option-apr-12', pollId: 'poll-event-date', label: '12 April 18:00', eventDate: '2026-04-12T18:00:00.000Z', voteCount: 1 },
    ],
    votes: [],
  },
];

const suggestions: BookSuggestion[] = [
  {
    id: 'suggestion-1',
    cycleId: 'cycle-2026-mar-apr',
    bookId: 'book-junk',
    suggestedByUserId: 'user-owner',
    note: 'Feels like a sharp contrast to our current pick.',
    createdAt: '2026-04-16T09:00:00.000Z',
  },
  {
    id: 'suggestion-2',
    cycleId: 'cycle-2026-mar-apr',
    bookId: 'book-piranesi',
    suggestedByUserId: 'user-member',
    note: 'A short but discussable book for early summer.',
    createdAt: '2026-04-17T09:00:00.000Z',
  },
];

const CYCLE_SLOTS = [
  { key: 'jan-feb', startMonth: 0, endMonth: 1, shortLabel: 'Jan-Feb' },
  { key: 'mar-apr', startMonth: 2, endMonth: 3, shortLabel: 'Mar-Apr' },
  { key: 'may-jun', startMonth: 4, endMonth: 5, shortLabel: 'May-Jun' },
  { key: 'jul-aug', startMonth: 6, endMonth: 7, shortLabel: 'Jul-Aug' },
  { key: 'sep-oct', startMonth: 8, endMonth: 9, shortLabel: 'Sep-Oct' },
  { key: 'nov-dec', startMonth: 10, endMonth: 11, shortLabel: 'Nov-Dec' },
] as const;

function parseCycleId(cycleId: string): { year: number; slotKey: string } | null {
  const match = /^cycle-(\d{4})-(jan-feb|mar-apr|may-jun|jul-aug|sep-oct|nov-dec)$/.exec(cycleId);
  if (!match) return null;
  return { year: parseInt(match[1], 10), slotKey: match[2] };
}

function buildSyntheticCycle(cycleId: string): Cycle | null {
  const parsed = parseCycleId(cycleId);
  if (!parsed) return null;
  const slot = CYCLE_SLOTS.find(s => s.key === parsed.slotKey);
  if (!slot) return null;
  const startDate = new Date(Date.UTC(parsed.year, slot.startMonth, 1)).toISOString();
  const lastDay = new Date(Date.UTC(parsed.year, slot.endMonth + 1, 0));
  const endDate = new Date(Date.UTC(parsed.year, slot.endMonth, lastDay.getUTCDate(), 23, 59, 59, 999)).toISOString();
  return {
    id: cycleId,
    label: `${slot.shortLabel} ${parsed.year}`,
    startDate,
    endDate,
    status: 'archived',
    milestones: [],
  };
}

export function getCyclesForYear(year: number): { id: string; shortLabel: string }[] {
  return CYCLE_SLOTS.map(slot => ({
    id: `cycle-${year}-${slot.key}`,
    shortLabel: slot.shortLabel,
  }));
}

export function getTimelinePayload(cycleId = currentCycle.id): TimelinePayload {
  let cycle: Cycle;
  if (cycleId === currentCycle.id) {
    cycle = currentCycle;
  } else if (cycleId === upcomingCycle.id) {
    cycle = upcomingCycle;
  } else {
    const archived = archivedCycles.find(item => item.id === cycleId);
    if (archived) {
      cycle = archived;
    } else {
      const synthetic = buildSyntheticCycle(cycleId);
      cycle = synthetic ?? currentCycle;
    }
  }

  return {
    cycle,
    books,
    polls: polls.filter(poll => poll.cycleId === cycle.id),
    profiles,
    todayIso: new Date().toISOString(),
    suggestions: getSuggestionsForCycle(cycle.id),
  };
}

export function getTimelinePayloadForYear(year: number): TimelinePayload {
  const yearStart = new Date(Date.UTC(year, 0, 1)).toISOString();
  const yearEnd = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999)).toISOString();
  const yearStartMs = new Date(yearStart).getTime();
  const yearEndMs = new Date(yearEnd).getTime();

  const allCycles = [currentCycle, upcomingCycle, ...archivedCycles];
  const milestones: Milestone[] = [];

  for (const cycle of allCycles) {
    const cycleStart = new Date(cycle.startDate).getTime();
    const cycleEnd = new Date(cycle.endDate).getTime();
    if (cycleEnd < yearStartMs || cycleStart > yearEndMs) continue;

    for (const m of cycle.milestones) {
      if (!m.milestoneDate) continue;
      const ms = new Date(m.milestoneDate).getTime();
      if (ms >= yearStartMs && ms <= yearEndMs) {
        milestones.push(m);
      }
    }
  }

  milestones.sort((a, b) => {
    const aMs = a.milestoneDate ? new Date(a.milestoneDate).getTime() : 0;
    const bMs = b.milestoneDate ? new Date(b.milestoneDate).getTime() : 0;
    return aMs - bMs;
  });

  const cycle: Cycle = {
    id: `year-${year}`,
    label: String(year),
    startDate: yearStart,
    endDate: yearEnd,
    status: 'active',
    milestones,
  };

  return {
    cycle,
    books,
    polls,
    profiles,
    todayIso: new Date().toISOString(),
  };
}

export function getArchiveItems(): ArchiveItem[] {
  return archivedCycles.map(cycle => ({
    cycleId: cycle.id,
    label: cycle.label,
    rangeLabel: 'Jan 1 - Feb 28',
    winningBook: books.find(book => book.id === cycle.winningBookId),
    eventSummary: [cycle.theme, cycle.locationText].filter(Boolean).join(' at '),
  }));
}

export function getBookById(bookId: string) {
  const book = books.find(item => item.id === bookId);
  const cycleHistory = [currentCycle, ...archivedCycles].filter(
    cycle => cycle.winningBookId === bookId || cycle.milestones.some(milestone => milestone.relatedBookId === bookId),
  );

  return {
    book,
    cycleHistory,
    suggestions: suggestions.filter(item => item.bookId === bookId),
    polls: polls.filter(poll => poll.options.some(option => option.bookId === bookId)),
  };
}

export function searchMockBooks(query: string) {
  const normalized = query.trim().toLowerCase();

  return books.filter(book => {
    const haystack = [book.title, ...book.authors, book.description].join(' ').toLowerCase();
    return haystack.includes(normalized);
  });
}

export function getProfiles() {
  return profiles;
}

export function getPollById(pollId: string) {
  return polls.find(poll => poll.id === pollId);
}

export function getSuggestionsForCycle(cycleId: string) {
  return suggestions.filter(item => item.cycleId === cycleId);
}

export function deleteSuggestionForCycle(cycleId: string, bookId: string, suggestedByUserId: string) {
  const index = suggestions.findIndex(
    s => s.cycleId === cycleId && s.bookId === bookId && s.suggestedByUserId === suggestedByUserId,
  );
  if (index !== -1) {
    suggestions.splice(index, 1);
  }
}

export function getCurrentCycle() {
  return currentCycle;
}

export type MilestoneWithCycle = Milestone & {
  cycleLabel: string;
  cycleId: string;
  coverImageUrl?: string | null;
};

export function getMilestonesByType(type: 'deadline' | 'event' | 'book_vote'): MilestoneWithCycle[] {
  const allCycles = [currentCycle, upcomingCycle, ...archivedCycles];
  const out: MilestoneWithCycle[] = [];
  for (const cycle of allCycles) {
    for (const m of cycle.milestones) {
      if (m.type === type) {
        const coverImageUrl =
          m.type === 'deadline' && m.relatedBookId
            ? books.find(b => b.id === m.relatedBookId)?.thumbnailUrl ?? null
            : undefined;
        out.push({ ...m, cycleLabel: cycle.label, cycleId: cycle.id, coverImageUrl });
      }
    }
  }
  out.sort((a, b) => {
    const aMs = a.milestoneDate ? new Date(a.milestoneDate).getTime() : 0;
    const bMs = b.milestoneDate ? new Date(b.milestoneDate).getTime() : 0;
    return aMs - bMs;
  });
  return out;
}
