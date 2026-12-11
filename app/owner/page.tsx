import type { Metadata } from 'next';
import Link from 'next/link';
import { bookingAttention, bookingClient, bookingDb, type Booking } from '@/lib/booking-db';
import { propertyToday } from '@/lib/booking.mjs';
import { makeDesk, paymentActions, paymentId, paymentReviewCount } from '@/lib/owner-desk';
import { requireKplOwner } from '@/lib/require-kpl-owner';
import { mercantileOwnerPreviewEnabled } from '@/lib/mercantile-owner-orders.mjs';
import { lockOwner } from './access/actions';

export const metadata: Metadata = { title: 'Today at the Lodge', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';
const hostInbox = 'https://pj.publiclogic.org/app';
const dateLabel = (day:string) => new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'short',day:'numeric'}).format(new Date(day+'T12:00:00Z'));
async function read<T>(fetchValue:()=>Promise<T>):Promise<T|null> {
  try { return await fetchValue(); } catch { return null; }
}

export default async function OwnerPage() {
  await requireKplOwner();
  const [requests, attention, questions, filing] = await Promise.all([
    read(()=>bookingDb<Booking[]>('kpl_booking_requests?select=*&order=created_at.desc&limit=100')),
    read(()=>bookingAttention()),
    read(()=>bookingClient().unansweredInquiryCount()),
    read(()=>bookingClient().ownerFiling()),
  ]);
  const maintenanceSheet = process.env.KPL_MAINTENANCE_SHEET_URL ?? '';
  const now = new Date();
  const today = propertyToday(now);
  const alerts = attention && Array.isArray(attention.items) ? paymentActions(attention.items) : null;
  const groups = Array.isArray(requests) ? makeDesk(requests,{today,now:now.getTime(),filing:filing??undefined,attentionIds:new Set((alerts??[]).map(paymentId).filter((id):id is string=>!!id))}) : null;
  const review = groups && alerts ? paymentReviewCount(alerts,groups.review) : null;
  const upcoming = groups && alerts ? groups.stays.slice(0,3) : null;
  const questionCount = questions ? String(questions.count)+(questions.capped?'+':'') : 'Unavailable';
  const tasks = [
    {label:'Needs review',value:review??'Unavailable',detail:'Payment issues, expired prices and records that need a second look.',href:'/owner/bookings?view=review',hot:!!review},
    {label:'New booking requests',value:groups && alerts && filing ? groups.new.length : 'Unavailable',detail:'Guests who have asked for dates and still need a price.',href:'/owner/bookings?view=new',hot:false},
    {label:'Guest questions',value:questionCount,detail:'Conversations waiting for a host reply. Open the Lodge workspace in PuddleJumper.',href:hostInbox,hot:false},
  ];

  return <main id="main-content" className="owner-today">
    <header className="desk-heading"><div>
      <p className="desk-eyebrow">Lodge at Kendall Pond · Owner desk</p>
      <h1>Today at the Lodge</h1>
    </div><time dateTime={today}>{new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'long',month:'long',day:'numeric'}).format(now)}</time></header>
    <section className="desk-panel" aria-labelledby="desk-inbox"><h2 id="desk-inbox">Needs your attention</h2>
      <ul className="desk-tasks">{tasks.map(task=><li key={task.label}>
        <a className={'desk-task'+(task.hot?' desk-task-urgent':'')} href={task.href}>
          <div><strong>{task.label}</strong><p>{task.detail}</p></div>
          <span className="desk-total">{task.value}</span><span aria-hidden="true">→</span>
        </a></li>)}</ul>
    </section>
    <div className="desk-columns">
      <section className="desk-panel" aria-labelledby="desk-arrivals"><h2 id="desk-arrivals">At the Lodge next</h2>
        {upcoming===null?<p>Confirmed stays couldn’t be verified. Check availability before releasing dates.</p>:upcoming.length===0?<p>No current or upcoming confirmed stays among these direct bookings.</p>:
          <ul className="desk-stays">{upcoming.map(r=><li key={r.id}><div><strong>{dateLabel(r.check_in)} – {dateLabel(r.check_out)}</strong><p>{r.guests} {r.guests===1?'guest':'guests'}</p></div>
          <span>{r.check_out===today?'Checking out today':r.check_in===today?'Arriving today':r.check_in<today?'In house':'Upcoming'}</span></li>)}</ul>}
        <Link href="/owner/availability">Open the full calendar →</Link>
      </section>
      <section className="desk-panel" aria-labelledby="desk-quiet"><h2 id="desk-quiet">Off your to-do list</h2>
        <p><Link href="/owner/bookings?view=waiting">Waiting for guest</Link><br/>They have a price or have opened checkout. An unpaid checkout does not block Airbnb.</p>
        <p><Link href="/owner/bookings?view=filed">Test &amp; junk</Link><br/>Only requests you or another host filed here. You can restore them.</p>
        <p><Link href="/owner/bookings?view=history">History</Link><br/>Expired holds, declined requests and completed stays. The records are kept.</p>
      </section>
    </div>
    <footer className="desk-foot"><p>Booking lists cover the latest 100 direct requests. Guest questions are counted separately.</p>
      {/^https:\/\/docs\.google\.com\/spreadsheets\/d\/[\w-]+\/edit$/.test(maintenanceSheet) &&
        <a href={maintenanceSheet}>Maintenance queue and booking data</a>}
      {mercantileOwnerPreviewEnabled() && <Link href="/owner/store">Mercantile orders (preview)</Link>}
      <form action={lockOwner}><button type="submit">Sign out</button></form>
    </footer>
  </main>;
}
