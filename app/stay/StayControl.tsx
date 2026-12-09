'use client';
import { useEffect, useRef, useState } from 'react';
import { openStay, pauseInside } from './actions';

export function StayControl({ readLink = false }: { readLink?: boolean }) {
  const [view, setView] = useState('loading'),
    [available, setAvailable] = useState(false),
    [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false),
    [retry, setRetry] = useState(false);
  const pending = useRef(false),
    key = useRef(''),
    storageKey = useRef(''),
    initial = useRef<Promise<Awaited<ReturnType<typeof openStay>>> | null>(null);
  useEffect(() => {
    let current = true;
    if (!initial.current) {
      const hash = readLink ? new URLSearchParams(location.hash.slice(1)) : null;
      const token = hash?.get('stay') ?? undefined;
      if (token !== undefined) history.replaceState(null, '', location.pathname + location.search);
      initial.current = openStay(token);
    }
    initial.current
      .then((result) => {
        if (current) {
          setView(result.state);
          setAvailable(result.available);
          if (result.scope) {
            storageKey.current = 'kpl.pause.' + result.scope;
            try {
              key.current = sessionStorage.getItem(storageKey.current) ?? '';
            } catch {
              /* Per-tab memory still works. */
            }
            if (key.current) setRetry(true);
          }
        }
      })
      .catch(() => {
        if (current) setView('unavailable');
      });
    return () => {
      current = false;
    };
  }, [readLink]);
  async function pause() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      if (!key.current) {
        key.current = crypto.randomUUID();
        try {
          sessionStorage.setItem(storageKey.current, key.current);
        } catch {
          /* Keep the in-memory key. */
        }
      }
      const result = await pauseInside(key.current);
      setMessage(result.message);
      setRetry(result.state === 'unknown');
      if (result.state !== 'unknown') {
        key.current = '';
        try {
          sessionStorage.removeItem(storageKey.current);
        } catch {
          /* Memory has been cleared. */
        }
        if (result.state !== 'confirmed') setAvailable(false);
      }
    } catch {
      setRetry(true);
      setMessage('The result is unknown. Check this request again or contact your host.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <section aria-label="Indoor speaker">
      <h2>Indoor speaker</h2>
      {view === 'loading' ? (
        <p>Checking this stay’s access…</p>
      ) : available || retry ? (
        <button className="gb-button" type="button" disabled={busy} onClick={pause}>
          {busy ? 'Checking…' : retry ? 'Check this request' : 'Pause inside'}
        </button>
      ) : !message ? (
        <p>
          {view === 'ended'
            ? 'Open the personal stay link from your host to use this control.'
            : 'Use the room’s speaker controls or contact your host.'}
        </p>
      ) : null}
      <p role="status" aria-live="polite">
        {message}
      </p>
    </section>
  );
}
