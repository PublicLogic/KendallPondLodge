export const INCLUDED_GUESTS = 2;
export const EXTRA_GUEST_NIGHTLY_CENTS = 12000;
export const DECEMBER_RATE = {
  startsOn: '2026-12-01',
  endsBefore: '2026-12-20',
  nightlyCents: 16900,
  includedGuests: 4,
} as const;

export function rateNights(checkIn: string, nights: number, lodge = true) {
  const date = new Date(checkIn + 'T00:00:00Z');
  let weekends = 0;
  let december = 0;
  for (let i = 0; i < nights; i++) {
    const weekday = date.getUTCDay();
    const iso = date.toISOString().slice(0, 10);
    if (weekday === 5 || weekday === 6) weekends++;
    else if (lodge && iso >= DECEMBER_RATE.startsOn && iso < DECEMBER_RATE.endsBefore) december++;
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return { weekends, december, weekdays: nights - weekends - december };
}

export function extraGuestNightly(guests: number, included: number = INCLUDED_GUESTS) {
  if (!Number.isInteger(guests) || guests < 1 || guests > 8) throw new Error('Invalid guest count');
  return Math.max(0, guests - included) * EXTRA_GUEST_NIGHTLY_CENTS;
}

export function extraGuestTotal(guests: number, nights: ReturnType<typeof rateNights>) {
  return (nights.weekdays + nights.weekends) * extraGuestNightly(guests)
    + nights.december * extraGuestNightly(guests, DECEMBER_RATE.includedGuests);
}

export function priceLodging(checkIn: string, nights: number, guests: number,
  rates: { base_nightly_cents: number; weekend_nightly_cents: number }, lodge = true) {
  const counts = rateNights(checkIn, nights, lodge);
  const standardExtra = lodge ? extraGuestNightly(guests) : 0;
  const weekday = rates.base_nightly_cents + standardExtra;
  const weekend = rates.weekend_nightly_cents + standardExtra;
  const december = DECEMBER_RATE.nightlyCents + (counts.december ? extraGuestNightly(guests, DECEMBER_RATE.includedGuests) : 0);
  const total = counts.weekdays * weekday + counts.weekends * weekend + counts.december * december;

  // A saved quote supports one nightly amount plus a nonnegative adjustment.
  // Keep the existing representation for ordinary stays. For mixed December
  // stays use the lowest occupied rate so that every cent is preserved.
  const nightly = counts.december ? Math.min(december,
    counts.weekdays ? weekday : Infinity, counts.weekends ? weekend : Infinity) : weekday;
  const adjustment = total - nightly * nights;
  const label = counts.december ? 'Nightly rate adjustment' : 'Weekend rate adjustment';
  return { total, nightly, adjustment, label: adjustment ? label : '' };
}
