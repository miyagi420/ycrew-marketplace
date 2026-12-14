/**
 * Inbox data, built from what RLS already lets each side read: a user only
 * sees their own messages; employers can read their applicants' crew profiles
 * (for names); crew learn which job an employer belongs to through
 * `job_owner` on their own applications. No new grants needed.
 */
import { selectInBatches } from './batch';
import { employerNames } from './jobs';
import { supabase } from './supabase';

export type Counterpart = {
  /** Crew name (for employers) or the employer's company name (for crew). */
  name: string | null;
  /** Job title(s) the conversation is about, if known. */
  about: string | null;
};

export type Conversation = Counterpart & {
  otherId: string;
  lastBody: string;
  lastAt: string;
  lastFromMe: boolean;
  unread: number;
};

type Row = {
  sender_id: string;
  receiver_id: string;
  body: string;
  sent_at: string;
  read_at: string | null;
};

export async function loadConversations(me: string, employer: boolean): Promise<Conversation[]> {
  const { data } = await supabase
    .from('messages')
    .select('sender_id, receiver_id, body, sent_at, read_at')
    .order('sent_at', { ascending: false })
    .limit(500);

  const byOther = new Map<string, Conversation>();
  for (const m of (data ?? []) as Row[]) {
    const otherId = m.sender_id === me ? m.receiver_id : m.sender_id;
    let c = byOther.get(otherId);
    if (!c) {
      // Rows are newest first, so the first one seen is the latest message.
      c = {
        otherId,
        name: null,
        about: null,
        lastBody: m.body,
        lastAt: m.sent_at,
        lastFromMe: m.sender_id === me,
        unread: 0,
      };
      byOther.set(otherId, c);
    }
    if (m.receiver_id === me && !m.read_at) c.unread += 1;
  }

  const people = await loadCounterparts(me, [...byOther.keys()], employer);
  return [...byOther.values()].map((c) => ({ ...c, ...people.get(c.otherId) }));
}

export async function loadCounterparts(
  me: string,
  otherIds: string[],
  employer: boolean,
): Promise<Map<string, Counterpart>> {
  const out = new Map<string, Counterpart>();
  if (!otherIds.length) return out;

  if (employer) {
    const people = await selectInBatches(otherIds, (ids) =>
      supabase.from('crew_profiles').select('user_id, name').in('user_id', ids),
    );
    people.forEach((p) => out.set(p.user_id, { name: p.name || null, about: null }));
    return out;
  }

  // Crew: map each employer back to the job(s) this crew member applied to.
  const { data: apps } = await supabase
    .from('applications')
    .select('job_id, job:jobs(title)')
    .eq('crew_user_id', me);
  const rows = (apps ?? []) as unknown as { job_id: string; job: { title: string } | null }[];
  const [owners, names] = await Promise.all([
    Promise.all(
      rows.map(async (a) => {
        const { data: owner } = await supabase.rpc('job_owner', { p_job: a.job_id });
        return { owner: owner as string | null, jobId: a.job_id, title: a.job?.title ?? null };
      }),
    ),
    employerNames(rows.map((a) => a.job_id)),
  ]);
  for (const { owner, jobId, title } of owners) {
    if (!owner || !title || !otherIds.includes(owner)) continue;
    const prev = out.get(owner);
    out.set(owner, {
      name: prev?.name ?? names.get(jobId) ?? null,
      about: prev?.about ? `${prev.about}, ${title}` : title,
    });
  }
  return out;
}

/** Messages sent to me that I haven't opened yet. */
export async function countUnread(me: string): Promise<number> {
  const { count } = await supabase
    .from('messages')
    .select('id', { count: 'exact', head: true })
    .eq('receiver_id', me)
    .is('read_at', null);
  return count ?? 0;
}

/** Mark everything the other person sent me in this thread as read. */
export async function markThreadRead(me: string, threadId: string): Promise<void> {
  await supabase
    .from('messages')
    .update({ read_at: new Date().toISOString() })
    .eq('thread_id', threadId)
    .eq('receiver_id', me)
    .is('read_at', null);
}
