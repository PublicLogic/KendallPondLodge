import { STAY_RULES } from './stay-rules.mjs';

/**
 * The Lodge's rental agreement for DIRECT bookings.
 *
 * DRAFT FOR OWNER REVIEW. Clauses 1, 2, 4, 5, 6, 9 and 10 carry the owner's wording
 * (Dec 13 2026). It stays a draft, unsignable, until insurance and legal review are
 * done and the owner sets `draft: false`. It is not legal advice. Changing any
 * word here means changing `version`, so guests who have not signed yet see
 * the new text and nobody's signed copy changes.
 *
 * PuddleJumper fixes this text with a SHA-256 when a guest first opens it and
 * keeps the signed record. Nothing here goes to Airbnb guests: Airbnb's rules
 * keep contracts for Airbnb stays inside the listing's Host contract section.
 *
 * Keep the street address out. Guests get it privately before arrival.
 */
const CLAUSES = Object.freeze([
    '1. Who this is between. The host is PublicLogic LLC, a Massachusetts limited liability company doing business as Kendall Pond Lodge. Nathan R. Boudreau signs for the LLC as an authorized member. The guest is the person who booked, who agrees for everyone in their group. The booking, its dates, guest count, price, deposit, balance terms and cancellation terms are the ones shown on the guest\'s quote page, and they are part of this agreement.',
    '2. Your stay. Check-in is after 3 PM and checkout is before 11 AM unless the hosts agree otherwise in writing. No more than eight people stay overnight. Only registered guests may stay overnight. Visitors need the host\'s OK in writing first, count toward the listing\'s maximum occupancy, and leave by 10 PM. No parties or events.',
    '3. House rules. ' + STAY_RULES + ' The guest is responsible for everyone in the group following these rules.',
    '4. Pets. Only pets the host approved before arrival. Pets stay off beds and upholstered furniture, are never left alone in the hot tub area or on the dock, and all waste is picked up. The guest pays for extra cleaning or damage a pet causes.',
    // Clause 5 is three paragraphs; the pages and the PDF show each on its own.
    '5. Pond, Dock and Hot Tub Safety. Guests acknowledge that swimming, waterfront activities, dock access and hot tub use involve inherent risks, including serious injury or drowning. No lifeguard is provided. Guests voluntarily assume the inherent risks associated with these activities and are responsible for following all posted safety instructions.'
      + '\n\nAn adult must actively supervise children at all times near the water, on the dock and in the hot tub. Children under five may not use the hot tub. Diving from the dock, accessing pond ice, using glass containers in or around the hot tub, and using waterfront amenities while impaired are prohibited. Guests must secure the hot tub cover after each use.'
      + '\n\nGuests must discontinue use of any amenity that appears unsafe and promptly notify the hosts. The hosts may temporarily restrict access due to weather, maintenance, water conditions or safety concerns. Nothing in this agreement limits liability that cannot lawfully be excluded.',
    '6. Damage. No security deposit is held. The guest pays for damage beyond normal wear, missing items, and extra cleaning. The host sends an itemized list with photos within 14 days of checkout before charging.',
    '7. Cancellation and refunds. Cancellation and refunds follow the terms on the quote page. If the hosts have to cancel, the guest gets back everything paid.',
    '8. Entry by the hosts. The hosts will not enter during the stay without asking first, except in an emergency or to prevent damage.',
    '9. Ending a stay early. If the group breaks the guest limit, the quiet hours or the no-smoking rule after a warning, the hosts may ask the group to leave. If the host has to end a stay early for a serious breach (more people than allowed, a party, illegal activity, or anything that puts people or the property at risk), the remaining nights are not refunded.',
    '10. Law. Massachusetts law applies, and any dispute goes to the courts in Worcester County, Massachusetts.',
    '11. Signing. The guest signs this agreement electronically. An electronic signature has the same effect as one on paper.',
]);

const CONSENT = 'I agree to sign this agreement and receive records about my stay electronically. I can ask Nate and Allie for a paper copy at any time, at no cost, and I can withdraw this consent by contacting them before I sign. To sign and keep a copy I need a web browser that can show and print this page.';

export const RENTAL_AGREEMENT = Object.freeze({
  key: 'kpl-rental-agreement',
  version: '2026-12-13-draft-3',
  title: 'Rental agreement for The Lodge at Kendall Pond',
  draft: true,
  body: CLAUSES.join('\n\n'),
  consent_text: CONSENT,
});

/**
 * The same agreement for AIRBNB stays. Airbnb holds the money and the cancellation policy, so
 * clauses 1 and 7 point to the Airbnb reservation instead of the quote page. Airbnb allows a
 * separate agreement only under one of its exceptions, and the terms have to be in the
 * listing's Host contract section before booking, so this text is also what goes there: keep
 * contact details and the address out of it. PuddleJumper holds every message until the owner
 * records which exception applies.
 */
export const AIRBNB_RENTAL_AGREEMENT = Object.freeze({
  key: 'kpl-airbnb-agreement',
  version: '2026-12-13-draft-3',
  title: 'Rental agreement for The Lodge at Kendall Pond (Airbnb stays)',
  draft: true,
  body: [
    '1. Who this is between. The host is PublicLogic LLC, a Massachusetts limited liability company doing business as Kendall Pond Lodge. Nathan R. Boudreau signs for the LLC as an authorized member. The guest is the person who booked the Lodge on Airbnb, who agrees for everyone in their group. The dates, guest count and price are the ones on the Airbnb reservation. Airbnb collects every payment; nothing is paid here.',
    ...CLAUSES.slice(1, 6),
    '7. Cancellation and refunds. Cancellation and refunds follow the cancellation policy on the Airbnb reservation and Airbnb’s own rules.',
    ...CLAUSES.slice(7),
  ].join('\n\n'),
  consent_text: 'I agree to sign this agreement and receive records about my stay electronically. I can ask Nate and Allie for a paper copy at any time, at no cost, by messaging them on Airbnb, and I can withdraw this consent the same way before I sign. To sign and keep a copy I need a web browser that can show and print this page.',
});

/**
 * Shape PuddleJumper's /agreements/open expects.
 * @param {{ key: string, version: string, title: string, body: string, consent_text: string }} [agreement]
 */
export function agreementTemplate(agreement = RENTAL_AGREEMENT) {
  const { key, version, title, body, consent_text } = agreement;
  return { key, version, title, body, consent_text };
}

/** Off until the owner turns it on, after approving the text. */
export function rentalAgreementEnabled(env = process.env) {
  return env.KPL_RENTAL_AGREEMENT_ENABLED === 'true';
}

/** Airbnb's exceptions, in Airbnb's words, for the owner page. PJ refuses anything else. */
export const AIRBNB_EXCEPTION_LABELS = Object.freeze({
  required_by_law: 'Required by local law',
  association_rules: 'Required by community or homeowners’ association rules',
  optional_amenity: 'Covers an optional amenity only',
  long_stay: 'Stays of 28 nights or more',
  luxe: 'Airbnb Luxe listing',
});

/** Why PJ is holding an Airbnb message, in plain words for the owner. */
export const AGREEMENT_HOLD_LABELS = Object.freeze({
  not_checked: 'Not checked yet.',
  no_airbnb_agreement: 'No Airbnb agreement has been published.',
  no_airbnb_exception: 'No Airbnb exception is recorded, so Airbnb doesn’t allow a separate agreement.',
  listing_terms_not_disclosed: 'The terms aren’t marked as added to the listing’s Host contract section.',
  delivery_off: 'Airbnb delivery is switched off in PuddleJumper.',
  link_secret_missing: 'Agreement links aren’t set up in PuddleJumper.',
  link_base_missing: 'The signing page address isn’t set up in PuddleJumper.',
  request_not_sent: 'Waits until the first request is marked sent.',
  not_due: 'Not due yet.',
});

export function agreementHoldLabel(code) {
  return (code && Object.hasOwn(AGREEMENT_HOLD_LABELS, code)) ? AGREEMENT_HOLD_LABELS[code] : 'Held.';
}
