import { BookingServiceError, rentalAgreementPdf } from '@/lib/booking-db';
import { UUID } from '@/lib/pj-booking-client.mjs';
import { rentalAgreementEnabled } from '@/lib/rental-agreement.mjs';
import { agreementPdfResponse, agreementPdfUnavailable } from '@/lib/agreement-pdf-response';

export const dynamic = 'force-dynamic';

/** The direct guest's signed copy. PJ refuses an unsigned agreement. */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!rentalAgreementEnabled() || !UUID.test(token)) return agreementPdfUnavailable();
  try {
    return agreementPdfResponse(await rentalAgreementPdf(token));
  } catch (error) {
    return agreementPdfUnavailable(error instanceof BookingServiceError && error.status === 404 ? 404 : 503);
  }
}
