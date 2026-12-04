import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';
import * as desk from '../lib/owner-desk.ts';
import * as time from '../lib/booking.mjs';
const require=createRequire(import.meta.url);
const fakeId='10000000-0000-4000-8000-000000000011';
const sample=(id,status,name)=>({id,status,guest_name:name,guest_email:'fixture@example.invalid',guests:2,pets:0,note:'',check_in:'2098-11-12',check_out:'2098-11-14',created_at:'2026-12-01T00:00:00Z',quote_token:'fixture-only',paid_at:null,quote_expires:null});
function page(path,imports){
  const src=readFileSync(new URL(path,import.meta.url),'utf8');
  const js=ts.transpileModule(src,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
  return new Function('exports','require',js+';return exports.default;')({},p=>Object.hasOwn(imports,p)?imports[p]:require(p));
}
async function render(which,{view='active',records=[],labels=new Map(),attention={items:[]},mode={enabled:true},questions={count:1,capped:false},auth=true}={}){
  let reads=0;
  const reply=async v=>{reads++;if(!auth)throw Error('Read before authentication');if(v instanceof Error)throw v;return v};
  const nodeLink={default:'a'};
  const fake={ bookingConfigured:()=>true,bookingClient:()=>({instantSettings:()=>reply(mode),ownerFiling:()=>reply(labels),unansweredInquiryCount:()=>reply(questions)}),bookingDb:()=>reply(records), bookingAttention:()=>reply(attention), bookingMessageStatus:()=>reply({bookings:{},readiness:{}}),usd:n=>String(n),publicError:()=>'error' };
  const imports={'next/link':nodeLink,'@/lib/booking-db':fake,'@/lib/booking.mjs':time,'@/lib/owner-desk':desk,
    '@/lib/require-kpl-owner':{requireKplOwner:async()=>{if(!auth)throw Error('Owner sign-in required');}},
    '@/lib/airbnb-ical.mjs':{fetchAirbnbIcs:async()=>'sample',airbnbStayStatus:()=> 'free'},
    './actions':{},'../filing/actions':{fileOwnerItem:'/mock-filing'},'./QuoteLinkActions':{QuoteLinkActions:()=>null},
    './access/actions':{lockOwner:'/mock-signout'},'@/lib/mercantile-owner-orders.mjs':{mercantileOwnerPreviewEnabled:()=>false}};
  const fn=page(which==='today'?'../app/owner/page.tsx':'../app/owner/bookings/page.tsx',imports);
  try{return renderToStaticMarkup(await fn({searchParams:Promise.resolve({view})}));}finally{if(!auth)assert.equal(reads,0);}
}
test('today and booking views check owner access before all reads',async()=>{
  for(const which of ['today','bookings']) await assert.rejects(()=>render(which,{auth:false}),/Owner sign-in required/);
});
test('two hosts see the same explicit test label; archived and paid records stay distinct', async()=>{
  const active=sample('other','requested','New guest'),fixture=sample(fakeId,'requested','Host fixture'),expired=sample('old','expired','Old hold');
  const opt={records:[active,fixture,expired],labels:new Map([[fakeId,'test']])};
  const main=await render('bookings',opt),filed=await render('bookings',{...opt,view:'filed'}),history=await render('bookings',{...opt,view:'history'});
  assert.match(main,/New guest/);assert.doesNotMatch(main,/Host fixture|Old hold/);
  assert.match(filed,/Host fixture/);assert.match(filed,/Restore to bookings/);assert.doesNotMatch(filed,/New guest|Old hold|Apply booking policy/);
  assert.match(history,/Old hold/);assert.doesNotMatch(history,/Host fixture/);
});
test('payment follow-up survives a junk label and stays visible on every tab', async()=>{
  const item=sample(fakeId,'expired','Exception example'),opts={records:[item],labels:new Map([[fakeId,'junk']]),attention:{items:[{id:fakeId,problems:[{code:'refund_required',severity:'action',message:'Check the payment'}]}]}};
  for(const view of ['new','filed','history','review']){
    const html=await render('bookings',{...opts,view});assert.match(html,/<details[^>]+id="payment-follow-up"[^>]*open/);assert.match(html,/Check the payment/);
    if(view==='review')assert.match(html,/Exception example/);else assert.doesNotMatch(html,/Exception example/);
  }
});
test('provider outages show unavailable, keep previously filed work visible, and never invite manual Airbnb blocks',async()=>{
  const fail=Error('offline'),records=[sample(fakeId,'requested','Visible request')];
  const html=await render('today',{records:fail,attention:fail,labels:fail,questions:fail});
  assert.match(html,/Unavailable/);assert.doesNotMatch(html,/No current or upcoming/);
  const down=await render('bookings',{records,mode:fail,attention:fail,labels:new Map([[fakeId,'junk']])});
  assert.match(down,/Visible request/);assert.match(down,/settings couldn’t be checked/);
  assert.doesNotMatch(down,/File as junk|Create quote|I will block every quoted|Release unpaid hold/);
});
