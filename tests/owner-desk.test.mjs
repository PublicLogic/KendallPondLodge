import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingBucket, bookingMode, deskView, makeDesk, paymentActions, paymentReviewCount } from '../lib/owner-desk.ts';
import { PjBookingClient } from '../lib/pj-booking-client.mjs';

const ctx = { today:'2026-12-03', now:Date.parse('2026-12-03T18:00:00Z'), attentionIds:new Set(['flag']) };
const row = (id, status, patch={}) => ({id,status,created_at:'2026-12-02T12:00:00Z',check_in:'2026-12-12',check_out:'2026-12-14',paid_at:null,quote_expires:null,...patch});
const paid = {paid_at:'2026-12-01T12:00:00Z'};
test('only finished stays and closed, unpaid requests go to History', () => {
  for(const status of ['expired','declined']) assert.equal(bookingBucket(row('x',status),ctx),'history');
  assert.equal(bookingBucket(row('x','confirmed',{...paid,check_in:'2026-12-01',check_out:'2026-12-02'}),ctx),'history');
  assert.equal(bookingBucket(row('x','confirmed',{...paid,check_in:'2026-12-01',check_out:ctx.today}),ctx),'stays');
  assert.equal(bookingBucket(row('x','requested'),ctx),'new');
  assert.equal(bookingBucket(row('x','checkout'),ctx),'waiting');
  assert.equal(bookingBucket(row('x','quoted',{quote_expires:'2026-12-05T14:00:00Z'}),ctx),'waiting');
});
test('payment evidence, stale quotes and unfamiliar states never disappear into History', () => {
  for (const x of [row('flag','expired'),row('a','declined',paid),row('b','confirmed'),row('c','confirmed',{...paid,refund_reason:'review'}),row('d','expired',{reservation_sync_error:'retry'}),row('e','quoted'),row('f','quoted',{quote_expires:'2026-12-01T00:00:00Z'}),row('g','unexpected')])
    assert.equal(bookingBucket(x,ctx),'review',x.id);
});
test('active starts with exceptions, shows waiting separately, and lists stays by arrival', () => {
  const data=[row('past','expired'),row('later','confirmed',paid),row('soon','confirmed',{...paid,check_in:'2026-12-05'}),row('pay','checkout'),row('n','requested'),row('flag','expired')];
  const groups=makeDesk(data,ctx);
  assert.deepEqual(groups.active.map(x=>x.id),['flag','n','pay','soon','later']);
  assert.deepEqual(groups.history.map(x=>x.id),['past']);
  assert.deepEqual(groups.stays.map(x=>x.id),['soon','later']);
  assert.equal(deskView('__proto__'),'active'); assert.equal(deskView(['history']),'active');assert.equal(deskView('history'),'history');
  assert.equal(data[0].id,'past');
});
test('missing/malformed settings cannot turn on manual controls', () => {
  for(const config of [null,{}, {enabled:'false'}]) assert.equal(bookingMode(config),'unknown');
  assert.equal(bookingMode({enabled:false}),'manual'); assert.equal(bookingMode({enabled:true}),'instant');
});
test('payment work includes unnamed items and counts matching IDs only once', () => {
  const action={problems:[{severity:'action'}]};const note={id:'quiet',problems:[{severity:'info'}]};
  const items=paymentActions([action,{...action,booking_id:'flag'},note]);
  assert.equal(paymentReviewCount(items,[row('flag','declined'),row('extra','confirmed')]),3);
});
function client(makeData,calls=[]) {return new PjBookingClient({baseUrl:'https://unit.invalid/api/stayos/booking',key:'x'.repeat(40),fetchImpl:async(url,init)=>{calls.push([url,init]);return Response.json({success:true,data:makeData(new URL(url).searchParams.get('status'))});}});}
test('unanswered question count uses only two scoped reads and caps full pages', async () => {
  const calls=[];const c=client(s=>Array.from({length:s==='new'?100:2},(_,i)=>({id:s+i,status:s})),calls);
  assert.deepEqual(await c.unansweredInquiryCount(),{count:102,capped:true});
  assert.deepEqual(calls.map(([u])=>new URL(u).searchParams.get('status')).sort(),['awaiting_host','new']);
  assert.ok(calls.every(([u,o])=>new URL(u).pathname==='/api/stayos/inquiries'&&o.method==='GET'&&!o.body&&o.cache==='no-store'));
});
test('two empty results are zero; missing, malformed or overlapping results are unavailable', async () => {
  assert.deepEqual(await client(()=>[]).unansweredInquiryCount(),{count:0,capped:false});
  for(const data of [()=>({}),()=>[{}],s=>[{id:'same',status:s}],()=>[{id:'id',status:'closed'}]])
    await assert.rejects(()=>client(data).unansweredInquiryCount());
});
test('only a shared host label moves unpaid items to Test & junk; new payment evidence overrides it',()=>{
  const c={...ctx,filing:new Map([['test','test'],['j','junk'],['flag','junk'],['guest','junk'],['hold','junk'],['paid','junk']])};
  assert.equal(bookingBucket(row('test','requested'),c),'filed');
  assert.equal(bookingBucket(row('j','expired'),c),'filed');
  assert.equal(bookingBucket(row('flag','declined'),c),'review');
  assert.equal(bookingBucket(row('guest','requested',{note:'spam test',guest_email:'test@example.invalid'}),ctx),'new');
  assert.equal(bookingBucket(row('hold','checkout'),c),'waiting');
  assert.equal(bookingBucket(row('paid','confirmed',paid),c),'stays');
  assert.equal(bookingBucket(row('j','expired',{stripe_session_id:'existing'}),c),'history');
});
