import { STAY_RULES } from './stay-rules.mjs';

/**
 * The Lodge's rental agreement for DIRECT bookings.
 *
 * DRAFT FOR OWNER REVIEW. Every clause below is a placeholder written for Nate
 * and Allie to read, change or delete. It is not legal advice. Changing any
 * word here means changing `version`, so guests who have not signed yet see
 * the new text and nobody's signed copy changes.
 *
 * PuddleJumper fixes this text with a SHA-256 when a guest first opens it and
 * keeps the signed record. Nothing here goes to Airbnb guests: Airbnb's rules
 * keep contracts for Airbnb stays inside the listing's Host contract section.
 *
 * Keep the street address out. Guests get it privately before arrival.
 */
export const RENTAL_AGREEMENT = Object.freeze({
  key: 'kpl-rental-agreement',
  version: '2026-12-13-draft-1',
  title: 'Rental agreement for The Lodge at Kendall Pond',
  draft: true,
  body: [
    '1. Who this is between. This agreement is between Nate and Allie, the hosts [PLACEHOLDER: owners’ full legal names], and the guest named on the booking. The booking, its dates, guest count, price, deposit, balance terms and cancellation terms are the ones shown on the guest\'s quote page, and they are part of this agreement.',
    '2. Your stay. Check-in is after 3 PM and checkout is before 11 AM unless the hosts agree otherwise in writing. No more than eight people stay overnight. Day visitors beyond the booked group need the hosts\' OK first. [PLACEHOLDER: owner to confirm the visitor rule.]',
    '3. House rules. ' + STAY_RULES + ' The guest is responsible for everyone in the group following these rules.',
    '4. Pets. Up to two pets, if they are on the booking. Owners pick up after their pets, keep them off the furniture and beds, and keep them close near the pond. [PLACEHOLDER: owner to confirm the furniture rule and any pet damage charge.]',
    '5. The pond, dock and hot tub. The pond, dock and hot tub are used at the guest\'s own risk. There is no lifeguard. Children must be watched by an adult at all times near the water and in the hot tub. No glass in or around the hot tub. [PLACEHOLDER: owner to review this clause with their insurer or a lawyer.]',
    '6. Damage. The guest will tell the hosts about any damage or breakage during the stay and pays for damage beyond normal wear caused by the group or their pets. The hosts will send photos and receipts before charging for damage. [PLACEHOLDER: owner to decide whether a damage deposit or charge limit applies.]',
    '7. Cancellation and refunds. Cancellation and refunds follow the terms on the quote page. If the hosts have to cancel, the guest gets back everything paid.',
    '8. Entry by the hosts. The hosts will not enter during the stay without asking first, except in an emergency or to prevent damage.',
    '9. Ending a stay early. If the group breaks the guest limit, the quiet hours or the no-smoking rule after a warning, the hosts may ask the group to leave. [PLACEHOLDER: owner to decide what is refunded in that case.]',
    '10. Law. Massachusetts law applies to this agreement. [PLACEHOLDER: owner to confirm.]',
    '11. Signing. The guest signs this agreement electronically. An electronic signature has the same effect as one on paper.',
  ].join('\n\n'),
  consent_text: 'I agree to sign this agreement and receive records about my stay electronically. I can ask Nate and Allie for a paper copy at any time, at no cost, and I can withdraw this consent by contacting them before I sign. To sign and keep a copy I need a web browser that can show and print this page.',
});

/** Shape PuddleJumper's /agreements/open expects. */
export function agreementTemplate(agreement = RENTAL_AGREEMENT) {
  const { key, version, title, body, consent_text } = agreement;
  return { key, version, title, body, consent_text };
}

/** Off until the owner turns it on, after approving the text. */
export function rentalAgreementEnabled(env = process.env) {
  return env.KPL_RENTAL_AGREEMENT_ENABLED === 'true';
}
