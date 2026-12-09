'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export function PaymentStatusRefresh() {
  const router = useRouter();
  useEffect(() => {
    const timers = [2000, 5000, 10000, 20000, 40000].map(delay =>
      window.setTimeout(() => router.refresh(), delay)
    );
    return () => timers.forEach(timer => window.clearTimeout(timer));
  }, [router]);
  return <button className="stay-date-clear" type="button" onClick={() => router.refresh()}>Check payment status</button>;
}
