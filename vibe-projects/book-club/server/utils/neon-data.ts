/**
 * Neon data layer: read/write when DATABASE_URL is set.
 * All ids are UUID strings. Row mappers convert snake_case -> camelCase.
 */
import type {
  ArchiveItem,
  Book,
  BookSuggestion,
  Cycle,
  EventDetails,
  Milestone,
  Poll,
  PollOption,
  Profile,
  TimelinePayload,
  Vote,
} from '~/shared/types';
import { useNeon } from './neon';

type NeonSql = ReturnType<typeof useNeon>;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// --- Row mappers (DB snake_case -> app camelCase) ---
function mapProfile(row: Record<string, unknown>): Profile {
  return {
    id: String((row.slug as string) ?? row.id),
    displayName: String(row.display_name),
    email: String(row.email),
    avatarUrl: row.avatar_url != null ? String(row.avatar_url) : undefined,
    role: row.role as Profile['role'],
    isActive: row.is_active !== false,
  };
}

function mapBook(row: Record<string, unknown>): Book {
  const authors = Array.isArray(row.authors) ? (row.authors as string[]) : [];
  const categories = Array.isArray(row.categories) ? (row.categories as string[]) : undefined;
  return {
    id: String(row.id),
    googleBooksId: row.google_books_id != null ? String(row.google_books_id) : undefined,
    title: String(row.title),
    subtitle: row.subtitle != null ? String(row.subtitle) : undefined,
    authors,
    publisher: row.publisher != null ? String(row.publisher) : undefined,
    publishedDate: row.published_date != null ? String(row.published_date) : undefined,
    description: String(row.description ?? ''),
    pageCount: row.page_count != null ? Number(row.page_count) : undefined,
    categories,
    thumbnailUrl: row.thumbnail_url != null ? String(row.thumbnail_url) : undefined,
    previewLink: row.preview_link != null ? String(row.preview_link) : undefined,
    infoLink: row.info_link != null ? String(row.info_link) : undefined,
    isbn10: row.isbn_10 != null ? String(row.isbn_10) : undefined,
    isbn13: row.isbn_13 != null ? String(row.isbn_13) : undefined,
  };
}

function mapSuggestion(row: Record<string, unknown>): BookSuggestion {
  return {
    id: String(row.id),
    cycleId: String(row.cycle_id),
    bookId: String(row.book_id),
    suggestedByUserId: String(row.suggested_by_user_id),
    note: String(row.note ?? ''),
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  };
}

function mapVote(row: Record<string, unknown>): Vote {
  return {
    id: String(row.id),
    pollId: String(row.poll_id),
    optionId: String(row.option_id),
    userId: String(row.user_id),
  };
}

function mapPollOption(row: Record<string, unknown>, voteCount = 0): PollOption {
  const metadata = row.metadata as Record<string, unknown> | null | undefined;
  return {
    id: String(row.id),
    pollId: String(row.poll_id),
    label: String(row.label),
    bookId: row.book_id != null ? String(row.book_id) : undefined,
    eventDate: row.event_date != null ? (row.event_date instanceof Date ? row.event_date.toISOString() : String(row.event_date)) : undefined,
    metadata: metadata && typeof metadata === 'object' ? (metadata as PollOption['metadata']) : undefined,
    voteCount,
  };
}

// --- Reads ---

export async function getProfilesFromNeon(): Promise<Profile[] | null> {
  const sql = useNeon();
  if (!sql) return null;
  const rows = await sql`select id, slug, display_name, email, avatar_url, role, is_active from public.profiles where is_active = true order by display_name`;
  return (rows as Record<string, unknown>[]).map(mapProfile);
}

export async function getBookByIdFromNeon(bookId: string): Promise<{
  book: Book | null;
  cycleHistory: Cycle[];
  suggestions: BookSuggestion[];
  polls: Poll[];
} | null> {
  const sql = useNeon();
  if (!sql) return null;
  const bookRows = await sql`select * from public.books where id = ${bookId}`;
  if (!bookRows.length) return { book: null, cycleHistory: [], suggestions: [], polls: [] };
  const book = mapBook(bookRows[0] as Record<string, unknown>);

  const suggestionRows = await sql`select * from public.book_suggestions where book_id = ${bookId}`;
  const suggestions = (suggestionRows as Record<string, unknown>[]).map(mapSuggestion);

  const pollIdRows = await sql`
    select distinct p.id from public.polls p
    join public.poll_options po on po.poll_id = p.id
    where po.book_id = ${bookId}
  `;
  const polls: Poll[] = [];
  for (const r of pollIdRows as Record<string, unknown>[]) {
    const full = await getPollByIdFromNeon(String(r.id));
    if (full) polls.push(full);
  }

  const cycleRows = await sql`
    select c.id from public.cycles c
    where c.winning_book_id = ${bookId}
    order by c.start_date desc
  `;
  const cycleHistory: Cycle[] = [];
  for (const r of cycleRows as Record<string, unknown>[]) {
    const payload = await getTimelinePayloadFromNeon(String(r.id));
    if (payload) cycleHistory.push(payload.cycle);
  }

  return { book, cycleHistory, suggestions, polls };
}

export async function getPollByIdFromNeon(pollId: string): Promise<Poll | null> {
  const sql = useNeon();
  if (!sql) return null;
  const pollRows = await sql`select * from public.polls where id = ${pollId}`;
  if (!pollRows.length) return null;
  const p = pollRows[0] as Record<string, unknown>;

  const optionRows = await sql`select * from public.poll_options where poll_id = ${pollId} order by created_at`;
  const voteCountRows = await sql`
    select option_id, count(*) as cnt from public.votes where poll_id = ${pollId} group by option_id
  `;
  const countByOption: Record<string, number> = {};
  for (const r of voteCountRows as Record<string, unknown>[]) {
    countByOption[String(r.option_id)] = Number(r.cnt);
  }
  const options: PollOption[] = (optionRows as Record<string, unknown>[]).map(row =>
    mapPollOption(row, countByOption[String(row.id)] ?? 0),
  );
  const voteRows = await sql`
    select v.id, v.poll_id, v.option_id, v.user_id
    from public.votes v
    where v.poll_id = ${pollId}
  `;
  const votes: Vote[] = (voteRows as Record<string, unknown>[]).map(row => ({
    id: String(row.id),
    pollId: String(row.poll_id),
    optionId: String(row.option_id),
    userId: String(row.user_id),
  }));

  return {
    id: String(p.id),
    cycleId: String(p.cycle_id),
    type: p.type as Poll['type'],
    title: String(p.title),
    status: p.status as Poll['status'],
    opensAt: p.opens_at instanceof Date ? p.opens_at.toISOString() : String(p.opens_at),
    closesAt: p.closes_at instanceof Date ? p.closes_at.toISOString() : String(p.closes_at),
    resultOptionId: p.result_option_id != null ? String(p.result_option_id) : undefined,
    options,
    votes,
  };
}

export async function getSuggestionsForCycleFromNeon(cycleId: string): Promise<BookSuggestion[] | null> {
  const sql = useNeon();
  if (!sql) return null;
  const rows = await sql`
    select s.*, p.slug as profile_slug
    from public.book_suggestions s
    left join public.profiles p on p.id = s.suggested_by_user_id
    where s.cycle_id = ${cycleId}
    order by s.created_at
  `;
  return (rows as Record<string, unknown>[]).map(row => {
    const base = mapSuggestion(row);
    const slug = (row as any).profile_slug;
    return {
      ...base,
      suggestedByUserId: slug != null ? String(slug) : base.suggestedByUserId,
    };
  });
}

export async function deleteSuggestionInNeon(
  cycleId: string,
  suggestedByUserId: string,
  bookId: string,
): Promise<{ ok: boolean; error?: string }> {
  const sql = useNeon();
  if (!sql) return { ok: false, error: 'No database' };
  await sql`
    delete from public.book_suggestions
    where cycle_id = ${cycleId}
      and book_id = ${bookId}
      and suggested_by_user_id = ${suggestedByUserId}
  `;
  return { ok: true };
}

/** Get cycle id for "current" timeline: active cycle or first by start_date desc. */
async function getCurrentCycleIdFromNeon(sql: NeonSql): Promise<string | null> {
  const active = await sql`select id from public.cycles where status = 'active' limit 1`;
  if (active.length) return String((active[0] as Record<string, unknown>).id);
  const fallback = await sql`select id from public.cycles order by start_date desc limit 1`;
  return fallback.length ? String((fallback[0] as Record<string, unknown>).id) : null;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export async function getCyclesForYearFromNeon(year: number): Promise<{ id: string; shortLabel: string }[] | null> {
  const sql = useNeon();
  if (!sql) return null;
  const yearStart = new Date(Date.UTC(year, 0, 1));
  const yearEnd = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));
  const rows = await sql`
    select id, label, start_date, end_date from public.cycles
    where start_date <= ${yearEnd} and end_date >= ${yearStart}
    order by start_date
  `;
  return (rows as Record<string, unknown>[]).map(r => {
    const id = String(r.id);
    const start = r.start_date instanceof Date ? r.start_date : new Date(String(r.start_date));
    const end = r.end_date instanceof Date ? r.end_date : new Date(String(r.end_date));
    const startM = start.getUTCMonth();
    const endM = end.getUTCMonth();
    const shortLabel = startM === endM ? SHORT_MONTHS[startM]! : `${SHORT_MONTHS[startM]!}-${SHORT_MONTHS[endM]!}`;
    return { id, shortLabel };
  });
}

function buildMilestoneCard(
  type: Milestone['type'],
  milestoneDate: string | undefined,
  relatedBook: Book | null,
  relatedPoll: Poll | null,
  eventDetails: EventDetails | null,
  cycleId: string,
  milestoneId: string,
): Milestone['card'] {
  const baseHref = `/timeline/${cycleId}`;
  if (type === 'deadline') {
    const title = relatedBook?.title ?? 'Winner pending';
    const line2 = milestoneDate
      ? `Reading deadline on ${new Date(milestoneDate).toLocaleDateString('en-GB', { month: 'long', day: 'numeric', year: 'numeric' })}`
      : 'Date TBC';
    return {
      kicker: 'Deadline',
      title,
      lines: [relatedBook?.authors?.[0] ?? '', line2],
      ctaLabel: 'View deadline details',
      ctaHref: `${baseHref}/deadline`,
    };
  }
  if (type === 'event') {
    const title = relatedBook?.title ?? 'Date not set yet';
    const lines: string[] = [];
    if (eventDetails?.meetingDate) {
      const d = new Date(eventDetails.meetingDate);
      lines.push(d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }));
    }
    if (eventDetails?.locationText) lines.push(eventDetails.locationText);
    if (eventDetails?.hostUserId) lines.push(`Host: ${eventDetails.hostUserId}`);
    if (lines.length === 0) lines.push('A host will be selected after the deadline.');
    return {
      kicker: 'Event',
      title,
      lines,
      ctaLabel: 'View event details',
      ctaHref: `${baseHref}/event`,
    };
  }
  if (type === 'book_vote') {
    const title = relatedPoll?.title ?? 'Books for this cycle';
    const lines: string[] = [];
    if (relatedPoll) {
      if (relatedPoll.status === 'finalized' && relatedPoll.resultOptionId) {
        const opt = relatedPoll.options.find(o => o.id === relatedPoll.resultOptionId);
        const winnerLabel = opt?.label ?? 'Winner chosen';
        lines.push(`Winner: ${winnerLabel}`);
      } else {
        const total = relatedPoll.options.reduce((s, o) => s + (o.voteCount ?? 0), 0);
        lines.push(`${total} vote${total !== 1 ? 's' : ''} cast`);
        if (relatedPoll.closesAt) {
          const d = new Date(relatedPoll.closesAt);
          lines.push(`Voting closes ${d.toLocaleDateString('en-GB', { month: 'short', day: 'numeric' })}`);
        }
      }
    }
    return {
      kicker: 'Book vote',
      title,
      lines: lines.length ? lines : ['Suggestions open'],
      ctaLabel: 'Open book vote',
      ctaHref: `${baseHref}/book-vote`,
    };
  }
  return { kicker: '', title: '', lines: [] };
}

export async function getTimelinePayloadFromNeon(cycleId?: string): Promise<TimelinePayload | null> {
  const sql = useNeon();
  if (!sql) return null;
  if (cycleId != null && !UUID_REGEX.test(cycleId)) return null;
  const effectiveCycleId = cycleId ?? (await getCurrentCycleIdFromNeon(sql));
  if (!effectiveCycleId) return null;

  const cycleRows = await sql`select * from public.cycles where id = ${effectiveCycleId}`;
  if (!cycleRows.length) return null;
  const c = cycleRows[0] as Record<string, unknown>;

  const milestoneRows = await sql`
    select * from public.milestones where cycle_id = ${effectiveCycleId} order by sort_order
  `;
  const eventRows = await sql`select * from public.event_details where cycle_id = ${effectiveCycleId}`;
  const eventDetails: EventDetails | null = eventRows.length
    ? {
        cycleId: effectiveCycleId,
        hostUserId: (eventRows[0] as Record<string, unknown>).host_user_id != null ? String((eventRows[0] as Record<string, unknown>).host_user_id) : undefined,
        theme: (eventRows[0] as Record<string, unknown>).theme != null ? String((eventRows[0] as Record<string, unknown>).theme) : undefined,
        locationText: (eventRows[0] as Record<string, unknown>).location_text != null ? String((eventRows[0] as Record<string, unknown>).location_text) : undefined,
        locationUrl: (eventRows[0] as Record<string, unknown>).location_url != null ? String((eventRows[0] as Record<string, unknown>).location_url) : undefined,
        meetingDate: (eventRows[0] as Record<string, unknown>).meeting_date instanceof Date
          ? (eventRows[0] as Record<string, unknown>).meeting_date.toISOString()
          : (eventRows[0] as Record<string, unknown>).meeting_date != null
            ? String((eventRows[0] as Record<string, unknown>).meeting_date)
            : undefined,
        finalizedAt: (eventRows[0] as Record<string, unknown>).finalized_at != null
          ? ((eventRows[0] as Record<string, unknown>).finalized_at instanceof Date
              ? (eventRows[0] as Record<string, unknown>).finalized_at.toISOString()
              : String((eventRows[0] as Record<string, unknown>).finalized_at))
          : undefined,
      }
    : null;

  const booksMap = new Map<string, Book>();
  const pollIds = new Set<string>();
  const milestones: Milestone[] = [];
  for (const m of milestoneRows as Record<string, unknown>[]) {
    const relatedBookId = m.related_book_id != null ? String(m.related_book_id) : undefined;
    const relatedPollId = m.related_poll_id != null ? String(m.related_poll_id) : undefined;
    let relatedBook: Book | null = null;
    let relatedPoll: Poll | null = null;
    if (relatedBookId) {
      const bRows = await sql`select * from public.books where id = ${relatedBookId}`;
      if (bRows.length) {
        relatedBook = mapBook(bRows[0] as Record<string, unknown>);
        booksMap.set(relatedBook.id, relatedBook);
      }
    }
    if (m.type === 'event' && !relatedBook && c.winning_book_id) {
      const winId = String(c.winning_book_id);
      const bRows = await sql`select * from public.books where id = ${winId}`;
      if (bRows.length) {
        relatedBook = mapBook(bRows[0] as Record<string, unknown>);
        booksMap.set(relatedBook.id, relatedBook);
      }
    }
    if (relatedPollId) {
      pollIds.add(relatedPollId);
      relatedPoll = await getPollByIdFromNeon(relatedPollId);
      if (relatedPoll?.options) {
        for (const opt of relatedPoll.options) {
          if (opt.bookId && !booksMap.has(opt.bookId)) {
            const bRows = await sql`select * from public.books where id = ${opt.bookId}`;
            if (bRows.length) booksMap.set(String(opt.bookId), mapBook(bRows[0] as Record<string, unknown>));
          }
        }
      }
    }
    const milestoneDate = m.milestone_date != null
      ? (m.milestone_date instanceof Date ? m.milestone_date.toISOString() : String(m.milestone_date))
      : undefined;
    const card = buildMilestoneCard(
      m.type as Milestone['type'],
      milestoneDate,
      relatedBook,
      relatedPoll,
      eventDetails,
      effectiveCycleId,
      String(m.id),
    );
    milestones.push({
      id: String(m.id),
      cycleId: String(m.cycle_id),
      type: m.type as Milestone['type'],
      title: String(m.title),
      description: String(m.description ?? ''),
      milestoneDate,
      sortOrder: Number(m.sort_order),
      displayState: m.display_state as Milestone['displayState'],
      relatedPollId: relatedPollId ?? undefined,
      relatedBookId: relatedBookId ?? undefined,
      card,
    });
  }

  if (c.winning_book_id) {
    const bRows = await sql`select * from public.books where id = ${c.winning_book_id}`;
    if (bRows.length) booksMap.set(String(c.winning_book_id), mapBook(bRows[0] as Record<string, unknown>));
  }
  const polls: Poll[] = [];
  for (const pid of pollIds) {
    const poll = await getPollByIdFromNeon(pid);
    if (poll) polls.push(poll);
  }
  const cyclePolls = await sql`select id from public.polls where cycle_id = ${effectiveCycleId}`;
  for (const r of cyclePolls as Record<string, unknown>[]) {
    const id = String(r.id);
    if (!pollIds.has(id)) {
      const poll = await getPollByIdFromNeon(id);
      if (poll) polls.push(poll);
    }
  }
  for (const poll of polls) {
    for (const opt of poll.options) {
      if (opt.bookId && !booksMap.has(opt.bookId)) {
        const bRows = await sql`select * from public.books where id = ${opt.bookId}`;
        if (bRows.length) booksMap.set(opt.bookId, mapBook(bRows[0] as Record<string, unknown>));
      }
    }
  }

  const profileRows = await sql`select id, slug, display_name, email, avatar_url, role, is_active from public.profiles where is_active = true`;
  const profiles = (profileRows as Record<string, unknown>[]).map(mapProfile);
  const profileById = new Map<string, Profile>();
  const profileByUuid = new Map<string, Profile>();
  for (let i = 0; i < profiles.length; i += 1) {
    const p = profiles[i]!;
    const row = profileRows[i] as Record<string, unknown>;
    profileById.set(p.id, p);
    if (row?.id) profileByUuid.set(String(row.id), p);
  }

  const suggestions = await getSuggestionsForCycleFromNeon(effectiveCycleId);

  let cycle: Cycle = {
    id: String(c.id),
    label: String(c.label),
    startDate: c.start_date instanceof Date ? c.start_date.toISOString() : String(c.start_date),
    endDate: c.end_date instanceof Date ? c.end_date.toISOString() : String(c.end_date),
    status: c.status as Cycle['status'],
    winningBookId: c.winning_book_id != null ? String(c.winning_book_id) : undefined,
    hostUserId: c.host_user_id != null ? String(c.host_user_id) : undefined,
    theme: c.theme != null ? String(c.theme) : undefined,
    locationText: c.location_text != null ? String(c.location_text) : undefined,
    notes: c.notes != null ? String(c.notes) : undefined,
    milestones,
    eventDetails: eventDetails ?? undefined,
  };

  if (!cycle.hostUserId && profileRows.length) {
    const randomIndex = Math.floor(Math.random() * profileRows.length);
    const chosenRow = profileRows[randomIndex] as Record<string, unknown>;
    const chosenUuid = String(chosenRow.id);
    cycle = {
      ...cycle,
      hostUserId: chosenUuid,
      eventDetails: {
        ...(cycle.eventDetails ?? { cycleId: cycle.id }),
        hostUserId: chosenUuid,
      },
    };

    try {
      await sql`
        update public.cycles
        set host_user_id = ${chosenUuid}
        where id = ${cycle.id}
      `;
      await sql`
        insert into public.event_details (cycle_id, host_user_id)
        values (${cycle.id}, ${chosenUuid})
        on conflict (cycle_id) do update set host_user_id = excluded.host_user_id
      `;
    } catch {
      // best-effort; ignore failures
    }
  }

  // Ensure event milestone card shows host display name instead of raw id when available.
  for (const m of cycle.milestones) {
    if (m.type === 'event' && cycle.eventDetails?.hostUserId) {
      const host = profileByUuid.get(cycle.eventDetails.hostUserId) ?? profileById.get(cycle.eventDetails.hostUserId);
      if (host) {
        const lines = [...m.card.lines];
        const idx = lines.findIndex(l => l.startsWith('Host:'));
        const line = `Host: ${host.displayName}`;
        if (idx >= 0) lines[idx] = line;
        else lines.push(line);
        m.card = {
          ...m.card,
          lines,
        };
      }
    }
  }

  return {
    cycle,
    books: Array.from(booksMap.values()),
    polls,
    profiles,
    todayIso: new Date().toISOString(),
    suggestions: suggestions ?? undefined,
  };
}

/** Admin list: milestones by type with cycle label and correct ctaHref (database cycle id). */
export async function getMilestonesByTypeFromNeon(
  type: 'deadline' | 'event' | 'book_vote',
): Promise<(Milestone & { cycleLabel: string; cycleId: string; coverImageUrl?: string | null })[] | null> {
  const sql = useNeon();
  if (!sql) return null;
  const year = new Date().getUTCFullYear();
  const cyclesThisYear = await getCyclesForYearFromNeon(year);
  const cyclesNextYear = await getCyclesForYearFromNeon(year + 1);
  const cyclesPrevYear = await getCyclesForYearFromNeon(year - 1);
  const allIds = [
    ...(cyclesPrevYear ?? []).map(c => c.id),
    ...(cyclesThisYear ?? []).map(c => c.id),
    ...(cyclesNextYear ?? []).map(c => c.id),
  ];
  const seen = new Set<string>();
  const uniqueIds = allIds.filter(id => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  const out: (Milestone & { cycleLabel: string; cycleId: string; coverImageUrl?: string | null })[] = [];
  for (const cycleId of uniqueIds) {
    const payload = await getTimelinePayloadFromNeon(cycleId);
    if (!payload) continue;
    for (const m of payload.cycle.milestones) {
      if (m.type !== type) continue;
      const coverImageUrl =
        m.type === 'deadline' && m.relatedBookId
          ? payload.books.find(b => b.id === m.relatedBookId)?.thumbnailUrl ?? null
          : undefined;
      out.push({
        ...m,
        cycleLabel: payload.cycle.label,
        cycleId: payload.cycle.id,
        coverImageUrl,
      });
    }
  }
  out.sort((a, b) => {
    const aMs = a.milestoneDate ? new Date(a.milestoneDate).getTime() : 0;
    const bMs = b.milestoneDate ? new Date(b.milestoneDate).getTime() : 0;
    return aMs - bMs;
  });
  return out;
}

export async function getTimelinePayloadForYearFromNeon(year: number): Promise<TimelinePayload | null> {
  const sql = useNeon();
  if (!sql) return null;
  const yearStart = new Date(Date.UTC(year, 0, 1));
  const yearEnd = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));
  const cycleRows = await sql`
    select c.id from public.cycles c
    where c.start_date <= ${yearEnd} and c.end_date >= ${yearStart}
    order by c.start_date
  `;
  const allMilestones: Milestone[] = [];
  const booksMap = new Map<string, Book>();
  const pollIds = new Set<string>();
  const profilesMap = new Map<string, Profile>();
  for (const r of cycleRows as Record<string, unknown>[]) {
    const payload = await getTimelinePayloadFromNeon(String(r.id));
    if (!payload) continue;
    for (const m of payload.cycle.milestones) {
      if (m.milestoneDate) {
        const d = new Date(m.milestoneDate).getTime();
        if (d >= yearStart.getTime() && d <= yearEnd.getTime()) allMilestones.push(m);
      }
    }
    payload.books.forEach(b => booksMap.set(b.id, b));
    payload.polls.forEach(p => pollIds.add(p.id));
    payload.profiles.forEach(pr => profilesMap.set(pr.id, pr));
  }
  allMilestones.sort((a, b) => {
    const aMs = a.milestoneDate ? new Date(a.milestoneDate).getTime() : 0;
    const bMs = b.milestoneDate ? new Date(b.milestoneDate).getTime() : 0;
    return aMs - bMs;
  });
  const yearStartIso = yearStart.toISOString();
  const yearEndIso = yearEnd.toISOString();
  const cycle: Cycle = {
    id: `year-${year}`,
    label: String(year),
    startDate: yearStartIso,
    endDate: yearEndIso,
    status: 'active',
    milestones: allMilestones,
  };
  const polls: Poll[] = [];
  for (const pid of pollIds) {
    const poll = await getPollByIdFromNeon(pid);
    if (poll) polls.push(poll);
  }
  return {
    cycle,
    books: Array.from(booksMap.values()),
    polls,
    profiles: Array.from(profilesMap.values()),
    todayIso: new Date().toISOString(),
  };
}

export async function getArchiveItemsFromNeon(): Promise<ArchiveItem[] | null> {
  const sql = useNeon();
  if (!sql) return null;
  const rows = await sql`
    select c.id, c.label, c.start_date, c.end_date, c.winning_book_id, c.theme, c.location_text
    from public.cycles c
    where c.status = 'archived'
    order by c.start_date desc
  `;
  const items: ArchiveItem[] = [];
  for (const r of rows as Record<string, unknown>[]) {
    const cycleId = String(r.id);
    const label = String(r.label);
    const start = r.start_date instanceof Date ? r.start_date : new Date(String(r.start_date));
    const end = r.end_date instanceof Date ? r.end_date : new Date(String(r.end_date));
    const rangeLabel = `${start.toLocaleDateString('en-GB', { month: 'short', day: 'numeric' })} - ${end.toLocaleDateString('en-GB', { month: 'short', day: 'numeric', year: 'numeric' })}`;
    let winningBook: Book | undefined;
    if (r.winning_book_id) {
      const res = await getBookByIdFromNeon(String(r.winning_book_id));
      if (res?.book) winningBook = res.book;
    }
    const eventSummary = [r.theme, r.location_text].filter(Boolean).map(String).join(' at ');
    items.push({ cycleId, label, rangeLabel, winningBook, eventSummary: eventSummary || undefined });
  }
  return items;
}

// --- Writes ---

async function resolveProfileId(sql: NeonSql, userIdOrSlug: string): Promise<string | null> {
  if (UUID_REGEX.test(userIdOrSlug)) {
    const r = await sql`select id from public.profiles where id = ${userIdOrSlug} limit 1`;
    return r.length ? String((r[0] as Record<string, unknown>).id) : null;
  }
  const r = await sql`select id from public.profiles where slug = ${userIdOrSlug} limit 1`;
  return r.length ? String((r[0] as Record<string, unknown>).id) : null;
}

export async function insertSuggestionInNeon(params: {
  cycleId: string;
  suggestedByUserId: string;
  googleBooksId?: string;
  title: string;
  authors: string[];
  note: string;
  thumbnailUrl?: string;
  description?: string;
}): Promise<{ ok: boolean; bookId?: string; optionId?: string; suggestionId?: string; error?: string }> {
  const sql = useNeon();
  if (!sql) return { ok: false, error: 'No database' };

  const profileId = await resolveProfileId(sql, params.suggestedByUserId);
  if (!profileId) return { ok: false, error: 'User not found' };

  try {
    let bookId: string;
    const existing = await sql`
      select id from public.books where google_books_id = ${params.googleBooksId ?? null} limit 1
    `;
    if (existing.length && params.googleBooksId) {
      bookId = String((existing[0] as Record<string, unknown>).id);
    } else {
      const [inserted] = await sql`
        insert into public.books (google_books_id, title, authors, description, thumbnail_url)
        values (
          ${params.googleBooksId ?? null},
          ${params.title},
          ${JSON.stringify(params.authors)},
          ${params.description ?? ''},
          ${params.thumbnailUrl ?? null}
        )
        returning id
      `;
      if (!inserted) return { ok: false, error: 'Failed to insert book' };
      bookId = String((inserted as Record<string, unknown>).id);
    }

    const pollRows = await sql`
      select p.id from public.polls p
      where p.cycle_id = ${params.cycleId} and p.type = 'book_vote'
      order by p.opens_at desc limit 1
    `;
    if (!pollRows.length) return { ok: false, error: 'No book_vote poll for this cycle' };
    const pollId = String((pollRows[0] as Record<string, unknown>).id);

    const [opt] = await sql`
      insert into public.poll_options (poll_id, label, book_id)
      values (${pollId}, ${params.title}, ${bookId})
      returning id
    `;
    if (!opt) return { ok: false, error: 'Failed to insert option' };
    const optionId = String((opt as Record<string, unknown>).id);

    const [sug] = await sql`
      insert into public.book_suggestions (cycle_id, book_id, suggested_by_user_id, note)
      values (${params.cycleId}, ${bookId}, ${profileId}, ${params.note})
      returning id
    `;
    if (!sug) return { ok: false, error: 'Failed to insert suggestion' };
    return { ok: true, bookId, optionId, suggestionId: String((sug as Record<string, unknown>).id) };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Insert failed' };
  }
}

export async function upsertVoteInNeon(pollId: string, userId: string, optionId: string): Promise<{ ok: boolean; error?: string }> {
  const sql = useNeon();
  if (!sql) return { ok: false, error: 'No database' };
  const profileId = await resolveProfileId(sql, userId);
  if (!profileId) return { ok: false, error: 'User not found' };
  try {
    await sql`
      delete from public.votes
      where poll_id = ${pollId}
        and user_id = ${profileId}
    `;
    await sql`
      insert into public.votes (poll_id, user_id, option_id)
      values (${pollId}, ${profileId}, ${optionId})
    `;
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Vote failed' };
  }
}

export async function finalizePollInNeon(pollId: string, optionId: string): Promise<{ ok: boolean; error?: string }> {
  const sql = useNeon();
  if (!sql) return { ok: false, error: 'No database' };
  try {
    await sql`
      update public.polls
      set status = 'finalized', result_option_id = ${optionId}
      where id = ${pollId}
    `;
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Finalize failed' };
  }
}

export async function addEventDateVoteInNeon(
  pollId: string,
  userId: string,
  eventDateIso: string,
): Promise<{ ok: boolean; poll?: Poll; error?: string }> {
  const sql = useNeon();
  if (!sql) return { ok: false, error: 'No database' };
  const profileId = await resolveProfileId(sql, userId);
  if (!profileId) return { ok: false, error: 'User not found' };

  try {
    const date = new Date(eventDateIso);
    const dateKey = date.toISOString().slice(0, 10);

    const optionRows = await sql`
      select id, event_date from public.poll_options
      where poll_id = ${pollId}
        and date(event_date) = ${dateKey}::date
      limit 1
    `;

    let optionId: string;
    if (optionRows.length) {
      optionId = String((optionRows[0] as Record<string, unknown>).id);
    } else {
      const label = date.toLocaleString('en-GB', {
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
      const [opt] = await sql`
        insert into public.poll_options (poll_id, label, event_date)
        values (${pollId}, ${label}, ${date})
        returning id
      `;
      if (!opt) return { ok: false, error: 'Failed to insert option' };
      optionId = String((opt as Record<string, unknown>).id);
    }

    await sql`
      insert into public.votes (poll_id, user_id, option_id)
      values (${pollId}, ${profileId}, ${optionId})
      on conflict (poll_id, user_id, option_id) do nothing
    `;

    const poll = await getPollByIdFromNeon(pollId);
    if (!poll) return { ok: false, error: 'Poll not found after vote' };
    return { ok: true, poll };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Date vote failed' };
  }
}

export async function removeEventDateVoteInNeon(
  pollId: string,
  userId: string,
  optionId: string,
): Promise<{ ok: boolean; poll?: Poll; error?: string }> {
  const sql = useNeon();
  if (!sql) return { ok: false, error: 'No database' };
  const profileId = await resolveProfileId(sql, userId);
  if (!profileId) return { ok: false, error: 'User not found' };
  try {
    await sql`
      delete from public.votes
      where poll_id = ${pollId}
        and user_id = ${profileId}
        and option_id = ${optionId}
    `;

    const poll = await getPollByIdFromNeon(pollId);
    if (!poll) return { ok: false, error: 'Poll not found after delete' };
    return { ok: true, poll };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Delete date vote failed' };
  }
}
