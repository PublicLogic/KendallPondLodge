/* Run on an isolated rehearsal with two available nights. The only POST allowed
   carries the read-only price selection. No guest intake or checkout is sent. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { EXTRA_GUEST_NIGHTLY_CENTS, INCLUDED_GUESTS } from '../lib/kpl-nightly-rates.ts';

async function main() {
  const base=new URL(process.env.BASE_URL || 'http://127.0.0.1:3000');
  const arrival=process.env.CHECK_IN;
  assert.match(arrival||'',/^\d{4}-\d{2}-\d{2}$/,'Set CHECK_IN to an available arrival date');
  const end=new Date(arrival+'T00:00:00Z');end.setUTCDate(end.getUTCDate()+2);
  const departure=end.toISOString().slice(0,10), formUrl=new URL('/book',base);
  const money=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH});
  try {
    for(const width of [320,390,768,1280]){
      const page=await browser.newPage({viewport:{width,height:900}});
      await page.route('**/*',route=>{
        const r=route.request();if(['GET','HEAD'].includes(r.method())) return route.continue();
        if(r.method()==='POST' && r.url()===formUrl.href && r.headers()['next-action']){
          try{
            const input=JSON.parse(r.postData()||'null'),s=input?.[0];
            if(Array.isArray(input) && input.length===1 && s && Object.keys(s).sort().join(',')==='check_in,check_out,guests,pets' &&
              s.check_in===arrival && s.check_out===departure && Number.isInteger(s.guests) && s.guests>=1 && s.guests<=8 && s.pets===0) return route.continue();
          }catch{}
        }
        return route.abort();
      });
      const res=await page.goto(formUrl.href);assert.equal(res.status(),200);
      const guests=page.getByRole('spinbutton',{name:'Guests',exact:true});
      await guests.waitFor();const hint=page.locator('#guest-pricing'),row=page.locator('#stay-guest-fee dd');
      assert.equal(await guests.getAttribute('aria-describedby'),'guest-pricing');
      assert.ok((await hint.innerText()).includes(`${money(EXTRA_GUEST_NIGHTLY_CENTS)} per night`));
      assert.equal(await hint.locator('output').count(),0);
      assert.equal(await row.count(),0);
      assert.equal(await page.locator('input[name="guest_name"]').count(),0);
      await page.getByRole('button',{name:arrival,exact:true}).click();
      await page.getByRole('button',{name:departure,exact:true}).click();
      assert.ok((await hint.innerText()).includes(`includes the first ${INCLUDED_GUESTS} guests`));
      for(const count of [1,2,3,4,5,8,4,2]){
        await guests.fill(String(count));
        const extras=Math.max(0,count-INCLUDED_GUESTS);
        const cents=extras*2*EXTRA_GUEST_NIGHTLY_CENTS;
        const expected=cents?money(cents):'Included';
        await page.waitForFunction(w=>document.querySelector('#stay-guest-fee dd')?.textContent===w,expected);
        assert.equal(await row.count(),1);
        assert.equal(await page.locator('#stay-guest-fee dt').innerText(),extras?`${extras} extra guest${extras===1?'':'s'} × 2 nights × ${money(EXTRA_GUEST_NIGHTLY_CENTS)}`:'Additional guests');
      }
      for(const invalid of ['','9','2.5']){
        await guests.fill(invalid);
        await row.waitFor({state:'detached'});
      }
      await guests.fill('3');await page.getByRole('button',{name:'Clear',exact:true}).click();
      await row.waitFor({state:'detached'});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.close();console.log('Booking price and party changes passed at '+width+'px');
    }
  } finally {await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
