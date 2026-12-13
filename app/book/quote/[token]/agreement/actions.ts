'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { BookingServiceError, signRentalAgreement } from '@/lib/booking-db';
import { UUID } from '@/lib/pj-booking-client.mjs';
import { RENTAL_AGREEMENT, rentalAgreementEnabled } from '@/lib/rental-agreement.mjs';

/** First address in the proxy chain, bounded; never logged here. */
function clientAddress(list: Headers): string {
  const forwarded = list.get('cf-connecting-ip') ?? list.get('x-forwarded-for')?.split(',')[0] ?? list.get('x-real-ip') ?? '';
  return forwarded.trim().slice(0, 64);
}

export async function signAgreement(form: FormData) {
  const token = String(form.get('token') ?? '');
  if (!UUID.test(token)) redirect('/book');
  const page = `/book/quote/${token}/agreement`;
  if (!rentalAgreementEnabled()) redirect(`/book/quote/${token}`);
  // The placeholder text can't be signed until the hosts approve it.
  if (RENTAL_AGREEMENT.draft) redirect(`${page}?error=agreement_draft`);
  let code = '';
  try {
    const list = await headers();
    await signRentalAgreement(token, {
      agreement_id: String(form.get('agreement_id') ?? ''),
      body_sha256: String(form.get('body_sha256') ?? ''),
      consent: form.get('consent') === 'yes',
      intent: form.get('intent') === 'yes',
      signer_name: String(form.get('signer_name') ?? '').slice(0, 120),
      client: { ip: clientAddress(list), user_agent: (list.get('user-agent') ?? '').slice(0, 300) },
    });
  } catch (error) {
    code = error instanceof BookingServiceError ? error.code : 'service_unavailable';
  }
  redirect(code ? `${page}?error=${encodeURIComponent(code)}` : `${page}?signed=1`);
}
