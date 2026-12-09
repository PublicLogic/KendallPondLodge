// Presentation only. Moving between views never changes a booking or its calendar.
export const deskTabs = ['active','new','waiting','stays','review','history','filed'] as const;
export type DeskView = typeof deskTabs[number];
export type Bucket = Exclude<DeskView,'active'>;
export const deskLabels: Record<DeskView,string> = {
  active:'Active', new:'New requests', waiting:'Waiting for guest', stays:'Confirmed stays', review:'Needs review', history:'History', filed:'Test & junk',
};
export const deskHelp: Record<DeskView,string> = {
  active:'Open requests, guests at checkout and confirmed stays. Items needing review come first.',
  new:'Requests received from the direct booking form that still need a price.',
  waiting:'Guests with an open price or a checkout in progress. A checkout alone does not confirm a stay.',
  stays:'Direct stays with a recorded deposit, including guests checking out today.',
  review:'Check these records before changing a payment or releasing dates.',
  filed:'Only items a host marked as test or junk. Restore an item to its usual booking view at any time.',
  history:'Declined requests, expired holds and completed stays. Nothing is deleted.',
};
export function deskView(value:unknown): DeskView {
  return typeof value==='string' && deskTabs.some(v=>v===value) ? value as DeskView : 'active';
}
export function bookingMode(settings:unknown): 'instant'|'manual'|'unknown' {
  const enabled=settings && typeof settings==='object' && 'enabled' in settings ? settings.enabled : undefined;
  return enabled===true?'instant':enabled===false?'manual':'unknown';
}
type DeskRow = {id:string;status:string;created_at:string;check_in:string;check_out:string;paid_at?:string|null;quote_expires?:string|null;refund_reason?:string|null;reservation_sync_error?:string|null;stripe_session_id?:string|null;checkout_started_at?:string|null;accepted_at?:string|null};
type Ctx={today:string;now:number;attentionIds:ReadonlySet<string>;filing?:ReadonlyMap<string,string>};
type AlertItem={id?:string;booking_id?:string;booking_request_id?:string;problems:{severity:string}[]};
export const paymentId=(item:AlertItem)=>item.id || item.booking_id || item.booking_request_id;
export function paymentActions<T extends AlertItem>(items:T[]):T[] {return items.filter(i=>i.problems.some(p=>p.severity==='action'));}
export function paymentReviewCount(items:AlertItem[], rows:{id:string}[]):number {
  const ids=new Set(rows.map(r=>r.id));let unnamed=0;
  for(const item of items){const id=paymentId(item);if(id)ids.add(id);else unnamed++;}
  return ids.size+unnamed;
}
export function canFile(r:DeskRow,c:Ctx):boolean {
  return ['requested','expired','declined'].includes(r.status) && !c.attentionIds.has(r.id)
    && !r.paid_at && !r.accepted_at && !r.checkout_started_at && !r.stripe_session_id && !r.refund_reason && !r.reservation_sync_error;
}
function validDay(day:string):boolean {
  if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day))return false;
  const date=new Date(day+'T12:00:00Z');
  return Number.isFinite(date.getTime())&&date.toISOString().startsWith(day+'T');
}
export function bookingBucket(r:DeskRow,c:Ctx):Bucket {
  if(c.attentionIds.has(r.id)||r.refund_reason||r.reservation_sync_error||(r.status!=='confirmed'&&r.paid_at))return 'review';
  if(r.status==='confirmed'){
    if(!r.paid_at||!Number.isFinite(Date.parse(r.paid_at))||!validDay(r.check_out)||!validDay(r.check_in)||r.check_out<=r.check_in)return 'review';
    return r.check_out<c.today?'history':'stays';
  }
  if(canFile(r,c)&&['test','junk'].includes(c.filing?.get(r.id)??''))return 'filed';
  if(r.status==='expired'||r.status==='declined')return 'history';
  if(r.status==='requested')return 'new';
  if(r.status==='checkout')return 'waiting';
  if(r.status==='quoted'&&r.quote_expires&&Date.parse(r.quote_expires)>c.now)return 'waiting';
  return 'review';
}
export function makeDesk<T extends DeskRow>(rows:T[],c:Ctx):Record<DeskView,T[]> {
  const result:Record<DeskView,T[]>={active:[],new:[],waiting:[],stays:[],review:[],history:[],filed:[]};
  for(const row of rows)result[bookingBucket(row,c)].push(row);
  result.stays.sort((a,b)=>a.check_in.localeCompare(b.check_in)||a.check_out.localeCompare(b.check_out));
  result.new.sort((a,b)=>a.created_at.localeCompare(b.created_at));
  result.active=[...result.review,...result.new,...result.waiting,...result.stays];
  return result;
}
