// AuditLoop v2.2 — channel configuration and contact policy. Pure, no DOM.
// Used by the direct build only. The isolated Fiverr variant never loads this file: it reads
// fiverr-config.js alone. Every value below is an OWNER DECISION and ships unset. No number, no price.
import { FIVERR_GIG_URL, FIVERR_DRAFT, cleanGigUrl } from './fiverr-config.js';

export { FIVERR_DRAFT, cleanGigUrl };

export const CONFIG = Object.freeze({
  // WhatsApp destination: international digits only (country code first, no "+", spaces or leading zero).
  // NOT APPROVED. While this is empty no WhatsApp control, link or sticky bar is rendered anywhere.
  whatsappNumber: '',
  // Verified Fiverr gig URL: set in fiverr-config.js. NOT VERIFIED (empty), so the Fiverr variant
  // stays private: no gig link, no public promotion, noindex.
  fiverrGigUrl: FIVERR_GIG_URL,
  // Prices: NOT APPROVED. Cards are quote-only. There is deliberately no price field in this build.
  pricesApproved: false,
  // Package scope (page caps, fix allowance, revision rounds). Draft scope shown as quote-only cards.
  // Set false to replace the grid with the single "confirm the scope before quoting" sentence.
  packageScopeApproved: true,
  // Device-only click counts. NOT APPROVED: off. Even when on, nothing leaves the device.
  localCounts: false,
  // Journey checks v2 (eight-check method). NOT APPROVED. Never applied to the six demos or stored reports.
  journeyV2Approved: false,
});

export const CHANNELS = Object.freeze(['direct', 'fiverr']);

/* ---------- destinations ---------- */

// Returns the digits when they form a plausible international number, otherwise ''.
export function cleanNumber(v) {
  const s = v == null ? '' : String(v);
  return /^[1-9]\d{7,14}$/.test(s) ? s : '';
}
// A WhatsApp draft link. The message is percent-encoded exactly once. Null when no number is approved.
export function whatsappUrl(number, message) {
  const n = cleanNumber(number);
  if (!n) return null;
  return `https://wa.me/${n}?text=${encodeURIComponent(String(message ?? ''))}`;
}

// What a channel may show. An unknown channel gets no contact action at all.
export function contactPolicy(channel, cfg = CONFIG) {
  if (channel === 'direct') return { channel, email: true, whatsapp: Boolean(cleanNumber(cfg.whatsappNumber)), gig: false, promote: true };
  if (channel === 'fiverr') { const gig = Boolean(cleanGigUrl(cfg.fiverrGigUrl)); return { channel, email: false, whatsapp: false, gig, promote: gig }; }
  return { channel: 'unknown', email: false, whatsapp: false, gig: false, promote: false };
}

/* ---------- audiences and drafts (exact copy from the v2.2 spec, section 1 and 8) ---------- */

export const AUDIENCES = Object.freeze({
  clinics: {
    id: 'clinics', noun: 'clinic', demoId: 'demo-lumen',
    eyebrow: 'Clinic website audit',
    h1: 'Can patients book from their phone?',
    sub: 'I’ll check how patients find a service, call your clinic or book a visit. You’ll get a ranked list of changes and the option to have me make them.',
    positioning: 'A website review of the steps from choosing a service to booking a visit.',
    waLabel: 'Discuss my clinic on WhatsApp', emailLabel: 'Email about my clinic', emailSubject: 'AuditLoop · Clinic audit',
    sample: 'See a clinic sample',
    proof: 'Public pages only for the audit. Please leave out patient details.',
    privacy: 'Please don’t send patient details.',
    addendum: 'This is a review of the public website. It does not assess clinical care or patient records.',
    final: 'Let’s check the booking process.',
    draft: 'Hi, I’d like a website audit for my clinic. Could you check how someone books a visit or calls from a phone? I’ll share our public website link here.',
    faq: [
      ['Do you need patient records?', 'No. Send only your public website link and whether calls or bookings matter most. I stop before submitting a booking.'],
      ['Will you change our booking system?', 'The audit leaves your site untouched. I’ll agree any website changes with you first. Booking software changes are outside this package.'],
    ],
  },
  interiors: {
    id: 'interiors', noun: 'studio', demoId: 'demo-kestrel',
    eyebrow: 'Interior design website audit',
    h1: 'What happens after the last project photo?',
    sub: 'I’ll follow a visitor from your portfolio to the enquiry form, show where the next step is hard to find and offer to fix it.',
    positioning: 'A review of the path from viewing a project to asking for a consultation.',
    waLabel: 'Discuss my studio on WhatsApp', emailLabel: 'Email about my studio', emailSubject: 'AuditLoop · Studio audit',
    sample: 'See a studio sample',
    proof: 'See the page, the proposed edit and how to check it.',
    privacy: 'Please leave out client addresses, project names and budgets.',
    addendum: '',
    final: 'Let’s check the route to an enquiry.',
    draft: 'Hi, I’d like a website audit for my interior design studio. Could you check how visitors get from a project gallery to an enquiry? I’ll share our public website link here.',
    faq: [
      ['Will you redesign our portfolio?', 'Your photography and layout stay in place unless we agree a specific edit. I’ll check how a visitor moves from a project to an enquiry.'],
      ['Can our designer make the changes?', 'Yes. The PDF gives your designer the page, suggested change and a check for each fix.'],
    ],
  },
});
export const FAQ_ALL = Object.freeze(['Can you guarantee more bookings or enquiries?', 'No. I can show you where a visitor may get stuck and check whether an agreed change works. Results depend on your traffic, offer and follow-up.']);

// Appended only on a direct plan action.
export const planDraft = (message, planName) => (planName ? `${message} I’m interested in ${planName}.` : message);

/* ---------- packages: scope only, never a price ---------- */

export const PACKAGES = Object.freeze([
  { id: 'audit', name: 'Audit', fiverr: 'Basic', fixes: 0, note: '',
    included: ['One public page, one goal', 'Checked at phone and desktop widths', 'All observed findings ranked in a PDF', 'One report correction round'],
    excluded: 'No implementation, staging changes or recheck after edits.' },
  { id: 'audit-fix', name: 'Audit + fix', fiverr: 'Standard', fixes: 1, note: 'Includes one fix',
    included: ['Up to three pages on one journey', 'Same PDF and checks', 'One agreed S edit', 'One recheck at both widths', 'One revision round'],
    excluded: 'No second fix, M or L task, new page or integration.' },
  { id: 'audit-three', name: 'Audit + three fixes', fiverr: 'Premium', fixes: 3, note: '',
    included: ['Up to five pages on one journey', 'Same PDF and checks', 'Up to three agreed S edits', 'One recheck of those edits at both widths', 'Two revision rounds'],
    excluded: 'No fourth edit, M or L task, retainer, redesign or guarantee.' },
]);
export const PACKAGE_RULES = Object.freeze({
  all: 'One site and one visitor task. A revision corrects or clarifies agreed work. New pages, journeys and requests need a separate scope.',
  edit: 'Each S edit is one existing label, link destination, spacing adjustment or equivalent change on an agreed page.',
  noFix: 'If no eligible edit emerges, I’ll agree a revised scope with you before proceeding. I never invent an issue or substitute work without consent.',
  noScope: 'Tell me which page and action matter most. I’ll confirm the scope before quoting.',
  written: 'I’ll confirm access, scope and the quote in writing before work starts. Results aren’t guaranteed.',
});

/* ---------- device-only counts (off unless approved; never a network call) ---------- */

export const COUNT_KEY = 'auditloop_counts';
const PLACEMENTS = ['header', 'hero', 'sticky', 'plan', 'close', 'sample', 'fallback'];
const DESTS = ['email', 'whatsapp', 'fiverr'];
// Stores only a tally per channel/audience/placement/destination. No ID, URL, number or text.
export function bumpCount(storage, ev, cfg = CONFIG) {
  if (!cfg.localCounts || !storage || !ev) return false;
  if (!CHANNELS.includes(ev.channel) || !PLACEMENTS.includes(ev.placement) || !DESTS.includes(ev.destination)) return false;
  try {
    const cur = JSON.parse(storage.getItem(COUNT_KEY) || '{}');
    const k = [ev.kind === 'copy_message' ? 'copy_message' : 'contact_click', ev.channel, AUDIENCES[ev.audience] ? ev.audience : 'general', ev.placement, ev.destination].join('|');
    cur[k] = (Number(cur[k]) || 0) + 1;
    storage.setItem(COUNT_KEY, JSON.stringify(cur));
    return true;
  } catch { return false; }
}
