// Only a real reservation on each side can qualify a two-night opening.
// An unknown iCal event still blocks its own dates but cannot grant an exception.
import { airbnbStayStatus, fetchAirbnbIcs, parseIcsEvents } from './airbnb-ical.mjs';
import { nightsBetween } from './booking.mjs';
import { dayPlus } from './kpl-nightly-rates.ts';

export function verifiedGapFromCalendars(stay, ics, paid) {
  const nights = nightsBetween(stay.check_in, stay.check_out);
  if (nights.length !== 2 || !Array.isArray(paid) || airbnbStayStatus(ics,nights) !== 'free') return false;
  const reserved = parseIcsEvents(ics).filter(e => e.summary.trim().toLowerCase() === 'reserved');
  for (const row of paid) {
    if (row.status !== 'confirmed' || !row.paid_at || row.refund_reason) continue;
    if (nights.some(day => row.check_in <= day && day < row.check_out)) return false;
    reserved.push({start:row.check_in,end:row.check_out});
  }
  const occupied = day => reserved.some(r => r.start <= day && day < r.end);
  return occupied(dayPlus(stay.check_in,-1)) && occupied(stay.check_out);
}
export async function readVerifiedGap(client, stay, freshIcs) {
  const [ics,paid] = await Promise.all([
    freshIcs ?? fetchAirbnbIcs({fresh:true}),
    client.paidCalendar(dayPlus(stay.check_in,-1)),
  ]);
  return verifiedGapFromCalendars(stay,ics,paid);
}
