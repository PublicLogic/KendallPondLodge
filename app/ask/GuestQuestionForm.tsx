'use client';

import { useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { clearGuestRequestKey, createGuestRequestKeyManager } from '@/lib/guest-request-key.mjs';
import { submitGuestQuestion } from './actions';

export function GuestQuestionForm({emailHref}: {emailHref: string}) {
  const [pending, setPending] = useState(false);
  const [received, setReceived] = useState(false);
  const [error, setError] = useState('');
  const keys = useRef<ReturnType<typeof createGuestRequestKeyManager> | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError('');
    let storage: Storage | null = null;
    try { storage = window.sessionStorage; } catch { /* In-memory retry keys still work. */ }
    try {
      keys.current ??= createGuestRequestKeyManager(storage, 'question');
      const key = await keys.current(form);
      form.set('client_request_id', key);
      const result = await submitGuestQuestion(form);
      if (result.received) {
        clearGuestRequestKey(storage, key, 'question');
        setReceived(true);
      } else setError(result.message ?? 'Please try again.');
    } catch {
      setError('We couldn’t confirm that your question was saved. Try again or email us below.');
    } finally {
      setPending(false);
    }
  }

  if (received) return <div role="status"><h2>Thanks for your question.</h2>
    <p>Your message is saved for Nate and Allie. We’ll reply by email.</p><Link href="/book">See dates and prices</Link></div>;
  return <form onSubmit={submit} className="booking-form">
    <label>Your name<input name="guest_name" autoComplete="name" required minLength={2} maxLength={100} /></label>
    <label>Email for a reply<input name="guest_email" type="email" autoComplete="email" required maxLength={254} /></label>
    <label>Your question<textarea name="message" required rows={5} maxLength={4000} /></label>
    <div className="booking-honeypot" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
    {error && <p role="alert" className="booking-alert">{error}</p>}
    <button className="button button-primary" type="submit" disabled={pending}>{pending ? 'Sending…' : 'Send question'}</button>
    <p>Prefer email? <a href={emailHref}>Email Nate and Allie</a>.</p>
  </form>;
}
