'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { DECEMBER_RATE, EXTRA_GUEST_NIGHTLY_CENTS, INCLUDED_GUESTS, rateNights } from '@/lib/kpl-nightly-rates';
import { clearGuestRequestKey, createGuestRequestKeyManager } from '@/lib/guest-request-key.mjs';

import type { SelectedStayOffer, StaySelection } from '@/lib/kpl-booking-core.mjs';
import { STAY_RULES } from '@/lib/stay-rules.mjs';

type PriceResult = {offer: SelectedStayOffer} | {message: string};
type ServerAction = (formData: FormData) => Promise<{ received: true; instant_path?: string }>;

type Props = {
  action: ServerAction;
  unavailableDates: string[];
  today: string;
  lastArrival: string | null;
  availabilityReady: boolean;
  initialError?: string;
  priceAction: (stay: StaySelection) => Promise<PriceResult>;
};

type Month = {
  year: number;
  month: number;
};

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

function ReserveButton({ deposit }: {deposit: number}) {
  const { pending } = useFormStatus();
  return <button type="submit" className="button button-primary" disabled={pending}>
    {pending ? 'Opening secure checkout…' : `Book this stay · Pay ${dollars.format(deposit / 100)}`}
  </button>;
}

function parseIso(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function isoDate(year: number, month: number, day: number) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function dateToIso(date: Date) {
  return date.toISOString().slice(0, 10);
}

function addDays(value: string, days: number) {
  const date = parseIso(value);
  date.setUTCDate(date.getUTCDate() + days);
  return dateToIso(date);
}

function nightsBetween(start: string, end: string) {
  return Math.round(
    (parseIso(end).getTime() - parseIso(start).getTime()) / 86400000,
  );
}

function shiftMonth(month: Month, offset: number): Month {
  const date = new Date(Date.UTC(month.year, month.month - 1 + offset, 1));
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
  };
}

function monthFromIso(value: string): Month {
  const date = parseIso(value);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
  };
}

function monthKey(month: Month) {
  return month.year * 12 + month.month;
}

function monthTitle(month: Month) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(month.year, month.month - 1, 1)));
}

function formatSelectedDate(value: string | null) {
  if (!value) return 'Add date';

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(parseIso(value));
}

function monthDays(month: Month) {
  const total = new Date(
    Date.UTC(month.year, month.month, 0),
  ).getUTCDate();

  const leading = new Date(
    Date.UTC(month.year, month.month - 1, 1),
  ).getUTCDay();

  const cells: Array<number | null> = [
    ...Array.from({ length: leading }, () => null),
    ...Array.from({ length: total }, (_, index) => index + 1),
  ];

  while (cells.length % 7 !== 0) cells.push(null);

  return cells;
}

function DateMonth({
  month,
  today,
  lastArrival,
  blocked,
  start,
  end,
  hover,
  selectingCheckout,
  disabled,
  onPick,
  onHover,
}: {
  month: Month;
  today: string;
  lastArrival: string | null;
  blocked: Set<string>;
  start: string | null;
  end: string | null;
  hover: string | null;
  selectingCheckout: boolean;
  disabled: boolean;
  onPick: (iso: string) => void;
  onHover: (iso: string | null) => void;
}) {
  const previewEnd =
    selectingCheckout && hover && start && hover > start
      ? hover
      : null;

  const rangeEnd = end ?? previewEnd;

  function rangeIsClear(checkIn: string, checkOut: string) {
    const nights = nightsBetween(checkIn, checkOut);

    if (nights < 1 || nights > 30) return false;

    for (let i = 0; i < nights; i += 1) {
      if (blocked.has(addDays(checkIn, i))) return false;
    }

    return true;
  }

  return (
    <section className="stay-calendar-month">
      <h3>{monthTitle(month)}</h3>

      <div className="stay-calendar-weekdays" aria-hidden="true">
        {weekdays.map((weekday) => (
          <span key={weekday}>{weekday}</span>
        ))}
      </div>

      <div className="stay-calendar-days">
        {monthDays(month).map((day, index) => {
          if (day === null) {
            return (
              <span
                className="stay-calendar-empty"
                key={`empty-${index}`}
                aria-hidden="true"
              />
            );
          }

          const iso = isoDate(month.year, month.month, day);
          const blockedNight = blocked.has(iso);
          const past = iso <= today;

          let selectable = !disabled;

          if (selectable) {
            if (selectingCheckout && start) {
              selectable =
                iso > start &&
                rangeIsClear(start, iso);
            } else {
              selectable =
                !past && !!lastArrival && iso <= lastArrival &&
                !blockedNight;
            }
          }

          const selectedStart = iso === start;
          const selectedEnd = iso === end;
          const previewCheckout =
            !end && previewEnd === iso;

          const inRange =
            Boolean(start && rangeEnd) &&
            iso > start! &&
            iso < rangeEnd!;

          const checkoutOnly =
            selectingCheckout &&
            blockedNight &&
            selectable;

          let label = iso;

          if (blockedNight && !checkoutOnly) {
            label += ' unavailable';
          } else if (checkoutOnly) {
            label += ' available for checkout';
          } else if (selectedStart) {
            label += ' check-in';
          } else if (selectedEnd) {
            label += ' checkout';
          }

          return (
            <button
              aria-current={iso === today ? 'date' : undefined}
              aria-label={label}
              aria-pressed={selectedStart || selectedEnd}
              className={[
                'stay-calendar-day',
                past ? 'is-past' : '',
                blockedNight && !checkoutOnly ? 'is-blocked' : '',
                checkoutOnly ? 'is-checkout-only' : '',
                selectedStart ? 'is-selected is-start' : '',
                selectedEnd ? 'is-selected is-end' : '',
                selectedStart && Boolean(rangeEnd) ? 'is-range-start' : '',
                (selectedEnd || previewCheckout) && Boolean(start) ? 'is-range-end' : '',
                previewCheckout ? 'is-preview-end' : '',
                inRange ? 'is-range' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              disabled={!selectable}
              key={iso}
              onClick={() => onPick(iso)}
              onMouseEnter={() => onHover(selectable ? iso : null)}
              onMouseLeave={() => onHover(null)}
              type="button"
            >
              <span className="stay-calendar-day-number">{day}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function StayRequestForm({
  action,
  unavailableDates,
  today,
  lastArrival,
  availabilityReady,
  initialError,
  priceAction,
}: Props) {
  const blocked = useMemo(
    () => new Set(unavailableDates),
    [unavailableDates],
  );

  const [checkIn, setCheckIn] = useState<string | null>(null);
  const [checkOut, setCheckOut] = useState<string | null>(null);
  const [guests, setGuests] = useState<number | null>(INCLUDED_GUESTS);
  const [hover, setHover] = useState<string | null>(null);
  const [pets, setPets] = useState<number | null>(0);
  const [price, setPrice] = useState<{key: string; result: PriceResult} | null>(null);
  const [attempt, setAttempt] = useState(0);
  const selectionKey = JSON.stringify([checkIn, checkOut, guests, pets, attempt]);
  const selected = !!checkIn && !!checkOut && guests !== null && pets !== null;
  const result = selected && price?.key === selectionKey ? price.result : null;
  const offer = result && 'offer' in result ? result.offer : null;

  useEffect(() => {
    if (!availabilityReady || !checkIn || !checkOut || guests === null || pets === null) return;
    let current = true;
    const timer = window.setTimeout(async () => {
      try {
        const result = await priceAction({check_in: checkIn, check_out: checkOut, guests, pets});
        if (current) setPrice({key: selectionKey, result});
      } catch {
        if (current) setPrice({key: selectionKey, result: {message: 'We couldn’t load your price. Please try again.'}});
      }
    }, 180);
    return () => { current = false; window.clearTimeout(timer); };
  }, [checkIn, checkOut, guests, pets, availabilityReady, priceAction, selectionKey]);
  const [viewMonth, setViewMonth] = useState<Month>(
    monthFromIso(today),
  );

  const currentMonth = monthFromIso(today);
  const secondMonth = shiftMonth(viewMonth, 1);

  const selectingCheckout = Boolean(checkIn && !checkOut);

  const nights =
    checkIn && checkOut
      ? nightsBetween(checkIn, checkOut)
      : 0;
  const pricedNights = checkIn && nights > 0 ? rateNights(checkIn, nights) : null;
  const extraGuests = Math.max(0, (guests ?? 0) - INCLUDED_GUESTS);

  function rangeIsClear(start: string, end: string) {
    const total = nightsBetween(start, end);

    if (total < 1 || total > 30) return false;

    for (let i = 0; i < total; i += 1) {
      if (blocked.has(addDays(start, i))) return false;
    }

    return true;
  }

  function pickDate(iso: string) {
    if (!availabilityReady) return;

    if (!checkIn || checkOut) {
      if (iso <= today || !lastArrival || iso > lastArrival || blocked.has(iso)) return;

      setCheckIn(iso);
      setCheckOut(null);
      setHover(null);
      return;
    }

    if (iso <= checkIn) {
      if (iso > today && lastArrival && iso <= lastArrival && !blocked.has(iso)) {
        setCheckIn(iso);
        setCheckOut(null);
        setHover(null);
      }

      return;
    }

    if (!rangeIsClear(checkIn, iso)) return;

    setCheckOut(iso);
    setHover(null);
  }

  function clearDates() {
    setCheckIn(null);
    setCheckOut(null);
    setHover(null);
  }

  const canGoBack =
    monthKey(viewMonth) > monthKey(currentMonth);

  const requestKey = useRef<ReturnType<typeof createGuestRequestKeyManager> | null>(null);

  async function submitRequest(form: FormData) {
    if (!offer) return;
    let storage: Storage | null = null;
    try {
      storage = window.sessionStorage;
    } catch {
      // The same open form remains retry-safe when storage is blocked.
    }
    if (!requestKey.current) {
      requestKey.current = createGuestRequestKeyManager(storage);
    }
    const submittedKey = await requestKey.current(form);
    form.set('request_key', submittedKey);
    const result = await action(form);
    if (result.received) {
      clearGuestRequestKey(storage, submittedKey);
      requestKey.current = null;
      if (result.instant_path) {
        window.location.assign(result.instant_path);
      }
    }
  }

  return (
    <form
      action={submitRequest}
      className="booking-form booking-form-direct stay-request-form"
    >
      {initialError && <p className="booking-alert" role="alert">{initialError}</p>}
      <input
        name="check_in"
        type="hidden"
        value={checkIn ?? ''}
      />

      <input
        name="check_out"
        type="hidden"
        value={checkOut ?? ''}
      />

      <div className="stay-date-picker">
        <div className="stay-date-summary">
          <div>
            <span>Check-in</span>
            <strong>{formatSelectedDate(checkIn)}</strong>
          </div>

          <div>
            <span>Checkout</span>
            <strong>{formatSelectedDate(checkOut)}</strong>
          </div>

          <div>
            <span>Stay</span>
            <strong>
              {nights > 0
                ? `${nights} night${nights === 1 ? '' : 's'}`
                : '—'}
            </strong>
          </div>

          {(checkIn || checkOut) && (
            <button
              className="stay-date-clear"
              onClick={clearDates}
              type="button"
            >
              Clear
            </button>
          )}
        </div>

        <div className="stay-calendar-nav">
          <button
            aria-label="Previous month"
            disabled={!canGoBack}
            onClick={() =>
              setViewMonth((month) => shiftMonth(month, -1))
            }
            type="button"
          >
            ←
          </button>

          <p aria-live="polite">
            {selectingCheckout
              ? 'Choose your checkout date'
              : checkIn && checkOut
                ? `${nights} night${nights === 1 ? '' : 's'} selected`
                : 'Choose your check-in date'}
          </p>

          <button
            aria-label="Next month"
            disabled={!lastArrival || monthKey(viewMonth) >= monthKey(monthFromIso(selectingCheckout && checkIn ? addDays(checkIn,30) : lastArrival))}
            onClick={() =>
              setViewMonth((month) => shiftMonth(month, 1))
            }
            type="button"
          >
            →
          </button>
        </div>

        <div className="stay-calendar-months">
          <DateMonth
            blocked={blocked}
            disabled={!availabilityReady}
            end={checkOut}
            hover={hover}
            month={viewMonth}
            onHover={setHover}
            onPick={pickDate}
            selectingCheckout={selectingCheckout}
            start={checkIn}
            today={today}
            lastArrival={lastArrival}
          />

          <DateMonth
            blocked={blocked}
            disabled={!availabilityReady}
            end={checkOut}
            hover={hover}
            month={secondMonth}
            onHover={setHover}
            onPick={pickDate}
            selectingCheckout={selectingCheckout}
            start={checkIn}
            today={today}
            lastArrival={lastArrival}
          />
        </div>

        {lastArrival && <p>Choose an arrival through {formatSelectedDate(lastArrival)}. Some dates, including summer and holidays, have a three-night minimum.</p>}
        <div className="stay-calendar-key">
          <span>
            <i className="stay-key-open" />
            Available
          </span>

          <span>
            <i className="stay-key-selected" />
            Your stay
          </span>

          <span>
            <i className="stay-key-blocked" />
            Unavailable
          </span>
        </div>
      </div>

      <div className="booking-fields booking-guest-fields">
        <label>
          Guests
          <input
            aria-describedby="guest-pricing"
            value={guests ?? ''}
            max="8"
            min="1"
            name="guests"
            onChange={({ currentTarget }) => setGuests(currentTarget.value !== '' && currentTarget.validity.valid ? currentTarget.valueAsNumber : null)}
            required
            type="number"
          />
        </label>

        <label>
          Pets
          <input
            value={pets ?? ''}
            onChange={({ currentTarget }) => setPets(currentTarget.value !== '' && currentTarget.validity.valid ? currentTarget.valueAsNumber : null)}
            max="2"
            min="0"
            name="pets"
            required
            type="number"
          />
        </label>

        <div className="booking-fine stay-guest-pricing" id="guest-pricing">
          {pricedNights?.december === nights
            ? <>Your {dollars.format(DECEMBER_RATE.nightlyCents / 100)} nightly rate includes the first {INCLUDED_GUESTS} guests.</>
            : <>The nightly rate includes the first {INCLUDED_GUESTS} guests.</>}
          {' '}Each additional guest adds {dollars.format(EXTRA_GUEST_NIGHTLY_CENTS / 100)} per night.
        </div>
      </div>

      <div aria-live="polite" aria-atomic="true">
        {selected && !result && <p role="status">Checking your price…</p>}
        {result && 'message' in result && <p className="booking-alert">{result.message}{' '}
          <button type="button" className="stay-date-clear" onClick={() => setAttempt(value => value + 1)}>Try again</button>
        </p>}
        {offer && <section aria-label="Your stay price">
          <h3>Your price for {nights} {nights === 1 ? 'night' : 'nights'}</h3>
          <p className="booking-party-summary">{formatSelectedDate(checkIn)} – {formatSelectedDate(checkOut)} · {guests} {guests === 1 ? 'guest' : 'guests'}{(pets ?? 0) > 0 && ` · ${pets} ${pets === 1 ? 'pet' : 'pets'}`}</p>
          <dl className="booking-totals">
            <div><dt>Lodging · cleaning included</dt><dd>{dollars.format((offer.stay_cents - offer.extra_guest_cents) / 100)}</dd></div>
            <div id="stay-guest-fee"><dt>{extraGuests ? `${extraGuests} extra guest${extraGuests === 1 ? '' : 's'} × ${nights} night${nights === 1 ? '' : 's'} × ${dollars.format(EXTRA_GUEST_NIGHTLY_CENTS / 100)}` : 'Additional guests'}</dt><dd>{offer.extra_guest_cents > 0 ? dollars.format(offer.extra_guest_cents / 100) : 'Included'}</dd></div>
            {(pets ?? 0) > 0 && <div><dt>Pets</dt><dd>{dollars.format(offer.pet_cents / 100)}</dd></div>}
            {offer.other_cents > 0 && <div><dt>{offer.other_label}</dt><dd>{dollars.format(offer.other_cents / 100)}</dd></div>}
            <div><dt>Taxes</dt><dd>{dollars.format(offer.tax_cents / 100)}</dd></div>
            <div className="booking-total"><dt>Stay total</dt><dd>{dollars.format(offer.total_cents / 100)}</dd></div>
            <div><dt>Deposit due today</dt><dd>{dollars.format(offer.deposit_cents / 100)}</dd></div>
            <div><dt>Remaining balance</dt><dd>{dollars.format((offer.total_cents - offer.deposit_cents) / 100)}</dd></div>
          </dl>
        </section>}
      </div>

      {offer && <>
        <div className="booking-fields booking-guest-fields">
          <label>Your name<input autoComplete="name" minLength={2} maxLength={100} name="guest_name" required /></label>
          <label>Email for your receipt<input autoComplete="email" maxLength={254} name="guest_email" required type="email" /></label>
        </div>
        <details>
          <summary>Booking terms and house rules</summary>
          <p>{offer.cancellation_terms}</p><p>{offer.balance_terms}</p><p>{STAY_RULES}</p>
        </details>
        <p className="booking-fine">After payment, look for your deposit receipt and a separate booking confirmation from the Lodge.</p>
        <input type="hidden" name="consent" value="yes" />
        <input type="hidden" name="intent" value="reserve" />
        <input type="hidden" name="price_version" value={offer.version} />
        <label key={offer.version} className="booking-check booking-check-direct">
          <input required type="checkbox" name="accepted" value="yes" />
          <span>I agree to the price, booking terms and house rules.</span>
        </label>
        <div className="booking-honeypot" aria-hidden="true">
          <label>Website<input type="text" name="website" autoComplete="off" tabIndex={-1} /></label>
        </div>
        <div className="booking-submit-row stay-submit-row"><ReserveButton deposit={offer.deposit_cents} /></div>
      </>}
    </form>
  );
}
