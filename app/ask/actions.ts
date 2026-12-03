'use server';

import { redirect } from 'next/navigation';
import { bookingClient } from '@/lib/booking-db';
import { UUID } from '@/lib/pj-booking-client.mjs';

export async function submitGuestQuestion(form: FormData) {
  const read = (key: string) => String(form.get(key) ?? '').trim();
  const guest_name = read('guest_name');
  const guest_email = read('guest_email').toLowerCase();
  const message = read('message');
  const client_request_id = read('client_request_id');
  if (read('website') || guest_name.length < 2 || guest_name.length > 100 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guest_email) || guest_email.length > 254 ||
      !message || message.length > 4000 || !UUID.test(client_request_id)) {
    return {received: false, message: 'Please check your name, email and question.'};
  }

  try {
    const saved = await bookingClient().createInquiry({guest_name, guest_email, message, client_request_id, source: 'other'});
    if (!UUID.test(saved?.inquiry?.id ?? '')) throw new Error('Missing inquiry receipt');
    return {received: true};
  } catch {
    return {received: false, message: 'We couldn’t confirm that your question was saved. Try again or email us below.'};
  }
}

export async function replyToHosts(form: FormData) {
  const token = String(form.get('token') ?? '');
  if (!UUID.test(token)) redirect('/ask');
  const message = String(form.get('message') ?? '').trim();
  const thread = '/ask/' + token;
  if (!message || message.length > 4000) redirect(thread + '?status=invalid');
  let status = 'saved';
  try {
    const saved = await bookingClient().replyToInquiry(token, message);
    if (!UUID.test(saved?.inquiry?.id ?? '')) status = 'check';
  } catch {
    status = 'check';
  }
  redirect(thread + '?status=' + status);
}
