// Six fictional demo audits. Every business, URL and figure below is invented.
const F = (id, title, detail, category, severity, impact, effort, source = '') => ({
  id, title, detail, category, severity, impact, effort, basis: source ? 'measured' : 'assessed', source,
});
const LAB = 'Fictional lab run (demo data)';
const none = { value: null, source: '' };

export const DEMOS = [
  {
    id: 'demo-fernbrook', demo: true, name: 'Fernbrook Outfitters', url: 'https://fernbrook-outfitters.example',
    industry: 'Outdoor gear e-commerce', auditor: 'AuditLoop demo', date: '2026-11-18', currency: 'USD',
    visitors: 48000, convRate: 1.4, aov: 86,
    measured: { conversion: none, performance: { value: 41, source: LAB }, seo: none, accessibility: none, trust: none },
    findings: [
      F('fb1', 'Checkout forces account creation', 'Guest checkout is hidden behind a small text link. Make guest checkout the default path and offer account creation after purchase.', 'conversion', 'critical', 5, 2),
      F('fb2', 'Product pages load a 3.1 MB hero carousel', 'Five full-size images load before the first product photo is visible. Serve one responsive image and lazy-load the rest.', 'performance', 'high', 4, 2, LAB),
      F('fb3', 'Shipping cost only revealed at the last step', 'Show a shipping estimate on the product page and in the basket so the total is never a surprise.', 'conversion', 'high', 4, 1),
      F('fb4', 'Category pages share one title tag', 'All 34 category pages use the same title. Write a unique title and description for each.', 'seo', 'medium', 3, 2),
      F('fb5', 'Size selector cannot be used with a keyboard', 'The size buttons are unfocusable divs. Use radio inputs so every shopper can choose a size.', 'accessibility', 'high', 3, 2),
      F('fb6', 'Returns policy is buried in the footer', 'Surface the 60-day returns promise next to the add-to-basket button.', 'trust', 'low', 2, 1),
    ],
  },
  {
    id: 'demo-lumen', demo: true, name: 'Lumen Dental Studio', url: 'https://lumen-dental.example',
    industry: 'Local dental clinic', auditor: 'AuditLoop demo', date: '2026-11-21', currency: 'GBP',
    visitors: 6200, convRate: 2.1, aov: 180,
    measured: { conversion: none, performance: { value: 78, source: LAB }, seo: none, accessibility: none, trust: none },
    findings: [
      F('ld1', 'Booking form asks for 14 fields', 'Cut the first step to name, phone and preferred day. Collect the medical history at the appointment.', 'conversion', 'high', 5, 2),
      F('ld2', 'Phone number is an image on mobile', 'Replace it with a tap-to-call link at the top of every page.', 'conversion', 'medium', 4, 1),
      F('ld3', 'No page for each treatment', 'Whitening, implants and aligners share one page. Give each treatment its own page with pricing guidance.', 'seo', 'medium', 3, 3),
      F('ld4', 'Opening hours contradict the map listing', 'The site says Saturday open, the listing says closed. Align both.', 'trust', 'medium', 2, 1),
      F('ld5', 'Light grey text on white in the price list', 'Body text fails contrast in the fees table. Darken it to at least 4.5:1.', 'accessibility', 'medium', 2, 1),
    ],
  },
  {
    id: 'demo-tallyhand', demo: true, name: 'Tallyhand', url: 'https://tallyhand.example',
    industry: 'B2B SaaS, invoicing', auditor: 'AuditLoop demo', date: '2026-11-25', currency: 'USD',
    visitors: 22000, convRate: 3.2, aov: 39,
    measured: { conversion: none, performance: { value: 88, source: LAB }, seo: none, accessibility: { value: 91, source: LAB }, trust: none },
    findings: [
      F('th1', 'Pricing page hides the monthly price', 'Only annual pricing is shown. Add a monthly toggle and state the price plainly.', 'conversion', 'medium', 4, 1),
      F('th2', 'Trial signup requires a card', 'Test a no-card trial for the entry plan.', 'conversion', 'medium', 4, 3),
      F('th3', 'Comparison pages are missing', 'Prospects search for alternatives by name. Publish honest comparison pages.', 'seo', 'low', 3, 3),
      F('th4', 'Customer logos have no supporting quotes', 'Pair each logo with one line of evidence from that customer.', 'trust', 'low', 2, 2),
    ],
  },
  {
    id: 'demo-casamiro', demo: true, name: 'Casa Miro Boutique Hotel', url: 'https://casa-miro.example',
    industry: 'Boutique hotel', auditor: 'AuditLoop demo', date: '2026-12-01', currency: 'EUR',
    visitors: 15500, convRate: 0.9, aov: 410,
    measured: { conversion: none, performance: { value: 29, source: LAB }, seo: none, accessibility: none, trust: none },
    findings: [
      F('cm1', 'Booking engine opens on a different domain', 'Guests are sent to an unbranded third-party page and many leave. Embed the booking step or brand the handover.', 'conversion', 'critical', 5, 4),
      F('cm2', 'Homepage video is 24 MB and autoplays', 'Replace it with a poster image and load the video on request.', 'performance', 'critical', 4, 2, LAB),
      F('cm3', 'No direct-booking incentive shown', 'State the best-rate promise and the free breakfast for direct bookings next to the dates picker.', 'conversion', 'high', 4, 1),
      F('cm4', 'Room pages have no structured data', 'Add hotel and room markup so rates and reviews can appear in search results.', 'seo', 'medium', 3, 2),
      F('cm5', 'Gallery images have no alt text', 'Describe each room photo for screen reader users and image search.', 'accessibility', 'high', 2, 2),
      F('cm6', 'Reviews are from 2021', 'Show recent guest reviews with dates.', 'trust', 'high', 3, 1),
    ],
  },
  {
    id: 'demo-northpier', demo: true, name: 'Northpier Coffee Roasters', url: 'https://northpier-coffee.example',
    industry: 'Coffee subscription', auditor: 'AuditLoop demo', date: '2026-12-05', currency: 'GBP',
    visitors: 9800, convRate: 2.6, aov: 27,
    measured: { conversion: none, performance: { value: 93, source: LAB }, seo: { value: 90, source: LAB }, accessibility: none, trust: none },
    findings: [
      F('np1', 'Subscription cancel terms are unclear', 'Say "pause or cancel any time" beside the subscribe button.', 'conversion', 'low', 3, 1),
      F('np2', 'Grind selector resets on every visit', 'Remember the last grind choice for returning customers.', 'conversion', 'low', 2, 2),
      F('np3', 'Focus outline removed from buttons', 'Restore a visible focus style on every interactive element.', 'accessibility', 'medium', 2, 1),
    ],
  },
  {
    id: 'demo-kestrel', demo: true, name: 'Kestrel & Vane Architects', url: 'https://kestrel-vane.example',
    industry: 'Architecture practice', auditor: 'AuditLoop demo', date: '2026-12-09', currency: 'GBP',
    visitors: 3100, convRate: 0.6, aov: 2400,
    measured: { conversion: none, performance: { value: 55, source: LAB }, seo: none, accessibility: none, trust: none },
    findings: [
      F('kv1', 'No enquiry route from project pages', 'Each case study ends without a next step. Add a short enquiry prompt under every project.', 'conversion', 'high', 5, 1),
      F('kv2', 'Contact form fails silently on error', 'A missed field clears the whole form. Keep entries and show which field needs attention.', 'conversion', 'high', 4, 2),
      F('kv3', 'Portfolio images are uncompressed', 'Project pages weigh over 12 MB. Compress and size images for the layout.', 'performance', 'high', 3, 2, LAB),
      F('kv4', 'Service area is never stated', 'Say which regions the practice works in, on the homepage and in page titles.', 'seo', 'high', 3, 1),
      F('kv5', 'Menu is hover-only', 'The navigation cannot be opened by keyboard or touch. Make it a button-driven menu.', 'accessibility', 'critical', 3, 2),
      F('kv6', 'No fees guidance at all', 'Add a plain-language guide to how fees work to pre-qualify enquiries.', 'trust', 'medium', 2, 2),
    ],
  },
];
