import { z } from 'zod';
import { getSessionFromCookie } from '../../../utils/auth';
import { getTimelinePayloadFromNeon, getPollByIdFromNeon, finalizePollInNeon } from '../../../utils/neon-data';
import { useNeon } from '../../../utils/neon';

const confirmSchema = z.object({
  optionId: z.string().min(1),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  locationText: z.string().optional(),
  theme: z.string().optional(),
});

export default defineEventHandler(async event => {
  const cycleId = getRouterParam(event, 'cycleId') || '';
  const body = await readBody(event);
  const parsed = confirmSchema.parse(body);

  const session = getSessionFromCookie(event);
  if (!session?.profileId) {
    throw createError({
      statusCode: 401,
      statusMessage: 'You must be logged in to confirm an event.',
    });
  }

  const sql = useNeon();
  if (!sql) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Database is not configured.',
    });
  }

  const payload = await getTimelinePayloadFromNeon(cycleId);
  if (!payload) {
    throw createError({
      statusCode: 404,
      statusMessage: 'Cycle not found.',
    });
  }

  const profileId = String(session.profileId);
  const profileRow = await sql`
    select id, role from public.profiles where id = ${profileId} limit 1
  `;
  if (!profileRow.length) {
    throw createError({
      statusCode: 403,
      statusMessage: 'Not allowed to confirm this event.',
    });
  }
  const role = String((profileRow[0] as any).role);
  const isAdmin = role === 'owner' || role === 'admin';
  const isHost = payload.cycle.hostUserId === profileId;
  if (!isAdmin && !isHost) {
    throw createError({
      statusCode: 403,
      statusMessage: 'Only the host or an admin can confirm the event.',
    });
  }

  const eventPoll = payload.polls.find(p => p.type === 'event_date_vote');
  if (!eventPoll) {
    throw createError({
      statusCode: 400,
      statusMessage: 'No event_date_vote poll for this cycle.',
    });
  }

  const poll = await getPollByIdFromNeon(eventPoll.id);
  if (!poll) {
    throw createError({
      statusCode: 404,
      statusMessage: 'Event date poll not found.',
    });
  }

  const option = poll.options.find(o => o.id === parsed.optionId);
  if (!option || !option.eventDate) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Selected option is not a valid event date.',
    });
  }

  const [hh, mm] = parsed.time.split(':').map(Number);
  const base = new Date(option.eventDate);
  const meeting = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(), hh, mm, 0, 0));

  await sql`
    insert into public.event_details (cycle_id, host_user_id, theme, location_text, meeting_date, finalized_at)
    values (${cycleId}, ${payload.cycle.hostUserId ?? profileId}, ${parsed.theme ?? null}, ${parsed.locationText ?? null}, ${meeting}, now())
    on conflict (cycle_id) do update
    set theme = excluded.theme,
        location_text = excluded.location_text,
        meeting_date = excluded.meeting_date,
        finalized_at = excluded.finalized_at
  `;

  await sql`
    update public.milestones
    set milestone_date = ${meeting}, display_state = 'scheduled'
    where cycle_id = ${cycleId} and type = 'event'
  `;

  const finalize = await finalizePollInNeon(poll.id, option.id);
  if (!finalize.ok) {
    throw createError({
      statusCode: 400,
      statusMessage: finalize.error ?? 'Could not finalize poll',
    });
  }

  const updatedPayload = await getTimelinePayloadFromNeon(cycleId);
  if (!updatedPayload) {
    throw createError({
      statusCode: 500,
      statusMessage: 'Could not reload updated cycle.',
    });
  }

  const updatedPoll = await getPollByIdFromNeon(poll.id);

  return {
    ok: true,
    cycle: updatedPayload.cycle,
    poll: updatedPoll ?? poll,
  };
});

