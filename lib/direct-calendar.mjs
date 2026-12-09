import { propertyToday, stayNights } from './booking.mjs';

export function buildDirectBookingCalendar(bookings, now = new Date()) {
  if (!Array.isArray(bookings)) throw new Error('Paid calendar unavailable.');
  const today = propertyToday(now);
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PublicLogic//KPL Direct Booking//EN',
    'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Kendall Pond Lodge Direct Bookings',
  ];
  for (const stay of bookings) {
    if (stay.status !== 'confirmed' || !stay.paid_at || stay.refund_reason) continue;
    stayNights(stay.check_in, stay.check_out);
    if (stay.check_out <= today) continue;
    if (typeof stay.id !== 'string' || !/^[A-Za-z0-9-]+$/.test(stay.id)) throw new Error('Invalid calendar event.');
    const stamp = new Date(stay.paid_at).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
    lines.push(
      'BEGIN:VEVENT', 'UID:' + stay.id + '@kendallpondlodge.com', 'DTSTAMP:' + stamp,
      'DTSTART;VALUE=DATE:' + stay.check_in.replaceAll('-', ''),
      'DTEND;VALUE=DATE:' + stay.check_out.replaceAll('-', ''),
      'SUMMARY:Reserved', 'TRANSP:OPAQUE', 'END:VEVENT',
    );
  }
  return [...lines, 'END:VCALENDAR', ''].join('\r\n');
}
