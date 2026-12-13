import 'server-only';
import type { AgreementPdf } from './booking-db';

/** Hands a signed agreement PDF from PJ to the guest's browser, never cached or indexed. */
export function agreementPdfResponse(copy: AgreementPdf): Response {
  const bytes = Buffer.from(copy.pdf_base64, 'base64');
  if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') return new Response('Not available', { status: 503 });
  const filename = (copy.filename || 'rental-agreement.pdf').replace(/[^A-Za-z0-9._-]/g, '-').slice(0, 100);
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename.endsWith('.pdf') ? filename : filename + '.pdf'}"`,
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex, nofollow',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export function agreementPdfUnavailable(status = 404): Response {
  return new Response(status === 404 ? 'Not found' : 'Not available', {
    status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  });
}
