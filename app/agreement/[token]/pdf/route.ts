import { airbnbAgreementPdf, BookingServiceError } from '@/lib/booking-db';
import { AGREEMENT_LINK } from '@/lib/pj-booking-client.mjs';
import { rentalAgreementEnabled } from '@/lib/rental-agreement.mjs';
import { agreementPdfResponse, agreementPdfUnavailable } from '@/lib/agreement-pdf-response';

export const dynamic = 'force-dynamic';

/** The Airbnb guest's signed copy. PJ checks the link and refuses an unsigned agreement. */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!rentalAgreementEnabled() || !AGREEMENT_LINK.test(token)) return agreementPdfUnavailable();
  try {
    return agreementPdfResponse(await airbnbAgreementPdf(token));
  } catch (error) {
    return agreementPdfUnavailable(error instanceof BookingServiceError && error.status === 404 ? 404 : 503);
  }
}
