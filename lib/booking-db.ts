import 'server-only';
import { PjBookingClient, legacyBookingCall } from './pj-booking-client.mjs';
export { BookingServiceError, publicError } from './pj-booking-client.mjs';
export type Booking = {
 id:string; quote_token:string; created_at:string; check_in:string; check_out:string;
 guest_name:string; guest_email:string; guests:number; pets:number; note:string;
 status:'requested'|'quoted'|'checkout'|'confirmed'|'expired'|'declined';
 nightly_cents:number|null; cleaning_cents:number|null; pet_cents:number|null; tax_cents:number|null;
 other_cents:number|null; other_label:string|null; deposit_cents:number|null; total_cents:number|null;
 cancellation_terms:string|null; balance_terms:string|null; quote_expires:string|null;
 stripe_session_id:string|null; accepted_at:string|null; paid_at:string|null; checkout_started_at:string|null;
 refund_reason:string|null; reservation_sync_error:string|null;
};
export function bookingClient() {
 return new PjBookingClient({baseUrl:process.env.KPL_STORE_URL??'',key:process.env.KPL_STORE_KEY??'',allowLocal:process.env.NODE_ENV!=='production'&&process.env.KPL_ALLOW_LOCAL_PJ==='true'});
}
export function bookingConfigured(){try{bookingClient();return true}catch{return false}}
/** Public requests do not require a Stripe key or a customer login. Payment readiness is separate. */
export function directBookingEnabled(){return process.env.KPL_DIRECT_BOOKING_ENABLED==='true'&&bookingConfigured()}
export function paymentConfigured(){return bookingConfigured()&&/^(sk|rk)_(test|live)_/.test(process.env.STRIPE_SECRET_KEY??'')&&!!process.env.STRIPE_WEBHOOK_SECRET&&/^https:\/\/[^/?#]+$/.test(process.env.KPL_BOOKING_ORIGIN??'')}
export async function findQuote(token:string):Promise<Booking|null>{return bookingClient().findQuote(token) as Promise<Booking|null>}
export function usd(cents:number){return new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100)}
export function hostContactHref() { return '/ask'; }
export function hostEmailHref() {
 const email = process.env.KPL_BOOKING_CONTACT_EMAIL?.trim() ?? '';
 return 'mailto:' + (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? encodeURIComponent(email) : 'info@publiclogic.org');
}

/** Existing KPL calls use a closed compatibility map; no Supabase requests. */
export async function bookingDb<T>(path: string, init: {method?: string; body?: unknown; returnRows?: boolean} = {}): Promise<T> {
  return legacyBookingCall(bookingClient(), path, init) as Promise<T>;
}
export type BookingAttention = {
 generated_at:string; counts:Record<string,number>; open_reconciliation:number; audit_outbox_pending:number;
 items:Array<{id?:string;booking_id?:string;booking_request_id?:string;check_in?:string;check_out?:string;status?:string;
 problems:Array<{code:string;severity:'action'|'todo'|'info';message:string}>}>;
};
export async function bookingAttention(): Promise<BookingAttention> { return bookingClient().attention(); }


export type BookingMessageState = {
 kind:'request_guest'|'request_owner'|'quote_guest'|'confirmed_guest'|'confirmed_owner';
 status:string;
 hold_reason:string|null;
 sent_at:string|null;
 verification:string;
 provider_accepted:boolean;
};

export type BookingMessagingStatus = {
 readiness:{
   enabled:boolean;
   sender_authorized:boolean;
   provider_connected:boolean;
   owner_recipients:number;
   public_base_configured:boolean;
 };
 bookings:Record<string,Partial<Record<BookingMessageState['kind'],BookingMessageState>>>;
};

export async function bookingMessageStatus():Promise<BookingMessagingStatus>{
 return bookingClient().messageStatus() as Promise<BookingMessagingStatus>;
}

export type RentalAgreement = {
 id:string; channel?:'direct'|'airbnb'; booking_request_id:string|null; reservation_ref?:string|null;
 template_key:string; template_version:string;
 title:string; body:string; body_sha256:string; consent_text:string;
 status:'issued'|'signed'|'superseded'|'cancelled'|'expired';
 optional?:boolean; amenity?:string|null; link_expires_at?:string|null;
 guest_name:string|null; guest_email:string|null; check_in:string; check_out:string; guests:number;
 signer_name:string|null; consent_at:string|null; signed_at:string|null; seal_hash:string|null;
 chain:{valid:boolean;length:number;head:string|null};
};
export async function openRentalAgreement(token:string, template:{key:string;version:string;title:string;body:string;consent_text:string}):Promise<RentalAgreement>{
 return bookingClient().openAgreement(token, template) as Promise<RentalAgreement>;
}
export async function findRentalAgreement(token:string):Promise<{required_for_checkout:boolean;agreement:RentalAgreement|null}|null>{
 return bookingClient().agreement(token) as Promise<{required_for_checkout:boolean;agreement:RentalAgreement|null}|null>;
}
export async function signRentalAgreement(token:string, signature:{agreement_id:string;body_sha256:string;consent:boolean;intent:boolean;signer_name:string;client?:{ip?:string;user_agent?:string}}):Promise<RentalAgreement>{
 return bookingClient().signAgreement(token, signature) as Promise<RentalAgreement>;
}

type AgreementSignature = {agreement_id:string;body_sha256:string;consent:boolean;intent:boolean;signer_name:string;client?:{ip?:string;user_agent?:string}};
export type AgreementPdf = {filename:string;content_type:'application/pdf';pdf_base64:string};
export async function rentalAgreementPdf(token:string):Promise<AgreementPdf>{
 return bookingClient().agreementPdf(token) as Promise<AgreementPdf>;
}

// Airbnb stays. The guest's link token is checked by PJ; KPL only checks its shape.
export async function openAirbnbAgreement(linkToken:string):Promise<RentalAgreement>{
 return bookingClient().openAgreementLink(linkToken) as Promise<RentalAgreement>;
}
export async function signAirbnbAgreement(linkToken:string, signature:AgreementSignature):Promise<RentalAgreement>{
 return bookingClient().signAgreementLink(linkToken, signature) as Promise<RentalAgreement>;
}
export async function airbnbAgreementPdf(linkToken:string):Promise<AgreementPdf>{
 return bookingClient().agreementLinkPdf(linkToken) as Promise<AgreementPdf>;
}

export type AgreementDelivery = {
 id:string; kind:'request'|'reminder_1'|'reminder_2'|'checkin'; status:'held'|'ready'|'sent'|'cancelled';
 hold_reason:string|null; due_at:string; sent_at:string|null; cancel_reason:string|null; message:string|null;
};
export type OutstandingAgreement = {
 id:string; channel:'direct'|'airbnb'; status:'issued'|'signed'; title:string; template_version:string;
 booking_request_id:string|null; reservation_ref:string|null; guest_name:string|null;
 check_in:string|null; check_out:string|null; link_expires_at:string|null; opened:boolean; signed_at:string|null;
 deliveries:AgreementDelivery[];
};
export type AirbnbAgreementPolicyView = {
 policy:null|{
  id:string; template_key:string; template_version:string; title:string; body_sha256:string;
  airbnb_exception:string|null; exception_basis:string|null; amenity:string|null; min_nights:number|null;
  listing_disclosed_at:string|null; recorded_by:string; created_at:string;
 };
 allowed_exceptions:string[];
 delivery:'off'|'owner_outbox';
 hold_reason:string|null;
 native_fallback:null|{host_contract_text:string;scheduled_message_text:string};
};
export type OutstandingAgreements = {
 counts:{unsigned:number;unsigned_direct:number;unsigned_airbnb:number;ready_messages:number};
 airbnb:AirbnbAgreementPolicyView;
 house_rules?:HouseRulesView;
 agreements:OutstandingAgreement[];
};
export type HouseRulesReservation = {
 reservation_id:string; reservation_ref:string|null; guest_name:string|null; check_in:string|null; check_out:string|null;
 acknowledged:{rules_version:string;rules_sha256:string;acknowledged_on:string;recorded_at:string}|null;
};
export type HouseRulesView = {
 counts:{upcoming:number;agreed:number;waiting:number};
 chain:{valid:boolean;brokenAt:number|null};
 reservations:HouseRulesReservation[];
};
export async function markHouseRulesAgreed(reservationId:string, input:{rules:{key:string;version:string;text:string};acknowledged_on:string|null}):Promise<{id:string;rules_version:string;acknowledged_on:string;already_recorded:boolean}>{
 return bookingClient().markHouseRulesAgreed(reservationId, input) as Promise<{id:string;rules_version:string;acknowledged_on:string;already_recorded:boolean}>;
}
export async function outstandingAgreements():Promise<OutstandingAgreements>{
 return bookingClient().outstandingAgreements() as Promise<OutstandingAgreements>;
}
export async function markAgreementMessageSent(id:string):Promise<{id:string;status:'sent';sent_at:string}>{
 return bookingClient().markAgreementMessageSent(id) as Promise<{id:string;status:'sent';sent_at:string}>;
}
export async function publishAirbnbAgreementPolicy(input:{
 template:{key:string;version:string;title:string;body:string;consent_text:string};
 airbnb_exception:string|null; exception_basis:string|null; amenity:string|null; min_nights:number|null; listing_disclosed:boolean;
}):Promise<AirbnbAgreementPolicyView>{
 return bookingClient().publishAirbnbAgreementPolicy(input) as Promise<AirbnbAgreementPolicyView>;
}
export async function retireAirbnbAgreementPolicy():Promise<AirbnbAgreementPolicyView>{
 return bookingClient().retireAirbnbAgreementPolicy() as Promise<AirbnbAgreementPolicyView>;
}
