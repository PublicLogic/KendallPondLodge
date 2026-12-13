# Rental agreement (direct bookings)

Guests with a direct-booking quote can read the Lodge's rental agreement at
`/book/quote/{token}/agreement` and sign it there. There is no outside signing
vendor. PuddleJumper keeps the signed record; see PJ's
`docs/stayos-rental-agreement.md` for what is recorded and why it holds up
under ESIGN and Massachusetts UETA.

## Not for Airbnb guests

Airbnb (rules read Dec 13, 2026) doesn't let hosts send guests links that
take them off Airbnb, and for stays booked on or after Nov 20, 2026 a host
can only require a contract in limited cases (law or association rules, an
optional amenity, 28+ nights, Luxe), uploaded to the listing's Host contract
section. Don't send this page to Airbnb guests.

## Turning it on

1. The owners edit `lib/rental-agreement.mjs`: replace every
   `[PLACEHOLDER: …]`, set `draft: false`, and bump `version`. The text is
   not legal advice; have it reviewed.
2. Merge. The merge is the owners' approval of that version.
3. Set `KPL_RENTAL_AGREEMENT_ENABLED=true`. Quote pages show a link to the
   agreement.
4. Optional: to require a signature before the deposit, set PJ's
   `STAYOS_AGREEMENT_REQUIRED_SCOPES` to the property's `workspace:property`.

While `draft` is `true` the page shows a draft notice and the server refuses
to sign.

## Changing the text later

Change `version` with any wording change. Guests who haven't signed get the
new text; signed agreements never change.
