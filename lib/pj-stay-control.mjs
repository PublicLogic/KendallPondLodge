import { bookingBase, UUID } from './pj-booking-client.mjs';

export const validStayToken = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{20,128}$/.test(value);
const reasons = [
  'already_paused',
  'state_changed',
  'speaker_reports_paused',
  'outside_stay',
  'no_current_grant',
  'no_current_readback',
  'binding_unavailable',
  'connection_held',
  'host_check_required',
  'awaiting_readback',
  'pause_unconfirmed',
];

/** Server-only property connection. Only these two fixed PJ operations can leave the Lodge. */
export async function stayControl(operation, token, requestId, env = process.env, fetcher = fetch) {
  if (!validStayToken(token)) return { kind: 'ended' };
  if (operation !== 'session' && (operation !== 'indoor-pause' || !UUID.test(requestId ?? '')))
    return { kind: 'unavailable' };
  try {
    const base = bookingBase(
      env.KPL_STORE_URL,
      env.NODE_ENV !== 'production' && env.KPL_ALLOW_LOCAL_PJ === 'true',
    );
    const key = env.KPL_STORE_KEY;
    if (typeof key !== 'string' || key.length < 32 || key.length > 4096 || /\s/.test(key))
      return { kind: 'unavailable' };
    const url = new URL('/api/stayos/stay/' + operation, base);
    const response = await fetcher(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + key,
        'X-PuddleJumper-Request': 'true',
      },
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify(
        operation === 'session' ? { stay_token: token } : { stay_token: token, request_id: requestId },
      ),
    });
    if (response.status === 404) return { kind: 'ended' };
    if (!response.ok) return { kind: 'unavailable' };
    const payload = await response.json();
    if (payload?.ok !== true || !payload.data) return { kind: 'unavailable' };
    const d = payload.data;
    if (operation === 'session')
      return typeof d.accessValidUntil === 'string' && Number.isFinite(Date.parse(d.accessValidUntil))
        ? { kind: 'session', available: d.indoorPauseAvailable === true, until: d.accessValidUntil }
        : { kind: 'unavailable' };
    return ['confirmed', 'unconfirmed', 'held', 'denied'].includes(d.status) && reasons.includes(d.reason)
      ? { kind: 'receipt', status: d.status, reason: d.reason }
      : { kind: 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
}
