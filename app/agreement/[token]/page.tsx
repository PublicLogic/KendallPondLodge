import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BookingServiceError, openAirbnbAgreement, publicError, type RentalAgreement } from '@/lib/booking-db';
import { AGREEMENT_LINK } from '@/lib/pj-booking-client.mjs';
import { AIRBNB_RENTAL_AGREEMENT, rentalAgreementEnabled } from '@/lib/rental-agreement.mjs';
import { PrintButton } from '@/app/book/quote/[token]/agreement/PrintButton';
import { signAirbnbAgreement } from './actions';

/*
 * The signing page for an Airbnb stay. It is reached only from a link the hosts paste into the
 * Airbnb message thread, so it carries nothing but the agreement: no site header or footer, no
 * booking offer, no payment, no account. The link token is checked by PuddleJumper.
 */
export const metadata: Metadata = {
  title: 'Rental agreement',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};
export const dynamic = 'force-dynamic';

const CLOSED: Record<string, string> = {
  link_expired: 'This agreement link has expired.',
  agreement_cancelled: 'This reservation was cancelled, so there is nothing to sign.',
  link_replaced: 'This agreement was replaced by a newer version.',
};

function stayDate(day: string, withYear = false) {
  return new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' });
}

function at(iso: string | null | undefined) {
  return iso ? new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', dateStyle: 'long', timeStyle: 'short' }) + ' ET' : '';
}

function Closed({ message }: { message: string }) {
  return <main id="main-content" className="content-section booking-page agreement-page agreement-standalone">
    <p className="eyebrow">The Lodge at Kendall Pond</p>
    <h1>{message}</h1>
    <p>Nothing was signed. If you have a question, please message your hosts in your Airbnb conversation.</p>
  </main>;
}

export default async function AirbnbAgreementPage({ params, searchParams }: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string; signed?: string }>;
}) {
  const { token } = await params;
  const { error, signed } = await searchParams;
  if (!rentalAgreementEnabled() || !AGREEMENT_LINK.test(token)) notFound();
  let agreement: RentalAgreement;
  try {
    agreement = await openAirbnbAgreement(token);
  } catch (problem) {
    if (problem && typeof problem === 'object' && 'digest' in problem) throw problem;
    if (problem instanceof BookingServiceError && problem.code === 'not_found') notFound();
    const code = problem instanceof BookingServiceError ? problem.code : '';
    return <Closed message={CLOSED[code] ?? 'The rental agreement is not available right now.'} />;
  }
  const isSigned = agreement.status === 'signed';
  const clauses = agreement.body.split(/\n{2,}/);
  return <main id="main-content" className="content-section booking-page agreement-page agreement-standalone">
    <p className="eyebrow">The Lodge at Kendall Pond</p>
    <h1>{agreement.title}</h1>
    <p>Airbnb reservation{agreement.reservation_ref ? ` ${agreement.reservation_ref}` : ''} · {stayDate(agreement.check_in)}–{stayDate(agreement.check_out, true)}</p>
    {agreement.optional && agreement.amenity && <p className="booking-alert" role="note">
      This agreement covers the {agreement.amenity} only. Your stay doesn’t depend on signing it.
    </p>}
    {AIRBNB_RENTAL_AGREEMENT.draft && !isSigned && <p className="booking-alert" role="note">Draft for the hosts to review. Not for signing yet.</p>}
    {signed && isSigned && <p className="booking-alert" role="status">Signed. Download or print a copy for your records.</p>}
    {error && !isSigned && <p className="booking-alert" role="alert">{publicError(error)}</p>}
    <div className="booking-grid agreement-grid">
      <section className="booking-panel agreement-text" aria-labelledby="agreement-terms">
        <h2 id="agreement-terms">The agreement</h2>
        {clauses.map((clause, i) => <p key={i}>{clause}</p>)}
        <p className="booking-fine">Version {agreement.template_version}. Fingerprint (SHA-256): <code>{agreement.body_sha256}</code></p>
      </section>
      <section className="booking-panel agreement-sign" aria-labelledby="agreement-signature">
        <h2 id="agreement-signature">{isSigned ? 'Signed copy' : 'Sign'}</h2>
        {isSigned ? <>
          <dl className="booking-totals">
            <div><dt>Signed by</dt><dd>{agreement.signer_name}</dd></div>
            <div><dt>Signed on</dt><dd>{at(agreement.signed_at)}</dd></div>
            <div><dt>Agreed to sign electronically</dt><dd>{at(agreement.consent_at)}</dd></div>
          </dl>
          <p className="booking-fine">Seal: <code>{agreement.seal_hash}</code></p>
          <p className="booking-fine">The seal covers this exact text, your name, the times above, the reservation and the record of each step.</p>
          <div className="agreement-actions">
            <a className="button button-primary" href={`/agreement/${token}/pdf`} rel="noreferrer">Download signed PDF</a>
            <PrintButton />
          </div>
        </> : <form action={signAirbnbAgreement} className="booking-form">
          <input type="hidden" name="token" value={token} />
          <input type="hidden" name="agreement_id" value={agreement.id} />
          <input type="hidden" name="body_sha256" value={agreement.body_sha256} />
          <label className="booking-check"><input type="checkbox" name="consent" value="yes" required /> {agreement.consent_text}</label>
          <label className="booking-check"><input type="checkbox" name="intent" value="yes" required /> I have read this rental agreement and I mean to sign it.</label>
          <label>Type your full name to sign
            <input name="signer_name" type="text" autoComplete="name" required minLength={2} maxLength={120} />
          </label>
          <button className="button button-primary" type="submit" disabled={AIRBNB_RENTAL_AGREEMENT.draft}>Sign the agreement</button>
          <p className="booking-fine">Your typed name is your signature. We record when you agreed, when you signed, and the browser you used. This link works until your stay ends{agreement.link_expires_at ? ` (${at(agreement.link_expires_at)})` : ''}.</p>
        </form>}
      </section>
    </div>
    <p className="booking-fine">Questions? Message your hosts in your Airbnb conversation.</p>
  </main>;
}
