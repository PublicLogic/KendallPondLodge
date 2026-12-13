/**
 * The Lodge's house rules for AIRBNB stays, for the listing's "Additional rules" section.
 *
 * Airbnb doesn't allow a required separate contract for most stays booked on or after
 * Nov 20, 2026 (help article 4169), so every rule an Airbnb guest must follow lives here, in the
 * listing, where the guest agrees to it when they book. With Instant Book off, the owner also
 * asks each guest to reply "I agree to the house rules" in the Airbnb thread before accepting,
 * and marks that reply on the owner Agreements page; PuddleJumper keeps the record with this
 * exact text and its hash. The only signed piece is the optional waterfront and hot tub
 * agreement (AIRBNB_RENTAL_AGREEMENT).
 *
 * The wording is the owner's (Dec 13 2026), adapted to Airbnb: damage is requested through
 * Airbnb and Airbnb decides refunds on its bookings. No address, contact details or links:
 * Airbnb shows this text before booking. Changing any word means changing `version`, so
 * earlier guests' records keep the text they agreed to. DRAFT until the owner pastes it.
 */
const RULES = `Stay
- No more than eight people stay overnight, and only registered guests stay overnight.
- Visitors need our OK in Airbnb messages first. They count toward the maximum of eight and leave by 10 PM.
- No parties or events.
- Quiet hours are 10 PM to 7 AM. No smoking anywhere on the property.
- The guest who booked is responsible for everyone in their group following these rules.

Pets
- Only pets we approve before arrival, up to two.
- Pets stay off beds and upholstered furniture, are never left alone in the hot tub area or on the dock, and all waste is picked up.

Hot tub, dock and pond
- To use the hot tub, the dock or the pond, the guest who booked signs our waterfront and hot tub agreement first. It's in the Host contract section of this listing, and we send the signing page in Airbnb messages. Signing is optional and the stay doesn't depend on it, but no one in the group uses the hot tub, the dock or the pond until it's signed.
- Swimming, the dock and the hot tub carry real risks, including serious injury or drowning. No lifeguard is on duty. Follow all posted safety instructions.
- An adult must actively watch children at all times near the water, on the dock and in the hot tub. Children under five may not use the hot tub.
- No diving from the dock, no going onto pond ice, no glass in or around the hot tub, and no using the water, dock or hot tub while impaired.
- Put the hot tub cover back on and secure it after each use.
- Stop using anything that seems unsafe and tell us right away. We may close the dock, pond access or hot tub for weather, maintenance, water conditions or safety.

Damage
- Guests are responsible for damage beyond normal wear, missing items and extra cleaning. We send an itemized list with photos within 14 days of checkout and request payment through Airbnb.

Breaking the rules
- If the group goes over the guest limit, holds a party, does anything illegal, or puts people or the property at risk, we may ask Airbnb to end the stay.`;

export const AIRBNB_HOUSE_RULES = Object.freeze({
  key: 'kpl-airbnb-house-rules',
  version: '2026-12-13-draft-1',
  draft: true,
  text: RULES,
});

/**
 * The owner's reply to a booking request in Airbnb, before accepting. It asks for the house
 * rules agreement in Airbnb's own thread and mentions the optional agreement; it carries no
 * link, because the signing link only exists once the reservation is confirmed.
 */
export const AIRBNB_REQUEST_REPLY = `Hi, thanks for your request for the Lodge. Before I accept, please read the house rules in our listing and reply here with "I agree to the house rules". If you'd like to use the hot tub, the dock or the pond, there's also a short optional agreement to sign. I'll send it here once your booking is confirmed.`;

/** The words the owner looks for in the guest's reply. Shown on the owner page as a reminder. */
export const AIRBNB_AGREE_PHRASE = 'I agree to the house rules';
