import type { Booking } from './booking-db';
export function stayNights(checkIn: string, checkOut: string): number;
export function propertyToday(now?: Date): string;
export function validateGuestRequest(raw: Record<string, unknown>, now?: Date): {
 check_in: string; check_out: string; guest_name: string; guest_email: string;
 guests: number; pets: number; note: string; request_key?: string;
};
export function publicBookingState(booking: Booking, payment?: string): 'refund_review'|'confirmed'|'needs_attention'|'checking'|'expired'|'cancelled'|'quote';
export type StaySelection = Pick<Booking, 'check_in'|'check_out'|'guests'|'pets'>;
export type StayOffer = {
 stay_cents: number; pet_cents: number; tax_cents: number; other_cents: number; other_label: string|null;
 total_cents: number; deposit_cents: number; cancellation_terms: string; balance_terms: string; version: string;
};
export type SelectedStayOffer = StayOffer & { extra_guest_cents: number };
export function offerForGuest(quote: StaySelection & Pick<Booking,
 'nightly_cents'|'cleaning_cents'|'pet_cents'|'tax_cents'|'other_cents'|'other_label'|'total_cents'|'deposit_cents'|'balance_terms'|'cancellation_terms'
>): StayOffer;
export function beginGuestCheckout(options: {
 token: string; accepted: boolean; origin: string; reviewedVersion?: string;
 pj: {beginCheckout(token: string): Promise<Booking | null>; attachCheckout(id: string, session: string): Promise<{ok: boolean}>};
 stripe: (path: string, form?: URLSearchParams, key?: string) => Promise<{id?: string; url?: string; status?: string; payment_status?: string}>;
}): Promise<{kind: 'checking'|'redirect'; url: string}>;
export function verifyPaymentSignature(body: string, signature: string|null, secret: string, now?: number): boolean;
export function handlePaymentWebhook(options: {
 body: string; signature: string|null; env: Record<string,string|undefined>;
 pj: {
  confirmPayment(id: string, session: string, amount: number): Promise<{ok: boolean; refund_required?: boolean; rejected?: string}>;
  expireCheckout(id: string, session: string): Promise<{ok: boolean}>;
 };
}): Promise<{status: number; body: Record<string,unknown>; outcome?: string}>;
