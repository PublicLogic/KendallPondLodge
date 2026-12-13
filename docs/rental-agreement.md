# Rental agreement (direct and Airbnb stays)

One agreement system, two booking channels, one governed record in
PuddleJumper. There is no outside signing vendor. See PJ's
`docs/stayos-rental-agreement.md` for what is recorded and why it holds up
under ESIGN and Massachusetts UETA.

## Direct bookings

Guests with a direct-booking quote read and sign at
`/book/quote/{token}/agreement`, before paying when PJ's
`STAYOS_AGREEMENT_REQUIRED_SCOPES` names the property. The signed copy
downloads as a PDF from `/book/quote/{token}/agreement/pdf`.

## Airbnb stays

Airbnb (rules read Dec 13, 2026): for stays booked on or after Nov 20, 2026 a
host may use a separate agreement only when it is required by law, by
community or association rules, covers an optional amenity, is for 28+
nights, or the listing is Luxe. The terms must be in the listing's Host
contract section before booking and must hold no personal details. An
insurer's requirement is not an exception.

How it works:

1. The Airbnb calendar import gives PJ each confirmed reservation. PJ makes
   one agreement record per reservation, with a link that expires at
   checkout, and plans a first request and two reminders.
2. PJ never sends anything. Airbnb has no host messaging API, so ready
   messages show on `/owner/agreements` for the owner to paste into the
   Airbnb thread and mark sent.
3. Every message is held until the whole gate passes: an Airbnb agreement
   is saved on `/owner/agreements` with one of Airbnb's exceptions, it is
   marked as added to the Host contract section, and PJ has
   `STAYOS_AIRBNB_AGREEMENT_DELIVERY=owner_outbox`,
   `STAYOS_AGREEMENT_LINK_SECRET` and `STAYOS_AGREEMENT_LINK_BASES` set.
   Before turning delivery on, confirm that Airbnb allows this link in a
   message for your exception.
4. The guest signs at `/agreement/{link}`. That page has no site header,
   footer, booking offer, payment or account. The signed PDF downloads from
   `/agreement/{link}/pdf`.
5. A cancelled reservation cancels its pending agreement and messages. A new
   version of the text replaces unsigned ones. Duplicates are impossible.

The Airbnb-only fallback on `/owner/agreements` gives the Host contract text
and a scheduled message with no link, for use inside Airbnb alone.

The Airbnb text is `AIRBNB_RENTAL_AGREEMENT` in `lib/rental-agreement.mjs`.
While it is a draft, the owner page refuses to record an exception with it.

## Turning it on

1. The owners edit `lib/rental-agreement.mjs`: replace every
   `[PLACEHOLDER: …]` in both agreements, set `draft: false`, and bump
   `version`. The text is not legal advice; have it reviewed.
   As of `2026-12-13-draft-3`, every clause of the direct agreement carries
   the owners' wording and no placeholder is left. The Airbnb agreement
   (`2026-12-13-draft-5`) covers the hot tub, the dock and swimming in the
   pond, under Airbnb's "optional amenity" exception: the stay never depends
   on it, and a group that hasn't signed doesn't use them. The owner page's
   Airbnb form starts with that choice. Both stay `draft: true` until insurance and legal
   review are done.
2. Merge. The merge is the owners' approval of that version.
3. Set `KPL_RENTAL_AGREEMENT_ENABLED=true`. Quote pages show a link to the
   agreement and the Airbnb signing page opens.
4. Optional: to require a signature before the deposit, set PJ's
   `STAYOS_AGREEMENT_REQUIRED_SCOPES` to the property's `workspace:property`.

While `draft` is `true` the pages show a draft notice and the server refuses
to sign.

## House rules for every Airbnb guest

Airbnb doesn't allow a required separate contract for most Airbnb stays
booked on or after Nov 20, 2026 (help article 4169), so every other rule lives
in the listing's Additional rules, which guests agree to when they book. The
text is `AIRBNB_HOUSE_RULES` in `lib/airbnb-house-rules.mjs`, also shown on
the owner Agreements page. With Instant Book off, the owner replies to each
request with `AIRBNB_REQUEST_REPLY`, accepts once the guest answers "I agree
to the house rules", and presses "The guest agreed in Airbnb" on the
Agreements page. PuddleJumper keeps that record, add-only and hash-chained,
with the exact rules text. Nothing here reads or sends Airbnb messages.

## Changing the text later

Change `version` with any wording change. Guests who haven't signed get the
new text; signed agreements never change.
