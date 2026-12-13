import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PjBookingClient, publicError } from '../lib/pj-booking-client.mjs';
import { RENTAL_AGREEMENT, agreementTemplate, rentalAgreementEnabled } from '../lib/rental-agreement.mjs';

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

test('the draft agreement stays off, unsignable and free of private or wrong details', () => {
  assert.equal(rentalAgreementEnabled({}), false);
  assert.equal(rentalAgreementEnabled({ KPL_RENTAL_AGREEMENT_ENABLED: 'true' }), true);
  assert.equal(RENTAL_AGREEMENT.draft, true);
  const text = RENTAL_AGREEMENT.body + RENTAL_AGREEMENT.consent_text;
  assert.doesNotMatch(text, /\bpool\b/i);
  assert.doesNotMatch(text, /\d+\s+\w+\s+(road|rd|street|st|lane|ln|avenue|ave)\b/i);
  assert.match(RENTAL_AGREEMENT.body, /PLACEHOLDER/);
  assert.match(RENTAL_AGREEMENT.consent_text, /paper copy/);
  assert.match(RENTAL_AGREEMENT.consent_text, /withdraw/);
  assert.ok(RENTAL_AGREEMENT.body.length >= 20 && RENTAL_AGREEMENT.body.length <= 24000);
  assert.match(RENTAL_AGREEMENT.key, /^[a-z0-9][a-z0-9-]{0,63}$/);
  const action = readFileSync(new URL('../app/book/quote/[token]/agreement/actions.ts', import.meta.url), 'utf8');
  assert.match(action, /RENTAL_AGREEMENT\.draft\) redirect/);
});

test('guests see plain messages for every agreement refusal', () => {
  for (const code of ['agreement_required', 'agreement_changed', 'consent_required', 'intent_required', 'name_required', 'agreement_draft']) {
    assert.notEqual(publicError(code), publicError('unknown_code'), code);
  }
});
