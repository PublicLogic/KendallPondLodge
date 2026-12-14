/**
 * The Lodge's house rules for AIRBNB stays, for the listing's "Additional rules" section.
 *
 * Airbnb doesn't allow a required separate contract for most stays booked on or after
 * Nov 20, 2026 (help article 4169), so every rule an Airbnb guest must follow lives here, in the
 * listing, where the guest agrees to it when they book. Nothing changes in Airbnb's booking flow
 * (owner, Dec 13 2026: "dont get in the way of Airbnb and their workflow"). After booking, the
 * guest gets one optional form in Airbnb messages, AIRBNB_RENTAL_AGREEMENT, which repeats these
 * rules for guests and visitors and adds the hot tub, dock and pond terms. Signing it unlocks
 * the hot tub, the dock and the pond.
 *
 * The wording is the owner's (Dec 13 2026), adapted to Airbnb. Airbnb doesn't let hosts charge
 * fines (help article 4168), so "If rules are broken" names only what Airbnb itself allows: a
 * reservation change for extra guests, damage and cleaning requests within 14 days of checkout
 * (articles 279 and 3591), and asking Airbnb to end a stay. Airbnb decides refunds on its bookings. No address, contact details or links:
 * Airbnb shows this text before booking. Changing any word means changing `version`, so
 * earlier guests' records keep the text they agreed to. Keep the rules here and in clause 3 of
 * AIRBNB_RENTAL_AGREEMENT saying the same thing.
 */
const RULES = `Guests and visitors
- Up to 8 people stay overnight, and everyone staying overnight must be on the reservation.
- Visitors need our OK in Airbnb messages first. They count toward the 8 and leave by 10 PM.
- No parties or events.
- Quiet hours are 10 PM to 7 AM.
- No smoking or vaping anywhere on the property, inside or out.
- Up to 2 pets, approved by us before arrival. Pets stay off beds and furniture, and all waste is picked up.
- The guest who booked is responsible for everyone in the group, visitors included.

Hot tub, dock and pond
- After you book, we send a short form in Airbnb messages with these rules and our hot tub, dock and pond terms. Its terms are also in the Host contract section of this listing. Signing is optional and the stay doesn't depend on it, but no one in the group uses the hot tub, the dock or the pond until it's signed.
- Use them at your own risk. There's no lifeguard, and swimming, the dock and the hot tub can cause serious injury or drowning.
- An adult must watch children at all times near the water, on the dock and in the hot tub. Children under 5 don't use the hot tub.
- No diving off the dock, no going onto pond ice, no glass in or around the hot tub, and no using the water, dock or hot tub while impaired.
- Put the hot tub cover back on and secure it after each use.
- Tell us right away if anything seems unsafe. We may close the hot tub, dock or pond for weather, maintenance or safety.

If rules are broken
- Extra people: if more people stay than are booked, we send a change to the reservation in Airbnb for the real count, and the extra guest fee applies for every night they stayed.
- Damage, missing items or extra cleaning (including smoke, pet messes or a broken hot tub cover): we send photos and costs within 14 days of checkout and request payment through Airbnb.
- Parties, going over the guest limit after a warning, smoking inside, illegal activity, or anything that puts people or the property at risk: we may ask Airbnb to end the stay, and we report it to Airbnb.`;

export const AIRBNB_HOUSE_RULES = Object.freeze({
  key: 'kpl-airbnb-house-rules',
  version: '2026-12-14',
  draft: false,
  text: RULES,
});
