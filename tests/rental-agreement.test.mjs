import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AGREEMENT_LINK, PjBookingClient, publicError } from '../lib/pj-booking-client.mjs';
import { AIRBNB_HOUSE_RULES } from '../lib/airbnb-house-rules.mjs';
import { AIRBNB_EXCEPTION_LABELS, AIRBNB_POLICY_DEFAULTS, AIRBNB_RENTAL_AGREEMENT, RENTAL_AGREEMENT, agreementHoldLabel, agreementTemplate, rentalAgreementEnabled } from '../lib/rental-agreement.mjs';

const TOKEN = '20000000-0000-4000-8000-000000000002';
const AGREEMENT = '30000000-0000-4000-8000-000000000003';
const HASH = 'a'.repeat(64);

function fakeClient() {
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push({ url, method: init.method, csrf: init.headers['X-PuddleJumper-Request'], body: init.body ? JSON.parse(init.body) : null });
    return new Response(JSON.stringify({ success: true, data: { ok: true } }), { status: 200 });
  };
  return { seen, client: new PjBookingClient({ baseUrl: 'https://pj.example.test/api/stayos/booking', key: 'k'.repeat(40), fetchImpl }) };
}

test('agreement calls stay on the closed route map with the quote token in the body', async () => {
  const { seen, client } = fakeClient();
  await client.openAgreement(TOKEN, agreementTemplate());
  await client.agreement(TOKEN);
  await client.signAgreement(TOKEN, { agreement_id: AGREEMENT, body_sha256: HASH, consent: true, intent: true, signer_name: 'Pat Guest', client: { ip: '203.0.113.7', user_agent: 'x' } });
  await client.agreementProof(AGREEMENT);
  assert.deepEqual(seen.map(s => [s.method, new URL(s.url).pathname]), [
    ['POST', '/api/stayos/booking/agreements/open'],
    ['POST', '/api/stayos/booking/agreements/lookup'],
    ['POST', '/api/stayos/booking/agreements/sign'],
    ['GET', `/api/stayos/booking/booking-requests/${AGREEMENT}/agreements`],
  ]);
  assert.ok(seen.every(s => !s.url.includes(TOKEN)));
  assert.equal(seen[0].csrf, 'true');
  assert.equal(seen[0].body.quote_token, TOKEN);
  assert.deepEqual(Object.keys(seen[0].body.template).sort(), ['body', 'consent_text', 'key', 'title', 'version']);
  assert.equal(seen[2].body.consent, true);
  await assert.rejects(client.request('/agreements/delete', { method: 'POST' }), e => e.code === 'invalid_route');
  await assert.rejects(client.request('/agreements/sign'), e => e.code === 'invalid_route');
});

test('signing refuses anything but strict booleans, a UUID and a SHA-256 before calling PJ', async () => {
  const { seen, client } = fakeClient();
  await assert.rejects(client.signAgreement(TOKEN, { agreement_id: 'nope', body_sha256: HASH }), e => e.code === 'invalid_request');
  await assert.rejects(client.signAgreement(TOKEN, { agreement_id: AGREEMENT, body_sha256: 'short' }), e => e.code === 'invalid_request');
  await client.signAgreement(TOKEN, { agreement_id: AGREEMENT, body_sha256: HASH, consent: 'yes', intent: 1, signer_name: 'Pat' });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].body.consent, false);
  assert.equal(seen[0].body.intent, false);
});

test('the agreement stays off until enabled and is free of private or wrong details', () => {
  assert.equal(rentalAgreementEnabled({}), false);
  assert.equal(rentalAgreementEnabled({ KPL_RENTAL_AGREEMENT_ENABLED: 'true' }), true);
  assert.equal(RENTAL_AGREEMENT.draft, false);
  const text = RENTAL_AGREEMENT.body + RENTAL_AGREEMENT.consent_text;
  assert.doesNotMatch(text, /\bpool\b/i);
  assert.doesNotMatch(text, /\d+\s+\w+\s+(road|rd|street|st|lane|ln|avenue|ave)\b/i);
  assert.match(RENTAL_AGREEMENT.consent_text, /paper copy/);
  assert.match(RENTAL_AGREEMENT.consent_text, /withdraw/);
  assert.ok(RENTAL_AGREEMENT.body.length >= 20 && RENTAL_AGREEMENT.body.length <= 24000);
  assert.match(RENTAL_AGREEMENT.key, /^[a-z0-9][a-z0-9-]{0,63}$/);
  const action = readFileSync(new URL('../app/book/quote/[token]/agreement/actions.ts', import.meta.url), 'utf8');
  assert.match(action, /RENTAL_AGREEMENT\.draft\) redirect/);
});

test('the owner\'s wording fills every clause in the direct agreement, adopted Dec 13', () => {
  for (const agreement of [RENTAL_AGREEMENT]) {
    assert.equal(agreement.version, '2026-12-13');
    assert.equal(agreement.draft, false);
    assert.doesNotMatch(agreement.body, /PLACEHOLDER/);
    assert.match(agreement.body, /5\. Pond, Dock and Hot Tub Safety\. Guests acknowledge/);
    assert.match(agreement.body, /Children under five may not use the hot tub\./);
    assert.match(agreement.body, /accessing pond ice/);
    assert.match(agreement.body, /Guests must secure the hot tub cover after each use\./);
    assert.match(agreement.body, /Nothing in this agreement limits liability that cannot lawfully be excluded\.\n\n6\. Damage\./);
    assert.match(agreement.body, /PublicLogic LLC, a Massachusetts limited liability company doing business as Kendall Pond Lodge/);
    assert.match(agreement.body, /Nathan R\. Boudreau signs for the LLC as an authorized member/);
    assert.match(agreement.body, /leave by 10 PM\. No parties or events\./);
    assert.match(agreement.body, /No security deposit is held\./);
    assert.match(agreement.body, /within 14 days of checkout/);
    assert.match(agreement.body, /never left alone in the hot tub area or on the dock/);
    assert.match(agreement.body, /the remaining nights are not refunded\./);
    assert.match(agreement.body, /courts in Worcester County, Massachusetts\./);
    assert.doesNotMatch(agreement.body, /\bpool\b/i);
  }
});

test('guests see plain messages for every agreement refusal', () => {
  for (const code of ['agreement_required', 'agreement_changed', 'consent_required', 'intent_required', 'name_required', 'agreement_draft']) {
    assert.notEqual(publicError(code), publicError('unknown_code'), code);
  }
});

const LINK = `${AGREEMENT}.${'A'.repeat(43)}`;
const DELIVERY = '40000000-0000-4000-8000-000000000004';
const RESERVATION = '50000000-0000-4000-8000-000000000005';
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('Airbnb and owner agreement calls stay on the closed route map, link token in the body only', async () => {
  const { seen, client } = fakeClient();
  await client.agreementPdf(TOKEN);
  await client.openAgreementLink(LINK);
  await client.signAgreementLink(LINK, { agreement_id: AGREEMENT, body_sha256: HASH, consent: true, intent: true, signer_name: 'Pat Guest' });
  await client.agreementLinkPdf(LINK);
  await client.outstandingAgreements();
  await client.agreementRecord(AGREEMENT);
  await client.markAgreementMessageSent(DELIVERY);
  await client.airbnbAgreementPolicy();
  await client.publishAirbnbAgreementPolicy({ template: agreementTemplate(AIRBNB_RENTAL_AGREEMENT), airbnb_exception: 'optional_amenity', exception_basis: 'Hot tub only', amenity: 'hot tub', listing_disclosed: true });
  await client.retireAirbnbAgreementPolicy();
  await client.markHouseRulesAgreed(RESERVATION, { rules: AIRBNB_HOUSE_RULES, acknowledged_on: '2026-12-12' });
  assert.deepEqual(seen.map(s => [s.method, new URL(s.url).pathname.replace('/api/stayos/booking', '')]), [
    ['POST', '/agreements/pdf'],
    ['POST', '/agreements/link/open'],
    ['POST', '/agreements/link/sign'],
    ['POST', '/agreements/link/pdf'],
    ['GET', '/agreements/outstanding'],
    ['GET', `/agreements/${AGREEMENT}/proof`],
    ['POST', `/agreements/deliveries/${DELIVERY}/sent`],
    ['GET', '/agreements/airbnb/policy'],
    ['POST', '/agreements/airbnb/policy'],
    ['POST', '/agreements/airbnb/policy/retire'],
    ['POST', `/agreements/house-rules/${RESERVATION}/agreed`],
  ]);
  assert.deepEqual(seen[10].body, { rules: { key: AIRBNB_HOUSE_RULES.key, version: AIRBNB_HOUSE_RULES.version, text: AIRBNB_HOUSE_RULES.text }, acknowledged_on: '2026-12-12', recorded_by: 'kpl:owner' });
  assert.ok(seen.every(s => !s.url.includes(LINK) && !s.url.includes(TOKEN)));
  assert.equal(seen[1].body.link_token, LINK);
  assert.equal(seen[8].body.airbnb_exception, 'optional_amenity');
  assert.equal(seen[8].body.listing_disclosed, true);
  assert.ok(seen.filter(s => s.method === 'POST').every(s => s.csrf === 'true'));
  // Nothing on the map can send, delete or move money.
  for (const path of ['/agreements/deliveries/send', '/agreements/airbnb/send', `/agreements/${AGREEMENT}`, '/agreements/link/../open']) {
    await assert.rejects(client.request(path, { method: 'POST' }), e => e.code === 'invalid_route', path);
  }
  await assert.rejects(client.request('/agreements/outstanding', { method: 'POST' }), e => e.code === 'invalid_route');
});

test('a malformed Airbnb link never reaches PJ', async () => {
  const { seen, client } = fakeClient();
  for (const bad of ['', AGREEMENT, `${AGREEMENT}.short`, `${AGREEMENT}.${'A'.repeat(42)}!`, `../${LINK}`, null]) {
    await assert.rejects(client.openAgreementLink(bad), e => e.code === 'not_found');
    await assert.rejects(client.agreementLinkPdf(bad), e => e.code === 'not_found');
  }
  await assert.rejects(client.markAgreementMessageSent('nope'), e => e.code === 'invalid_request');
  await assert.rejects(client.markHouseRulesAgreed('../nope', { rules: AIRBNB_HOUSE_RULES }), e => e.code === 'invalid_request');
  assert.equal(seen.length, 0);
  assert.match(LINK, AGREEMENT_LINK);
});

test('the Airbnb form holds the house rules for guests and visitors, and signing only unlocks the hot tub, dock and pond', () => {
  const a = AIRBNB_RENTAL_AGREEMENT;
  assert.equal(a.draft, false);
  assert.equal(a.version, '2026-12-14-airbnb');
  assert.match(a.title, /^House rules and waterfront agreement/);
  assert.notEqual(a.key, RENTAL_AGREEMENT.key);
  const text = a.body + a.consent_text;
  assert.doesNotMatch(text, /quote page/i);
  assert.doesNotMatch(text, /PLACEHOLDER/);
  // Optional amenity: the stay never depends on signing, and the rules apply through Airbnb either way.
  assert.match(a.body, /The hot tub, the dock and the pond are optional amenities\. The stay does not depend on signing this agreement/);
  assert.match(a.body, /same ones in the Airbnb listing, and they apply to the stay whether or not this agreement is signed/);
  assert.match(a.body, /may use the hot tub, the dock or the pond only after the guest signs\. Until then, no one in the group uses them\./);
  assert.match(a.body, /Airbnb reservation/);
  // The house rules, for guests and visitors, match the listing's.
  for (const rule of [/No more than eight people stay overnight/, /Visitors need the host's OK in Airbnb messages first/, /leave by 10 PM/,
    /No parties or events/, /Quiet hours are 10 PM to 7 AM/, /No smoking or vaping anywhere on the property/, /Up to two pets/, /extra guest fee applies/, /visitors included/, /ask Airbnb to end the stay/]) {
    assert.match(a.body, rule);
  }
  assert.match(a.body, /PublicLogic LLC, a Massachusetts limited liability company doing business as Kendall Pond Lodge/);
  assert.match(a.body, /No lifeguard is provided\./);
  assert.match(a.body, /Children under five may not use the hot tub\./);
  assert.match(a.body, /accessing pond ice/);
  assert.match(a.body, /Guests must secure the hot tub cover after each use\./);
  assert.match(a.body, /courts in Worcester County, Massachusetts\./);
  // Airbnb's bookings: no deposit held here, no refund terms of our own.
  assert.doesNotMatch(a.body, /remaining nights|security deposit/i);
  assert.equal(AIRBNB_POLICY_DEFAULTS.airbnb_exception, 'optional_amenity');
  assert.equal(AIRBNB_POLICY_DEFAULTS.amenity, 'hot tub, the dock or the pond');
  assert.ok(AIRBNB_POLICY_DEFAULTS.amenity.length <= 80);
  assert.ok(AIRBNB_POLICY_DEFAULTS.exception_basis.length <= 500);
  assert.ok(Object.hasOwn(AIRBNB_EXCEPTION_LABELS, AIRBNB_POLICY_DEFAULTS.airbnb_exception));
  assert.doesNotMatch(text, /\bpool\b/i);
  assert.doesNotMatch(text, /\d+\s+\w+\s+(road|rd|street|st|lane|ln|avenue|ave)\b/i);
  assert.doesNotMatch(text, /https?:\/\/|@|\(\d{3}\)|\d{3}-\d{4}/);
  assert.match(a.consent_text, /paper copy/);
  // The direct text is unchanged by the Airbnb version.
  assert.match(RENTAL_AGREEMENT.body, /quote page/);
});

test('the Airbnb house rules carry every rule, the signing condition, and nothing private', () => {
  const r = AIRBNB_HOUSE_RULES;
  assert.equal(r.draft, false);
  assert.equal(r.version, '2026-12-14');
  for (const rule of [/Up to 8 people stay overnight, and everyone staying overnight must be on the reservation/, /leave by 10 PM/, /No parties or events/, /Quiet hours are 10 PM to 7 AM/, /No smoking/,
    /Up to 2 pets, approved by us before arrival/, /no one in the group uses the hot tub, the dock or the pond until it's signed/,
    /the stay doesn't depend on it/, /no lifeguard/, /Children under 5 don't use the hot tub/, /no going onto pond ice/,
    /within 14 days of checkout and request payment through Airbnb/, /extra guest fee applies for every night they stayed/, /ask Airbnb to end the stay/]) {
    assert.match(r.text, rule);
  }
  assert.match(r.text, /After you book, we send a short form in Airbnb messages/);
  assert.doesNotMatch(r.text, /https?:\/\/|www\.|@|\(\d{3}\)|\d{3}-\d{4}|\bpool\b|kendallpondlodge/i);
  assert.doesNotMatch(r.text, /\d+\s+\w+\s+(road|rd|street|st|lane|ln|avenue|ave)\b/i);
});

test('owner labels cover every Airbnb exception and hold reason PJ can return', () => {
  assert.deepEqual(Object.keys(AIRBNB_EXCEPTION_LABELS).sort(), ['association_rules', 'long_stay', 'luxe', 'optional_amenity', 'required_by_law']);
  assert.ok(!Object.hasOwn(AIRBNB_EXCEPTION_LABELS, 'insurance'));
  for (const code of ['no_airbnb_agreement', 'no_airbnb_exception', 'listing_terms_not_disclosed', 'delivery_off', 'link_secret_missing', 'link_base_missing', 'request_not_sent', 'not_due']) {
    assert.notEqual(agreementHoldLabel(code), 'Held.', code);
  }
  assert.equal(agreementHoldLabel('__proto__'), 'Held.');
  for (const code of ['link_expired', 'agreement_cancelled', 'link_replaced', 'not_signed', 'not_ready', 'exception_not_allowed', 'basis_required', 'amenity_required']) {
    assert.notEqual(publicError(code), publicError('unknown_code'), code);
  }
});

test('the Airbnb signing page carries only the agreement', () => {
  const page = read('app/agreement/[token]/page.tsx');
  const action = read('app/agreement/[token]/actions.ts');
  assert.match(page, /referrer: 'no-referrer'/);
  assert.match(page, /robots: \{ index: false/);
  assert.match(page, /AGREEMENT_LINK\.test\(token\)/);
  assert.match(page, /rentalAgreementEnabled\(\)/);
  assert.doesNotMatch(page, /href=\{?["'`]\/(book|stay|rates|explore)|<Link|from 'next\/link'|stripe|checkout|price|deposit|create an account|sign up/i);
  assert.match(page, /disabled=\{AIRBNB_RENTAL_AGREEMENT\.draft\}/);
  assert.match(action, /AIRBNB_RENTAL_AGREEMENT\.draft\) redirect/);
  const shell = read('app/_components/ExperienceShell.tsx');
  assert.match(shell, /pathname\.startsWith\("\/agreement\/"\)/);
  assert.ok(shell.indexOf('startsWith("/agreement/")') < shell.indexOf('<PublicHeader'));
});

test('signed copies download as PDFs that are never cached or indexed', () => {
  const helper = read('lib/agreement-pdf-response.ts');
  for (const header of ["'Cache-Control': 'private, no-store'", "'X-Robots-Tag'", "'Referrer-Policy': 'no-referrer'", "'Content-Type': 'application/pdf'"]) {
    assert.ok(helper.includes(header), header);
  }
  assert.match(helper, /%PDF-/);
  assert.match(read('app/agreement/[token]/pdf/route.ts'), /AGREEMENT_LINK\.test\(token\)/);
  assert.match(read('app/book/quote/[token]/agreement/pdf/route.ts'), /UUID\.test\(token\)/);
  assert.match(read('app/book/quote/[token]/agreement/page.tsx'), /agreement\/pdf/);
});

test('the owner page sends nothing and refuses an exception on draft text', () => {
  const page = read('app/owner/agreements/page.tsx');
  const action = read('app/owner/agreements/actions.ts');
  assert.match(page, /requireKplOwner\('\/owner\/agreements'\)/);
  assert.equal((action.match(/await requireKplOwner\(PAGE\)/g) ?? []).length, 4);
  assert.match(action, /markHouseRulesAgreed\(id, \{\s*rules: \{ key: AIRBNB_HOUSE_RULES\.key/);
  assert.match(action, /exception !== null && AIRBNB_RENTAL_AGREEMENT\.draft\) redirect/);
  assert.doesNotMatch(action + page, /sendMessage|sendEmail|twilio|fetch\(/i);
  assert.match(read('app/owner/_components/OwnerShell.tsx'), /\/owner\/agreements/);
});
