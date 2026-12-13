import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { findQuote, findRentalAgreement, openRentalAgreement, hostContactHref, publicError, type RentalAgreement } from '@/lib/booking-db';
import { RENTAL_AGREEMENT, agreementTemplate, rentalAgreementEnabled } from '@/lib/rental-agreement.mjs';
import { signAgreement } from './actions';
import { PrintButton } from './PrintButton';

export const metadata: Metadata = { title: 'Rental agreement', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const SIGNABLE = ['quoted', 'checkout', 'confirmed'];

function stayDate(day: string, withYear = false) {
  return new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' });
}

function signedAt(iso: string | null) {
  return iso ? new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', dateStyle: 'long', timeStyle: 'short' }) + ' ET' : '';
}

function Unavailable({ token }: { token: string }) {
  return <main id="main-content" className="content-section booking-page agreement-page">
    <p className="eyebrow">The Lodge at Kendall Pond</p>
    <h1>The rental agreement is not available right now.</h1>
    <p>Nothing has been signed. Please try again later or contact your hosts.</p>
    <p><Link href={`/book/quote/${token}`}>← Back to your stay</Link> · <a href={hostContactHref()}>Contact Nate &amp; Allie</a></p>
  </main>;
}

export default async function AgreementPage({ params, searchParams }: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string; signed?: string }>;
}) {
  const { token } = await params;
  const { error, signed } = await searchParams;
  if (!rentalAgreementEnabled() || !/^[0-9a-f-]{36}$/i.test(token)) notFound();
  let agreement: RentalAgreement | null = null;
  try {
    const quote = await findQuote(token);
    if (!quote || !SIGNABLE.includes(quote.status)) notFound();
    agreement = (await findRentalAgreement(token))?.agreement ?? null;
    // Opening is idempotent: PJ returns the same text, or supersedes an unsigned
    // older version. A signed agreement never changes.
    if (agreement?.status !== 'signed') agreement = await openRentalAgreement(token, agreementTemplate());
  } catch (problem) {
    if (problem && typeof problem === 'object' && 'digest' in problem) throw problem;
    return <Unavailable token={token} />;
  }
  if (!agreement) return <Unavailable token={token} />;
  const isSigned = agreement.status === 'signed';
  const clauses = agreement.body.split(/\n{2,}/);
  return <main id="main-content" className="content-section booking-page agreement-page">
    <p className="eyebrow">The Lodge at Kendall Pond</p>
    <h1>{agreement.title}</h1>
    <p>{agreement.guest_name} · {stayDate(agreement.check_in)}–{stayDate(agreement.check_out, true)} · {agreement.guests} {agreement.guests === 1 ? 'guest' : 'guests'}</p>
    {RENTAL_AGREEMENT.draft && !isSigned && <p className="booking-alert" role="note">Draft for the hosts to review. Not for signing yet.</p>}
    {signed && isSigned && <p className="booking-alert" role="status">Signed. Keep a copy for your records.</p>}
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
            <div><dt>Signed on</dt><dd>{signedAt(agreement.signed_at)}</dd></div>
            <div><dt>Agreed to sign electronically</dt><dd>{signedAt(agreement.consent_at)}</dd></div>
          </dl>
          <p className="booking-fine">Seal: <code>{agreement.seal_hash}</code></p>
          <p className="booking-fine">The seal covers this exact text, your name, the times above and the record of each step. If anything changed, the seal would no longer match.</p>
          <div className="agreement-actions">
            <a className="button button-primary" href={`/book/quote/${token}/agreement/pdf`} rel="noreferrer">Download signed PDF</a>
            <PrintButton />
          </div>
        </> : <form action={signAgreement} className="booking-form">
          <input type="hidden" name="token" value={token} />
          <input type="hidden" name="agreement_id" value={agreement.id} />
          <input type="hidden" name="body_sha256" value={agreement.body_sha256} />
          <label className="booking-check"><input type="checkbox" name="consent" value="yes" required /> {agreement.consent_text}</label>
          <label className="booking-check"><input type="checkbox" name="intent" value="yes" required /> I have read this rental agreement and I mean to sign it.</label>
          <label>Type your full name to sign
            <input name="signer_name" type="text" autoComplete="name" required minLength={2} maxLength={120} />
          </label>
          <button className="button button-primary" type="submit" disabled={RENTAL_AGREEMENT.draft}>Sign the agreement</button>
          <p className="booking-fine">Your typed name is your signature. We record when you agreed, when you signed, and the browser you used.</p>
        </form>}
      </section>
    </div>
    <p className="agreement-actions"><Link href={`/book/quote/${token}`}>← Back to your stay</Link> · <a href={hostContactHref()}>Contact Nate &amp; Allie</a></p>
  </main>;
}
