import test from 'node:test';
import assert from 'node:assert/strict';
import { priceStay, directQuote, lastDirectArrival } from '../lib/direct-pricing.mjs';
import { verifiedGapFromCalendars } from '../lib/direct-gap.mjs';

const now = new Date('2026-12-04T16:00:00Z');
const settings = {configured:true,enabled:true,airbnb_channel_guarded:true,base_nightly_cents:12510,
  weekend_nightly_cents:20519,cleaning_cents:0,pet_fee_cents:5000,pet_fee_mode:'per_stay',
  tax_basis_points:1170,taxable_fees:true,deposit_percent:25,min_nights:2,booking_window_days:60,
  hold_minutes:120,updated_at:'2026-12-02T16:00:00Z',cancellation_terms:'Terms',balance_terms:'Balance'};
function selection(a,b,g=2,p=0){return {check_in:a,check_out:b,guests:g,pets:p};}
const plus=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+n*864e5).toISOString().slice(0,10);
for (const [a,base] of [
  ['2026-12-16',[169,169]],['2026-12-17',[169,296,296]],['2026-12-31',[370,370,370]],
  ['2027-01-03',[248,248,248]],['2027-02-04',[187,231,231]],['2027-03-31',[187,213]],
  ['2027-05-26',[213,370,370]],['2027-05-31',[370,213,213]],['2027-06-14',[213,260,260]],
  ['2027-06-30',[260,278,392]],['2027-07-02',[392,392,392]],['2027-07-05',[392,278,278]],
  ['2027-08-12',[278,330,330]],['2027-08-31',[278,260,370]],['2027-08-23',[278,278,278]]
]) test('preview, saved quote, fee and cent rounding for arrival '+a,()=>{
  for(let guests=1;guests<=8;guests++) for(const pets of [0,1,2]){
    const stay=selection(a,plus(a,base.length),guests,pets);
    const q=priceStay(stay,settings,now),input=base.reduce((sum,x)=>sum+100*x,0)+
      Math.max(0,guests-2)*12000*base.length,pet=pets?5000:0;
    const tax=Math.floor(((input+pet)*1170+5000)/10000),total=input+pet+tax;
    assert.deepEqual([q.nightly_cents*base.length+q.other_cents,q.pet_cents,q.tax_cents,q.total_cents,q.deposit_cents],
      [input,pet,tax,total,Math.ceil(total/4)]);
    assert.deepEqual(directQuote({...stay,status:'requested'},settings,now),q);
  }
});
test('published arrival limit, explicit owner restrictions, no quotes beyond the schedule',()=>{
  assert.equal(lastDirectArrival('2026-12-04',settings),'2027-08-31');
  assert.equal(lastDirectArrival('2026-12-04',{...settings,booking_window_days:15}),'2026-12-19');
  assert.equal(lastDirectArrival('2026-12-04',{...settings,updated_at:'2026-12-05T00:00:00Z'}),'2027-02-02');
  assert.throws(()=>priceStay(selection('2027-09-01','2027-09-04'),settings,now));
  assert.throws(()=>priceStay(selection('2026-12-03','2026-12-06'),settings,now));
  assert.throws(()=>priceStay(selection('2027-08-23','2027-08-26'),{...settings,enabled:false},now));
});
test('two-night exceptions need positive reservation evidence on BOTH sides of a free gap',()=>{
  const stay=selection('2027-08-23','2027-08-25');
  const event=(s,e,summary)=>['BEGIN:VEVENT','DTSTART;VALUE=DATE:'+s,'DTEND;VALUE=DATE:'+e,'SUMMARY:'+summary,'END:VEVENT'].join('\n');
  const left=event('20270820','20270823','Reserved');
  const ics=(...ev)=>['BEGIN:VCALENDAR',...ev,'END:VCALENDAR'].join('\n');
  const right={status:'confirmed',paid_at:'2026-12-02T12:00:00Z',check_in:'2027-08-25',check_out:'2027-08-28',refund_reason:null};
  assert.equal(verifiedGapFromCalendars(stay,ics(left),[right]),true);
  for(const reason of ['Airbnb (Not available)','Busy','']) assert.equal(verifiedGapFromCalendars(stay,ics(event('20270820','20270823',reason)),[right]),false);
  for(const row of [{...right,paid_at:null},{...right,status:'checkout'},{...right,refund_reason:'paid_conflict'}]) assert.equal(verifiedGapFromCalendars(stay,ics(left),[row]),false);
  assert.equal(verifiedGapFromCalendars(stay,ics(left,event('20270824','20270825','Reserved')),[right]),false);
  assert.throws(()=>priceStay({...stay,verifiedGap:true},settings,now));
  assert.doesNotThrow(()=>priceStay(stay,settings,now,true));
  assert.throws(()=>priceStay(stay,{...settings,min_nights:3},now,true));
  assert.throws(()=>priceStay(selection('2027-08-23','2027-08-24'),settings,now,true));
});

// Independent reconstruction of the signed-off direct dollar column. Every
// available-arrival calculation below is offline and creates no guest records.
test('daily December–August matrix, including ineligible two-night stays and cross-season checkout',t=>{
  function nightly(day) {
    const weekend=[5,6].includes(new Date(day+'T12:00:00Z').getUTCDay());
    if(day<'2026-12-20')return weekend?[296,3]:[169,2];
    if(day<'2027-01-03')return [370,3];
    if(day<'2027-01-06')return [weekend?296:248,3];
    if(day<'2027-04-01')return [weekend?231:187,2];
    if(day<='2027-06-14')return day>='2027-05-27'&&day<='2027-05-31'?[370,3]:[weekend?261:213,2];
    if(day<'2027-07-01')return [weekend?304:260,3];
    if(day<'2027-09-01')return day>='2027-07-02'&&day<='2027-07-05'?[392,3]:[weekend?330:278,3];
    if(day<='2027-09-07')return day>='2027-09-02'&&day<='2027-09-06'?[370,3]:[weekend?304:260,3];
    return [weekend?278:235,2];
  }
  let quotes=0, short=0, arrivals=0;
  for(let a='2026-12-05';a<='2027-08-31';a=plus(a,1)){
    arrivals++;
    for(const nights of [2,3,7,30]){
      const occupied=Array.from({length:nights},(_,i)=>nightly(plus(a,i)));
      const floor=Math.max(...occupied.map(n=>n[1]));
      const base=occupied.reduce((sum,[dollars])=>sum+100*dollars,0);
      for(let guests=1;guests<=8;guests++)for(const pets of [0,1,2]){
        const stay=selection(a,plus(a,nights),guests,pets);
        if(nights<floor){assert.throws(()=>priceStay(stay,settings,now));short++;}
        const q=priceStay(stay,settings,now,nights===2 && floor===3);
        const preTax=base+12000*nights*Math.max(0,guests-2)+(pets?5000:0);
        const tax=Math.floor((preTax*1170+5000)/10000), total=preTax+tax;
        assert.deepEqual([q.tax_cents,q.total_cents,q.deposit_cents],[tax,total,Math.floor((total+3)/4)]);
        assert.equal(nights*q.nightly_cents+q.other_cents+q.pet_cents+q.cleaning_cents+q.tax_cents,total);
        quotes++;
      }
    }
  }
  assert.equal(arrivals,270);assert.equal(quotes,25920);assert.ok(short>0);
  t.diagnostic(arrivals+' arrivals, '+quotes+' price comparisons, '+short+' additional short-stay refusals');
});
