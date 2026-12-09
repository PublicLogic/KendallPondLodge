import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import * as calendar from '../lib/airbnb-ical.mjs';
import { BookingServiceError, PjBookingClient, publicError } from '../lib/pj-booking-client.mjs';
import { priceStay } from '../lib/direct-pricing.mjs';

const require = createRequire(import.meta.url);
const requestId = '10000000-0000-4000-8000-000000000001';
const quoteToken = '20000000-0000-4000-8000-000000000002';
const requestKey = '30000000-0000-4000-8000-000000000003';
const active = { configured: true, enabled: true, airbnb_channel_guarded: true };
const fallback = '/book?status=unavailable';

// Exercise the server action and the page it redirects to, with offline service boundaries.
function compile(file) {
  const source = readFileSync(new URL(file, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  return new Function('exports', 'require', outputText + '\nreturn exports;');
}

const loadAction = compile('../app/book/actions.ts');
const loadPage = compile('../app/book/page.tsx');

function fixture(t) {
  const pending = [];
  const after = t.mock.fn(callback => pending.push(callback));
  t.mock.method(console, 'error', () => {});
  const client = {
    instantSettings: t.mock.fn(async () => active),
    list: t.mock.fn(async () => []),
    paidCalendar: t.mock.fn(async () => []),
    createRequest: t.mock.fn(async () => ({ id: requestId })),
    autoPrice: t.mock.fn(async () => ({ quote_token: quoteToken })),
    sendQuote: t.mock.fn(async () => {}),
  };
  const airbnb = { ...calendar, fetchAirbnbIcs: t.mock.fn(async () => 'BEGIN:VCALENDAR\nEND:VCALENDAR') };
  const checkoutUrl = 'https://checkout.stripe.com/c/pay/fixture';
  const stripe = t.mock.fn(async () => ({ id: 'cs_test_fixture00001', url: checkoutUrl }));
  const imports = {
    'next/link': { default: 'a' },
    'next/navigation': { redirect(path) { throw new Error(path); } },
    'next/server': { after },
    '@/lib/booking-db': { bookingClient: () => client, directBookingEnabled: () => true, paymentConfigured: () => true, BookingServiceError, publicError },
    '@/lib/airbnb-ical.mjs': airbnb,
    '@/lib/kpl-nightly-rates': require('../lib/kpl-nightly-rates.ts'),
    '@/lib/booking-stripe': { stripeRequest: stripe },
    './book.module.css': { default: {} },
    './StayRequestForm': { StayRequestForm: () => 'Direct booking form' },
  };
  const resolve = name => Object.hasOwn(imports, name) ? imports[name]
    : require(name.startsWith('@/lib/') ? '../' + name.slice(2) : name);
  imports['./actions'] = loadAction({}, resolve);
  const page = loadPage({}, resolve).default;
  const form = new FormData();
  const futureDate = days => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
  for (const [key, value] of Object.entries({
    check_in: futureDate(7), check_out: futureDate(9), guests: '2', pets: '0',
    guest_name: 'Test Guest', guest_email: 'guest@example.test', consent: 'yes', request_key: requestKey,
  })) form.set(key, value);
  return {
    client, airbnb, after, pending, form, stripe, checkoutUrl, price: imports['./actions'].getStayPrice,
    submit: () => imports['./actions'].requestStay(form),
    render: async status => renderToStaticMarkup(await page({ searchParams: Promise.resolve({ status }) })),
  };
}

function assertAirbnb(html) {
  assert.match(html, /href="https:\/\/www\.airbnb\.com\/rooms\/1667597913565948713"/);
  assert.doesNotMatch(html, /Direct booking form|send the full quote/i);
}

for (const [name, settings] of [
  ['paused', { ...active, enabled: false }],
  ['unconfigured', { ...active, configured: false }],
  ['unguarded', { ...active, airbnb_channel_guarded: false }],
  ['missing settings endpoint', null],
]) {
  test(`${name} instant booking shows Airbnb and creates no request on submit`, async t => {
    const { client, pending, submit, render } = fixture(t);
    client.instantSettings.mock.mockImplementation(async () => {
      if (!settings) throw new BookingServiceError(404, 'not_found');
      return settings;
    });
    assertAirbnb(await render());
    await assert.rejects(submit, { message: fallback });
    assert.equal(client.createRequest.mock.callCount(), 0);
    assert.equal(client.autoPrice.mock.callCount(), 0);
    assert.equal(pending.length, 0);
  });
}

for (const [name, result] of [
  ['missing price response', null], ['empty quote token', { quote_token: '' }],
  ['malformed quote token', { quote_token: 'invalid-token' }],
  ['non-string quote token', { quote_token: [quoteToken] }],
]) {
  test(`${name} shows the Airbnb fallback even when settings are healthy again`, async t => {
    const { client, pending, submit, render } = fixture(t);
    client.autoPrice.mock.mockImplementation(async () => result);
    await assert.rejects(submit, { message: fallback });
    assert.equal(pending.length, 0);
    const html = await render('unavailable');
    assertAirbnb(html);
    assert.match(html, /couldn’t confirm a direct price/i);
  });
}

test('a pricing outage preserves the submitted key and defers recovery email until a priced retry', async t => {
  const { client, airbnb, pending, submit, render } = fixture(t);
  client.autoPrice.mock.mockImplementationOnce(async () => { throw new BookingServiceError(404, 'not_found'); });
  await assert.rejects(submit, { message: fallback });
  assert.equal(pending.length, 0);
  assert.match(await render(), /Direct booking form/);
  assert.deepEqual(await submit(), { received: true, instant_path: `/book/quote/${quoteToken}` });
  assert.deepEqual(client.createRequest.mock.calls.map(call => call.arguments[0].request_key), [requestKey, requestKey]);
  assert.ok(airbnb.fetchAirbnbIcs.mock.calls.every(call => call.arguments[0].fresh === true));
  assert.ok(client.list.mock.calls.every(call => call.arguments[0] === 100));
  assert.equal(pending.length, 1);
  assert.equal(client.sendQuote.mock.callCount(), 0);
  client.sendQuote.mock.mockImplementation(async () => { throw new BookingServiceError(503, 'message_unavailable'); });
  await pending[0]();
  assert.deepEqual(client.sendQuote.mock.calls[0].arguments, [requestId]);
});

test('a missing request ID is a service failure before pricing', async t => {
  const { client, pending, submit } = fixture(t);
  client.createRequest.mock.mockImplementation(async () => ({}));
  await assert.rejects(submit, { message: fallback });
  assert.equal(client.autoPrice.mock.callCount(), 0);
  assert.equal(pending.length, 0);
});

test('pausing instant booking during pricing keeps the new request and issues no quote', async t => {
  const { client, pending, submit } = fixture(t);
  client.instantSettings.mock.mockImplementationOnce(async () => ({ ...active, enabled: false }), 1);
  client.get = t.mock.fn(async () => ({ id: requestId, status: 'requested' }));
  client.issueQuote = t.mock.fn();
  client.autoPrice.mock.mockImplementation(PjBookingClient.prototype.autoPrice.bind(client));
  await assert.rejects(submit, { message: fallback });
  assert.equal(client.createRequest.mock.callCount(), 1);
  assert.equal(client.instantSettings.mock.callCount(), 2);
  assert.equal(client.issueQuote.mock.callCount(), 0);
  assert.equal(pending.length, 0);
});

test('an issued price is still returned when recovery email cannot be scheduled', async t => {
  const { after, client, submit } = fixture(t);
  after.mock.mockImplementation(() => { throw new Error('After-request work unavailable'); });
  assert.deepEqual(await submit(), { received: true, instant_path: `/book/quote/${quoteToken}` });
  assert.equal(client.sendQuote.mock.callCount(), 0);
});

test('overlapping confirmed stays keep their date-specific error and never create a request', async t => {
  const { form, client, pending, submit } = fixture(t);
  client.list.mock.mockImplementation(async () => [{
    check_in: form.get('check_in'), check_out: form.get('check_out'), status: 'confirmed',
  }]);
  await assert.rejects(submit, { message: '/book?status=overlapping_active_stay' });
  assert.equal(client.createRequest.mock.callCount(), 0);
  assert.equal(pending.length, 0);
});

const rates = { ...active, base_nightly_cents: 12510, weekend_nightly_cents: 20519, cleaning_cents: 0,
  pet_fee_cents: 5000, pet_fee_mode: 'per_stay', tax_basis_points: 1170, taxable_fees: true, deposit_percent: 25,
  min_nights: 2, booking_window_days: 730, hold_minutes: 120, cancellation_terms: 'Cancellation terms.', balance_terms: 'Balance on arrival.' };

function pricedFixture(t) {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-02T16:00:00Z') });
  const f = fixture(t);
  f.client.instantSettings.mock.mockImplementation(async () => rates);
  const stay = { check_in: '2026-12-16', check_out: '2026-12-18', guests: 4, pets: 1 };
  for (const [k,v] of Object.entries(stay)) f.form.set(k,String(v));
  return { ...f, stay };
}

test('a visitor can price four guests and a pet before providing contact details or creating an intake', async t => {
  const { price, stay, client, pending } = pricedFixture(t);
  assert.equal(typeof price, 'function', 'the page needs a read-only price lookup');
  const { offer } = await price(stay);
  assert.deepEqual([offer.stay_cents, offer.pet_cents, offer.tax_cents, offer.total_cents, offer.deposit_cents], [81800, 5000, 10156, 96956, 24239]);
  assert.equal(client.createRequest.mock.callCount(), 0);
  assert.equal(client.autoPrice.mock.callCount(), 0);
  assert.equal(pending.length, 0);
});

async function reviewedStay(t) {
  const f = pricedFixture(t);
  const previous = process.env.KPL_BOOKING_ORIGIN;
  process.env.KPL_BOOKING_ORIGIN = 'https://lodge.example.test';
  t.after(() => {
    if (previous === undefined) delete process.env.KPL_BOOKING_ORIGIN;
    else process.env.KPL_BOOKING_ORIGIN = previous;
  });
  const { offer } = await f.price(f.stay);
  f.form.set('intent', 'reserve');
  f.form.set('price_version', offer.version);
  f.form.set('accepted', 'yes');
  const saved = { ...f.stay, ...priceStay(f.stay, rates), id: requestId, quote_token: quoteToken,
    guest_email: f.form.get('guest_email'), status: 'quoted' };
  f.client.findQuote = t.mock.fn(async () => saved);
  f.client.beginCheckout = t.mock.fn(async () => ({ ...saved, status: 'checkout', checkout_started_at: new Date().toISOString() }));
  f.client.attachCheckout = t.mock.fn(async () => ({ ok: true }));
  return { ...f, saved, offer };
}

test('reserve opens checkout for the reviewed deposit without first sending a quote email', async t => {
  const { submit, stripe, checkoutUrl, client, offer, pending } = await reviewedStay(t);
  assert.deepEqual(await submit(), { received: true, instant_path: checkoutUrl });
  const [path, fields, key] = stripe.mock.calls[0].arguments;
  assert.equal(path, 'checkout/sessions');
  assert.equal(Number(fields.get('line_items[0][price_data][unit_amount]')), offer.deposit_cents);
  assert.equal(fields.get('payment_intent_data[receipt_email]'), 'guest@example.test');
  assert.equal(key, 'kpl-deposit-' + requestId);
  assert.equal(client.createRequest.mock.calls[0].arguments[0].request_key, requestKey);
  assert.equal(pending.length, 0);
});

test('a changed deposit or cancellation policy returns the visitor to review before Stripe opens', async t => {
  const { submit, stripe, client, saved } = await reviewedStay(t);
  for (const changed of [{ deposit_cents: saved.deposit_cents + 1 }, { cancellation_terms: 'Revised cancellation terms.' }]) {
    client.findQuote.mock.mockImplementation(async () => ({ ...saved, ...changed }));
    assert.deepEqual(await submit(), { received: true, instant_path: '/book/quote/' + quoteToken + '?payment=price_changed' });
  }
  assert.equal(client.beginCheckout.mock.callCount(), 0);
  assert.equal(stripe.mock.callCount(), 0);
});

test('overlapping dates cannot be priced or create an intake', async t => {
  const { price, stay, client } = pricedFixture(t);
  client.list.mock.mockImplementation(async () => [{ ...stay, status: 'checkout' }]);
  assert.match((await price(stay)).message, /no longer available/);
  assert.equal(client.createRequest.mock.callCount(), 0);
});

test('summer preview explains the minimum, verifies an actual two-night gap, and rejects an old paid booking outside the recent list',async t=>{
  t.mock.timers.enable({apis:['Date'],now:new Date('2026-12-04T16:00:00Z')});
  const f=fixture(t), stay={check_in:'2027-08-23',check_out:'2027-08-25',guests:4,pets:0};
  f.client.instantSettings.mock.mockImplementation(async()=>rates);
  const reserved='BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART;VALUE=DATE:20270820\nDTEND;VALUE=DATE:20270823\nSUMMARY:Reserved\nEND:VEVENT\nEND:VCALENDAR';
  f.airbnb.fetchAirbnbIcs.mock.mockImplementation(async()=>reserved);
  assert.match((await f.price(stay)).message,/at least 3 nights/);
  const booked={status:'confirmed',paid_at:'2026-12-02T10:00:00Z',check_in:stay.check_out,check_out:'2027-08-28'};
  f.client.paidCalendar.mock.mockImplementation(async()=>[booked]);
  assert.equal((await f.price(stay)).offer.total_cents,115721);
  f.client.paidCalendar.mock.mockImplementation(async()=>[{...booked,check_in:stay.check_in}]);
  assert.match((await f.price(stay)).message,/no longer available/);
  assert.equal(f.client.createRequest.mock.callCount(),0);assert.equal(f.stripe.mock.callCount(),0);
});
