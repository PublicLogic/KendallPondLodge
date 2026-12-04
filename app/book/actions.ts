'use server';

import { redirect } from 'next/navigation';
import { after } from 'next/server';

import {
  bookingClient,
  directBookingEnabled,
  paymentConfigured,
  findQuote,
  BookingServiceError,
  type Booking,
} from '@/lib/booking-db';

import {
  airbnbStayStatus,
  fetchAirbnbIcs,
} from '@/lib/airbnb-ical.mjs';

import { nightsBetween, stayNights, propertyToday } from '@/lib/booking.mjs';
import { dayPlus } from '@/lib/kpl-nightly-rates';
import { verifiedGapFromCalendars } from '@/lib/direct-gap.mjs';
import { extraGuestTotal, instantBookingAvailable, lastDirectArrival, minimumForStay, priceStay, rateNights, shortGapCandidate } from '@/lib/direct-pricing.mjs';
import { guestPriceBreakdown } from '@/lib/guest-price-breakdown.mjs';
import { UUID } from '@/lib/pj-booking-client.mjs';

import { stripeRequest } from '@/lib/booking-stripe';

import {
  validateGuestRequest, offerForGuest, type StaySelection, type SelectedStayOffer,
  beginGuestCheckout,
} from '@/lib/kpl-booking-core.mjs';

const BLOCKING_DIRECT_STATUSES = new Set([
  'checkout',
  'confirmed',
]);

const REQUEST_ERRORS_WITH_GUEST_GUIDANCE = new Set([
  'calendar_conflict',
  'overlaps_reservation',
  'overlapping_active_stay',
  'invalid_request',
  'idempotency_conflict',
  'rate_limited',
]);

function responseUuid(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) {
    throw new BookingServiceError(503, 'invalid_response');
  }
  return value;
}

function logQuoteEmailFailure(error: unknown) {
  const code = error instanceof BookingServiceError ? error.code : 'message_unavailable';
  console.error('Booking link email deferred:', code);
}

function directStayOverlap(
  wanted: string[],
  bookings: Booking[],
) {
  const wantedNights = new Set(wanted);

  for (const booking of bookings) {
    if (!BLOCKING_DIRECT_STATUSES.has(booking.status)) {
      continue;
    }

    let existing: string[];

    try {
      existing = nightsBetween(
        booking.check_in,
        booking.check_out,
      );
    } catch {
      throw new BookingServiceError(
        503,
        'service_unavailable',
      );
    }

    if (
      existing.some((night) =>
        wantedNights.has(night),
      )
    ) {
      return true;
    }
  }

  return false;
}

async function checkAvailability(client: ReturnType<typeof bookingClient>, stay: StaySelection) {
  const wantedNights = nightsBetween(stay.check_in, stay.check_out);
  const [ics, existing, paid] = await Promise.all([
    fetchAirbnbIcs({
      fresh: true,
    }),
    client.list(100) as Promise<Booking[]>,
    client.paidCalendar(dayPlus(stay.check_in,-1)) as Promise<Booking[]>,
  ]);
  if (airbnbStayStatus(ics, wantedNights) !== 'free') {
    throw new BookingServiceError(409, 'calendar_conflict');
  }
  if (directStayOverlap(wantedNights, [...existing, ...paid])) {
    throw new BookingServiceError(409, 'overlapping_active_stay');
  }
  return {ics,paid};
}

export async function getStayPrice(stay: StaySelection): Promise<{offer: SelectedStayOffer} | {message: string}> {
  try {
    if (!directBookingEnabled() || !paymentConfigured()) return {message: 'Direct checkout is temporarily unavailable.'};
    const nights = stayNights(stay.check_in, stay.check_out);
    if (stay.check_in <= propertyToday() || !Number.isInteger(stay.guests) || stay.guests < 1 || stay.guests > 8
        || !Number.isInteger(stay.pets) || stay.pets < 0 || stay.pets > 2) {
      return {message: 'Choose future dates, up to eight guests and up to two pets.'};
    }
    const client = bookingClient();
    const settings = await client.instantSettings();
    if (!instantBookingAvailable(settings)) return {message: 'Direct checkout is temporarily unavailable.'};
    const last = lastDirectArrival(propertyToday(), settings);
    if (!last || stay.check_in > last) return {message: 'Those arrival dates are outside the current booking window.'};
    const {ics,paid} = await checkAvailability(client, stay);
    const gap = shortGapCandidate(stay, settings) && verifiedGapFromCalendars(stay, ics, paid);
    const minimum = minimumForStay(stay, nights, settings, gap);
    if (nights < minimum) return {message: `Choose at least ${minimum} nights for this stay.`};
    const price = priceStay(stay, settings, new Date(), gap);
    return {offer: {...offerForGuest({...stay, ...price}),
      extra_guest_cents: extraGuestTotal(stay.guests, rateNights(stay.check_in, nights))}};
  } catch (error) {
    if (error instanceof BookingServiceError && error.status === 409) {
      return {message: 'Those dates are no longer available. Please choose another stay.'};
    }
    return {message: 'We couldn’t verify a price for this stay. Try different dates or ask Nate and Allie.'};
  }
}

/**
 * Guests submit directly to KPL.
 * No owner cookie, Google login or PJ session.
 *
 * The visible calendar is advisory UX only.
 * Submission always performs a fresh Airbnb read and PJ overlap check.
 */
export async function requestStay(form: FormData) {
  if (!directBookingEnabled()) {
    redirect('/book?status=unavailable');
  }

  try {
    const input = validateGuestRequest(
      Object.fromEntries(form.entries()),
    );

    const client = bookingClient();
    const reserve = form.get('intent') === 'reserve';
    const reviewed = String(form.get('price_version') ?? '');
    if (reserve && (!paymentConfigured() || form.get('accepted') !== 'yes' || !/^[a-f0-9]{64}$/.test(reviewed) || !input.request_key)) {
      throw new BookingServiceError(422, 'invalid_request');
    }
    // The keyed reserve route in PJ checks fresh availability before new intake
    // and can resume an existing checkout even when it now holds those nights.
    if (!reserve) await checkAvailability(client, input);
    if (!instantBookingAvailable(await client.instantSettings())) {
      throw new BookingServiceError(503, 'unavailable');
    }

    const created = await client.createRequest(input);
    const id = responseUuid(created?.id);
    const priced = created?.status && created.status !== 'requested' ? created : await client.autoPrice(id);
    const token = responseUuid(priced?.quote_token);

    if (reserve) {
      const reviewPath = `/book/quote/${token}`;
      const saved = await client.findQuote(token) as Booking | null;
      if (!saved || saved.id !== id) throw new BookingServiceError(503, 'invalid_response');
      if (!['quoted', 'checkout'].includes(saved.status) || saved.paid_at) {
        return {received: true as const, instant_path: reviewPath};
      }
      if (offerForGuest(saved).version !== reviewed) {
        return {received: true as const, instant_path: reviewPath + '?payment=price_changed'};
      }
      try {
        const checkout = await beginGuestCheckout({token, accepted: true, pj: client, stripe: stripeRequest,
          origin: process.env.KPL_BOOKING_ORIGIN ?? '', reviewedVersion: reviewed});
        return {received: true as const, instant_path: checkout.url};
      } catch (error) {
        const code = error instanceof BookingServiceError ? error.code : 'payment_unavailable';
        return {received: true as const, instant_path: reviewPath + '?payment=' + encodeURIComponent(code)};
      }
    }

    // The email is a recovery copy of the private link returned to the guest.
    try {
      after(() => client.sendQuote(id).catch(logQuoteEmailFailure));
    } catch (error) {
      logQuoteEmailFailure(error);
    }
    return { received: true as const, instant_path: `/book/quote/${token}` };
  } catch (error) {
    const code =
      error instanceof BookingServiceError
        ? error.code
        : 'error';

    // Never guest fields, calendar URL, token, key or provider body.
    console.error('Booking request failed:', code);

    const status = REQUEST_ERRORS_WITH_GUEST_GUIDANCE.has(code) ? code : 'unavailable';
    redirect(`/book?status=${encodeURIComponent(status)}`);
  }
}

export async function payDeposit(form: FormData) {
  const token = String(form.get('token') ?? '');

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      token,
    )
  ) {
    redirect('/book');
  }

  if (
    !directBookingEnabled() ||
    !paymentConfigured()
  ) {
    redirect(
      `/book/quote/${token}?payment=unavailable`,
    );
  }

  let destination: string;

  try {
    const quote = await findQuote(token);
    if (!quote || !guestPriceBreakdown(quote, stayNights(quote.check_in, quote.check_out)).matches_total) {
      throw new BookingServiceError(503, 'invalid_response');
    }
    const reviewedVersion = form.get('price_version');
    if (reviewedVersion !== null && reviewedVersion !== offerForGuest(quote).version) {
      throw new BookingServiceError(409, 'price_changed');
    }

    const result = await beginGuestCheckout({
      token,
      accepted:
        form.get('accepted') === 'yes',
      pj: bookingClient(),
      stripe: stripeRequest,
      reviewedVersion: typeof reviewedVersion === 'string' ? reviewedVersion : undefined,
      origin:
        process.env.KPL_BOOKING_ORIGIN ?? '',
    });

    destination = result.url;
  } catch (error) {
    const code =
      error instanceof BookingServiceError
        ? error.code
        : 'error';

    console.error(
      'Booking checkout failed:',
      code,
    );

    redirect(
      `/book/quote/${token}?payment=${encodeURIComponent(code)}`,
    );
  }

  redirect(destination);
}
