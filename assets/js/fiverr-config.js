// Fiverr variant configuration. The only file the Fiverr variant shares with the direct build.
// It holds no direct contact route, no messenger link, no price and no currency.

// OWNER DECISION, NOT VERIFIED: the live gig URL, e.g. 'https://www.fiverr.com/<seller>/<gig>'.
// While this is empty the variant is private: no gig link is rendered and it is not promoted.
export const FIVERR_GIG_URL = '';

export const FIVERR_DRAFT = 'Hi, I’d like a website review. My main goal is more quote requests. Which package covers a review and the first fix? I can share the public page here on Fiverr.';

// Accepts only an https fiverr.com page. Anything else counts as unverified.
export function cleanGigUrl(v) {
  const s = v == null ? '' : String(v).trim();
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && /(^|\.)fiverr\.com$/.test(u.hostname) && u.pathname.length > 1 && !u.username ? u.href : '';
  } catch { return ''; }
}
