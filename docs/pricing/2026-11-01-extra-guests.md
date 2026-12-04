# Direct booking occupancy pricing

## Current direct rate

On December 3, 2026, Nate set the direct fee at $120 per person above the included party size for each occupied night. Apply it to new quotes. Existing quotes and paid stays keep their saved amounts. Airbnb pricing is separate.

## December 2026 weeknights

The December 2 review sets a $169 direct nightly rate for up to four guests on Sunday through Thursday nights from December 1 through 17, 2026. A fifth through eighth guest adds $120 per person for each of those nights. Friday and Saturday nights and the holiday period beginning December 20 use the regular rates and include two guests. The calculator prices each occupied night individually when a stay crosses a boundary. Previously issued offers keep the amounts the guest received.

The two occupied nights of December 16–18 cost $338 for four people. A fifth guest adds $240, bringing lodging to $578 before tax and any pet fee. The booking page adds the property's configured pet fee and tax, shows the full total and states how much the guest pays at checkout.

## November 1 decision (superseded for new quotes)

Owner decision, November 1, 2026: include two guests in the base rate; charge $128.70 per additional guest per night. This is 10% below the verified Airbnb extra-guest setting of $143 after two guests. Maximum occupancy remains eight. This does not guarantee a fixed discount against every Airbnb stay total or synchronize Airbnb Smart Pricing.

KPL's server reads the saved request and property settings from PJ, calculates the quote and submits it to the existing quote endpoint. The companion PuddleJumper change applies the same date and occupancy rules to the Lodge's auto-price endpoint. The booking service saves the agreed cent amounts for checkout and receipts.

Extra guest charges are lodging: included in nightly_cents for every night and subject to the configured lodging tax. Fri/Sat adjustments, pets, cleaning, tax and deposit settings continue to come from PJ. Guest display, email and Stripe use the saved PJ quote; no browser-supplied price is accepted. Owner rate comparison uses the same occupancy function.

Previously issued quotes retain their original amounts. Release unpaid underpriced test quotes through Owner Bookings; do not alter a paid booking or an accepted payment in place.

Verification: tests/extra-guest-pricing.test.mjs covers one, two, three, four and eight guests, mixed weekday/weekend nights, pets, disabled/unguarded policies, invalid counts, minimum stay/window, exact deposit rounding and the deposit sent to Stripe. Full core tests and Next build run before release. Existing copy-only tests for removed branding/headlines were removed; payment and availability guard checks remain.
