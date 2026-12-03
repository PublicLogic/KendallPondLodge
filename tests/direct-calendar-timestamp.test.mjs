import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDirectBookingCalendar } from '../lib/direct-calendar.mjs';

const now = new Date('2026-12-16T02:00:00Z'); // Still December 15 in Gardner.
const stay = { id: 'booking-1', status: 'confirmed', check_in: '2026-12-14', check_out: '2026-12-16', paid_at: '2026-12-01T19:55:59.247Z' };

test('only an accepted paid stay blocks nights, with a stable event and exclusive departure', () => {
  const unpaid = ['requested', 'quoted', 'checkout', 'expired', 'declined'].map(status => ({ ...stay, status }));
  const text = buildDirectBookingCalendar([...unpaid, { ...stay, paid_at: null }, { ...stay, refund_reason: 'paid_conflict' }, stay], now);
  assert.equal(text.match(/BEGIN:VEVENT/g)?.length, 1);
  assert.match(text, /UID:booking-1@kendallpondlodge.com\r\nDTSTAMP:20261201T195559Z/);
  assert.match(text, /DTSTART;VALUE=DATE:20261214\r\nDTEND;VALUE=DATE:20261216/);
  assert.doesNotMatch(buildDirectBookingCalendar([stay], new Date('2026-12-16T05:00:00Z')), /BEGIN:VEVENT/);
  assert.equal(buildDirectBookingCalendar([{ ...stay, reservation_sync_error: 'pending' }], now), text);
});

test('an unusable paid calendar fails the refresh instead of returning vacant nights', () => {
  assert.throws(() => buildDirectBookingCalendar(null, now));
  assert.throws(() => buildDirectBookingCalendar([{ ...stay, paid_at: 'invalid' }], now));
});
