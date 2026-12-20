// Fiverr variant. Loads the fictional sample catalogue and the Fiverr config only.
// It never loads the direct build's app, core or channel modules.
import { DEMOS } from '../assets/js/demos.js';
import { FIVERR_GIG_URL, FIVERR_DRAFT, cleanGigUrl } from '../assets/js/fiverr-config.js';

const $ = (s) => document.querySelector(s);
const el = (tag, props = {}, text = '') => { const n = document.createElement(tag); Object.assign(n, props); if (text) n.textContent = text; return n; };
const gig = cleanGigUrl(FIVERR_GIG_URL);
const PACKAGES = [
  ['Basic', 'Audit', ['One public page, one goal', 'Checked at phone and desktop widths', 'All observed findings ranked in a PDF', 'One report correction round'], 'No implementation, staging changes or recheck after edits.'],
  ['Standard', 'Audit + fix', ['Up to three pages on one journey', 'Same PDF and checks', 'One agreed S edit', 'One recheck at both widths', 'One revision round'], 'No second fix, M or L task, new page or integration.'],
  ['Premium', 'Audit + three fixes', ['Up to five pages on one journey', 'Same PDF and checks', 'Up to three agreed S edits', 'One recheck of those edits at both widths', 'Two revision rounds'], 'No fourth edit, M or L task, retainer, redesign or guarantee.'],
];

document.body.dataset.gig = gig ? 'verified' : 'unverified';
$('#fv-msg').textContent = FIVERR_DRAFT;
const gigLink = (label, cls) => el('a', { className: cls, href: gig, rel: 'noopener noreferrer', referrerPolicy: 'no-referrer' }, label);
if (gig) {
  $('#fv-private').remove();
  $('#fv-cta').prepend(gigLink('View gig on Fiverr', 'btn btn--accent btn--lg'));
}
for (const [tier, name, included, excluded] of PACKAGES) {
  const card = el('article', { className: 'card pk__card' });
  card.dataset.plan = tier.toLowerCase();
  card.append(el('p', { className: 'eyebrow' }, tier), el('h3', {}, name), el('p', { className: 'pk__price' }, gig ? 'Check price on Fiverr' : 'Shown on the gig page once it is verified'));
  const ul = el('ul', { className: 'pk__list' });
  included.forEach((x) => ul.append(el('li', {}, x)));
  const ex = el('p', { className: 'small pk__ex' });
  ex.append(el('b', {}, 'Not included. '), document.createTextNode(excluded));
  card.append(ul, ex);
  if (gig) card.append(gigLink('View gig on Fiverr', 'btn btn--ink'));
  $('#fv-packages').append(card);
}
for (const d of DEMOS) {
  const li = el('li');
  li.dataset.sample = d.id;
  li.append(el('b', {}, d.name), el('span', { className: 'small' }, d.industry), el('span', { className: 'stamp' }, 'Fictional demo'));
  $('#fv-samples-list').append(li);
}
$('#fv-copy').addEventListener('click', async () => {
  let ok = false;
  try { await navigator.clipboard.writeText(FIVERR_DRAFT); ok = true; } catch { ok = false; }
  $('#fv-status').textContent = ok ? 'Message copied. Paste it into your Fiverr inbox.' : 'Select and copy this message.';
});
window.__fiverrReady = true;
