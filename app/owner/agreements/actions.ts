'use server';

import { redirect } from 'next/navigation';
import {
  BookingServiceError,
  markAgreementMessageSent,
  markHouseRulesAgreed,
  publishAirbnbAgreementPolicy,
  retireAirbnbAgreementPolicy,
} from '@/lib/booking-db';
import { UUID } from '@/lib/pj-booking-client.mjs';
import { requireKplOwner } from '@/lib/require-kpl-owner';
import { AIRBNB_HOUSE_RULES } from '@/lib/airbnb-house-rules.mjs';
import { AIRBNB_EXCEPTION_LABELS, AIRBNB_RENTAL_AGREEMENT, agreementTemplate } from '@/lib/rental-agreement.mjs';

const PAGE = '/owner/agreements';

function code(error: unknown) {
  return error instanceof BookingServiceError ? error.code : 'service_unavailable';
}

/** The owner pasted a ready message into the Airbnb thread. PJ records it; nothing is sent from here. */
export async function markMessageSent(form: FormData) {
  await requireKplOwner(PAGE);
  const id = String(form.get('delivery_id') ?? '');
  if (!UUID.test(id)) redirect(`${PAGE}?error=invalid_request`);
  let problem = '';
  try { await markAgreementMessageSent(id); } catch (error) { problem = code(error); }
  redirect(problem ? `${PAGE}?error=${encodeURIComponent(problem)}` : `${PAGE}?status=marked_sent`);
}

/**
 * The guest replied "I agree to the house rules" in the Airbnb thread. PJ records it against the
 * reservation with the exact rules text; nothing is sent from here.
 */
export async function markRulesAgreed(form: FormData) {
  await requireKplOwner(PAGE);
  const id = String(form.get('reservation_id') ?? '');
  if (!UUID.test(id)) redirect(`${PAGE}?error=invalid_request`);
  const on = String(form.get('acknowledged_on') ?? '');
  let problem = '';
  try {
    await markHouseRulesAgreed(id, {
      rules: { key: AIRBNB_HOUSE_RULES.key, version: AIRBNB_HOUSE_RULES.version, text: AIRBNB_HOUSE_RULES.text },
      acknowledged_on: /^\d{4}-\d{2}-\d{2}$/.test(on) ? on : null,
    });
  } catch (error) { problem = code(error); }
  redirect(problem ? `${PAGE}?error=${encodeURIComponent(problem)}` : `${PAGE}?status=rules_agreed`);
}

/**
 * Records the Airbnb agreement and which Airbnb exception allows it. PJ refuses anything that
 * isn't one of Airbnb's exceptions, and holds every message until the whole gate passes.
 */
export async function saveAirbnbPolicy(form: FormData) {
  await requireKplOwner(PAGE);
  const raw = String(form.get('airbnb_exception') ?? '');
  const exception = raw === '' ? null : raw;
  if (exception !== null && !Object.hasOwn(AIRBNB_EXCEPTION_LABELS, exception)) redirect(`${PAGE}?error=exception_not_allowed`);
  // Draft text can be recorded, but never with an exception: that would let PJ ready links to a page that can't sign.
  if (exception !== null && AIRBNB_RENTAL_AGREEMENT.draft) redirect(`${PAGE}?error=agreement_draft`);
  const nights = Number(form.get('min_nights') ?? '');
  let problem = '';
  try {
    await publishAirbnbAgreementPolicy({
      template: agreementTemplate(AIRBNB_RENTAL_AGREEMENT),
      airbnb_exception: exception,
      exception_basis: String(form.get('exception_basis') ?? '').trim().slice(0, 500) || null,
      amenity: String(form.get('amenity') ?? '').trim().slice(0, 80) || null,
      min_nights: Number.isInteger(nights) && nights >= 28 ? nights : null,
      listing_disclosed: form.get('listing_disclosed') === 'yes',
    });
  } catch (error) { problem = code(error); }
  redirect(problem ? `${PAGE}?error=${encodeURIComponent(problem)}` : `${PAGE}?status=policy_saved`);
}

/** Stops Airbnb agreements. PJ cancels every unsigned one and its messages. */
export async function retireAirbnbPolicy() {
  await requireKplOwner(PAGE);
  let problem = '';
  try { await retireAirbnbAgreementPolicy(); } catch (error) { problem = code(error); }
  redirect(problem ? `${PAGE}?error=${encodeURIComponent(problem)}` : `${PAGE}?status=policy_retired`);
}
