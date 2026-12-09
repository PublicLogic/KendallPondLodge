import type { Metadata } from 'next';
import Link from 'next/link';
import { hostEmailHref } from '@/lib/booking-db';
import { GuestQuestionForm } from './GuestQuestionForm';
import styles from '../book/book.module.css';

export const metadata: Metadata = {
  title: 'Ask Nate & Allie', alternates: {canonical: '/ask'},
  description: 'Ask the hosts about the rooms, waterfront or your stay at the Lodge at Kendall Pond.',
};
export default function AskPage() {
  return <main id="main-content" className={styles.page}>
    <div className={styles.frame}>
      <section className={styles.intro}>
        <p className={styles.eyebrow}>The Lodge at Kendall Pond</p><h1>Ask Nate &amp; Allie</h1>
        <p className={styles.lede}>Wondering which bedroom is on the main floor, or what to bring for the pond? Send us a note. You can ask before picking dates.</p>
        <div className={styles.related}><Link href="/book">See dates and prices</Link></div>
      </section>
      <section className={'booking-panel ' + styles.panel} aria-label="Message your hosts"><GuestQuestionForm emailHref={hostEmailHref()} /></section>
    </div>
  </main>;
}
