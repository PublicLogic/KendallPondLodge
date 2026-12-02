import test from 'node:test';
import assert from 'node:assert/strict';
import { PjBookingClient, bookingBase, BookingServiceError, legacyBookingCall } from '../lib/pj-booking-client.mjs';
const id = '10000000-0000-4000-8000-000000000001', token = '20000000-0000-4000-8000-000000000002';
const booking = { id, quote_token: token, status: 'requested' };
function harness(data = booking, status = 200) { const calls = []; const client = new PjBookingClient({ baseUrl: 'https://pj.example/api/stayos/booking', key: 'a'.repeat(64), fetchImpl: async (url, options) => { calls.push({ url, options, body: options.body ? JSON.parse(options.body) : undefined }); return new Response(JSON.stringify(status >= 400 ? { success: false, error: 'calendar_unavailable', message: 'private detail' } : { success: true, data }), { status }); } }); return { client, calls }; }
test('base URL is the PJ booking API, never arbitrary credentials or Supabase', () => { assert.equal(bookingBase('https://pj.example/api/stayos/booking/'), 'https://pj.example/api/stayos/booking'); for (const u of ['https://pj.example', 'https://pj.example/rest/v1', 'http://pj.example/api/stayos/booking', 'https://secret@pj.example/api/stayos/booking', 'https://pj.example/api/stayos/booking?token=x'])
    assert.throws(() => bookingBase(u)); assert.throws(() => bookingBase('http://localhost:3002/api/stayos/booking')); assert.equal(bookingBase('http://127.0.0.1:3002/api/stayos/booking', true), 'http://127.0.0.1:3002/api/stayos/booking'); });
test('create is a PJ POST and preserves old array shape', async () => { const { client, calls } = harness(); assert.deepEqual(await legacyBookingCall(client, 'kpl_booking_requests', { method: 'POST', body: { guests: 2 } }), [booking]); assert.equal(calls[0].url, 'https://pj.example/api/stayos/booking/booking-requests'); assert.deepEqual(calls[0].body, { guests: 2 }); assert.equal(calls[0].options.headers['X-PuddleJumper-Request'], 'true'); assert.equal(calls[0].options.headers.Authorization, 'Bearer ' + 'a'.repeat(64)); assert.equal(calls[0].options.redirect, 'error'); assert.equal(calls[0].options.cache, 'no-store'); assert.equal(calls[0].options.headers.apikey, undefined); });
test('lookup sends quote token in body, not upstream URL', async () => { const { client, calls } = harness(); assert.deepEqual(await legacyBookingCall(client, `kpl_booking_requests?quote_token=eq.${token}&select=*`), [booking]); assert.deepEqual(calls[0].body, { quote_token: token }); assert.ok(!calls[0].url.includes(token)); });
test('owner list maps to scoped PJ list', async () => { const { client, calls } = harness([booking]); assert.deepEqual(await legacyBookingCall(client, 'kpl_booking_requests?select=*&order=created_at.desc&limit=100'), [booking]); assert.match(calls[0].url, /\/booking-requests\?limit=100$/); assert.equal(calls[0].options.method, 'GET'); });
test('owner get maps UUID and retains array result', async () => { const { client, calls } = harness(); assert.deepEqual(await legacyBookingCall(client, `kpl_booking_requests?id=eq.${id}&select=check_in,check_out,status`), [booking]); assert.match(calls[0].url, new RegExp('/booking-requests/' + id + '$')); });
test('quote maps ALL fields and returns token scalar', async () => { const { client, calls } = harness({ quote_token: token }); const p = { p_id: id, p_nightly: 10000, p_cleaning: 1000, p_pet: 2000, p_tax: 3000, p_other: 4000, p_other_label: 'Late departure', p_deposit: 12345, p_total: 50000, p_cancellation: 'A complete cancellation policy.', p_balance: 'Pay remaining amount before arrival.', p_expires: '2027-01-01T00:00:00Z' }; assert.equal(await legacyBookingCall(client, 'rpc/kpl_issue_quote', { method: 'POST', body: p }), token); assert.deepEqual(calls[0].body, { nightly_cents: 10000, cleaning_cents: 1000, pet_cents: 2000, tax_cents: 3000, other_cents: 4000, other_label: 'Late departure', deposit_cents: 12345, total_cents: 50000, cancellation_terms: p.p_cancellation, balance_terms: p.p_balance, quote_expires: p.p_expires }); });
test('begin checkout maps token and keeps array shape', async () => { const { client, calls } = harness(); assert.deepEqual(await legacyBookingCall(client, 'rpc/kpl_begin_checkout', { method: 'POST', body: { p_token: token } }), [booking]); assert.match(calls[0].url, /\/booking-requests\/begin-checkout$/); assert.deepEqual(calls[0].body, { quote_token: token }); });
for (const [name, suffix, body] of [['attach_checkout', 'attach-checkout', { p_id: id, p_session: 'cs_test_12345678' }], ['release_quote', 'release', { p_id: id }]])
    test(`${name} maps old bool to PJ data.ok`, async () => { for (const ok of [true, false]) {
        const { client, calls } = harness({ ok });
        assert.equal(await legacyBookingCall(client, 'rpc/kpl_' + name, { method: 'POST', body }), ok);
        assert.equal(calls[0].url, `https://pj.example/api/stayos/booking/booking-requests/${id}/${suffix}`);
    } });
test('payment outcome is structured and never discarded', async () => { const outcome = { ok: false, refund_required: true, reason: 'paid_conflict' }; const { client, calls } = harness(outcome); assert.deepEqual(await client.confirmPayment(id, 'cs_test_12345678', 12345), outcome); assert.deepEqual(calls[0].body, { stripe_session_id: 'cs_test_12345678', amount_cents: 12345 }); await assert.rejects(legacyBookingCall(client, 'rpc/kpl_confirm_payment', { method: 'POST', body: {} }), /structured/); });
test('attention and resolution use real endpoints', async () => { const { client, calls } = harness({ ok: true, resolved: 1 }); await client.attention(); await client.resolveReconciliation(id, 'Refund re_example recorded'); assert.match(calls[0].url, /\/booking-requests\/attention$/); assert.match(calls[1].url, /\/reconciliation\/resolve$/); assert.deepEqual(calls[1].body, { note: 'Refund re_example recorded' }); });
test('instant settings use only GET and PUT on the dedicated route', async () => { const { client, calls } = harness({ configured: true, enabled: true }); const policy = { enabled: true, base_nightly_cents: 25000 }; assert.deepEqual(await client.instantSettings(), { configured: true, enabled: true }); assert.deepEqual(await client.updateInstantSettings(policy), { configured: true, enabled: true }); assert.equal(calls[0].url, 'https://pj.example/api/stayos/booking/instant-settings'); assert.equal(calls[0].options.method, 'GET'); assert.equal(calls[0].options.headers['X-PuddleJumper-Request'], undefined); assert.equal(calls[1].url, 'https://pj.example/api/stayos/booking/instant-settings'); assert.equal(calls[1].options.method, 'PUT'); assert.equal(calls[1].options.headers['X-PuddleJumper-Request'], 'true'); assert.deepEqual(calls[1].body, policy); await assert.rejects(client.request('/booking-requests', { method: 'PUT', body: {} }), e => e instanceof BookingServiceError && e.code === 'invalid_route'); assert.equal(calls.length, 2); });
test('calendar outage is sanitized, not treated as free', async () => { const { client } = harness(null, 503); await assert.rejects(client.createRequest({}), e => e instanceof BookingServiceError && e.status === 503 && e.code === 'calendar_unavailable' && !e.message.includes('private detail')); });
test('missing quote returns null; network/invalid JSON fail closed', async () => { const client = new PjBookingClient({ baseUrl: 'https://pj.example/api/stayos/booking', key: 'a'.repeat(64), fetchImpl: async () => new Response(JSON.stringify({ success: false, error: 'not_found' }), { status: 404 }) }); assert.equal(await client.findQuote(token), null); assert.equal(await client.findQuote('bad'), null); for (const fetchImpl of [async () => { throw new Error('secret'); }, async () => new Response('not json')])
    await assert.rejects(new PjBookingClient({ baseUrl: client.base, key: client.key, fetchImpl }).createRequest({}), e => e.status === 503 && !e.message.includes('secret')); });
test('unrecognized legacy queries and route escape attempts are refused', async () => { const { client, calls } = harness(); for (const p of ['rpc/anything', 'kpl_booking_requests?workspace_id=eq.other', 'kpl_booking_requests?id=eq.bad', 'https://evil.example', '../secret'])
    await assert.rejects(legacyBookingCall(client, p)); await assert.rejects(client.request('/booking-requests/../../secret')); assert.equal(calls.length, 0); });

test('a guest question goes to the property inquiry endpoint with a stable reference and no booking', async () => {
  const calls = [];
  const client = new PjBookingClient({
    baseUrl: 'https://pj.example/api/stayos/booking', key: 'x'.repeat(32),
    fetchImpl: async (url, init) => {
      calls.push([new URL(url).pathname, init.method, JSON.parse(init.body)]);
      return Response.json({success: true, data: {inquiry: {id: '10000000-0000-4000-8000-000000000001'}}});
    },
  });
  const input = {guest_name: 'Test guest', guest_email: 'test@example.test', message: 'Is there a bedroom on the main floor?',
    source: 'other', client_request_id: '20000000-0000-4000-8000-000000000002'};
  assert.equal(typeof client.createInquiry, 'function');
  await client.createInquiry(input);
  assert.deepEqual(calls, [['/api/stayos/inquiries', 'POST', input]]);
});

test('the paid calendar is a read-only property-scoped route with a local date', async () => {
    const { client, calls } = harness([]);
    assert.deepEqual(await client.paidCalendar('2026-12-16'), []);
    assert.equal(calls[0].url, 'https://pj.example/api/stayos/booking/paid-calendar?from=2026-12-16');
    assert.equal(calls[0].options.method, 'GET');
    await assert.rejects(client.request('/paid-calendar?from=2026-12-16', { method: 'POST' }));
    await assert.rejects(client.paidCalendar('invalid'));
    assert.equal(calls.length, 1);
});
