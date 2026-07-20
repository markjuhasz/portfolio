export type UserRole = 'owner' | 'admin' | 'member';
export type CycleStatus = 'upcoming' | 'active' | 'completed' | 'archived';
export type MilestoneType = 'deadline' | 'event' | 'book_vote';
export type MilestoneState = 'scheduled' | 'unset' | 'completed';
export type PollType = 'book_vote' | 'event_date_vote' | 'host_selection';
export type PollStatus = 'draft' | 'open' | 'closed' | 'finalized';

export interface Profile {
  id: string;
  displayName: string;
  email: string;
  avatarUrl?: string;
  role: UserRole;
  isActive: boolean;
}

export interface Book {
  id: string;
  googleBooksId?: string;
  title: string;
  subtitle?: string;
  authors: string[];
  publisher?: string;
  publishedDate?: string;
  description: string;
  pageCount?: number;
  categories?: string[];
  thumbnailUrl?: string;
  previewLink?: string;
  infoLink?: string;
  isbn10?: string;
  isbn13?: string;
}

export interface BookSuggestion {
  id: string;
  cycleId: string;
  bookId: string;
  suggestedByUserId: string;
  note: string;
  createdAt: string;
}

export interface PollOption {
  id: string;
  pollId: string;
  label: string;
  bookId?: string;
  eventDate?: string;
  metadata?: Record<string, string | number | boolean | null>;
  voteCount?: number;
}

export interface Vote {
  id: string;
  pollId: string;
  optionId: string;
  userId: string;
}

export interface Poll {
  id: string;
  cycleId: string;
  type: PollType;
  title: string;
  status: PollStatus;
  opensAt: string;
  closesAt: string;
  resultOptionId?: string;
  options: PollOption[];
  votes: Vote[];
}

export interface EventDetails {
  cycleId: string;
  hostUserId?: string;
  theme?: string;
  locationText?: string;
  locationUrl?: string;
  meetingDate?: string;
  finalizedAt?: string;
}

export interface MilestoneCardData {
  kicker: string;
  title: string;
  lines: string[];
  ctaLabel?: string;
  ctaHref?: string;
}

export interface Milestone {
  id: string;
  cycleId: string;
  type: MilestoneType;
  title: string;
  description: string;
  milestoneDate?: string;
  sortOrder: number;
  displayState: MilestoneState;
  relatedPollId?: string;
  relatedBookId?: string;
  card: MilestoneCardData;
}

export interface Cycle {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  status: CycleStatus;
  winningBookId?: string;
  hostUserId?: string;
  theme?: string;
  locationText?: string;
  notes?: string;
  milestones: Milestone[];
  eventDetails?: EventDetails;
}

export interface TimelinePayload {
  cycle: Cycle;
  books: Book[];
  polls: Poll[];
  profiles: Profile[];
  todayIso: string;
  suggestions?: BookSuggestion[];
}

export interface ArchiveItem {
  cycleId: string;
  label: string;
  rangeLabel: string;
  winningBook?: Book;
  eventSummary?: string;
}

export interface SuggestBookInput {
  cycleId: string;
  googleBooksId?: string;
  title: string;
  authors: string[];
  note: string;
  thumbnailUrl?: string;
  description?: string;
}
