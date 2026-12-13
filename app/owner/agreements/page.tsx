import type { Metadata } from 'next';
import { bookingConfigured, outstandingAgreements, publicError, type HouseRulesView, type OutstandingAgreements, type OutstandingAgreement } from '@/lib/booking-db';
import { requireKplOwner } from '@/lib/require-kpl-owner';
import { AIRBNB_EXCEPTION_LABELS, AIRBNB_POLICY_DEFAULTS, AIRBNB_RENTAL_AGREEMENT, agreementHoldLabel, rentalAgreementEnabled } from '@/lib/rental-agreement.mjs';
import { AIRBNB_AGREE_PHRASE, AIRBNB_HOUSE_RULES, AIRBNB_REQUEST_REPLY } from '@/lib/airbnb-house-rules.mjs';
import { markMessageSent, markRulesAgreed, retireAirbnbPolicy, saveAirbnbPolicy } from './actions';

export const metadata: Metadata = { title: 'Agreements', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const KIND: Record<string, string> = { request: 'First request', reminder_1: 'Reminder, 3 days out', reminder_2: 'Reminder, day before' };
const STATUS: Record<string, string> = {
  policy_saved: 'Airbnb agreement saved.',
  policy_retired: 'Airbnb agreements stopped. Unsigned ones were cancelled.',
  marked_sent: 'Marked as sent.',
  rules_agreed: 'Recorded that the guest agreed to the house rules.',
};

function day(value: string | null) {
  return value ? new Date(value.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '';
}
function when(iso: string | null) {
  return iso ? new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET' : '';
}

function Row({ item }: { item: OutstandingAgreement }) {
  const who = item.guest_name ?? (item.reservation_ref ? `Airbnb ${item.reservation_ref}` : 'Guest');
  return <li className="owner-control-card">
    <div className="owner-card-head">
      <div>
        <p className="eyebrow">{item.channel === 'airbnb' ? 'Airbnb stay' : 'Direct booking'}</p>
        <h3>{who} · {day(item.check_in)}–{day(item.check_out)}</h3>
      </div>
      <strong>{item.status === 'signed' ? `Signed ${when(item.signed_at)}` : item.opened ? 'Opened, not signed' : 'Not opened'}</strong>
    </div>
    {item.channel === 'direct' && item.status === 'issued' && <p className="owner-card-lead">The guest signs on their quote page before paying. Nothing to send.</p>}
    {item.deliveries.length > 0 && <ul className="owner-agreement-messages">
      {item.deliveries.map(d => <li key={d.id}>
        <strong>{KIND[d.kind] ?? d.kind}</strong> · due {when(d.due_at)} · {
          d.status === 'sent' ? `sent ${when(d.sent_at)}`
          : d.status === 'cancelled' ? 'cancelled'
          : d.status === 'held' ? agreementHoldLabel(d.hold_reason)
          : 'ready to send'}
        {d.status === 'ready' && d.message && <form action={markMessageSent} className="booking-form">
          <label>Paste this into the guest’s Airbnb message thread, then mark it sent.
            <textarea readOnly rows={6} defaultValue={d.message} />
          </label>
          <input type="hidden" name="delivery_id" value={d.id} />
          <button className="button" type="submit">I sent it in Airbnb</button>
        </form>}
      </li>)}
    </ul>}
  </li>;
}

function HouseRules({ view }: { view: HouseRulesView | undefined }) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  return <section className="owner-control-card" aria-labelledby="house-rules-title">
    <div className="owner-card-head">
      <div><p className="eyebrow">Airbnb</p><h2 id="house-rules-title">House rules on Airbnb</h2></div>
      <strong>{view ? `${view.counts.agreed} of ${view.counts.upcoming} agreed` : 'Not connected'}</strong>
    </div>
    <p className="owner-card-lead">
      Every Airbnb guest agrees to these rules in Airbnb. With Instant Book off, reply to each booking request with the message below,
      accept once the guest answers “{AIRBNB_AGREE_PHRASE}”, then mark it here. PuddleJumper keeps the record with this exact text.
      {AIRBNB_HOUSE_RULES.draft ? ' Draft text: paste it into the listing only after your review.' : ''}
    </p>
    <details>
      <summary>Text for the listing’s Additional rules ({AIRBNB_HOUSE_RULES.version})</summary>
      <textarea readOnly rows={14} defaultValue={AIRBNB_HOUSE_RULES.text} aria-label="House rules text for the Airbnb listing" />
    </details>
    <details>
      <summary>Reply to a booking request, before you accept</summary>
      <textarea readOnly rows={5} defaultValue={AIRBNB_REQUEST_REPLY} aria-label="Reply to a booking request" />
    </details>
    {view && view.reservations.length > 0 && <ul className="owner-agreement-list">
      {view.reservations.map(r => <li key={r.reservation_id} className="owner-control-card">
        <div className="owner-card-head">
          <h3>{r.guest_name ?? (r.reservation_ref ? `Airbnb ${r.reservation_ref}` : 'Airbnb guest')} · {day(r.check_in)}–{day(r.check_out)}</h3>
          <strong>{r.acknowledged ? `Agreed ${day(r.acknowledged.acknowledged_on)}` : 'Not agreed yet'}</strong>
        </div>
        {r.acknowledged && r.acknowledged.rules_version !== AIRBNB_HOUSE_RULES.version && <p className="booking-fine">Agreed to an earlier version ({r.acknowledged.rules_version}).</p>}
        {(!r.acknowledged || r.acknowledged.rules_version !== AIRBNB_HOUSE_RULES.version) && <form action={markRulesAgreed} className="booking-form">
          <input type="hidden" name="reservation_id" value={r.reservation_id} />
          <label>Day the guest agreed in Airbnb
            <input type="date" name="acknowledged_on" defaultValue={today} max={today} />
          </label>
          <button className="button" type="submit">The guest agreed in Airbnb</button>
        </form>}
      </li>)}
    </ul>}
    {view && view.reservations.length === 0 && <p>No upcoming Airbnb reservations.</p>}
    {view && !view.chain.valid && <p className="booking-alert" role="alert">The house rules record doesn’t check out. Don’t rely on it until it’s looked at.</p>}
  </section>;
}

export default async function AgreementsPage({ searchParams }: { searchParams: Promise<{ error?: string; status?: string }> }) {
  await requireKplOwner('/owner/agreements');
  const { error, status } = await searchParams;
  let data: OutstandingAgreements | null = null;
  let problem = '';
  if (bookingConfigured()) {
    try { data = await outstandingAgreements(); } catch { problem = 'PuddleJumper didn’t answer. Try again in a minute.'; }
  } else {
    problem = 'PuddleJumper isn’t connected, so there are no agreements to show.';
  }
  const airbnb = data?.airbnb;
  const policy = airbnb?.policy ?? null;
  const unsigned = data?.agreements.filter(a => a.status === 'issued') ?? [];
  const signed = data?.agreements.filter(a => a.status === 'signed') ?? [];

  return <main id="main-content" className="owner-settings-page owner-agreements-page">
    <header className="owner-page-head">
      <div>
        <p className="eyebrow">Lodge operations</p>
        <h1>Agreements</h1>
        <p className="owner-page-intro">
          Rental agreements for direct and Airbnb stays, signed on the Lodge site and sealed in PuddleJumper.
          Nothing on this page messages a guest. Airbnb messages are pasted into Airbnb by you.
        </p>
      </div>
      <div className="owner-page-context">
        <span>Signing page</span>
        <strong>{rentalAgreementEnabled() ? 'On' : 'Off'}{AIRBNB_RENTAL_AGREEMENT.draft ? ' · draft text' : ''}</strong>
      </div>
    </header>

    {status && STATUS[status] && <p className="booking-alert" role="status">{STATUS[status]}</p>}
    {error && <p className="booking-alert" role="alert">{publicError(error)}</p>}
    {problem && <p className="booking-alert" role="alert">{problem}</p>}

    {data && <section className="owner-status-board" aria-labelledby="agreement-counts">
      <div className="owner-status-head"><div><p className="eyebrow">Outstanding</p><h2 id="agreement-counts">Unsigned agreements</h2></div></div>
      <div className="owner-status-grid">
        <div className="owner-status-item"><span className="owner-status-label">Unsigned</span><strong>{data.counts.unsigned}</strong></div>
        <div className="owner-status-item"><span className="owner-status-label">Direct</span><strong>{data.counts.unsigned_direct}</strong></div>
        <div className="owner-status-item"><span className="owner-status-label">Airbnb</span><strong>{data.counts.unsigned_airbnb}</strong></div>
        <div className="owner-status-item"><span className="owner-status-label">Messages ready</span><strong>{data.counts.ready_messages}</strong></div>
      </div>
    </section>}

    {data && <section aria-labelledby="unsigned-title">
      <h2 id="unsigned-title">Waiting for a signature</h2>
      {unsigned.length ? <ul className="owner-agreement-list">{unsigned.map(item => <Row key={item.id} item={item} />)}</ul>
        : <p>Every current agreement is signed.</p>}
      {signed.length > 0 && <>
        <h2>Signed in the last 30 days</h2>
        <ul className="owner-agreement-list">{signed.map(item => <Row key={item.id} item={item} />)}</ul>
      </>}
    </section>}

    {data && <HouseRules view={data.house_rules} />}

    {airbnb && <section className="owner-control-card" aria-labelledby="airbnb-gate">
      <div className="owner-card-head">
        <div><p className="eyebrow">Airbnb</p><h2 id="airbnb-gate">Airbnb agreement and gate</h2></div>
        <strong>{airbnb.hold_reason ? 'Held' : 'Open'}</strong>
      </div>
      <p className="owner-card-lead">
        {airbnb.hold_reason ? agreementHoldLabel(airbnb.hold_reason) : 'Ready messages appear above for you to paste into Airbnb.'}
        {' '}Airbnb allows a separate agreement for stays booked on or after Nov 20, 2026 only under one of its exceptions, with the terms in the listing’s Host contract section before booking. An insurer’s requirement is not one of them.
      </p>
      {policy && <p className="booking-fine">Published {when(policy.created_at)}: {policy.title}, version {policy.template_version}.
        Exception: {policy.airbnb_exception ? (AIRBNB_EXCEPTION_LABELS as Record<string, string>)[policy.airbnb_exception] ?? policy.airbnb_exception : 'none recorded'}.
        {policy.listing_disclosed_at ? ` Marked as added to the listing ${when(policy.listing_disclosed_at)}.` : ' Not marked as added to the listing.'}</p>}
      <form action={saveAirbnbPolicy} className="booking-form">
        <label>Which Airbnb exception applies
          <select name="airbnb_exception" defaultValue={policy ? policy.airbnb_exception ?? '' : AIRBNB_POLICY_DEFAULTS.airbnb_exception}>
            <option value="">None yet (records only, nothing goes out)</option>
            {Object.entries(AIRBNB_EXCEPTION_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label>Why it applies (the law, rule or amenity, in a sentence)
          <textarea name="exception_basis" rows={2} maxLength={500} defaultValue={policy ? policy.exception_basis ?? '' : AIRBNB_POLICY_DEFAULTS.exception_basis} />
        </label>
        <label>Optional amenity it covers, if that is the exception
          <input name="amenity" type="text" maxLength={80} defaultValue={policy ? policy.amenity ?? '' : AIRBNB_POLICY_DEFAULTS.amenity} />
        </label>
        <label>Shortest stay it covers, for the 28-night exception
          <input name="min_nights" type="number" min={28} max={365} defaultValue={policy?.min_nights ?? ''} />
        </label>
        <label className="booking-check"><input type="checkbox" name="listing_disclosed" value="yes" defaultChecked={Boolean(policy?.listing_disclosed_at)} /> I added this agreement’s text to the listing’s Host contract section on Airbnb.</label>
        <button className="button button-primary" type="submit">Save the Airbnb agreement</button>
        <p className="booking-fine">Saving publishes the current Airbnb text ({AIRBNB_RENTAL_AGREEMENT.version}). Unsigned agreements on an older version are replaced.</p>
      </form>
      {policy && <form action={retireAirbnbPolicy}><button className="button" type="submit">Stop Airbnb agreements</button></form>}
      {airbnb.native_fallback && <details>
        <summary>Airbnb-only fallback (no link)</summary>
        <p>Text for the listing’s Host contract section:</p>
        <textarea readOnly rows={8} defaultValue={airbnb.native_fallback.host_contract_text} />
        <p>A scheduled message you can set up in Airbnb, with no link:</p>
        <textarea readOnly rows={4} defaultValue={airbnb.native_fallback.scheduled_message_text} />
      </details>}
    </section>}
  </main>;
}
