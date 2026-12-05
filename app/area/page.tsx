import type { Metadata } from "next";
import Link from "next/link";
import { InfoCard, SectionHeading } from "@/app/_components/Content";
import { PageHero } from "@/app/_components/PageHero";

export const metadata: Metadata = {
  title: { absolute: "Gardner, MA Area & Travel Guide | The Lodge at Kendall Pond" },
  description: "Plan your arrival at Kendall Pond in Gardner, Massachusetts: Route 2, Fitchburg Line travel, driveway parking, check-in, and practical details for your stay.",
  alternates: { canonical: "/area" },
};

export default function AreaPage() {
  return (
    <main id="main-content">
      <PageHero
        eyebrow="Gardner, Massachusetts"
        title="Getting to Kendall Pond."
        intro="Gardner is right off Route 2. We send the street address, directions and entry details privately before your stay."
        image="/images/kpl/2026-10-28/kendall-pond-lodge-autumn-lawn-premium.webp"
        imageAlt="Autumn trees framing the Lodge, lawn and firepit"
        imagePosition="center 55%"
        primaryAction={{ href: "/book", label: "Check dates" }}
        secondaryAction={{ href: "/explore", label: "Local things to do" }}
      />

      <section className="content-section">
        <div className="info-grid info-grid-three">
          <InfoCard title="Driving to Gardner">
            <p>Gardner is off Route 2 in north-central Massachusetts. Your arrival message has the house address and the last few turns.</p>
          </InfoCard>
          <InfoCard title="Coming by train">
            <p>Wachusett Station is on the <a href="https://www.mbta.com/schedules/CR-Fitchburg">MBTA Fitchburg Line from Boston’s North Station</a>. Check the current timetable and service alerts before making plans.</p>
            <p>You’ll need to arrange a ride from the station to the Lodge, as well as transportation for any outings during your stay.</p>
          </InfoCard>
          <InfoCard title="Parking at the house">
            <p>Park free in the driveway. Tell us how many cars you&apos;re bringing before you book.</p>
            <p>The house is on two levels with stairs inside and down to the patio. If stairs are hard for anyone in your group, ask us and we&apos;ll walk you through the layout.</p>
          </InfoCard>
        </div>
      </section>

      <section className="content-section surface-section">
        <SectionHeading eyebrow="Before you arrive" title="A few things to plan ahead." />
        <div className="info-grid info-grid-two">
          <InfoCard title="Arrival and departure" href="/rates#before-you-book" linkLabel="Read the stay details">
            <p>Standard check-in is 3 p.m. and checkout is 11 a.m. Self check-in instructions are sent privately.</p>
            <p>Need to come early or leave late? Ask before you book. It depends on who else is coming or going that day.</p>
          </InfoCard>
          <InfoCard title="Meals at the house" href="/explore" linkLabel="Find coffee, dinner, and a day out">
            <p>The Lodge has a full kitchen and a dining table for everyone. Plan a grocery stop on the way in.</p>
            <p>For meals out, our local guide includes Cafe Edesia and Gardner Ale House, along with ideas for Wachusett and Fitchburg.</p>
          </InfoCard>
        </div>
      </section>

      <section className="content-section">
        <div className="booking-cta-panel">
          <div><p className="eyebrow">Plan your stay</p><h2>Pick your nights.</h2><p>Check dates and see the total before you pay. Questions about getting here? Ask us.</p></div>
          <Link className="button button-primary" href="/book">Check dates →</Link>
        </div>
      </section>
    </main>
  );
}
