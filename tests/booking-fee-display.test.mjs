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
const four=['2026-12-21','2026-12-23',4,0];
const quote = (extra=51480) => ({offer:{extra_guest_cents:extra,stay_cents:25020+extra,pet_cents:0,other_cents:0,other_label:null,
  tax_cents:8951,total_cents:25020+extra+8951,deposit_cents:21363,cancellation_terms:'Terms',balance_terms:'Balance',version:'fixture'}});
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
test('the two-night fee in the reported example appears once and is tied to the selected party',()=>{
  const html=render();
  assert.equal(html.split('$514.80').length-1,1);
  assert.match(html,/id="stay-guest-fee"[^>]*>[\s\S]*?<dd>\$514\.80<\/dd>/);
  assert.match(html,/4 guests/);
  assert.match(html,/<dt>Stay total<\/dt><dd>\$854\.51<\/dd>/);
});
test('changing guests, dates or pets hides the previous quote, including checkout and the old fee',()=>{
  for(const changed of [[four[0],four[1],3,0],['2026-12-16','2026-12-18',4,0],[four[0],four[1],4,1]]){
    const html=render(changed);
    assert.doesNotMatch(html,/\$514\.80|id="stay-guest-fee"|Book this stay · Pay/);
    assert.match(html,/Checking your price/);
  }
});
test('the verified new quote supplies the fee amount and an included party gets a clear answer',()=>{
  const changed=[four[0],four[1],3,0];
  const html=render(changed,{selection:changed,result:quote(24000)});
  assert.equal(html.split('$240.00').length-1,1);
  assert.doesNotMatch(html,/\$514\.80/);
  const included=['2026-12-16','2026-12-18',4,0];
  assert.match(render(included,{selection:included,result:quote(0)}),/<dt>Additional guests<\/dt><dd>Included<\/dd>/);
});
