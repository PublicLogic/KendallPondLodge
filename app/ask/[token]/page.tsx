import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { bookingClient, hostEmailHref } from '@/lib/booking-db';
import { BookingServiceError, UUID } from '@/lib/pj-booking-client.mjs';
import { replyToHosts } from '../actions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {title: 'Your conversation with the Lodge', robots: {index: false, follow: false}, referrer: 'no-referrer'};
type Message = {id: string; author: 'guest' | 'host' | 'system'; body: string};
export default async function GuestThread({params, searchParams}: {
  params: Promise<{token: string}>; searchParams: Promise<{status?: string}>;
}) {
  const {token} = await params;
  if (!UUID.test(token)) notFound();
  let thread;
  try {
    thread = await bookingClient().readInquiry(token);
  } catch (error) {
    if (error instanceof BookingServiceError && error.status === 404) notFound();
    return <main id="main-content" className="content-section"><h1>Your conversation is temporarily unavailable</h1><a href={hostEmailHref()}>Email Nate and Allie</a></main>;
  }
  if (!thread?.inquiry || !Array.isArray(thread.messages)) notFound();
  const {status} = await searchParams;
  return <main id="main-content" className="content-section booking-page">
    <h1>Your conversation with Nate &amp; Allie</h1>
    <ol>{thread.messages.filter((m: Message) => m.author === 'host' || m.author === 'guest').map((m: Message) =>
      <li key={m.id}><strong>{m.author === 'guest' ? 'You' : 'Your hosts'}</strong><p className="booking-terms">{m.body}</p></li>)}</ol>
    {status === 'saved' && <p role="status">Your reply is saved.</p>}
    {status === 'invalid' && <p role="alert">Please enter a reply of up to 4,000 characters.</p>}
    {status === 'check' && <p role="alert">We couldn’t verify delivery. Check the conversation above before trying again.</p>}
    {thread.inquiry.status !== 'closed' && <form action={replyToHosts} className="booking-form">
      <input type="hidden" name="token" value={token} />
      <label>Your reply<textarea name="message" required rows={3} maxLength={4000} /></label>
      <button className="button button-primary" type="submit">Send reply</button>
    </form>}
    <p><a href={hostEmailHref()}>Email Nate and Allie</a></p>
  </main>;
}
