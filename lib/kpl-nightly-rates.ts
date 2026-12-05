export const INCLUDED_GUESTS = 2;
export const EXTRA_GUEST_NIGHTLY_CENTS = 12000;
export const DECEMBER_RATE = {
  startsOn: '2026-12-01',
  endsBefore: '2026-12-20',
  nightlyCents: 16900,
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

export function extraGuestNightly(guests: number) {
  if (!Number.isInteger(guests) || guests < 1 || guests > 8) throw new Error('Invalid guest count');
  return Math.max(0, guests - INCLUDED_GUESTS) * EXTRA_GUEST_NIGHTLY_CENTS;
}

export function extraGuestTotal(guests: number, nights: ReturnType<typeof rateNights>) {
  return (nights.weekdays + nights.weekends + nights.december) * extraGuestNightly(guests);
}

// November 16 direct column, in cents. Departure is exclusive. September
// covers occupied nights of an August arrival (stays can last up to 30 nights).
export const LAST_CARD_ARRIVAL = '2027-08-31';
const card = [
  // More specific date ranges precede the enclosing season.
  ['2026-12-20', '2027-01-02', 37000, 37000, 3],
  ['2027-05-27', '2027-05-31', 37000, 37000, 3],
  ['2027-07-02', '2027-07-05', 39200, 39200, 3],
  ['2027-09-02', '2027-09-06', 37000, 37000, 3],
  ['2026-12-01', '2027-01-05', 24800, 29600, 3],
  ['2027-01-06', '2027-03-31', 18700, 23100, 2],
  ['2027-04-01', '2027-06-14', 21300, 26100, 2],
  ['2027-06-15', '2027-06-30', 26000, 30400, 3],
  ['2027-07-01', '2027-08-31', 27800, 33000, 3],
  ['2027-09-01', '2027-09-07', 26000, 30400, 3],
  ['2027-09-08', '2027-09-30', 23500, 27800, 2],
] as const;

export function occupiedRate(day: string) {
  const dow = new Date(day + 'T00:00:00Z').getUTCDay();
  const weekend = dow === 5 || dow === 6;
  if (!weekend && day >= DECEMBER_RATE.startsOn && day < DECEMBER_RATE.endsBefore)
    return { cents: DECEMBER_RATE.nightlyCents, minimum: 2 };
  const row = card.find(([start,end]) => start <= day && day <= end);
  return row ? { cents: weekend ? row[3] : row[2], minimum: row[4] } : null;
}

export function dayPlus(day: string, n: number) {
  return new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
}

export function cardMinimum(checkIn: string, nights: number) {
  let minimum = 1;
  for (let i = 0; i < nights; i++) minimum = Math.max(minimum, occupiedRate(dayPlus(checkIn,i))?.minimum ?? 1);
  return minimum;
}

export function priceLodging(checkIn: string, nights: number, guests: number,
  rates: { base_nightly_cents: number; weekend_nightly_cents: number }, lodge = true) {
  const extra = lodge ? extraGuestNightly(guests) : 0;
  let total = 0, lowest = Infinity, onCard = false;
  for (let i = 0; i < nights; i++) {
    const day = dayPlus(checkIn, i);
    const dow = new Date(day + 'T00:00:00Z').getUTCDay();
    const entry = lodge ? occupiedRate(day) : null;
    const cents = (entry?.cents ?? (dow === 5 || dow === 6 ? rates.weekend_nightly_cents : rates.base_nightly_cents)) + extra;
    total += cents;
    lowest = Math.min(lowest, cents);
    if (entry) onCard = true;
  }
  const nightly = onCard ? lowest : rates.base_nightly_cents + extra;
  const adjustment = total - nightly * nights;
  const label = onCard ? 'Nightly rate adjustment' : 'Weekend rate adjustment';
  return { total, nightly, adjustment, label: adjustment ? label : '' };
}

// Lowest direct nightly rate (two guests, before tax) for any night from today on.
export function lowestUpcomingNightlyCents(today: string) {
  const prices: number[] = [];
  if (today < DECEMBER_RATE.endsBefore) prices.push(DECEMBER_RATE.nightlyCents);
  for (const [, end, weekday, weekend] of card) if (end >= today) prices.push(weekday, weekend);
  return prices.length ? Math.min(...prices) : null;
}
