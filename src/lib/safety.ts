import { supabase } from './supabase';

/** The server refused because this account sent too much recently (see the send_limits migration). */
export function isRateLimited(error: { code?: string } | null | undefined): boolean {
  return error?.code === 'PT429';
}

export type ReportReason = 'spam' | 'harassment' | 'scam' | 'inappropriate' | 'other';
export const REPORT_REASONS: ReportReason[] = ['spam', 'harassment', 'scam', 'inappropriate', 'other'];

/** Whether I have blocked `other`. (Whether they blocked me is never shown.) */
export async function haveBlocked(me: string, other: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('user_blocks')
    .select('blocked_id')
    .eq('blocker_id', me)
    .eq('blocked_id', other)
    .maybeSingle();
  if (error) console.warn('load block failed', error.message);
  return Boolean(data);
}

/** While a block exists, neither person can message the other (enforced by RLS). */
export async function block(me: string, other: string) {
  return supabase.from('user_blocks').insert({ blocker_id: me, blocked_id: other });
}

export async function unblock(me: string, other: string) {
  return supabase.from('user_blocks').delete().eq('blocker_id', me).eq('blocked_id', other);
}

/** Reports go to Yachtly's admins; the reported person is not told who reported them. */
export async function report(me: string, other: string, reason: ReportReason, details: string) {
  return supabase.from('user_reports').insert({
    reporter_id: me,
    reported_id: other,
    reason,
    details: details.trim() || null,
  });
}
