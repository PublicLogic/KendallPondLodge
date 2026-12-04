import { validPaymentWindow } from './payment-window.mjs';
import { propertyToday } from './booking.mjs';
import { cardMinimum, dayPlus, LAST_CARD_ARRIVAL, priceLodging } from './kpl-nightly-rates.ts';
export { INCLUDED_GUESTS, EXTRA_GUEST_NIGHTLY_CENTS, extraGuestNightly, extraGuestTotal, rateNights } from './kpl-nightly-rates.ts';

export function instantBookingAvailable(settings) {
  return settings?.configured === true && settings.enabled === true && settings.airbnb_channel_guarded === true;
}

// Nate approved replacing the original 60-day window on December 4. Only
// that existing setting is migrated. A subsequent owner edit takes priority.
const release = '2026-12-04T15:36:00Z';
function inheritedWindow(settings) {
  return settings?.booking_window_days === 60 && !!settings.updated_at &&
    Date.parse(settings.updated_at) < Date.parse(release);
}
export function lastDirectArrival(today, settings) {
  const days = settings?.booking_window_days;
  if (!Number.isInteger(days) || days < 1 || days > 730) return null;
  const rolling = dayPlus(today, days);
  if (today < release.slice(0,10)) return rolling;
  if (inheritedWindow(settings)) return LAST_CARD_ARRIVAL;
  return rolling < LAST_CARD_ARRIVAL ? rolling : LAST_CARD_ARRIVAL;
}
export function ownerWindowDays(today, settings) {
  if (today >= release.slice(0,10) && inheritedWindow(settings))
    return Math.max(1, Math.round((Date.parse(LAST_CARD_ARRIVAL) - Date.parse(today)) / 86400000));
  return settings?.booking_window_days;
}
export function shortGapCandidate(stay, settings) {
  const nights = (Date.parse(stay.check_out) - Date.parse(stay.check_in)) / 86400000;
  return nights === 2 && Number.isInteger(settings?.min_nights) && settings.min_nights <= 2 &&
    cardMinimum(stay.check_in, nights) === 3;
}
export function minimumForStay(stay, nights, settings, verifiedGap = false) {
  const floor = cardMinimum(stay.check_in, nights);
  return Math.max(settings.min_nights, verifiedGap && nights === 2 && floor === 3 ? 2 : floor);
}

/** Exact quote payload for PJ's existing availability-checked quote endpoint. */
export function directQuote(booking, settings, now = new Date(), verifiedGap = false) {
  if (booking?.status !== 'requested') throw new Error('Request is not open');
  return priceStay(booking, settings, now, verifiedGap);
}

/** Price the selection without creating a request, holding nights or sending mail. */
export function priceStay(booking, settings, now = new Date(), verifiedGap = false) {
  if (!instantBookingAvailable(settings))
    throw new Error('Instant booking is not available');
  const day = value => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Invalid date');
    const time = Date.parse(value + 'T00:00:00Z');
    if (!Number.isFinite(time) || new Date(time).toISOString().slice(0,10) !== value) throw new Error('Invalid date');
    return time;
  };
  const start = day(booking.check_in), end = day(booking.check_out);
  const nights = (end - start) / 86400000;
  const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
  const today = propertyToday(now);
  const last = lastDirectArrival(today, settings);
  if (!integer(nights,1,30) || !integer(settings.min_nights,1,30) || !last ||
      booking.check_in <= today || booking.check_in > last ||
      nights < minimumForStay(booking, nights, settings, verifiedGap))
    throw new Error('Stay outside booking policy');
  for (const field of ['base_nightly_cents','weekend_nightly_cents','cleaning_cents','pet_fee_cents'])
    if (!integer(settings[field],field === 'base_nightly_cents' ? 1 : 0,1000000)) throw new Error('Invalid rate');
  if (settings.weekend_nightly_cents < settings.base_nightly_cents ||
      !integer(settings.tax_basis_points,0,3000) || !integer(settings.deposit_percent,1,100) ||
      !validPaymentWindow(settings.hold_minutes) || typeof settings.taxable_fees !== 'boolean' ||
      !['per_stay','per_pet'].includes(settings.pet_fee_mode) || !integer(booking.pets,0,2)) throw new Error('Invalid pricing policy');
  const lodging = priceLodging(booking.check_in, nights, booking.guests, settings);
  const pet = booking.pets > 0 ? settings.pet_fee_cents * (settings.pet_fee_mode === 'per_pet' ? booking.pets : 1) : 0;
  const tax = Math.round((lodging.total + (settings.taxable_fees ? settings.cleaning_cents + pet : 0)) * settings.tax_basis_points/10000);
  const total = lodging.total + settings.cleaning_cents + pet + tax;
  return {
    nightly_cents:lodging.nightly, cleaning_cents:settings.cleaning_cents, pet_cents:pet,
    other_cents:lodging.adjustment, other_label:lodging.label, tax_cents:tax,
    total_cents:total, deposit_cents:Math.ceil(total*settings.deposit_percent/100),
    cancellation_terms:settings.cancellation_terms, balance_terms:settings.balance_terms,
    quote_expires:new Date(now.getTime()+settings.hold_minutes*60000).toISOString(),
  };
}
