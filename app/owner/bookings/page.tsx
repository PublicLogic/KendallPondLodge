import type { Metadata } from "next";
import Link from "next/link";

import {
  bookingAttention,
  bookingConfigured,
  bookingDb,
  bookingMessageStatus,
  bookingClient,
  publicError,
  type Booking,
  type BookingMessageState,
  usd,
} from "@/lib/booking-db";

import {
  nightsBetween,
  propertyToday,
  quoteHasPaymentWindow,
} from "@/lib/booking.mjs";

import {
  airbnbStayStatus,
  fetchAirbnbIcs,
} from "@/lib/airbnb-ical.mjs";

import { bookingBucket, bookingMode, canFile, deskHelp, deskLabels, deskTabs, deskView, makeDesk, paymentActions, paymentId } from "@/lib/owner-desk";
import { requireKplOwner } from "@/lib/require-kpl-owner";

import {
  issueQuote,
  autoPriceRequest,
  releaseQuote,
  resolvePaymentProblem,
} from "./actions";

import { fileOwnerItem } from "../filing/actions";
import { QuoteLinkActions } from "./QuoteLinkActions";

export const metadata: Metadata = {
  title: "Direct bookings",
  robots: {
    index: false,
    follow: false,
  },
};

export const dynamic = "force-dynamic";

const legacyWorkflow = ["New", "Quote", "Airbnb", "Send", "Paying", "Confirmed"] as const;
const instantWorkflow = ["New", "Ready", "Checkout", "Confirmed"] as const;

function quoteSent(
  message: BookingMessageState | null | undefined,
) {
  return (
    message?.status === "sent" &&
    message.provider_accepted === true
  );
}

function statusLabel(
  request: Booking,
  stayStatus: string | null,
  quoteMessage: BookingMessageState | null | undefined,
  instant = false,
  manual = false,
) {
  if (request.status === "requested") return "New";

  if (request.status === "quoted") {
    if (instant) return "Ready to pay";
    if (!manual) return "Quoted";
    if (stayStatus !== "owner-blocked") return "Waiting for Airbnb block";
    return quoteSent(quoteMessage) ? "Sent" : "Quote ready";
  }

  if (request.status === "checkout") return instant ? "Checkout" : "Paying";
  if (request.status === "confirmed") return "Confirmed";
  if (request.status === "expired") return "Expired";
  if (request.status === "declined") return "Declined";
  return "Needs review";
}

function workflowPosition(
  request: Booking,
  stayStatus: string | null,
  quoteMessage: BookingMessageState | null | undefined,
  instant = false,
) {
  if (instant) {
    if (request.status === "confirmed") return 4;
    if (request.status === "checkout") return 3;
    if (request.status === "quoted") return 2;
    return 1;
  }
  if (request.status === "confirmed") return 6;
  if (request.status === "checkout") return 5;

  if (request.status === "quoted") {
    if (stayStatus !== "owner-blocked") return 3;
    return 4;
  }

  if (request.status === "requested") return 1;
  return 1;
}

function WorkflowRail({
  request,
  stayStatus,
  quoteMessage,
  instant,
}: {
  request: Booking;
  stayStatus: string | null;
  quoteMessage: BookingMessageState | null | undefined;
  instant: boolean;
}) {
  const workflow = instant ? instantWorkflow : legacyWorkflow;
  const position = workflowPosition(request, stayStatus, quoteMessage, instant);

  return (
    <div
      className={`owner-booking-progress ${instant ? "owner-booking-progress-instant" : ""}`}
      aria-label="Booking progress"
    >
      {workflow.map((step, index) => {
        const number = index + 1;
        const state =
          number < position
            ? "is-done"
            : number === position
              ? "is-current"
              : "";

        return (
          <div
            className={`owner-booking-step ${state}`}
            key={step}
          >
            <span>{number}</span>
            <strong>{step}</strong>
          </div>
        );
      })}
    </div>
  );
}

export default async function OwnerBookings({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    view?: string | string[];
  }>;
}) {
  await requireKplOwner("/owner/bookings");

  const { status, view: rawView } = await searchParams;
  const view = deskView(rawView);

  const configured = bookingConfigured();
  async function read<T>(run:()=>Promise<T>):Promise<T|null> {
    try { return await run(); } catch { return null; }
  }
  const [rows, report, messaging, settings, filing] = configured ? await Promise.all([
    read(()=>bookingDb<Booking[]>("kpl_booking_requests?select=*&order=created_at.desc&limit=100")),
    read(()=>bookingAttention()), read(()=>bookingMessageStatus()),
    read(()=>bookingClient().instantSettings()), read(()=>bookingClient().ownerFiling()),
  ]) : [null,null,null,null,null] as const;
  const failed = configured && !Array.isArray(rows);
  const requests:Booking[] = Array.isArray(rows) ? rows : [];
  const attention = report && Array.isArray(report.items) ? report : null;
  const attentionFailed = configured && !attention;
  const mode = bookingMode(settings);
  const instantEnabled = mode === "instant";
  const manualEnabled = mode === "manual";
  let airbnbIcs: string | null = null;
  let airbnbCheckFailed = false;

  if (
    requests.some((request) =>
      ["requested", "quoted"].includes(
        request.status,
      ),
    )
  ) {
    try {
      airbnbIcs = await fetchAirbnbIcs({
        fresh: true,
      });
    } catch {
      airbnbCheckFailed = true;
    }
  }

  const actionItems = paymentActions(attention?.items ?? []);
  const now = new Date();
  const context = { today: propertyToday(now), now: now.getTime(), filing: attention ? (filing??undefined) : undefined, attentionIds: new Set(actionItems.map(paymentId).filter((id): id is string => !!id)) };
  const groups = makeDesk(requests, context);
  const visible = groups[view];

  return (
    <main
      id="main-content"
      className="owner-bookings-page"
    >
      <header className="owner-bookings-head">
        <div>
          <p className="eyebrow">
            Direct stays
          </p>

          <h1>Bookings</h1>

          <p>
            The latest 100 direct booking requests. Choose a view to see what needs a response.
          </p>
        </div>

        <div className="owner-bookings-head-actions">
          <Link
            className="button button-secondary"
            href="/owner/availability"
          >
            Availability
          </Link>

          <Link
            className="button button-secondary"
            href="/owner/settings"
          >
            Settings
          </Link>
        </div>
      </header>

      <nav className="owner-booking-counts desk-views" aria-label="Filter direct bookings">
        {deskTabs.map(tab => <Link key={tab} href={tab === "active" ? "/owner/bookings" : "/owner/bookings?view=" + tab} aria-current={view === tab ? "page" : undefined}>
          {deskLabels[tab]}{configured && !failed && !attentionFailed && filing && <span className="desk-filter-count">{groups[tab].length}</span>}
        </Link>)}
      </nav>
      <p className="desk-view-help">{deskHelp[view]}</p>
      {configured && !filing && <p role="status" className="booking-alert">Shared test and junk labels are unavailable. Bookings remain in their regular views.</p>}
      {configured && mode === "unknown" && <p className="booking-alert" role="status">Booking settings couldn’t be checked. Refresh before changing a quote or calendar.</p>}

      {status && (
        <p
          role="status"
          className="booking-alert owner-booking-flash"
        >
          {status === "filed" ? "Saved to Test & junk. Both hosts see this label."
            : status === "restored" ? "Restored to its regular booking view."
            : status === "filing-conflict" ? "This record changed. Refresh and review its current status."
            : status === "filing-failed" ? "The label could not be saved. No booking was changed."
            : status === "auto-priced"
            ? "Booking policy applied. The stay is held while the guest reviews price and payment."
            : status === "quoted"
              ? "Quote created. Check its payment status before changing availability."
            : status === "quote-sent"
              ? "Quote email was accepted by the connected provider."
              : status === "quote-held"
                ? "The quote is safe, but email delivery is held. Check PJ messaging readiness or use Copy link."
                : status === "released"
                  ? "Unpaid hold released. Check Stripe and other reservations before changing Airbnb."
                  : status === "resolved"
                    ? "Correction note recorded. This did not issue a refund or cancel the stay."
                    : publicError(status)}
        </p>
      )}

      {!configured && (
        <p className="booking-alert">
          Booking storage is not configured.
        </p>
      )}

      {failed && (
        <p className="booking-alert">
          Booking storage is unavailable.
        </p>
      )}

      {attentionFailed && (
        <p
          className="booking-alert owner-inline-warning"
          role="alert"
        >
          Payment follow-up is temporarily
          unavailable. Check Stripe before
          releasing dates.
        </p>
      )}

      {attention && actionItems.length > 0 && (
        <details className="owner-booking-attention owner-attention-crm" id="payment-follow-up" open>
          <summary className="owner-booking-section-head">
            <div>
              <p className="eyebrow">
                Needs attention
              </p>
              <h2>Payment follow-up</h2>
            </div>

            <strong>
              {actionItems.length}
            </strong>
          </summary>

          {actionItems.map((item, index) => {
            const bookingId =
              item.id ??
              item.booking_id ??
              item.booking_request_id;

            const canResolve =
              item.problems.some((problem) =>
                [
                  "refund_required",
                  "payment_rejected",
                ].includes(problem.code),
              );

            return (
              <article
                className="owner-attention-item"
                key={bookingId ?? index}
              >
                <strong>
                  {item.check_in} → {item.check_out}
                </strong>

                {item.problems.map(
                  (problem, problemIndex) => (
                    <p key={problemIndex}>
                      {problem.message}
                    </p>
                  ),
                )}

                <p>
                  Complete the correction in Stripe
                  first. This screen only records
                  what you already did.
                </p>

                {bookingId && canResolve && (
                  <form
                    action={resolvePaymentProblem}
                    className="booking-form"
                  >
                    <input
                      type="hidden"
                      name="id"
                      value={bookingId}
                    />

                    <label>
                      Correction / refund reference
                      <textarea
                        name="note"
                        minLength={3}
                        maxLength={500}
                        required
                      />
                    </label>

                    <label className="booking-check">
                      <input
                        type="checkbox"
                        name="correction_done"
                        value="yes"
                        required
                      />
                      I already completed and checked
                      the correction in Stripe.
                    </label>

                    <button
                      type="submit"
                      className="button button-secondary"
                    >
                      Record correction
                    </button>
                  </form>
                )}
              </article>
            );
          })}
        </details>
      )}

      {!failed &&
        configured &&
        !(view === "filed" && (!filing || attentionFailed)) && visible.length === 0 && (
          <div className="owner-booking-empty">
            <h2>{view === "active" ? "No active requests in this list." : "No bookings in this view."}</h2>
            {view !== "active" && <Link href="/owner/bookings">Back to active bookings</Link>}
          </div>
        )}

      <section className="owner-booking-list">
        {visible.map((request) => {
          const bucket = bookingBucket(request, context);
          const staleQuote = request.status === "quoted" && !quoteHasPaymentWindow(request.quote_expires);
          const ownerLabel = filing?.get(request.id);
          const filedAway = bucket === "filed";
          const bookingNeedsReview = bucket === "review";
          const paymentConcern = attentionFailed || context.attentionIds.has(request.id) || !!request.refund_reason || !!request.reservation_sync_error || (request.status !== "confirmed" && !!request.paid_at);
          const stayStatus =
            airbnbIcs &&
            ["requested", "quoted"].includes(
              request.status,
            )
              ? airbnbStayStatus(
                  airbnbIcs,
                  nightsBetween(
                    request.check_in,
                    request.check_out,
                  ),
                )
              : null;

          const quoteOpen =
            request.status === "quoted" &&
            quoteHasPaymentWindow(
              request.quote_expires,
            );

          const total =
            request.total_cents ?? 0;

          const deposit =
            request.deposit_cents ?? 0;

          const balance =
            total - deposit;

          const quotePath =
            `/book/quote/${request.quote_token}`;

          const quoteMessage =
            messaging?.bookings?.[request.id]?.quote_guest ?? null;

          const messagingReady = Boolean(
            messaging?.readiness.enabled &&
            messaging?.readiness.sender_authorized &&
            messaging?.readiness.provider_connected &&
            messaging?.readiness.public_base_configured,
          );

          return (
            <details
              className={`owner-booking-card owner-booking-${request.status}`}
              key={request.id}
            >
              <summary className="owner-booking-card-head">
                <div>
                  <p className="owner-booking-dates">
                    {request.check_in} →{" "}
                    {request.check_out}
                  </p>

                  <h2>{request.guest_name}</h2>

                  <p>
                    {request.guest_email}
                    {" · "}
                    {request.guests} guest
                    {request.guests === 1
                      ? ""
                      : "s"}
                    {" · "}
                    {request.pets} pet
                    {request.pets === 1
                      ? ""
                      : "s"}
                  </p>
                </div>

                <span
                  className={`owner-booking-status status-${request.status}`}
                >
                  {bookingNeedsReview ? (staleQuote && !paymentConcern ? "Review expired price" : "Needs review") : filedAway ? (ownerLabel === "test" ? "Host marked as test" : "Host marked as junk") : statusLabel(request, stayStatus, quoteMessage, instantEnabled, manualEnabled)}
                </span>
              </summary>

              {mode !== "unknown" && !bookingNeedsReview && !filedAway && bucket !== "history" && <WorkflowRail
                request={request}
                stayStatus={stayStatus}
                quoteMessage={quoteMessage}
                instant={instantEnabled}
              />}

              {bookingNeedsReview && <p className="booking-alert">{staleQuote && !paymentConcern
                ? "The payment window has closed. Check the payment record before releasing the hold."
                : "Check the payment and stay records before confirming this stay or changing availability."}</p>}

              {filing && !attentionFailed && (ownerLabel || canFile(request,context)) && <form action={fileOwnerItem} className="desk-filing-form">
                <fieldset><legend>Owner filing</legend>
                  <input type="hidden" name="id" value={request.id}/>
                  <input type="hidden" name="expected" value={ownerLabel??"inbox"}/>
                  <input type="hidden" name="view" value={view}/>
                  <p>{ownerLabel ? "A host marked this item as " + ownerLabel + "." : "Recognize a test or spam request? File it for both hosts."} Filing never cancels a stay, releases dates or sends email.</p>
                  {ownerLabel ? <button name="filing" value="inbox">Restore to bookings</button> : <>
                    <button name="filing" value="test">File as test</button> <button name="filing" value="junk">File as junk</button></>}
                </fieldset></form>}

              {request.note && (
                <blockquote className="owner-booking-note">
                  {request.note}
                </blockquote>
              )}

              {request.status === "requested" &&
                airbnbCheckFailed && (
                  <p className="booking-alert">
                    Airbnb could not be checked.
                    Refresh before quoting.
                  </p>
                )}

              {request.status === "requested" && !filedAway && !bookingNeedsReview &&
                !airbnbCheckFailed &&
                stayStatus !== "free" && (
                  <p className="booking-alert">
                    Airbnb already shows these dates
                    blocked. Investigate before
                    quoting.
                  </p>
                )}

              {request.status === "requested" && !filedAway && !bookingNeedsReview &&
                !airbnbCheckFailed &&
                stayStatus === "free" &&
                instantEnabled && (
                  <section className="owner-booking-action-panel owner-booking-policy-action">
                    <div className="owner-booking-action-copy">
                      <span>Exception recovery</span>
                      <h3>Apply the booking policy</h3>
                      <p>This request predates automatic pricing. Apply the current governed property policy instead of typing a one-off quote.</p>
                    </div>
                    <form action={autoPriceRequest}>
                      <input type="hidden" name="id" value={request.id} />
                      <button className="button button-primary" type="submit">Apply booking policy</button>
                    </form>
                  </section>
                )}

              {request.status === "requested" && !filedAway && !bookingNeedsReview &&
                !airbnbCheckFailed &&
                stayStatus === "free" &&
                manualEnabled && (
                  <section className="owner-booking-action-panel">
                    <div className="owner-booking-action-copy">
                      <span>Step 2</span>
                      <h3>Price this stay</h3>
                      <p>
                        Enter the exact quote for this
                        guest. Nothing here becomes a
                        property-wide rate.
                      </p>
                    </div>

                    <form
                      action={issueQuote}
                      className="booking-form owner-quote-form"
                    >
                      <input
                        type="hidden"
                        name="id"
                        value={request.id}
                      />

                      <div className="booking-fields owner-price-grid">
                        <label>
                          Nightly
                          <input
                            name="nightly"
                            type="number"
                            min="0.01"
                            max="999999"
                            step="0.01"
                            required
                          />
                        </label>

                        <label>
                          Cleaning
                          <input
                            name="cleaning"
                            type="number"
                            min="0"
                            step="0.01"
                            defaultValue="0"
                            required
                          />
                        </label>

                        <label>
                          Pets
                          <input
                            name="pet"
                            type="number"
                            min="0"
                            step="0.01"
                            defaultValue="0"
                            required
                          />
                        </label>

                        <label>
                          Taxes
                          <input
                            name="tax"
                            type="number"
                            min="0"
                            step="0.01"
                            defaultValue="0"
                            required
                          />
                        </label>

                        <label>
                          Other
                          <input
                            name="other"
                            type="number"
                            min="0"
                            step="0.01"
                            defaultValue="0"
                            required
                          />
                        </label>

                        <label>
                          Other fee name
                          <input
                            name="other_label"
                            maxLength={80}
                          />
                        </label>

                        <label>
                          Deposit due now
                          <input
                            name="deposit"
                            type="number"
                            min="0.01"
                            step="0.01"
                            required
                          />
                        </label>
                      </div>

                      <div className="owner-terms-grid">
                        <label>
                          Cancellation / refund terms
                          <textarea
                            name="cancellation_terms"
                            minLength={20}
                            maxLength={2000}
                            required
                            placeholder="Exact cancellation deadline, refund amount and nonrefundable portion."
                          />
                        </label>

                        <label>
                          Remaining balance terms
                          <textarea
                            name="balance_terms"
                            minLength={20}
                            maxLength={1000}
                            required
                            placeholder="When and how the remaining balance will be collected."
                          />
                        </label>
                      </div>

                      <label className="booking-check">
                        <input
                          name="availability_checked"
                          value="yes"
                          type="checkbox"
                          required
                        />
                        I will block every quoted
                        night on Airbnb immediately
                        after creating this quote.
                      </label>

                      <button
                        className="button button-primary"
                        type="submit"
                      >
                        Create quote & hold dates
                      </button>
                    </form>
                  </section>
                )}

              {[
                "quoted",
                "checkout",
                "confirmed",
              ].includes(request.status) && (
                <section className="owner-booking-quoted">
                  <dl className="owner-booking-money">
                    <div>
                      <dt>Total</dt>
                      <dd>{usd(total)}</dd>
                    </div>

                    <div>
                      <dt>Deposit</dt>
                      <dd>{usd(deposit)}</dd>
                    </div>

                    <div>
                      <dt>Balance</dt>
                      <dd>{usd(balance)}</dd>
                    </div>
                  </dl>

                  {request.balance_terms && (
                    <p className="owner-balance-terms">
                      {request.balance_terms}
                    </p>
                  )}

                  {request.refund_reason && (
                    <p className="booking-alert">
                      Payment needs refund review.
                      This is not a confirmed stay.
                    </p>
                  )}

                  {request.reservation_sync_error && (
                    <p className="booking-alert">
                      Payment is recorded, but the
                      stay record needs attention.
                    </p>
                  )}

                  {instantEnabled && request.status === "quoted" && quoteOpen && !bookingNeedsReview && (
                    <div className="owner-next-step owner-next-step-ready owner-instant-hold">
                      <span>Awaiting payment</span>
                      <strong>The guest can review their price.</strong>
                      <p>Airbnb receives the stayed nights after the deposit is paid and the booking is confirmed.</p>
                      <a className="owner-quote-open" href={quotePath}>Open booking summary ↗</a>
                    </div>
                  )}

                  {manualEnabled && !paymentConcern && request.status === "quoted" &&
                    !quoteOpen && (
                      <div className="owner-next-step owner-next-step-warn">
                        <span>Quote expired</span>
                        <strong>
                          Release this hold before
                          changing Airbnb.
                        </strong>
                      </div>
                    )}

                  {manualEnabled && !paymentConcern && request.status === "quoted" &&
                    quoteOpen &&
                    airbnbCheckFailed && (
                      <div className="owner-next-step owner-next-step-warn">
                        <span>Step 3</span>
                        <strong>
                          Airbnb block cannot be
                          verified yet.
                        </strong>
                        <p>
                          Do not send the quote.
                          Refresh once the calendar
                          source is available.
                        </p>
                      </div>
                    )}

                  {manualEnabled && !paymentConcern && request.status === "quoted" &&
                    quoteOpen &&
                    !airbnbCheckFailed &&
                    stayStatus === "conflict" && (
                      <div className="owner-next-step owner-next-step-danger">
                        <span>Conflict</span>
                        <strong>
                          Airbnb shows a reservation
                          or unknown block.
                        </strong>
                        <p>
                          Do not send this quote.
                          Investigate these dates.
                        </p>
                      </div>
                    )}

                  {manualEnabled && !paymentConcern && request.status === "quoted" &&
                    quoteOpen &&
                    !airbnbCheckFailed &&
                    stayStatus !==
                      "owner-blocked" &&
                    stayStatus !==
                      "conflict" && (
                      <div className="owner-next-step">
                        <span>Step 3</span>
                        <strong>
                          Block the stay on Airbnb.
                        </strong>
                        <p>
                          Block every quoted night,
                          wait for the Airbnb calendar
                          to update, then refresh this
                          page.
                        </p>
                      </div>
                    )}

                  {manualEnabled && !paymentConcern && request.status === "quoted" &&
                    quoteOpen &&
                    !airbnbCheckFailed &&
                    stayStatus ===
                      "owner-blocked" && (
                      <div className="owner-next-step owner-next-step-ready">
                        <span>
                          Airbnb block verified
                        </span>

                        <strong>
                          Quote is ready for the guest.
                        </strong>

                        <QuoteLinkActions
                          id={request.id}
                          path={quotePath}
                          deliveryStatus={quoteMessage?.status}
                          providerAccepted={quoteMessage?.provider_accepted}
                          holdReason={quoteMessage?.hold_reason}
                          messagingReady={messagingReady}
                        />
                      </div>
                    )}

                  {request.status === "checkout" && (
                    <div className="owner-next-step owner-next-step-paying">
                      <span>Checkout</span>
                      <strong>
                        Guest opened payment.
                      </strong>
                      <p>
                        A checkout is not a deposit. Verify the payment before changing the Airbnb calendar.
                      </p>
                    </div>
                  )}

                  {request.status ===
                    "confirmed" && !bookingNeedsReview && (
                    <div className="owner-next-step owner-next-step-confirmed">
                      <span>Confirmed</span>
                      <strong>
                        Deposit verified.
                      </strong>
                      <p>
                        PJ owns the confirmed stay
                        record and payment evidence.
                      </p>
                    </div>
                  )}

                  <p className="owner-quote-expiry">
                    Quote expiration:{" "}
                    {request.quote_expires
                      ? `${new Date(
                          request.quote_expires,
                        ).toLocaleString("en-US", {
                          timeZone:
                            "America/New_York",
                        })} ET`
                      : "—"}
                  </p>

                  {["quoted","checkout"].includes(request.status) && !paymentConcern && !attentionFailed && mode !== "unknown" && (
                    <form
                      action={releaseQuote}
                      className="owner-release-form"
                    >
                      <input
                        type="hidden"
                        name="id"
                        value={request.id}
                      />

                      <button
                        className="button button-secondary"
                        type="submit"
                      >
                        Release unpaid hold
                      </button>
                    </form>
                  )}
                </section>
              )}

              {request.status === "expired" && (
                <div className="owner-next-step owner-next-step-warn">
                  <strong>Expired hold.</strong>
                  <p>
                    The hold has ended. A paid stay or another reservation may still cover these dates.
                  </p>
                </div>
              )}

              {request.status === "declined" && (
                <div className="owner-next-step">
                  <strong>Request closed.</strong>
                </div>
              )}
            </details>
          );
        })}
      </section>
    </main>
  );
}
