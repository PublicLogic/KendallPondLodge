import test from 'node:test';
import assert from 'node:assert/strict';
import { PjBookingClient } from '../lib/pj-booking-client.mjs';
import { beginGuestCheckout, offerForGuest } from '../lib/kpl-booking-core.mjs';
import { priceStay } from '../lib/direct-pricing.mjs';

const id = '11111111-1111-4111-8111-111111111111';
const token = '22222222-2222-4222-8222-222222222222';
const settings = {
  configured: true, enabled: true, airbnb_channel_guarded: true,
  base_nightly_cents: 12510, weekend_nightly_cents: 20519,
  cleaning_cents: 0, pet_fee_cents: 5000, pet_fee_mode: 'per_stay',
  tax_basis_points: 1170, taxable_fees: true, deposit_percent: 25,
  min_nights: 2, booking_window_days: 60, hold_minutes: 120, updated_at:"2026-12-01T12:00:00Z",
  cancellation_terms: 'Full refund up to 30 days before arrival.',
  balance_terms: 'Balance due 14 days before arrival by card.',
};
const now = new Date('2026-11-01T12:00:00Z');
const december4 = new Date('2026-12-04T12:00:00Z');
const january = {check_in:'2027-01-19',check_out:'2027-01-21'};
function harness(guests, overrides = {}, policy = {}) {
  const booking = { id, quote_token: token, status: 'requested', check_in: '2026-11-17', check_out: '2026-11-19', guests, pets: 0, ...overrides };
  const writes = [];
  const client = new PjBookingClient({baseUrl: 'https://pj.example/api/stayos/booking', key: 'x'.repeat(32), fetchImpl: async (url, init) => {
    const path = new URL(url).pathname;
    let data;
    if (path.endsWith('/instant-settings')) data = {...settings, ...policy};
    else if (path.endsWith('/' + id)) data = booking;
    else if (path.endsWith('/quote')) { writes.push(JSON.parse(init.body)); data = {quote_token: token}; }
    else if (path.endsWith('/auto-price')) { writes.push({total_cents:27947,deposit_cents:6987}); data = {quote_token:token}; }
    else throw new Error('Unexpected endpoint: ' + path);
    return new Response(JSON.stringify({success:true,data}), {status:200});
  }});
  return {client,writes};
}
for (const [guests, nightly, tax, total, deposit] of [
  [1,12510,2927,27947,6987], [2,12510,2927,27947,6987],
  [3,24510,5735,54755,13689], [4,36510,8543,81563,20391],
  [8,84510,19775,188795,47199],
]) {
  test(`${guests} guests: server quote includes nightly occupancy, tax and rounded deposit`, async () => {
    const {client,writes} = harness(guests);
    assert.deepEqual(await client.autoPrice(id, now), {quote_token:token});
    assert.equal(writes.length,1);
    assert.equal(writes[0].nightly_cents,nightly);
    assert.equal(writes[0].tax_cents,tax);
    assert.equal(writes[0].total_cents,total);
    assert.equal(writes[0].deposit_cents,deposit);
    assert.equal(writes[0].cleaning_cents,0);
    assert.equal(writes[0].quote_expires,'2026-11-01T14:00:00.000Z');
  });
}
test('extra guests apply to all nights, weekend adjustment and pets are counted once', async () => {
  const {client,writes} = harness(4,{check_in:'2026-11-12',check_out:'2026-11-15',pets:2});
  await client.autoPrice(id,now);
  assert.equal(writes[0].other_cents,16018);
  assert.equal(writes[0].pet_cents,5000);
  assert.equal(writes[0].tax_cents,15274);
  assert.equal(writes[0].total_cents,145822);
  assert.equal(writes[0].deposit_cents,36456);
});
for (const hold_minutes of [60, 90, 360, 480, 10_080]) {
  test(`saved ${hold_minutes}-minute payment window produces an automatic quote without migration`, async () => {
    const {client,writes} = harness(3, {}, {hold_minutes});
    await client.autoPrice(id, now);
    assert.equal(writes.length, 1);
    assert.equal(writes[0].quote_expires, new Date(now.getTime() + hold_minutes * 60_000).toISOString());
    assert.equal(writes[0].deposit_cents, 13689);
  });
}
for (const hold_minutes of [59, 10_081, 60.5, null, '480']) {
  test(`invalid ${JSON.stringify(hold_minutes)}-minute payment window cannot issue a quote`, async () => {
    const {client,writes} = harness(3, {}, {hold_minutes});
    await assert.rejects(() => client.autoPrice(id, now));
    assert.equal(writes.length, 0);
  });
}
for (const [label,booking,policy] of [
  ['disabled',{}, {enabled:false}], ['unguarded',{}, {airbnb_channel_guarded:false}],
  ['short stay',{check_out:'2026-11-18'},{}], ['outside window',{check_in:'2027-02-01',check_out:'2027-02-03'},{}],
  ['invalid count',{guests:9},{}], ['already quoted',{status:'quoted'},{}],
]) test(`${label} cannot issue an automatic quote`, async () => {
  const {client,writes} = harness(4,booking,policy);
  await assert.rejects(()=>client.autoPrice(id,now));
  assert.equal(writes.length,0);
});

async function checkoutDeposit(saved, reviewedVersion) {
  let amount;
  await beginGuestCheckout({token,accepted:true,origin:'https://kendallpondlodge.com',reviewedVersion,
    pj: {beginCheckout:async()=>({...saved,guest_email:'test@example.com',checkout_started_at:new Date().toISOString()}),attachCheckout:async()=>({ok:true})},
    stripe: async (_path,form)=>{amount=form.get('line_items[0][price_data][unit_amount]');return {id:'cs_test_guestpricing12345',url:'https://checkout.stripe.com/c/pay/test'};},
  });
  return amount;
}

test('January preview, saved quote and Stripe agree on the four-person stay', async () => {
  const selection = {...january, guests:4, pets:0};
  const reviewed = offerForGuest({...selection, ...priceStay(selection,settings,december4)});
  assert.equal(reviewed.stay_cents,85400);
  assert.equal(reviewed.other_cents,0);
  const {client,writes} = harness(selection.guests,january);
  await client.autoPrice(id, december4);
  const saved={id,...selection,...writes[0]};
  assert.deepEqual(offerForGuest(saved),reviewed);
  assert.equal(await checkoutDeposit(saved,reviewed.version),'23848');
});

test('a saved quote issued at $128.70 per additional guest per night keeps its total and deposit', async () => {
  const saved={id,...january,guests:4,pets:0,nightly_cents:38250,cleaning_cents:0,pet_cents:0,
    other_cents:0,other_label:'',tax_cents:8951,total_cents:85451,deposit_cents:21363,
    cancellation_terms:settings.cancellation_terms,balance_terms:settings.balance_terms};
  const reviewed=offerForGuest(saved);
  assert.equal(reviewed.total_cents,85451);
  assert.equal(await checkoutDeposit(saved,reviewed.version),'21363');
});

for (const guests of [1, 2, 3, 4, 5, 8]) {
  test(`Dec 16–18 with one pet includes two guests at $169 per night for a party of ${guests}`, async () => {
    const {client, writes} = harness(guests, {check_in: '2026-12-16', check_out: '2026-12-18', pets: 1});
    await client.autoPrice(id, now);
    const lodging = 2 * (16900 + Math.max(0, guests - 2) * 12000);
    const tax = Math.round((lodging + 5000) * 0.117);
    const total = lodging + 5000 + tax;
    assert.deepEqual([writes[0].nightly_cents * 2, writes[0].other_cents, writes[0].tax_cents,
      writes[0].total_cents, writes[0].deposit_cents], [lodging, 0, tax, total, Math.ceil(total / 4)]);
  });
}

for (const [label, checkIn, checkOut, lodging] of [
  ['the first December night', '2026-11-30', '2026-12-02', 36510 + 40900],
  ['Thursday into the weekend', '2026-12-17', '2026-12-20', 40900 + 2 * 53600],
  ['Friday and Saturday into Christmas pricing', '2026-12-18', '2026-12-21', 2 * 53600 + 61000],
  ['holiday week', '2026-12-20', '2026-12-23', 3 * 61000],
  ['Sunday and Monday', '2026-12-13', '2026-12-15', 2 * 40900],
  ['the following December', '2027-12-15', '2027-12-17', 2 * 36510],
]) {
  test(`four-person quote prices each occupied night across ${label}`, async () => {
    const {client, writes} = harness(4, {check_in: checkIn, check_out: checkOut}, {booking_window_days: 730});
    await client.autoPrice(id, now);
    const nights = (Date.parse(checkOut) - Date.parse(checkIn)) / 86400000;
    assert.equal(nights * writes[0].nightly_cents + writes[0].other_cents, lodging);
    assert.equal(writes[0].total_cents, lodging + Math.round(lodging * 0.117));
  });
}

test('three guests on Dec 16–18 add exactly $240 across two nights before tax', async () => {
  const {client,writes}=harness(3,{check_in:'2026-12-16',check_out:'2026-12-18',pets:0});
  await client.autoPrice(id,now);
  assert.equal(writes[0].nightly_cents,28900);
  assert.equal(writes[0].total_cents,64563);
  assert.equal(writes[0].deposit_cents,16141);
});


test('a one-night winter request cannot be issued even with a one-night generic floor', async () => {
  const {client,writes}=harness(4,{check_in:'2027-01-19',check_out:'2027-01-20'},{min_nights:1,booking_window_days:730});
  await assert.rejects(()=>client.autoPrice(id,now));
  assert.equal(writes.length,0);
});
for (const [nights,end] of [[2,'2027-01-21'],[7,'2027-01-26'],[30,'2027-02-18']]) {
  test(`January: guests 1–2 are included and guests 3–8 add $120 each for each of ${nights} nights`, async () => {
    let base;
    for (let guests=1; guests<=8; guests++) {
      const {client,writes}=harness(guests,{check_in:'2027-01-19',check_out:end},{min_nights:1,booking_window_days:730});
      await client.autoPrice(id,now);
      const q=writes[0],lodging=q.nightly_cents*nights+q.other_cents;
      if(guests===1) base=lodging;
      assert.equal(lodging-base,Math.max(0,guests-2)*12000*nights);
      if(guests===4 && nights===2) assert.deepEqual([q.tax_cents,q.total_cents,q.deposit_cents],[9992,95392,23848]);
    }
  });
}

test('August 12–15 uses the saved approved deposit in hosted checkout for one through eight guests', async () => {
  for(let guests=1;guests<=8;guests++) for(const pets of [0,1,2]) {
    const stay={check_in:'2027-08-12',check_out:'2027-08-15',guests,pets};
    const {client,writes}=harness(guests,stay);
    const shown=offerForGuest({...stay,...priceStay(stay,settings,december4)});
    await client.autoPrice(id,december4);
    const saved={id,...stay,...writes[0]};
    assert.equal(offerForGuest(saved).version,shown.version);
    assert.equal(await checkoutDeposit(saved,shown.version),String(shown.deposit_cents));
    const beforeTax=93800+Math.max(0,guests-2)*36000+(pets?5000:0);
    assert.equal(shown.total_cents,beforeTax+Math.round(beforeTax*1170/10000));
  }
});

test('saving a two-night summer gap rechecks both reservation boundaries from trusted sources',async t=>{
  const source='https://calendar.example.test/isolated-fixture';
  const old=process.env.KPL_AIRBNB_ICAL_URL;process.env.KPL_AIRBNB_ICAL_URL=source;
  t.after(()=>{if(old===undefined) delete process.env.KPL_AIRBNB_ICAL_URL;else process.env.KPL_AIRBNB_ICAL_URL=old;});
  const event=['BEGIN:VCALENDAR','BEGIN:VEVENT','DTSTART;VALUE=DATE:20270820','DTEND;VALUE=DATE:20270823','SUMMARY:Reserved','END:VEVENT','END:VCALENDAR'].join('\n');
  t.mock.method(globalThis,'fetch',async u=>{assert.equal(u,source);return new Response(event);});
  const stay={check_in:'2027-08-23',check_out:'2027-08-25',guests:4,pets:0};
  const {client,writes}=harness(4,stay);
  const paid=t.mock.method(client,'paidCalendar',async d=>{assert.equal(d,'2027-08-22');return [{status:'confirmed',paid_at:'2026-12-02T12:00:00Z',...{check_in:stay.check_out,check_out:'2027-08-28'}}]});
  await client.autoPrice(id,december4);
  assert.deepEqual(offerForGuest({...stay,...writes[0]}),offerForGuest({...stay,...priceStay(stay,settings,december4,true)}));
  paid.mock.mockImplementation(async()=>[]);
  await assert.rejects(()=>client.autoPrice(id,december4));
  assert.equal(writes.length,1);
});
