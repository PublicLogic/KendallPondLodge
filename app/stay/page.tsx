import type { Metadata } from 'next';
import Link from 'next/link';
import { StayControl } from './StayControl';
import '../guidebook/guestbook.css';
export const metadata: Metadata = {
  title: 'Your stay · Kendall Pond Lodge',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};
export default function StayPage() {
  return (
    <main id="main-content" className="content-section booking-page stay-page">
      <p className="eyebrow">The Lodge at Kendall Pond</p>
      <h1>Your stay</h1>
      <StayControl readLink />
      <Link href="/guidebook">Open the Lodge guidebook</Link>
    </main>
  );
}
