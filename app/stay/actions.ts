'use server';

import { createHash } from 'node:crypto';
import { cookies } from 'next/headers';
import { stayControl, validStayToken } from '@/lib/pj-stay-control.mjs';

const cookieName = 'kpl-pj-stay';
export async function openStay(token?: string) {
  const jar = await cookies();
  if (token !== undefined) jar.delete(cookieName);
  const current = token ?? jar.get(cookieName)?.value;
  if (!validStayToken(current)) return { state: 'ended', available: false };
  const result = await stayControl('session', current, undefined);
  if (result.kind === 'ended') jar.delete(cookieName);
  if (result.kind !== 'session' || !result.until) return { state: result.kind, available: false };
  if (token !== undefined)
    jar.set(cookieName, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      expires: new Date(result.until),
    });
  return {
    state: 'session',
    available: result.available === true,
    scope: createHash('sha256')
      .update('pause-storage:' + current)
      .digest('hex')
      .slice(0, 24),
  };
}
export async function pauseInside(requestId: string) {
  const token = (await cookies()).get(cookieName)?.value;
  const receipt = await stayControl('indoor-pause', token, requestId);
  if (receipt.kind === 'ended')
    return {
      state: 'ended',
      message: 'This control is unavailable for this stay. Please use the speaker or contact your host.',
    };
  if (receipt.kind !== 'receipt')
    return {
      state: 'unknown',
      message: 'PJ could not return a result. Check this request again or contact your host.',
    };
  if (receipt.status === 'confirmed')
    return {
      state: 'confirmed',
      message:
        receipt.reason === 'already_paused'
          ? 'The indoor speaker already reported paused.'
          : 'The indoor speaker reports paused.',
    };
  if (receipt.status === 'unconfirmed')
    return {
      state: 'unconfirmed',
      message: 'The pause is unconfirmed. Please use the speaker or contact your host.',
    };
  return {
    state: receipt.status ?? 'held',
    message: 'This pause is unavailable. Please use the speaker or contact your host.',
  };
}
