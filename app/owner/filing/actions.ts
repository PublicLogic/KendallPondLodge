'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireKplOwner } from '@/lib/require-kpl-owner';
import { bookingClient } from '@/lib/booking-db';
import { BookingServiceError, UUID } from '@/lib/pj-booking-client.mjs';
import { deskView } from '@/lib/owner-desk';

export async function fileOwnerItem(form:FormData) {
  await requireKplOwner('/owner/bookings');
  const view=deskView(form.get('view'));
  const id=String(form.get('id')??''), filing=String(form.get('filing')??''), expected=String(form.get('expected')??'');
  let status='filing-failed';
  if(UUID.test(id) && [expected,filing].every(v=>['inbox','test','junk'].includes(v))) {
    try {
      await bookingClient().setOwnerFiling(id,expected,filing);
      revalidatePath('/owner');
      revalidatePath('/owner/bookings');
      status=filing==='inbox'?'restored':'filed';
    } catch(e) { if(e instanceof BookingServiceError && e.status===409) status='filing-conflict'; }
  }
  redirect('/owner/bookings?view='+view+'&status='+status);
}
