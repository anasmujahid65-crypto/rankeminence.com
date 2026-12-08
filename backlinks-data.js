/*
 * Rankeminence — Backlink Marketplace Config & Site Catalog
 *
 * Add new rows by hand, following the format of the existing rows.
 * Normalization rules:
 * - Domain: strip markdown links "[x](url)", trim, lowercase, remove protocol and trailing slash.
 *   id = domain with dots turned into hyphens. Warn on duplicate domains.
 * - Traffic: e.g. "5.8K US", "14.9 K CA ", "22.2k US", "33.7K BD" -> traffic (K=1e3, M=1e6, B=1e9)
 *   and trafficCountry (2-letter uppercase code). Warn if unparseable or code missing.
 * - Country: map USA/US -> United States, UK/GB -> United Kingdom, CA -> Canada, AU -> Australia,
 *   BD -> Bangladesh, IN -> India, PK -> Pakistan; keep unknown values as written + warn.
 * - Link Type: "1 dofollow", "2 NoFollow", "Dofollow" -> linkCount (number or null) and linkType ('dofollow'|'nofollow').
 * - Price: "10$" or "$10" -> numeric USD value (e.g. 10).
 * - Warnings: flag when PA equals DA ("PA equals DA; check for a copy error") and on missing DA/DR/AS/PA.
 *
 * Column assumptions (OWNER TO CONFIRM):
 * - AS: Authority Score (Semrush) — OWNER TO CONFIRM
 * - trafficCountry: 2-letter code after traffic number = top traffic country — OWNER TO CONFIRM
 * - country: the site's primary or target country — OWNER TO CONFIRM
 * - linkCount: maximum number of outbound links allowed in the guest post — OWNER TO CONFIRM
 */

window.BACKLINK_CONFIG = {
  whatsappNumber: '',      // OWNER: digits only incl. country code, e.g. 923001234567
  fallbackEmail: 'hello@rankeminence.com',
  dataVerified: '',        // OWNER: e.g. 'Dec 2026'; hide the "Metrics last verified" line when empty
  turnaround: '',          // OWNER: e.g. '24 to 72 hours'
  maxCartItems: 20,
  orderWebhookUrl: ''      // optional; if set, POST the order JSON (fetch, keepalive, fire-and-forget, errors ignored) before opening WhatsApp
};

window.BACKLINK_SITES = [
  {id:'activepropertycare-com',domain:'activepropertycare.com',da:33,dr:65,as:29,pa:33,niche:'Real Estate / Property Maintenance',traffic:5800,trafficCountry:'US',country:'United States',linkCount:1,linkType:'dofollow',price:10},
  {id:'depotheap-com',domain:'depotheap.com',da:15,dr:55,as:20,pa:15,niche:'Home Improvement / Shopping',traffic:2500,trafficCountry:'CA',country:'United Kingdom',linkCount:1,linkType:'dofollow',price:20},
  {id:'flyarchitecture-net',domain:'flyarchitecture.net',da:22,dr:55,as:28,pa:22,niche:'Architecture',traffic:4500,trafficCountry:'US',country:'Canada',linkCount:2,linkType:'dofollow',price:10},
  {id:'besttarahi-com',domain:'besttarahi.com',da:31,dr:69,as:29,pa:31,niche:'General / Multi-Niche',traffic:2900,trafficCountry:'US',country:'Australia',linkCount:2,linkType:'nofollow',price:20},
  {id:'freelogopng-com',domain:'freelogopng.com',da:31,dr:70,as:39,pa:31,niche:'Art, Design & Graphics',traffic:1800,trafficCountry:'US',country:'United States',linkCount:null,linkType:'dofollow',price:10},
  {id:'turbogeek-org',domain:'turbogeek.org',da:30,dr:70,as:33,pa:30,niche:'Technology',traffic:4200,trafficCountry:'CA',country:'United Kingdom',linkCount:1,linkType:'dofollow',price:20},
  {id:'webtosociety-com',domain:'webtosociety.com',da:28,dr:64,as:37,pa:28,niche:'Technology',traffic:33700,trafficCountry:'BD',country:'Canada',linkCount:1,linkType:'dofollow',price:10},
  {id:'tomoson-com',domain:'tomoson.com',da:55,dr:70,as:44,pa:55,niche:'Digital Marketing & SEO',traffic:8300,trafficCountry:'US',country:'Australia',linkCount:3,linkType:'dofollow',price:20},
  {id:'traveltweaks-com',domain:'traveltweaks.com',da:35,dr:68,as:38,pa:35,niche:'Travel',traffic:14900,trafficCountry:'CA',country:'United States',linkCount:1,linkType:'dofollow',price:10},
  {id:'playmyworld-com',domain:'playmyworld.com',da:37,dr:70,as:37,pa:37,niche:'Gaming',traffic:36600,trafficCountry:'US',country:'United Kingdom',linkCount:1,linkType:'dofollow',price:20},
  {id:'feedbuzzard-com',domain:'feedbuzzard.com',da:56,dr:70,as:33,pa:56,niche:'General / Multi-Niche',traffic:22200,trafficCountry:'US',country:'Canada',linkCount:1,linkType:'dofollow',price:10},
  {id:'thriftyevents-net',domain:'thriftyevents.net',da:31,dr:56,as:26,pa:31,niche:'Events & Lifestyle',traffic:15200,trafficCountry:'US',country:'Australia',linkCount:1,linkType:'dofollow',price:20},
  {id:'booksummaryclub-com',domain:'booksummaryclub.com',da:34,dr:72,as:34,pa:34,niche:'Books & Publishing',traffic:9600,trafficCountry:'US',country:'United States',linkCount:1,linkType:'dofollow',price:10}
];
