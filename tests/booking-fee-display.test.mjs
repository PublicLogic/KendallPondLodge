import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import * as rates from '../lib/kpl-nightly-rates.ts';
const require = createRequire(import.meta.url);
const source = readFileSync(new URL('../app/book/StayRequestForm.tsx',import.meta.url),'utf8');
const compiled = ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const four=['2027-01-19','2027-01-21',4,0];
const quote = (extra=48000, base=25020) => {
  const stay=base+extra, tax=Math.round(stay*1170/10000), total=stay+tax;
  return {offer:{extra_guest_cents:extra,stay_cents:stay,pet_cents:0,other_cents:0,other_label:null,
    tax_cents:tax,total_cents:total,deposit_cents:Math.ceil(total/4),cancellation_terms:'Terms',balance_terms:'Balance',version:'fixture'}};
};
function render(sel=four, response={selection:four,result:quote()}) {
  const [start,end,guests,pets]=sel;
  const states=[start,end,guests,null,pets,response && {key:JSON.stringify([...response.selection,0]),result:response.result},0];
  let i=0;
  const hooks={...require('react'),useEffect:()=>{},useRef:v=>({current:v}),useMemo:f=>f(),
    useState:initial=>[i<states.length?states[i++]:typeof initial==='function'?initial():initial,()=>{}]};
  const imports={'react':hooks,'@/lib/kpl-nightly-rates':rates,'@/lib/guest-request-key.mjs':{},'@/lib/stay-rules.mjs':{STAY_RULES:'Rules'}};
  const mod={exports:{}};
  new Function('require','module','exports',compiled)(key=>imports[key]??require(key),mod,mod.exports);
  return renderToStaticMarkup(require('react').createElement(mod.exports.StayRequestForm,{action:()=>{},priceAction:()=>{},unavailableDates:[],today:'2026-12-01',availabilityReady:true}));
}
test('the four-person January stay displays two extra guests and the fee only once in the price breakdown',()=>{
  const html=render();
  assert.match(html,/\$120\.00 per night/);
  const section=html.match(/<section aria-label="Your stay price">[\s\S]*?<\/section>/)[0];
  assert.equal(section.split('$480.00').length-1,1);
  assert.match(section,/id="stay-guest-fee"[^>]*>[\s\S]*?2 extra guests × 2 nights × \$120\.00[\s\S]*?<dd>\$480\.00<\/dd>/);
  assert.match(section,/4 guests/);
  assert.match(section,/<dt>Lodging · cleaning included<\/dt><dd>\$250\.20<\/dd>/);
  assert.match(section,/<dt>Stay total<\/dt><dd>\$815\.63<\/dd>/);
  assert.match(section,/<dt>Deposit due today<\/dt><dd>\$203\.91<\/dd>/);
});
test('changing guests, dates or pets hides the previous quote, including checkout and the old fee',()=>{
  for(const changed of [[four[0],four[1],3,0],['2026-12-16','2026-12-18',4,0],[four[0],four[1],4,1]]){
    const html=render(changed);
    assert.doesNotMatch(html,/\$480\.00|id="stay-guest-fee"|Book this stay · Pay/);
    assert.match(html,/Checking your price/);
  }
});
test('a three-person January party pays for one extra guest each night and two guests are included',()=>{
  const three=[four[0],four[1],3,0];
  assert.match(render(three,{selection:three,result:quote(24000)}),/id="stay-guest-fee"[^>]*>[\s\S]*?1 extra guest × 2 nights × \$120\.00[\s\S]*?<dd>\$240\.00<\/dd>/);
  const two=[four[0],four[1],2,0];
  assert.match(render(two,{selection:two,result:quote(0)}),/<dt>Additional guests<\/dt><dd>Included<\/dd>/);
});
test('the December nightly special also covers the first two guests',()=>{
  const included=['2026-12-16','2026-12-18',2,0];
  const html=render(included,{selection:included,result:quote(0,33800)});
  assert.match(html, /\$169\.00 nightly rate includes the first 2 guests/);
  assert.match(html, /<dt>Additional guests<\/dt><dd>Included<\/dd>/);
});
