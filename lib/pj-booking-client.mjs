import { readVerifiedGap } from './direct-gap.mjs';
import { directQuote, shortGapCandidate } from './direct-pricing.mjs';
/**
 * PJ booking API transport. Server-only in Next via booking-db.ts.
 * No credentials or guest data are included in error messages.
 */
export class BookingServiceError extends Error {
    constructor(status = 503, code = 'service_unavailable', correlationId = '') {
        super('The booking service could not complete this request.');
        this.name = 'BookingServiceError';
        this.status = status;
        this.code = code;
        this.correlationId = correlationId;
    }
}
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** An Airbnb guest's agreement link: `<agreement id>.<HMAC>`. PJ checks the HMAC. */
export const AGREEMENT_LINK = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[A-Za-z0-9_-]{43}$/;
export function bookingBase(value, allowLocal = false) {
    let url;
    try {
        url = new URL(value);
    }
    catch {
        throw new BookingServiceError(503, 'not_configured');
    }
    const local = allowLocal && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && url.protocol === 'http:';
    if ((url.protocol !== 'https:' && !local) || url.username || url.password || url.search || url.hash ||
        url.pathname.replace(/\/+$/, '') !== '/api/stayos/booking') {
        throw new BookingServiceError(503, 'not_configured');
    }
    return url.origin + '/api/stayos/booking';
}
function agreementLink(token) {
    if (typeof token !== 'string' || !AGREEMENT_LINK.test(token))
        throw new BookingServiceError(404, 'not_found');
    return token;
}
function identifier(id) {
    if (typeof id !== 'string' || !UUID.test(id))
        throw new BookingServiceError(422, 'invalid_request');
    return id;
}
export class PjBookingClient {
    /** @param {{baseUrl:string,key:string,fetchImpl?:typeof fetch,allowLocal?:boolean,timeoutMs?:number}} config */
    constructor({ baseUrl, key, fetchImpl = globalThis.fetch, allowLocal = false, timeoutMs = 10000 }) {
        this.base = bookingBase(baseUrl, allowLocal);
        if (typeof key !== 'string' || key.length < 32 || key.length > 4096 || /\s/.test(key)) {
            throw new BookingServiceError(503, 'not_configured');
        }
        this.key = key;
        this.fetch = fetchImpl;
        this.timeoutMs = timeoutMs;
    }
    /** @param {string} path @param {{method?:string,body?:any}} options */
    async request(path, { method = 'GET', body } = {}) {
        const bookingRequestRoute = /^\/booking-requests(?:\/[a-zA-Z0-9/-]+)?(?:\?limit=\d{1,3})?$/.test(path);
        const instantSettingsRoute = path === '/instant-settings';
        const paidCalendarRoute = /^\/paid-calendar\?from=\d{4}-\d{2}-\d{2}$/.test(path);
        const agreementRoute = /^\/agreements\/(?:open|lookup|sign|pdf|link\/(?:open|sign|pdf)|airbnb\/(?:sync|policy\/retire)|deliveries\/[0-9a-f-]{36}\/sent|house-rules\/[0-9a-f-]{36}\/agreed)$/.test(path);
        const agreementReadRoute = /^\/agreements\/(?:outstanding|[0-9a-f-]{36}\/proof)$/.test(path);
        const airbnbPolicyRoute = path === '/agreements/airbnb/policy';
        const methodAllowed =
            (agreementRoute && method === 'POST') ||
            (agreementReadRoute && method === 'GET') ||
            (airbnbPolicyRoute && ['GET', 'POST'].includes(method)) ||
            (bookingRequestRoute && ['GET', 'POST'].includes(method)) ||
            (instantSettingsRoute && ['GET', 'PUT'].includes(method)) ||
            (paidCalendarRoute && method === 'GET');
        if (path.includes('..') || !methodAllowed)
            throw new BookingServiceError(400, 'invalid_route');
        return this.send(this.base + path, method, body);
    }
    async send(url, method, body) {
        const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${this.key}` };
        if (method !== 'GET')
            headers['X-PuddleJumper-Request'] = 'true';
        let response;
        try {
            response = await this.fetch(url, {
                method, headers, body: body === undefined ? undefined : JSON.stringify(body),
                cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(this.timeoutMs),
            });
        }
        catch {
            throw new BookingServiceError(503, 'service_unavailable');
        }
        let payload;
        try {
            payload = await response.json();
        }
        catch {
            throw new BookingServiceError(503, 'invalid_response');
        }
        if (!response.ok || payload?.success !== true) {
            const code = typeof payload?.error === 'string' && /^[a-z0-9_]{1,80}$/.test(payload.error)
                ? payload.error : 'service_unavailable';
            const correlation = typeof payload?.correlationId === 'string' && UUID.test(payload.correlationId) ? payload.correlationId : '';
            throw new BookingServiceError(response.ok ? 503 : response.status, code, correlation);
        }
        if (!Object.hasOwn(payload, 'data'))
            throw new BookingServiceError(503, 'invalid_response');
        return payload.data;
    }
    get inquiryBase() { return this.base.replace(/\/booking$/, '/inquiries'); }
    async unansweredInquiryCount() {
        // The scoped summary contains no message bodies or guest contact details.
        const cap = 100;
        const statuses = ['new', 'awaiting_host'];
        const lists = await Promise.all(statuses.map(async (status) => {
            const rows = await this.send(this.inquiryBase + '?status=' + status + '&limit=' + cap, 'GET');
            if (!Array.isArray(rows) || rows.length > cap || rows.some(row => !row || typeof row.id !== 'string' || !row.id || row.status !== status))
                throw new BookingServiceError(503, 'invalid_response');
            return rows.map(row => row.id);
        }));
        const ids = lists.flat();
        if (new Set(ids).size !== ids.length) throw new BookingServiceError(503, 'invalid_response');
        return { count: ids.length, capped: lists.some(list => list.length === cap) };
    }
    async ownerFiling() {
        const data = await this.request('/booking-requests/owner-filing');
        if (!Array.isArray(data?.items) || data.items.length > 100) throw new BookingServiceError(503, 'invalid_response');
        /** @type {Map<string,string>} */
        const filed = new Map();
        for (const item of data.items) {
            if (!item || !UUID.test(item.booking_id) || !['test','junk'].includes(item.filing) || filed.has(item.booking_id))
                throw new BookingServiceError(503,'invalid_response');
            filed.set(item.booking_id,item.filing);
        }
        return filed;
    }
    async setOwnerFiling(id, expected, filing) {
        if (![expected,filing].every(v=>['inbox','test','junk'].includes(v))) throw new BookingServiceError(422,'invalid_request');
        const result = await this.request('/booking-requests/'+identifier(id)+'/filing',{method:'POST',body:{expected,filing}});
        if (result?.filing !== filing) throw new BookingServiceError(503,'invalid_response');
    }
    createInquiry(input) { return this.send(this.inquiryBase, 'POST', input); }
    readInquiry(token) { return this.send(this.inquiryBase + '/lookup', 'POST', { conversation_token: identifier(token) }); }
    replyToInquiry(token, message) {
        return this.send(this.inquiryBase + '/reply', 'POST', { conversation_token: identifier(token), message });
    }
    createRequest(input) { return this.request('/booking-requests', { method: 'POST', body: input }); }
    async findQuote(token) {
        if (typeof token !== 'string' || !UUID.test(token))
            return null;
        try {
            return await this.request('/booking-requests/lookup', { method: 'POST', body: { quote_token: token } });
        }
        catch (error) {
            if (error.status === 404)
                return null;
            throw error;
        }
    }
    list(limit = 100) {
        if (!Number.isInteger(limit) || limit < 1 || limit > 100)
            throw new BookingServiceError(422, 'invalid_request');
        return this.request(`/booking-requests?limit=${limit}`);
    }
    paidCalendar(from) {
        return this.request('/paid-calendar?from=' + encodeURIComponent(from));
    }
    async get(id) {
        try {
            return await this.request(`/booking-requests/${identifier(id)}`);
        }
        catch (error) {
            if (error.status === 404)
                return null;
            throw error;
        }
    }
    issueQuote(id, input) { return this.request(`/booking-requests/${identifier(id)}/quote`, { method: 'POST', body: input }); }
    instantSettings() { return this.request('/instant-settings'); }
    updateInstantSettings(settings) { return this.request('/instant-settings', { method: 'PUT', body: settings }); }
    async autoPrice(id, now = new Date()) {
        // Read trusted booking data from PJ, never guest-supplied money.
        const booking = await this.get(id);
        const settings = await this.instantSettings();
        let quote;
        try {
            const gap = booking?.status === 'requested' && shortGapCandidate(booking,settings) &&
              await readVerifiedGap(this, booking);
            quote = directQuote(booking, settings, now, gap);
        }
        catch { throw new BookingServiceError(422, 'policy_violation'); }
        // PJ rechecks Airbnb, overlaps, policy, arithmetic and request state,
        // then persists the exact amount used by emails and Stripe checkout.
        return this.issueQuote(id, quote);
    }
    beginCheckout(token) { return this.request('/booking-requests/begin-checkout', { method: 'POST', body: { quote_token: identifier(token) } }); }
    attachCheckout(id, session) { return this.request(`/booking-requests/${identifier(id)}/attach-checkout`, { method: 'POST', body: { stripe_session_id: session } }); }
    confirmPayment(id, session, amount) { return this.request(`/booking-requests/${identifier(id)}/confirm-payment`, { method: 'POST', body: { stripe_session_id: session, amount_cents: amount } }); }
    expireCheckout(id, session) {
        return this.request(`/booking-requests/${identifier(id)}/expire-checkout`, { method: 'POST', body: { stripe_session_id: session } });
    }
    release(id) { return this.request(`/booking-requests/${identifier(id)}/release`, { method: 'POST' }); }
    attention() { return this.request('/booking-requests/attention'); }
    messageStatus() { return this.request('/booking-requests/message-status'); }
    sendQuote(id) { return this.request(`/booking-requests/${identifier(id)}/send-quote`, { method: 'POST' }); }
    resolveReconciliation(id, note) { return this.request(`/booking-requests/${identifier(id)}/reconciliation/resolve`, { method: 'POST', body: { note } }); }
    // Rental agreement: the quote token goes in the body, never the URL.
    openAgreement(token, template) { return this.request('/agreements/open', { method: 'POST', body: { quote_token: identifier(token), template } }); }
    async agreement(token) {
        try {
            return await this.request('/agreements/lookup', { method: 'POST', body: { quote_token: identifier(token) } });
        }
        catch (error) {
            if (error.status === 404)
                return null;
            throw error;
        }
    }
    async signAgreement(token, signature) {
        const { agreement_id, body_sha256, consent, intent, signer_name, client } = signature ?? {};
        if (!UUID.test(agreement_id ?? '') || !/^[0-9a-f]{64}$/.test(body_sha256 ?? ''))
            throw new BookingServiceError(422, 'invalid_request');
        return this.request('/agreements/sign', { method: 'POST', body: {
            quote_token: identifier(token), agreement_id, body_sha256, consent: consent === true, intent: intent === true,
            signer_name: typeof signer_name === 'string' ? signer_name : '', client,
        } });
    }
    agreementProof(id) { return this.request(`/booking-requests/${identifier(id)}/agreements`); }
    /** The signed copy as `{ filename, content_type, pdf_base64 }`. */
    async agreementPdf(token) { return this.request('/agreements/pdf', { method: 'POST', body: { quote_token: identifier(token) } }); }
    // Airbnb stays: the link token goes in the body, never a PJ URL.
    async openAgreementLink(linkToken) { return this.request('/agreements/link/open', { method: 'POST', body: { link_token: agreementLink(linkToken) } }); }
    async signAgreementLink(linkToken, signature) {
        const { agreement_id, body_sha256, consent, intent, signer_name, client } = signature ?? {};
        if (!UUID.test(agreement_id ?? '') || !/^[0-9a-f]{64}$/.test(body_sha256 ?? ''))
            throw new BookingServiceError(422, 'invalid_request');
        return this.request('/agreements/link/sign', { method: 'POST', body: {
            link_token: agreementLink(linkToken), agreement_id, body_sha256, consent: consent === true, intent: intent === true,
            signer_name: typeof signer_name === 'string' ? signer_name : '', client,
        } });
    }
    async agreementLinkPdf(linkToken) { return this.request('/agreements/link/pdf', { method: 'POST', body: { link_token: agreementLink(linkToken) } }); }
    // Owner: unsigned agreements on both channels, and the Airbnb gate. PJ sends nothing.
    async outstandingAgreements() { return this.request('/agreements/outstanding'); }
    async agreementRecord(id) { return this.request(`/agreements/${identifier(id)}/proof`); }
    async markAgreementMessageSent(id) { return this.request(`/agreements/deliveries/${identifier(id)}/sent`, { method: 'POST', body: { sent_by: 'kpl:owner' } }); }
    async markHouseRulesAgreed(reservationId, input) {
        const { rules, acknowledged_on } = input ?? {};
        return this.request(`/agreements/house-rules/${identifier(reservationId)}/agreed`, { method: 'POST', body: {
            rules: rules ? { key: rules.key, version: rules.version, text: rules.text } : undefined,
            acknowledged_on: typeof acknowledged_on === 'string' && acknowledged_on ? acknowledged_on : undefined,
            recorded_by: 'kpl:owner',
        } });
    }
    async airbnbAgreementPolicy() { return this.request('/agreements/airbnb/policy'); }
    async publishAirbnbAgreementPolicy(input) {
        const { template, airbnb_exception, exception_basis, amenity, min_nights, listing_disclosed } = input ?? {};
        return this.request('/agreements/airbnb/policy', { method: 'POST', body: {
            template, airbnb_exception: airbnb_exception || null, exception_basis: exception_basis || null, amenity: amenity || null,
            min_nights: Number.isInteger(min_nights) ? min_nights : null, listing_disclosed: listing_disclosed === true, recorded_by: 'kpl:owner',
        } });
    }
    async retireAirbnbAgreementPolicy() { return this.request('/agreements/airbnb/policy/retire', { method: 'POST' }); }
    contentStatus() { return this.send(new URL('/api/stayos/content/status', this.base).href, 'GET'); }
    registerCalendar(url) { return this.send(new URL('/api/stayos/content/calendar-source', this.base).href, 'POST', { url }); }
}
/**
 * Compatibility for the small number of existing KPL call sites. This is a
 * closed operation map, NOT a PostgREST client. Nothing under /rest/v1 is sent.
 * Confirmation is deliberately unavailable here: callers must keep its structured outcome.
 * @param {PjBookingClient} client @param {string} path
 * @param {{method?:string,body?:any,returnRows?:boolean}} options
 */
export async function legacyBookingCall(client, path, { method = 'GET', body = {} } = {}) {
    if (path === 'rpc/kpl_confirm_payment')
        throw new Error('Payment confirmation requires the structured confirmPayment result.');
    if (path === 'kpl_booking_requests' && method === 'POST')
        return [await client.createRequest(body)];
    if (path.startsWith('kpl_booking_requests?') && method === 'GET') {
        const query = new URLSearchParams(path.slice('kpl_booking_requests?'.length));
        const keys = [...query.keys()];
        if (keys.some(key => !['id', 'quote_token', 'select', 'order', 'limit'].includes(key)) || new Set(keys).size !== keys.length) {
            throw new BookingServiceError(400, 'invalid_route');
        }
        if (query.has('id') || query.has('quote_token')) {
            if (query.has('id') && query.has('quote_token') || query.has('order') || query.has('limit'))
                throw new BookingServiceError(400, 'invalid_route');
            const value = query.get(query.has('id') ? 'id' : 'quote_token');
            if (!value?.startsWith('eq.') || !UUID.test(value.slice(3)))
                throw new BookingServiceError(400, 'invalid_route');
            const row = query.has('id') ? await client.get(value.slice(3)) : await client.findQuote(value.slice(3));
            return row ? [row] : [];
        }
        if (query.get('order') && query.get('order') !== 'created_at.desc')
            throw new BookingServiceError(400, 'invalid_route');
        const limit = query.get('limit') ?? '100';
        if (!/^\d{1,3}$/.test(limit))
            throw new BookingServiceError(400, 'invalid_route');
        const rows = await client.list(Number(limit));
        if (!Array.isArray(rows))
            throw new BookingServiceError(503, 'invalid_response');
        return rows;
    }
    if (method !== 'POST')
        throw new BookingServiceError(400, 'invalid_route');
    switch (path) {
        case 'rpc/kpl_issue_quote': {
            const result = await client.issueQuote(body.p_id, {
                nightly_cents: body.p_nightly, cleaning_cents: body.p_cleaning, pet_cents: body.p_pet,
                tax_cents: body.p_tax, other_cents: body.p_other, other_label: body.p_other_label,
                deposit_cents: body.p_deposit, total_cents: body.p_total,
                cancellation_terms: body.p_cancellation, balance_terms: body.p_balance, quote_expires: body.p_expires,
            });
            if (!UUID.test(result?.quote_token ?? ''))
                throw new BookingServiceError(503, 'invalid_response');
            return result.quote_token;
        }
        case 'rpc/kpl_begin_checkout': return [await client.beginCheckout(body.p_token)];
        case 'rpc/kpl_attach_checkout': return booleanOutcome(await client.attachCheckout(body.p_id, body.p_session));
        case 'rpc/kpl_release_quote': return booleanOutcome(await client.release(body.p_id));
        default: throw new BookingServiceError(400, 'invalid_route');
    }
}
function booleanOutcome(result) {
    if (typeof result?.ok !== 'boolean')
        throw new BookingServiceError(503, 'invalid_response');
    return result.ok;
}
export function publicError(code) {
    const messages = {
        calendar_unavailable: 'We can’t confirm these dates right now. Please try again later.',
        calendar_conflict: 'These dates cannot be booked right now. Please contact your hosts or choose another stay.',
        overlaps_reservation: 'These dates are not available. Please choose another stay.',
        overlapping_active_stay: 'These dates are being held. If you already sent a request, contact your hosts to check its status.',
        not_eligible: 'This quote cannot be paid now. Please contact your hosts.',
        policy_violation: 'The quote needs host review before you can continue.',
        policy_reassessment_required: 'Your hosts need to review this quote before payment.',
        rate_limited: 'There have been several attempts. Please wait a moment before trying again.',
        invalid_request: 'Please check the dates, guest count, and contact details.',
        idempotency_conflict: 'We couldn’t safely match this retry. Please contact your hosts to check the original request.',
        not_configured: 'Direct booking is not available right now.',
        checkout_closed: 'This payment session is closed. Please contact your hosts before paying again.',
        acceptance_required: 'Please accept the quote and terms before continuing.',
        message_unavailable: 'Email delivery is not available right now. The quote is still safe and can be sent later.',
        quote_expired: 'This quote is no longer open. Check the dates and issue a new quote.',
        agreement_required: 'Please read and sign the rental agreement before paying the deposit.',
        agreement_changed: 'The rental agreement was updated. Please read the new version before signing.',
        consent_required: 'Please agree to sign and receive records electronically.',
        intent_required: 'Please tick the box to confirm you mean to sign.',
        name_required: 'Please type your full name to sign.',
        agreement_draft: 'The rental agreement is still a draft and can’t be signed yet.',
        link_expired: 'This agreement link has expired. Please message your hosts on Airbnb for a new one.',
        agreement_cancelled: 'This reservation was cancelled, so there is nothing to sign.',
        link_replaced: 'This agreement was replaced by a newer version. Please use the latest link from your hosts.',
        not_signed: 'The signed copy is ready once the agreement is signed.',
        not_ready: 'That message isn’t ready to send yet.',
        exception_not_allowed: 'Airbnb allows a separate agreement only for the exceptions listed.',
        basis_required: 'Say what makes this Airbnb exception apply.',
        amenity_required: 'Name the optional amenity the agreement covers.',
        invalid_rules: 'The house rules text is missing. Reload the page and try again.',
        invalid_date: 'The date the guest agreed can’t be in the future.',
        reservation_not_confirmed: 'That Airbnb reservation isn’t confirmed any more.',
    };
    return messages[code] || 'We couldn’t confirm the result. Please contact your hosts before trying again.';
}
