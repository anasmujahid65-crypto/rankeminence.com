/* Rankeminence — Backlink Marketplace & WhatsApp Order Cart */
(() => {
  'use strict';

  const esc = (str) =>
    String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const CFG = Object.assign(
    {
      whatsappNumber: '',
      fallbackEmail: 'hello@rankeminence.com',
      dataVerified: '',
      turnaround: '',
      maxCartItems: 20,
      orderWebhookUrl: ''
    },
    window.BACKLINK_CONFIG || {}
  );

  const SITES = Array.isArray(window.BACKLINK_SITES) ? window.BACKLINK_SITES : [];
  const SITE_MAP = new Map(SITES.map((s) => [s.id, s]));

  const COLS_KEY = 'rankeminence.backlinks.columns.v2';
  const CART_KEY = 'rankeminence.backlinks.cart.v1';
  const CUST_KEY = 'rankeminence.backlinks.customer.v1';
  const FILTERS_KEY = 'rankeminence.backlinks.filters-open.v1';

  const safeGet = (key) => {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  };

  const safeSet = (key, val) => {
    try {
      window.localStorage.setItem(key, JSON.stringify(val));
    } catch {
      /* Ignore storage errors */
    }
  };

  const fmtMoney = (n) => {
    const num = Number(n) || 0;
    return '$' + num.toLocaleString('en-US');
  };

  const fmtTraffic = (n) => {
    if (n === null || n === undefined || !Number.isFinite(Number(n))) return null;
    const v = Number(n);
    if (v >= 1e9) return `${+(v / 1e9).toFixed(1)}B`;
    if (v >= 1e6) return `${+(v / 1e6).toFixed(1)}M`;
    if (v >= 1e3) return `${+(v / 1e3).toFixed(1)}K`;
    return String(v);
  };

  const copyText = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
      ta.remove();
      return ok;
    }
  };

  /* ---------------------------------------------------------
     1. Columns Definition & Persistence
  --------------------------------------------------------- */
  const COLUMNS = [
    { key: 'domain', label: 'Domain', defaultVisible: true, locked: true, align: 'left', colCls: 'bl-col-domain', sortKey: 'domain' },
    { key: 'da', label: 'DA', defaultVisible: true, locked: false, align: 'center', colCls: 'bl-col-metric', sortKey: 'da', tooltip: 'Moz Domain Authority' },
    { key: 'dr', label: 'DR', defaultVisible: true, locked: false, align: 'center', colCls: 'bl-col-metric', sortKey: 'dr', tooltip: 'Ahrefs Domain Rating' },
    { key: 'as', label: 'AS', defaultVisible: false, locked: false, align: 'center', colCls: 'bl-col-metric', sortKey: 'as', tooltip: 'Authority Score (Semrush)' },
    { key: 'pa', label: 'PA', defaultVisible: false, locked: false, align: 'center', colCls: 'bl-col-metric', sortKey: 'pa', tooltip: 'Moz Page Authority' },
    { key: 'niche', label: 'Niche', defaultVisible: true, locked: false, align: 'left', colCls: 'bl-col-niche', sortKey: 'niche' },
    { key: 'traffic', label: 'Traffic', defaultVisible: true, locked: false, align: 'right', colCls: 'bl-col-traffic', sortKey: 'traffic', tooltip: 'Estimated organic traffic & top country' },
    { key: 'country', label: 'Country', defaultVisible: true, locked: false, align: 'left', colCls: 'bl-col-country', sortKey: 'country', tooltip: "Site's primary or target country" },
    { key: 'linkType', label: 'Link type', defaultVisible: false, locked: false, align: 'left', colCls: 'bl-col-link', sortKey: 'linkType' },
    { key: 'price', label: 'Price', defaultVisible: true, locked: false, align: 'right', colCls: 'bl-col-price', sortKey: 'price' },
    { key: 'action', label: '', defaultVisible: true, locked: true, align: 'right', colCls: 'bl-col-action', sortKey: null }
  ];

  const DATA_COLUMNS = COLUMNS.filter((c) => c.key !== 'action');
  const DEFAULT_VISIBLE = DATA_COLUMNS.filter((c) => c.defaultVisible).map((c) => c.key);

  const loadVisibleCols = () => {
    const saved = safeGet(COLS_KEY);
    if (Array.isArray(saved)) {
      const valid = saved.filter((k) => DATA_COLUMNS.some((c) => c.key === k));
      if (!valid.includes('domain')) valid.unshift('domain');
      return new Set(valid);
    }
    return new Set(DEFAULT_VISIBLE);
  };

  let visibleCols = loadVisibleCols();

  const saveVisibleCols = () => {
    safeSet(COLS_KEY, [...visibleCols]);
  };

  /* ---------------------------------------------------------
     2. Hero Stats, Config Notes & Hero Animation
  --------------------------------------------------------- */
  const initHeaderAndConfig = () => {
    const countEl = document.getElementById('bl-hero-count');
    const statSites = document.getElementById('bl-stat-sites');
    const statDr = document.getElementById('bl-stat-dr');
    const statCountries = document.getElementById('bl-stat-countries');
    const statPrice = document.getElementById('bl-stat-price');

    const drVals = SITES.map((s) => s.dr).filter((v) => typeof v === 'number');
    const countries = new Set(SITES.map((s) => s.country).filter(Boolean));
    const prices = SITES.map((s) => s.price).filter((v) => typeof v === 'number');

    if (countEl) countEl.textContent = String(SITES.length);
    if (statSites) statSites.textContent = String(SITES.length);
    if (statDr) statDr.textContent = drVals.length ? String(Math.max(...drVals)) : '—';
    if (statCountries) statCountries.textContent = String(countries.size);
    if (statPrice) statPrice.textContent = prices.length ? fmtMoney(Math.min(...prices)) : '—';

    const verifiedEl = document.getElementById('bl-verified-line');
    if (verifiedEl && CFG.dataVerified) {
      verifiedEl.textContent = `Metrics last verified: ${CFG.dataVerified}`;
      verifiedEl.style.display = 'inline';
    }

    const turnNote = document.getElementById('bl-turnaround-note');
    const faqTurn = document.getElementById('bl-faq-turnaround');
    if (CFG.turnaround) {
      if (turnNote) turnNote.textContent = `Typical turnaround: ${CFG.turnaround}.`;
      if (faqTurn) faqTurn.textContent = `Typical turnaround is ${CFG.turnaround}. We confirm exact timing with you on WhatsApp.`;
    }

    const waDigits = String(CFG.whatsappNumber || '').replace(/\D/g, '');
    const notListedLink = document.getElementById('bl-not-listed-link');
    if (notListedLink) {
      if (waDigits) {
        const msg = encodeURIComponent('Hi Rankeminence, I am looking for a guest-post site that is not on your marketplace list.');
        notListedLink.href = `https://wa.me/${waDigits}?text=${msg}`;
        notListedLink.target = '_blank';
        notListedLink.rel = 'noopener';
        notListedLink.textContent = 'Ask on WhatsApp';
      } else {
        notListedLink.href = 'contact.html';
        notListedLink.textContent = 'Ask us directly';
      }
    }

    const sendBtn = document.getElementById('bl-send-btn');
    if (sendBtn && !waDigits) {
      sendBtn.textContent = 'Send order by email';
      console.warn('BACKLINK_CONFIG.whatsappNumber is empty; order button will fall back to email (' + CFG.fallbackEmail + ').');
    }
  };

  let animTimers = [];
  const playHeroAnimation = () => {
    const sheet = document.getElementById('bl-hero-sheet');
    const stamp = document.getElementById('bl-hero-stamp');
    if (!sheet) return;
    const items = Array.from(sheet.querySelectorAll('.bl-sheet-item'));

    animTimers.forEach((t) => clearTimeout(t));
    animTimers = [];

    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      sheet.classList.remove('bl-sheet-ready', 'bl-sheet-play');
      items.forEach((el) => el.classList.add('bl-item-done'));
      if (stamp) stamp.classList.add('bl-stamp-in');
      return;
    }

    sheet.classList.remove('bl-sheet-play');
    sheet.classList.add('bl-sheet-ready');
    items.forEach((el) => el.classList.remove('bl-item-done'));
    if (stamp) stamp.classList.remove('bl-stamp-in');

    void sheet.offsetWidth;

    animTimers.push(setTimeout(() => sheet.classList.add('bl-sheet-play'), 20));
    [400, 700, 1000, 1300, 1600].forEach((delay, idx) => {
      if (items[idx]) {
        animTimers.push(setTimeout(() => items[idx].classList.add('bl-item-done'), delay));
      }
    });
    if (stamp) {
      animTimers.push(setTimeout(() => stamp.classList.add('bl-stamp-in'), 1900));
    }
  };

  /* ---------------------------------------------------------
     3. Toast Helper
  --------------------------------------------------------- */
  const toastEl = document.getElementById('bl-toast');
  let toastTimer = null;

  const showToast = (html, onAction) => {
    if (!toastEl) return;
    clearTimeout(toastTimer);
    toastEl.innerHTML = html;
    toastEl.classList.add('bl-is-visible');
    const btn = toastEl.querySelector('[data-toast-action]');
    if (btn && onAction) {
      btn.addEventListener('click', () => {
        onAction();
        toastEl.classList.remove('bl-is-visible');
      });
    }
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('bl-is-visible');
    }, 5000);
  };

  /* ---------------------------------------------------------
     4. Filter, Sort & Pagination State + URL Sync
  --------------------------------------------------------- */
  const TRAFFIC_BUCKETS = [
    { id: 'under-1k', label: 'Under 1K', min: 0, max: 999 },
    { id: '1k-5k', label: '1K to 5K', min: 1000, max: 4999 },
    { id: '5k-10k', label: '5K to 10K', min: 5000, max: 9999 },
    { id: '10k-25k', label: '10K to 25K', min: 10000, max: 24999 },
    { id: '25k-50k', label: '25K to 50K', min: 25000, max: 49999 },
    { id: '50k-plus', label: '50K+', min: 50000, max: Infinity }
  ];

  const DATA_BOUNDS = (() => {
    const nums = (fn) => SITES.map(fn).filter((v) => typeof v === 'number' && Number.isFinite(v));
    const minMax = (arr) => (arr.length ? [Math.min(...arr), Math.max(...arr)] : [0, 100]);
    const distinct = (fn) => [...new Set(SITES.map(fn).filter((v) => v !== null && v !== undefined && v !== ''))].sort();
    const distinctPrices = [...new Set(nums((s) => s.price))].sort((a, b) => a - b);

    return {
      da: minMax(nums((s) => s.da)),
      dr: minMax(nums((s) => s.dr)),
      as: minMax(nums((s) => s.as)),
      pa: minMax(nums((s) => s.pa)),
      price: minMax(nums((s) => s.price)),
      distinctPrices,
      niches: distinct((s) => s.niche),
      countries: distinct((s) => s.country),
      trafficCountries: distinct((s) => s.trafficCountry),
      linkTypes: distinct((s) => s.linkType)
    };
  })();

  const defaultState = () => ({
    q: '',
    daMin: null, daMax: null,
    drMin: null, drMax: null,
    asMin: null, asMax: null,
    paMin: null, paMax: null,
    priceMin: null, priceMax: null,
    traffic: [],
    niche: [],
    country: [],
    tc: [],
    type: [],
    links: [],
    missing: false,
    sort: 'dr-desc',
    page: 1,
    pageSize: 25,
    nicheSearch: ''
  });

  let state = defaultState();
  let expandedIds = new Set();

  const parseRangeParam = (val) => {
    if (!val) return [null, null];
    const parts = String(val).split('-');
    const min = parts[0] !== '' && parts[0] !== undefined ? Number(parts[0]) : null;
    const max = parts[1] !== '' && parts[1] !== undefined ? Number(parts[1]) : null;
    return [Number.isFinite(min) ? min : null, Number.isFinite(max) ? max : null];
  };

  const formatRangeParam = (min, max) => {
    if (min === null && max === null) return '';
    return `${min !== null ? min : ''}-${max !== null ? max : ''}`;
  };

  const loadStateFromUrl = () => {
    const p = new URLSearchParams(window.location.search);
    if (p.has('q')) state.q = p.get('q') || '';
    [state.daMin, state.daMax] = parseRangeParam(p.get('da'));
    [state.drMin, state.drMax] = parseRangeParam(p.get('dr'));
    [state.asMin, state.asMax] = parseRangeParam(p.get('as'));
    [state.paMin, state.paMax] = parseRangeParam(p.get('pa'));
    [state.priceMin, state.priceMax] = parseRangeParam(p.get('price'));

    const splitList = (k) => (p.get(k) ? p.get(k).split(',').map((v) => v.trim()).filter(Boolean) : []);
    state.traffic = splitList('traffic');
    state.niche = splitList('niche');
    state.country = splitList('country');
    state.tc = splitList('tc');
    state.type = splitList('type');
    state.links = splitList('links');
    state.missing = p.get('missing') === '1';

    if (p.get('sort')) state.sort = p.get('sort');
    const pg = parseInt(p.get('page'), 10);
    if (Number.isFinite(pg) && pg >= 1) state.page = pg;
  };

  const syncUrl = () => {
    try {
      const url = new URL(window.location.href);
      const p = new URLSearchParams();
      if (state.q.trim()) p.set('q', state.q.trim());
      const ranges = [
        ['da', state.daMin, state.daMax],
        ['dr', state.drMin, state.drMax],
        ['as', state.asMin, state.asMax],
        ['pa', state.paMin, state.paMax],
        ['price', state.priceMin, state.priceMax]
      ];
      ranges.forEach(([k, mn, mx]) => {
        const s = formatRangeParam(mn, mx);
        if (s) p.set(k, s);
      });
      if (state.traffic.length) p.set('traffic', state.traffic.join(','));
      if (state.niche.length) p.set('niche', state.niche.join(','));
      if (state.country.length) p.set('country', state.country.join(','));
      if (state.tc.length) p.set('tc', state.tc.join(','));
      if (state.type.length) p.set('type', state.type.join(','));
      if (state.links.length) p.set('links', state.links.join(','));
      if (state.missing) p.set('missing', '1');
      if (state.sort !== 'dr-desc') p.set('sort', state.sort);
      if (state.page > 1) p.set('page', String(state.page));
      const qs = p.toString();
      const next = url.pathname + (qs ? '?' + qs : '') + url.hash;
      window.history.replaceState({}, '', next);
    } catch {
      /* Ignore history errors */
    }
  };

  const matchesSite = (site, st, skipGroup) => {
    if (skipGroup !== 'q' && st.q.trim()) {
      const q = st.q.trim().toLowerCase();
      const hay = `${site.domain || ''} ${site.niche || ''} ${site.country || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    const checkRange = (val, min, max) => {
      if (min === null && max === null) return true;
      if (val === null || val === undefined || !Number.isFinite(Number(val))) return st.missing;
      const n = Number(val);
      if (min !== null && n < min) return false;
      if (max !== null && n > max) return false;
      return true;
    };

    if (skipGroup !== 'da' && !checkRange(site.da, st.daMin, st.daMax)) return false;
    if (skipGroup !== 'dr' && !checkRange(site.dr, st.drMin, st.drMax)) return false;
    if (skipGroup !== 'as' && !checkRange(site.as, st.asMin, st.asMax)) return false;
    if (skipGroup !== 'pa' && !checkRange(site.pa, st.paMin, st.paMax)) return false;
    if (skipGroup !== 'price' && !checkRange(site.price, st.priceMin, st.priceMax)) return false;

    if (skipGroup !== 'traffic' && st.traffic.length) {
      if (site.traffic === null || site.traffic === undefined) {
        if (!st.missing) return false;
      } else {
        const hit = st.traffic.some((bid) => {
          const b = TRAFFIC_BUCKETS.find((x) => x.id === bid);
          return b && site.traffic >= b.min && site.traffic <= b.max;
        });
        if (!hit) return false;
      }
    }

    if (skipGroup !== 'niche' && st.niche.length) {
      if (!site.niche) { if (!st.missing) return false; }
      else if (!st.niche.includes(site.niche)) return false;
    }

    if (skipGroup !== 'country' && st.country.length) {
      if (!site.country) { if (!st.missing) return false; }
      else if (!st.country.includes(site.country)) return false;
    }

    if (skipGroup !== 'tc' && st.tc.length) {
      if (!site.trafficCountry) { if (!st.missing) return false; }
      else if (!st.tc.includes(site.trafficCountry)) return false;
    }

    if (skipGroup !== 'type' && st.type.length) {
      if (!site.linkType) { if (!st.missing) return false; }
      else if (!st.type.includes(site.linkType)) return false;
    }

    if (skipGroup !== 'links' && st.links.length) {
      if (site.linkCount === null || site.linkCount === undefined) {
        if (!st.missing) return false;
      } else {
        const c = Number(site.linkCount);
        const hit = st.links.some((l) => (l === '3+' ? c >= 3 : c === Number(l)));
        if (!hit) return false;
      }
    }

    return true;
  };

  const countExcludedForMissing = () => {
    if (state.missing) return 0;
    const withMissing = Object.assign({}, state, { missing: true });
    const countWith = SITES.filter((s) => matchesSite(s, withMissing)).length;
    const countWithout = SITES.filter((s) => matchesSite(s, state)).length;
    return Math.max(0, countWith - countWithout);
  };

  const sortSites = (list) => {
    const [key, dir] = state.sort.split('-');
    const mul = dir === 'asc' ? 1 : -1;

    return list.slice().sort((a, b) => {
      const av = a[key];
      const bv = b[key];
      const aMiss = av === null || av === undefined || av === '';
      const bMiss = bv === null || bv === undefined || bv === '';
      if (aMiss !== bMiss) return aMiss ? 1 : -1;

      if (!aMiss && !bMiss) {
        if (typeof av === 'number' && typeof bv === 'number') {
          if (av !== bv) return (av - bv) * mul;
        } else {
          const cmp = String(av).localeCompare(String(bv));
          if (cmp !== 0) return cmp * mul;
        }
      }
      // Tie-breakers: DR desc, DA desc, price asc
      const drDiff = (b.dr ?? -1) - (a.dr ?? -1);
      if (drDiff !== 0) return drDiff;
      const daDiff = (b.da ?? -1) - (a.da ?? -1);
      if (daDiff !== 0) return daDiff;
      return (a.price ?? 999999) - (b.price ?? 999999);
    });
  };

  const countActiveFilterGroups = () => {
    let n = 0;
    if (state.q.trim()) n++;
    if (state.daMin !== null || state.daMax !== null) n++;
    if (state.drMin !== null || state.drMax !== null) n++;
    if (state.asMin !== null || state.asMax !== null) n++;
    if (state.paMin !== null || state.paMax !== null) n++;
    if (state.priceMin !== null || state.priceMax !== null) n++;
    if (state.traffic.length) n++;
    if (state.niche.length) n++;
    if (state.country.length) n++;
    if (state.tc.length) n++;
    if (state.type.length) n++;
    if (state.links.length) n++;
    return n;
  };

  /* ---------------------------------------------------------
     5. Cart State, Persistence & Order Builder
  --------------------------------------------------------- */
  const loadCart = () => {
    const saved = safeGet(CART_KEY);
    if (saved && Array.isArray(saved.ids)) {
      return {
        ids: saved.ids.filter((x) => typeof x === 'string'),
        details: saved.details && typeof saved.details === 'object' ? saved.details : {}
      };
    }
    return { ids: [], details: {} };
  };

  let cart = loadCart();
  let lastRemoved = null;
  let undoTimer = null;

  const saveCart = () => {
    safeSet(CART_KEY, cart);
  };

  const getCartTotals = () => {
    let validCount = 0;
    let total = 0;
    cart.ids.forEach((id) => {
      const site = SITE_MAP.get(id);
      if (site) {
        validCount += 1;
        total += Number(site.price) || 0;
      }
    });
    return { count: cart.ids.length, validCount, total };
  };

  const toggleCartItem = (id) => {
    const idx = cart.ids.indexOf(id);
    if (idx !== -1) {
      cart.ids.splice(idx, 1);
      saveCart();
      renderCartUI(true);
      renderTable();
      return;
    }
    if (cart.ids.length >= (Number(CFG.maxCartItems) || 20)) {
      showToast(`Cart limit reached (max ${CFG.maxCartItems} sites per order).`);
      return;
    }
    cart.ids.push(id);
    saveCart();
    renderCartUI(true);
    renderTable();
  };

  const buildOrderMessage = () => {
    const now = new Date();
    const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let rand = '';
    for (let i = 0; i < 4; i++) rand += chars[Math.floor(Math.random() * chars.length)];
    const orderId = `RK-${ymd}-${rand}`;

    const name = (document.getElementById('bl-co-name')?.value || '').trim();
    const wa = (document.getElementById('bl-co-wa')?.value || '').trim();
    const email = (document.getElementById('bl-co-email')?.value || '').trim();
    const siteUrl = (document.getElementById('bl-co-site')?.value || '').trim();
    const notes = (document.getElementById('bl-co-notes')?.value || '').trim();
    const contentEl = document.querySelector('input[name="coContent"]:checked');
    const contentChoice = contentEl ? contentEl.value : 'I will send my own article';

    const validItems = cart.ids.map((id) => SITE_MAP.get(id)).filter(Boolean);
    const total = validItems.reduce((sum, s) => sum + (Number(s.price) || 0), 0);

    const lines = [
      `New backlink order ${orderId}`,
      `Name: ${name}`,
      `WhatsApp: ${wa}`,
      `Email: ${email || '—'}`,
      `Website to promote: ${siteUrl}`,
      `Content: ${contentChoice}`,
      '',
      `Sites (${validItems.length}):`
    ];

    validItems.forEach((s, i) => {
      const linkStr = s.linkCount ? `${s.linkCount} ${s.linkType}` : s.linkType;
      lines.push(`${i + 1}. ${s.domain} | DA ${s.da ?? '—'} | DR ${s.dr ?? '—'} | ${linkStr} | ${fmtMoney(s.price)}`);
      const d = cart.details[s.id];
      if (d && (d.targetUrl || d.anchor)) {
        const parts = [];
        if (d.targetUrl) parts.push(`Target: ${d.targetUrl}`);
        if (d.anchor) parts.push(`Anchor: ${d.anchor}`);
        lines.push(`   ${parts.join(' | ')}`);
      }
    });

    lines.push('');
    lines.push(`Total: ${fmtMoney(total)}`);
    if (notes) lines.push(`Notes: ${notes}`);

    return { orderId, text: lines.join('\n'), validItems, total, name, wa, email, siteUrl, contentChoice, notes };
  };

  /* ---------------------------------------------------------
     6. Rendering: Filters Sidebar & Active Chips
  --------------------------------------------------------- */
  const filtersBody = document.getElementById('bl-filters-body');
  const chipsBar = document.getElementById('bl-chips-bar');
  const mobileFilterBtn = document.getElementById('bl-mobile-filter-btn');
  const mobileShowBtn = document.getElementById('bl-mobile-show-btn');

  const renderFilters = () => {
    if (!filtersBody) return;

    const countMap = (fn) => {
      const map = new Map();
      SITES.forEach((s) => {
        const v = fn(s);
        if (v !== null && v !== undefined && v !== '') {
          map.set(v, (map.get(v) || 0) + 1);
        }
      });
      return map;
    };

    const nicheCounts = countMap((s) => s.niche);
    const countryCounts = countMap((s) => s.country);
    const tcCounts = countMap((s) => s.trafficCountry);
    const typeCounts = countMap((s) => s.linkType);
    const linksCounts = countMap((s) => (s.linkCount >= 3 ? '3+' : s.linkCount ? String(s.linkCount) : null));

    const trafficBucketsHtml = TRAFFIC_BUCKETS.map((b) => {
      const c = SITES.filter((s) => s.traffic !== null && s.traffic >= b.min && s.traffic <= b.max).length;
      if (c === 0) return '';
      const chk = state.traffic.includes(b.id) ? 'checked' : '';
      return `<label class="bl-check-item"><input class="bl-check-box" type="checkbox" data-f-list="traffic" value="${b.id}" ${chk}><span>${esc(b.label)}</span><span class="bl-check-count">${c}</span></label>`;
    }).join('');

    let priceChipsHtml = '';
    if (DATA_BOUNDS.distinctPrices.length > 1) {
      if (DATA_BOUNDS.distinctPrices.length <= 6) {
        priceChipsHtml = DATA_BOUNDS.distinctPrices.map((p) => {
          const on = state.priceMin === null && state.priceMax === p ? 'bl-is-on' : '';
          return `<button type="button" class="bl-qchip ${on}" data-q-range="price" data-max="${p}">Up to ${fmtMoney(p)}</button>`;
        }).join('');
      } else {
        const [pMin, pMax] = DATA_BOUNDS.price;
        const step = Math.max(5, Math.ceil((pMax - pMin) / 4));
        const tiers = [pMin + step, pMin + step * 2, pMin + step * 3];
        priceChipsHtml = tiers.map((p) => {
          const on = state.priceMin === null && state.priceMax === p ? 'bl-is-on' : '';
          return `<button type="button" class="bl-qchip ${on}" data-q-range="price" data-max="${p}">Up to ${fmtMoney(p)}</button>`;
        }).join('');
      }
    }

    const nFilter = state.nicheSearch.trim().toLowerCase();
    const visibleNiches = DATA_BOUNDS.niches.filter((n) => !nFilter || n.toLowerCase().includes(nFilter));
    const nicheHtml = visibleNiches.map((n) => {
      const chk = state.niche.includes(n) ? 'checked' : '';
      return `<label class="bl-check-item"><input class="bl-check-box" type="checkbox" data-f-list="niche" value="${esc(n)}" ${chk}><span>${esc(n)}</span><span class="bl-check-count">${nicheCounts.get(n) || 0}</span></label>`;
    }).join('');

    const countryHtml = DATA_BOUNDS.countries.map((c) => {
      const chk = state.country.includes(c) ? 'checked' : '';
      return `<label class="bl-check-item"><input class="bl-check-box" type="checkbox" data-f-list="country" value="${esc(c)}" ${chk}><span>${esc(c)}</span><span class="bl-check-count">${countryCounts.get(c) || 0}</span></label>`;
    }).join('');

    const typeHtml = ['dofollow', 'nofollow'].map((t) => {
      const cnt = typeCounts.get(t) || 0;
      if (cnt === 0) return '';
      const label = t === 'dofollow' ? 'Dofollow' : 'Nofollow';
      const chk = state.type.includes(t) ? 'checked' : '';
      return `<label class="bl-check-item"><input class="bl-check-box" type="checkbox" data-f-list="type" value="${t}" ${chk}><span>${label}</span><span class="bl-check-count">${cnt}</span></label>`;
    }).join('');

    const tcHtml = DATA_BOUNDS.trafficCountries.map((tc) => {
      const chk = state.tc.includes(tc) ? 'checked' : '';
      return `<label class="bl-check-item"><input class="bl-check-box" type="checkbox" data-f-list="tc" value="${esc(tc)}" ${chk}><span>${esc(tc)}</span><span class="bl-check-count">${tcCounts.get(tc) || 0}</span></label>`;
    }).join('');

    const linksHtml = ['1', '2', '3+'].map((l) => {
      const cnt = linksCounts.get(l) || 0;
      if (cnt === 0) return '';
      const chk = state.links.includes(l) ? 'checked' : '';
      return `<label class="bl-check-item"><input class="bl-check-box" type="checkbox" data-f-list="links" value="${l}" ${chk}><span>${l === '1' ? '1 link' : l + ' links'}</span><span class="bl-check-count">${cnt}</span></label>`;
    }).join('');

    const drChips = [30, 50, 70].filter((v) => v <= DATA_BOUNDS.dr[1]);
    const daChips = [20, 30, 50].filter((v) => v <= DATA_BOUNDS.da[1]);

    filtersBody.innerHTML = `
      <div class="bl-filter-group">
        <div class="bl-group-head">
          <span class="bl-group-title">DR (Ahrefs)</span>
          <button type="button" class="bl-reset-link" data-reset="dr">Reset</button>
        </div>
        <div class="bl-range-row">
          <label class="bl-range-label">Min<input class="bl-num-input" type="number" data-range="drMin" min="${DATA_BOUNDS.dr[0]}" max="${DATA_BOUNDS.dr[1]}" value="${state.drMin ?? ''}" placeholder="${DATA_BOUNDS.dr[0]}"></label>
          <label class="bl-range-label">Max<input class="bl-num-input" type="number" data-range="drMax" min="${DATA_BOUNDS.dr[0]}" max="${DATA_BOUNDS.dr[1]}" value="${state.drMax ?? ''}" placeholder="${DATA_BOUNDS.dr[1]}"></label>
        </div>
        <div class="bl-quick-chips">
          ${drChips.map((v) => `<button type="button" class="bl-qchip ${state.drMin === v && state.drMax === null ? 'bl-is-on' : ''}" data-q-range="dr" data-min="${v}">${v}+</button>`).join('')}
        </div>
      </div>

      <div class="bl-filter-group">
        <div class="bl-group-head">
          <span class="bl-group-title">DA (Moz)</span>
          <button type="button" class="bl-reset-link" data-reset="da">Reset</button>
        </div>
        <div class="bl-range-row">
          <label class="bl-range-label">Min<input class="bl-num-input" type="number" data-range="daMin" min="${DATA_BOUNDS.da[0]}" max="${DATA_BOUNDS.da[1]}" value="${state.daMin ?? ''}" placeholder="${DATA_BOUNDS.da[0]}"></label>
          <label class="bl-range-label">Max<input class="bl-num-input" type="number" data-range="daMax" min="${DATA_BOUNDS.da[0]}" max="${DATA_BOUNDS.da[1]}" value="${state.daMax ?? ''}" placeholder="${DATA_BOUNDS.da[1]}"></label>
        </div>
        <div class="bl-quick-chips">
          ${daChips.map((v) => `<button type="button" class="bl-qchip ${state.daMin === v && state.daMax === null ? 'bl-is-on' : ''}" data-q-range="da" data-min="${v}">${v}+</button>`).join('')}
        </div>
      </div>

      <div class="bl-filter-group">
        <div class="bl-group-head">
          <span class="bl-group-title">Traffic</span>
          <button type="button" class="bl-reset-link" data-reset="traffic">Reset</button>
        </div>
        <div class="bl-checklist">${trafficBucketsHtml}</div>
      </div>

      <div class="bl-filter-group">
        <div class="bl-group-head">
          <span class="bl-group-title">Price (USD)</span>
          <button type="button" class="bl-reset-link" data-reset="price">Reset</button>
        </div>
        <div class="bl-range-row">
          <label class="bl-range-label">Min<input class="bl-num-input" type="number" data-range="priceMin" min="${DATA_BOUNDS.price[0]}" max="${DATA_BOUNDS.price[1]}" value="${state.priceMin ?? ''}" placeholder="${DATA_BOUNDS.price[0]}"></label>
          <label class="bl-range-label">Max<input class="bl-num-input" type="number" data-range="priceMax" min="${DATA_BOUNDS.price[0]}" max="${DATA_BOUNDS.price[1]}" value="${state.priceMax ?? ''}" placeholder="${DATA_BOUNDS.price[1]}"></label>
        </div>
        ${priceChipsHtml ? `<div class="bl-quick-chips">${priceChipsHtml}</div>` : ''}
      </div>

      <div class="bl-filter-group">
        <div class="bl-group-head">
          <span class="bl-group-title">Niche</span>
          <button type="button" class="bl-reset-link" data-reset="niche">Reset</button>
        </div>
        ${DATA_BOUNDS.niches.length > 8 ? `<input id="bl-niche-search" class="bl-small-input" type="text" placeholder="Filter niches..." value="${esc(state.nicheSearch)}" style="margin-bottom:8px">` : ''}
        <div class="bl-checklist">${nicheHtml}</div>
      </div>

      <div class="bl-filter-group">
        <div class="bl-group-head">
          <span class="bl-group-title">Country</span>
          <button type="button" class="bl-reset-link" data-reset="country">Reset</button>
        </div>
        <div class="bl-checklist">${countryHtml}</div>
      </div>

      <div class="bl-filter-group">
        <div class="bl-group-head">
          <span class="bl-group-title">Link type</span>
          <button type="button" class="bl-reset-link" data-reset="type">Reset</button>
        </div>
        <div class="bl-checklist">${typeHtml}</div>
      </div>

      <details class="bl-more-details">
        <summary class="bl-more-summary">More filters</summary>
        <div class="bl-more-body">
          <div>
            <div class="bl-group-head">
              <span class="bl-group-title" title="Authority Score (Semrush)">AS range</span>
              <button type="button" class="bl-reset-link" data-reset="as">Reset</button>
            </div>
            <div class="bl-range-row">
              <label class="bl-range-label">Min<input class="bl-num-input" type="number" data-range="asMin" value="${state.asMin ?? ''}" placeholder="${DATA_BOUNDS.as[0]}"></label>
              <label class="bl-range-label">Max<input class="bl-num-input" type="number" data-range="asMax" value="${state.asMax ?? ''}" placeholder="${DATA_BOUNDS.as[1]}"></label>
            </div>
          </div>

          <div>
            <div class="bl-group-head">
              <span class="bl-group-title">PA range</span>
              <button type="button" class="bl-reset-link" data-reset="pa">Reset</button>
            </div>
            <div class="bl-range-row">
              <label class="bl-range-label">Min<input class="bl-num-input" type="number" data-range="paMin" value="${state.paMin ?? ''}" placeholder="${DATA_BOUNDS.pa[0]}"></label>
              <label class="bl-range-label">Max<input class="bl-num-input" type="number" data-range="paMax" value="${state.paMax ?? ''}" placeholder="${DATA_BOUNDS.pa[1]}"></label>
            </div>
          </div>

          <div>
            <div class="bl-group-head">
              <span class="bl-group-title" title="Top traffic country code">Top traffic country</span>
              <button type="button" class="bl-reset-link" data-reset="tc">Reset</button>
            </div>
            <div class="bl-checklist">${tcHtml}</div>
          </div>

          <div>
            <div class="bl-group-head">
              <span class="bl-group-title" title="Links allowed per post">Links allowed</span>
              <button type="button" class="bl-reset-link" data-reset="links">Reset</button>
            </div>
            <div class="bl-checklist">${linksHtml}</div>
          </div>

          <label class="bl-check-item">
            <input class="bl-check-box" type="checkbox" id="bl-missing-toggle" ${state.missing ? 'checked' : ''}>
            <span>Include sites with missing values</span>
          </label>
        </div>
      </details>
      <div id="bl-missing-note" class="bl-missing-note" style="display:none"></div>
    `;

    // Bind filter events
    filtersBody.querySelectorAll('[data-range]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const k = inp.dataset.range;
        const v = inp.value.trim();
        state[k] = v === '' ? null : Number(v);
        state.page = 1;
        updateMarketplace();
      });
    });

    filtersBody.querySelectorAll('[data-q-range]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.qRange;
        const min = btn.dataset.min !== undefined ? Number(btn.dataset.min) : null;
        const max = btn.dataset.max !== undefined ? Number(btn.dataset.max) : null;
        const same = state[key + 'Min'] === min && state[key + 'Max'] === max;
        state[key + 'Min'] = same ? null : min;
        state[key + 'Max'] = same ? null : max;
        state.page = 1;
        renderFilters();
        updateMarketplace();
      });
    });

    filtersBody.querySelectorAll('[data-f-list]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const listName = cb.dataset.fList;
        const arr = state[listName];
        if (cb.checked && !arr.includes(cb.value)) arr.push(cb.value);
        if (!cb.checked) state[listName] = arr.filter((x) => x !== cb.value);
        state.page = 1;
        updateMarketplace();
      });
    });

    filtersBody.querySelectorAll('[data-reset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const g = btn.dataset.reset;
        if (['da', 'dr', 'as', 'pa', 'price'].includes(g)) {
          state[g + 'Min'] = null;
          state[g + 'Max'] = null;
        } else {
          state[g] = [];
        }
        state.page = 1;
        renderFilters();
        updateMarketplace();
      });
    });

    const nicheSearchEl = filtersBody.querySelector('#bl-niche-search');
    if (nicheSearchEl) {
      nicheSearchEl.addEventListener('input', () => {
        state.nicheSearch = nicheSearchEl.value;
        const pos = nicheSearchEl.selectionStart;
        renderFilters();
        const nextEl = filtersBody.querySelector('#bl-niche-search');
        if (nextEl) {
          nextEl.focus();
          nextEl.setSelectionRange(pos, pos);
        }
      });
    }

    const missEl = filtersBody.querySelector('#bl-missing-toggle');
    if (missEl) {
      missEl.addEventListener('change', () => {
        state.missing = missEl.checked;
        state.page = 1;
        updateMarketplace();
      });
    }
  };

  const renderActiveChips = () => {
    if (!chipsBar) return;
    const chips = [];

    if (state.q.trim()) chips.push({ label: `Search: "${state.q.trim()}"`, clear: () => { state.q = ''; const el = document.getElementById('bl-search'); if (el) el.value = ''; } });
    const addRangeChip = (key, title, fmt) => {
      const mn = state[key + 'Min'];
      const mx = state[key + 'Max'];
      if (mn === null && mx === null) return;
      const f = fmt || ((v) => v);
      const txt = mn !== null && mx !== null ? `${title}: ${f(mn)}–${f(mx)}` : mn !== null ? `${title}: ${f(mn)}+` : `${title}: up to ${f(mx)}`;
      chips.push({ label: txt, clear: () => { state[key + 'Min'] = null; state[key + 'Max'] = null; } });
    };
    addRangeChip('dr', 'DR');
    addRangeChip('da', 'DA');
    addRangeChip('as', 'AS');
    addRangeChip('pa', 'PA');
    addRangeChip('price', 'Price', fmtMoney);

    state.traffic.forEach((id) => {
      const b = TRAFFIC_BUCKETS.find((x) => x.id === id);
      chips.push({ label: `Traffic: ${b ? b.label : id}`, clear: () => { state.traffic = state.traffic.filter((x) => x !== id); } });
    });
    state.niche.forEach((v) => chips.push({ label: `Niche: ${v}`, clear: () => { state.niche = state.niche.filter((x) => x !== v); } }));
    state.country.forEach((v) => chips.push({ label: `Country: ${v}`, clear: () => { state.country = state.country.filter((x) => x !== v); } }));
    state.tc.forEach((v) => chips.push({ label: `Top country: ${v}`, clear: () => { state.tc = state.tc.filter((x) => x !== v); } }));
    state.type.forEach((v) => chips.push({ label: `Link: ${v === 'dofollow' ? 'Dofollow' : 'Nofollow'}`, clear: () => { state.type = state.type.filter((x) => x !== v); } }));
    state.links.forEach((v) => chips.push({ label: `Links allowed: ${v}`, clear: () => { state.links = state.links.filter((x) => x !== v); } }));

    if (!chips.length) {
      chipsBar.style.display = 'none';
      chipsBar.innerHTML = '';
    } else {
      chipsBar.style.display = 'flex';
      chipsBar.innerHTML =
        chips.map((c, idx) => `<button type="button" class="bl-active-chip" data-chip-idx="${idx}">${esc(c.label)} <span aria-hidden="true">&times;</span></button>`).join('') +
        `<button type="button" class="bl-reset-link" id="bl-clear-all-chips">Clear all</button>`;

      chipsBar.querySelectorAll('[data-chip-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          chips[Number(btn.dataset.chipIdx)].clear();
          state.page = 1;
          renderFilters();
          updateMarketplace();
        });
      });

      const clearAllBtn = chipsBar.querySelector('#bl-clear-all-chips');
      if (clearAllBtn) {
        clearAllBtn.addEventListener('click', clearAllFilters);
      }
    }

    const activeCount = countActiveFilterGroups();
    if (mobileFilterBtn) mobileFilterBtn.textContent = `Filters (${activeCount})`;
  };

  const clearAllFilters = () => {
    const keepSort = state.sort;
    const keepSize = state.pageSize;
    state = defaultState();
    state.sort = keepSort;
    state.pageSize = keepSize;
    const searchEl = document.getElementById('bl-search');
    if (searchEl) searchEl.value = '';
    renderFilters();
    updateMarketplace();
  };

  /* ---------------------------------------------------------
     7. Columns Popover & Hidden Notice
  --------------------------------------------------------- */
  const colsBtn = document.getElementById('bl-cols-btn');
  const colsLabel = document.getElementById('bl-cols-label');
  const colsPopover = document.getElementById('bl-cols-popover');
  const colsPopList = document.getElementById('bl-cols-pop-list');
  const hiddenNotice = document.getElementById('bl-hidden-notice');

  const syncSortSelect = () => {
    const sortEl = document.getElementById('bl-sort');
    if (!sortEl) return;
    const prevCustom = sortEl.querySelector('option[data-custom-sort]');
    if (prevCustom) prevCustom.remove();
    const hasOpt = Array.from(sortEl.options).some((o) => o.value === state.sort);
    if (!hasOpt) {
      const [k, dir] = state.sort.split('-');
      const col = COLUMNS.find((c) => c.sortKey === k);
      const label = col ? col.label : k;
      const isText = ['domain', 'niche', 'country', 'linkType'].includes(k);
      const dirText = isText ? (dir === 'asc' ? 'A to Z' : 'Z to A') : (dir === 'desc' ? 'high to low' : 'low to high');
      const opt = document.createElement('option');
      opt.value = state.sort;
      opt.textContent = `${label} ${dirText}`;
      opt.setAttribute('data-custom-sort', 'true');
      sortEl.appendChild(opt);
    }
    sortEl.value = state.sort;
  };

  const checkSortColVisible = () => {
    const [sKey] = state.sort.split('-');
    if (!visibleCols.has(sKey)) {
      state.sort = 'dr-desc';
      syncSortSelect();
    }
  };

  const renderColumnsControls = () => {
    const visCount = DATA_COLUMNS.filter((c) => visibleCols.has(c.key)).length;
    const hiddenCount = DATA_COLUMNS.length - visCount;

    if (colsLabel) colsLabel.textContent = `Columns (${visCount} of ${DATA_COLUMNS.length})`;

    if (colsPopList) {
      colsPopList.innerHTML = COLUMNS.map((c) => {
        const checked = c.locked || visibleCols.has(c.key) ? 'checked' : '';
        const disabled = c.locked ? 'disabled' : '';
        const name = c.key === 'action' ? 'Add to cart' : c.label;
        return `
          <label class="bl-col-opt">
            <span class="bl-col-opt-left">
              <input class="bl-check-box" type="checkbox" data-col-toggle="${c.key}" ${checked} ${disabled}>
              <span>${esc(name)}</span>
            </span>
            ${c.locked ? '<span class="bl-col-locked">always shown</span>' : ''}
          </label>`;
      }).join('');

      colsPopList.querySelectorAll('[data-col-toggle]').forEach((cb) => {
        cb.addEventListener('change', () => {
          const k = cb.dataset.colToggle;
          if (cb.checked) visibleCols.add(k);
          else visibleCols.delete(k);
          saveVisibleCols();
          checkSortColVisible();
          renderColumnsControls();
          updateMarketplace();
        });
      });
    }

    if (hiddenNotice) {
      if (hiddenCount > 0) {
        hiddenNotice.style.display = 'flex';
        hiddenNotice.innerHTML = `<span>${hiddenCount} ${hiddenCount === 1 ? 'column' : 'columns'} hidden.</span><button type="button" class="bl-reset-link" id="bl-notice-show-all">Show all</button>`;
        const sa = hiddenNotice.querySelector('#bl-notice-show-all');
        if (sa) sa.addEventListener('click', showAllColumns);
      } else {
        hiddenNotice.style.display = 'none';
        hiddenNotice.innerHTML = '';
      }
    }
  };

  const showAllColumns = () => {
    visibleCols = new Set(DATA_COLUMNS.map((c) => c.key));
    saveVisibleCols();
    renderColumnsControls();
    updateMarketplace();
  };

  const resetDefaultColumns = () => {
    visibleCols = new Set(DEFAULT_VISIBLE);
    saveVisibleCols();
    checkSortColVisible();
    renderColumnsControls();
    updateMarketplace();
  };

  /* ---------------------------------------------------------
     8. Table Rendering (Header, Rows, Expand Detail, Pager)
  --------------------------------------------------------- */
  const scrollEl = document.getElementById('bl-table-scroll');
  const theadEl = document.getElementById('bl-thead');
  const tbodyEl = document.getElementById('bl-tbody');
  const emptyEl = document.getElementById('bl-empty');
  const pagerEl = document.getElementById('bl-pager');
  const resultCountEl = document.getElementById('bl-result-count');

  const syncScrollState = () => {
    if (!scrollEl) return;
    scrollEl.style.setProperty('--bl-scroll-w', scrollEl.clientWidth + 'px');
    scrollEl.classList.toggle('is-scrolled-left', scrollEl.scrollLeft > 2);
    scrollEl.classList.toggle('is-scrolled-right', scrollEl.scrollLeft + scrollEl.clientWidth < scrollEl.scrollWidth - 2);
  };

  const formatCellVal = (site, key) => {
    const val = site[key];
    if (key === 'niche') {
      if (!val) return `<span title="Not available">&mdash;</span>`;
      return `<span class="bl-niche-text" title="${esc(val)}">${esc(val)}</span>`;
    }
    if (key === 'da' || key === 'dr' || key === 'as' || key === 'pa') {
      if (val === null || val === undefined || val === '') {
        return `<span title="Not available">&mdash;</span>`;
      }
      const cls = key === 'dr' ? 'bl-metric-pill bl-metric-dr' : 'bl-metric-pill';
      return `<span class="${cls}">${esc(val)}</span>`;
    }
    if (key === 'traffic') {
      const ft = fmtTraffic(val);
      if (!ft) return `<span title="Not available">&mdash;</span>`;
      const tc = site.trafficCountry ? `<span class="bl-tc-code" title="Top traffic country (OWNER TO CONFIRM)">${esc(site.trafficCountry)}</span>` : '';
      return `<span class="bl-traffic-inline"><span class="bl-traffic-val" title="${Number(val).toLocaleString('en-US')} monthly visits">${esc(ft)}</span>${tc}</span>`;
    }
    if (key === 'linkType') {
      if (!val) return `<span title="Not available">&mdash;</span>`;
      const isDo = val === 'dofollow';
      const label = isDo ? 'Dofollow' : 'Nofollow';
      const prefix = site.linkCount ? `${site.linkCount} · ` : '';
      return `<span class="status ${isDo ? 'live' : ''}">${esc(prefix + label)}</span>`;
    }
    if (key === 'price') {
      return val === null || val === undefined ? `<span title="Not available">&mdash;</span>` : `<span class="bl-price-val">${esc(fmtMoney(val))}</span>`;
    }
    if (val === null || val === undefined || val === '') {
      return `<span title="Not available">&mdash;</span>`;
    }
    return esc(val);
  };

  let lastSortedList = [];

  const renderTable = () => {
    if (!theadEl || !tbodyEl) return;
    const activeCols = COLUMNS.filter((c) => c.locked || visibleCols.has(c.key));
    const [sortKey, sortDir] = state.sort.split('-');

    // Render thead
    theadEl.innerHTML = `<tr class="bl-tr">${activeCols.map((c) => {
      if (c.key === 'action') {
        return `<th class="bl-th bl-col-right bl-col-action bl-sticky-right" scope="col"><span class="bl-sr-only">Cart action</span></th>`;
      }
      const isSorted = c.sortKey === sortKey;
      const ariaSort = isSorted ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none';
      const stickyCls = c.key === 'domain' ? 'bl-sticky-left' : '';
      const alignCls = `bl-col-${c.align}`;
      const sortedCls = isSorted ? 'bl-th-sorted' : '';
      const sortArrow = isSorted ? (sortDir === 'asc' ? '↑' : '↓') : '↕';
      const tipAttr = c.tooltip ? ` title="${esc(c.tooltip)}"` : '';
      const hideBtn = !c.locked
        ? `<button type="button" class="bl-col-hide-btn" data-hide-col="${c.key}" aria-label="Hide ${esc(c.label)} column" title="Hide ${esc(c.label)}">&times;</button>`
        : '';

      return `<th class="bl-th ${stickyCls} ${alignCls} ${c.colCls} ${sortedCls}" scope="col" aria-sort="${ariaSort}"${tipAttr}>
        <span class="bl-th-inner">
          <button type="button" class="bl-sort-btn" data-sort-col="${c.sortKey}">
            <span>${esc(c.label)}</span>
            <span class="bl-sort-arrow" aria-hidden="true">${sortArrow}</span>
          </button>
          ${hideBtn}
        </span>
      </th>`;
    }).join('')}</tr>`;

    // Bind header sort & hide buttons
    theadEl.querySelectorAll('[data-sort-col]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.sortCol;
        const defaultAsc = k === 'domain' || k === 'price' || k === 'niche' || k === 'country';
        const firstDir = defaultAsc ? 'asc' : 'desc';
        const secondDir = defaultAsc ? 'desc' : 'asc';
        if (sortKey !== k) state.sort = `${k}-${firstDir}`;
        else if (sortDir === firstDir) state.sort = `${k}-${secondDir}`;
        else state.sort = 'dr-desc';
        state.page = 1;
        syncSortSelect();
        updateMarketplace();
      });
    });

    theadEl.querySelectorAll('[data-hide-col]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const colKey = btn.dataset.hideCol;
        const colMeta = COLUMNS.find((c) => c.key === colKey);
        visibleCols.delete(colKey);
        saveVisibleCols();
        checkSortColVisible();
        renderColumnsControls();
        updateMarketplace();
        showToast(
          `<span>${esc(colMeta ? colMeta.label : colKey)} column hidden.</span><button type="button" class="bl-toast-btn" data-toast-action>Undo</button>`,
          () => {
            visibleCols.add(colKey);
            saveVisibleCols();
            renderColumnsControls();
            updateMarketplace();
          }
        );
      });
    });

    // Pagination slice
    const total = lastSortedList.length;
    const totalPages = Math.max(1, Math.ceil(total / state.pageSize));
    if (state.page > totalPages) state.page = totalPages;
    const start = (state.page - 1) * state.pageSize;
    const pageRows = lastSortedList.slice(start, start + state.pageSize);

    if (!pageRows.length) {
      tbodyEl.innerHTML = '';
      renderEmptyState();
      renderPager(0, 1);
      syncScrollState();
      return;
    }

    if (emptyEl) emptyEl.style.display = 'none';

    const linkColHidden = !visibleCols.has('linkType');
    const mobileMetricCols = activeCols.filter((c) => c.key !== 'domain' && c.key !== 'action' && c.key !== 'price');
    const mobileLastRowStart = mobileMetricCols.length - (mobileMetricCols.length % 2 === 0 ? 2 : 1);

    tbodyEl.innerHTML = pageRows.map((s) => {
      const inCart = cart.ids.includes(s.id);
      const isExp = expandedIds.has(s.id);
      let mIdx = 0;

      const cellsHtml = activeCols.map((c) => {
        if (c.key === 'domain') {
          const nfTag = linkColHidden && s.linkType === 'nofollow'
            ? `<span class="status">NoFollow</span>`
            : '';
          const longCls = (s.domain || '').length > 34 ? 'bl-domain-long' : '';
          return `<td class="bl-td bl-td-domain bl-sticky-left bl-col-left bl-col-domain" data-label="Domain">
            <div class="bl-domain-cell ${longCls}">
              <button type="button" class="bl-expand-btn" data-expand-id="${esc(s.id)}" aria-expanded="${isExp}" aria-label="Show full metrics for ${esc(s.domain)}">
                <svg class="bl-chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
              </button>
              <a class="bl-domain-link" href="https://${esc(s.domain)}" target="_blank" rel="nofollow noopener noreferrer" data-site-id="${esc(s.id)}" title="${esc(s.domain)}">
                <span class="bl-domain-text">${esc(s.domain)}</span>
                <svg class="bl-ext-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
              </a>
              ${nfTag}
            </div>
          </td>`;
        }

        if (c.key === 'action') {
          const btnCls = inCart ? 'btn btn-primary btn-sm bl-add-btn' : 'btn btn-ghost btn-sm bl-add-btn';
          const btnTxt = inCart
            ? `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg><span>In cart</span>`
            : '<span>Add to cart</span>';
          return `<td class="bl-td bl-sticky-right bl-col-right bl-col-action bl-td-action">
            <span class="bl-mobile-price">${esc(fmtMoney(s.price))}</span>
            <button type="button" class="${btnCls}" data-cart-toggle="${esc(s.id)}" aria-pressed="${inCart}">${btnTxt}</button>
          </td>`;
        }

        const alignCls = `bl-col-${c.align}`;
        const priceCls = c.key === 'price' ? 'bl-td-price' : '';
        let mobileCls = '';
        if (c.key !== 'price') {
          mobileCls = mIdx % 2 === 0 ? 'bl-m-left' : 'bl-m-right';
          if (mIdx >= mobileLastRowStart) mobileCls += ' bl-m-last-row';
          mIdx += 1;
        }
        return `<td class="bl-td ${alignCls} ${c.colCls} ${priceCls} ${mobileCls}" data-label="${esc(c.label)}">${formatCellVal(s, c.key)}</td>`;
      }).join('');

      let detailRowHtml = '';
      if (isExp) {
        const trafficFull = s.traffic !== null ? `${Number(s.traffic).toLocaleString('en-US')} (${s.trafficCountry || '—'})` : '—';
        const linkFull = s.linkCount ? `${s.linkCount} ${s.linkType}` : (s.linkType || '—');
        const btnCls = inCart ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm';
        const btnTxt = inCart ? 'In cart (Remove)' : `Add ${s.domain} to cart (${fmtMoney(s.price)})`;
        detailRowHtml = `
          <tr class="bl-detail-row">
            <td class="bl-detail-cell" colspan="${activeCols.length}">
              <div class="bl-detail-sticky">
                <div class="bl-detail-grid">
                  <div class="bl-detail-item"><span class="bl-detail-label">Domain</span><span class="bl-detail-val">${esc(s.domain)}</span></div>
                  <div class="bl-detail-item"><span class="bl-detail-label">DA (Moz)</span><span class="bl-detail-val tabular">${s.da ?? '—'}</span></div>
                  <div class="bl-detail-item"><span class="bl-detail-label">DR (Ahrefs)</span><span class="bl-detail-val tabular">${s.dr ?? '—'}</span></div>
                  <div class="bl-detail-item" title="Authority Score (Semrush) — OWNER TO CONFIRM"><span class="bl-detail-label">AS (Semrush)</span><span class="bl-detail-val tabular">${s.as ?? '—'}</span></div>
                  <div class="bl-detail-item"><span class="bl-detail-label">PA (Moz)</span><span class="bl-detail-val tabular">${s.pa ?? '—'}</span></div>
                  <div class="bl-detail-item"><span class="bl-detail-label">Niche</span><span class="bl-detail-val">${esc(s.niche || '—')}</span></div>
                  <div class="bl-detail-item" title="Traffic &amp; top traffic country — OWNER TO CONFIRM"><span class="bl-detail-label">Traffic / Top country</span><span class="bl-detail-val tabular">${esc(trafficFull)}</span></div>
                  <div class="bl-detail-item" title="Site primary or target country — OWNER TO CONFIRM"><span class="bl-detail-label">Country</span><span class="bl-detail-val">${esc(s.country || '—')}</span></div>
                  <div class="bl-detail-item" title="Allowed links &amp; link type — OWNER TO CONFIRM"><span class="bl-detail-label">Link type &amp; allowance</span><span class="bl-detail-val">${esc(linkFull)}</span></div>
                  <div class="bl-detail-item"><span class="bl-detail-label">Placement price</span><span class="bl-detail-val tabular">${esc(fmtMoney(s.price))}</span></div>
                </div>
                <button type="button" class="${btnCls}" data-cart-toggle="${esc(s.id)}">${esc(btnTxt)}</button>
              </div>
            </td>
          </tr>`;
      }

      return `<tr class="bl-tr ${inCart ? 'bl-in-cart' : ''}">${cellsHtml}</tr>${detailRowHtml}`;
    }).join('');

    tbodyEl.querySelectorAll('[data-cart-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => toggleCartItem(btn.dataset.cartToggle));
    });

    tbodyEl.querySelectorAll('[data-expand-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.expandId;
        if (expandedIds.has(id)) expandedIds.delete(id);
        else expandedIds.add(id);
        renderTable();
      });
    });

    renderPager(total, totalPages);
    syncScrollState();
  };

  const renderEmptyState = () => {
    if (!emptyEl) return;
    const groups = [
      ['q', 'Search', () => { state.q = ''; const el = document.getElementById('bl-search'); if (el) el.value = ''; }],
      ['country', `Country: ${state.country.join(', ')}`, () => { state.country = []; }],
      ['niche', `Niche: ${state.niche.join(', ')}`, () => { state.niche = []; }],
      ['dr', 'DR filter', () => { state.drMin = null; state.drMax = null; }],
      ['da', 'DA filter', () => { state.daMin = null; state.daMax = null; }],
      ['traffic', 'Traffic filter', () => { state.traffic = []; }],
      ['price', 'Price filter', () => { state.priceMin = null; state.priceMax = null; }],
      ['type', `Link type: ${state.type.join(', ')}`, () => { state.type = []; }],
      ['tc', `Top country: ${state.tc.join(', ')}`, () => { state.tc = []; }],
      ['links', 'Links allowed filter', () => { state.links = []; }],
      ['as', 'AS filter', () => { state.asMin = null; state.asMax = null; }],
      ['pa', 'PA filter', () => { state.paMin = null; state.paMax = null; }]
    ];

    let bestHint = '';
    let bestGain = 0;
    let bestFn = null;

    groups.forEach(([g, label, fn]) => {
      const gained = SITES.filter((s) => matchesSite(s, state, g)).length;
      if (gained > bestGain) {
        bestGain = gained;
        bestHint = `Remove ${label} to see ${gained} ${gained === 1 ? 'site' : 'more sites'}`;
        bestFn = fn;
      }
    });

    emptyEl.style.display = 'block';
    emptyEl.innerHTML = `
      <p style="font-weight:700;color:var(--ink);margin-bottom:6px">No sites match these filters.</p>
      ${bestHint ? `<p style="margin-bottom:16px">${esc(bestHint)}</p>` : ''}
      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
        ${bestFn ? `<button type="button" class="btn btn-ghost btn-sm" id="bl-empty-remove-one">Remove this filter</button>` : ''}
        <button type="button" class="btn btn-primary btn-sm" id="bl-empty-clear">Clear all</button>
      </div>`;

    const rmOne = emptyEl.querySelector('#bl-empty-remove-one');
    if (rmOne && bestFn) {
      rmOne.addEventListener('click', () => {
        bestFn();
        state.page = 1;
        renderFilters();
        updateMarketplace();
      });
    }
    const clr = emptyEl.querySelector('#bl-empty-clear');
    if (clr) clr.addEventListener('click', clearAllFilters);
  };

  const renderPager = (total, totalPages) => {
    if (!pagerEl) return;
    if (total === 0 || totalPages <= 1) {
      pagerEl.style.display = 'none';
      pagerEl.innerHTML = '';
      return;
    }

    pagerEl.style.display = 'flex';
    const pagesHtml = [];
    for (let i = 1; i <= totalPages; i++) {
      pagesHtml.push(`<button type="button" class="bl-page-btn ${i === state.page ? 'bl-is-active' : ''}" data-page="${i}">${i}</button>`);
    }

    pagerEl.innerHTML = `
      <div class="bl-pager-size">
        <label for="bl-page-size">Rows per page</label>
        <select id="bl-page-size" class="bl-pager-select">
          ${[25, 50, 100].map((n) => `<option value="${n}" ${state.pageSize === n ? 'selected' : ''}>${n}</option>`).join('')}
        </select>
      </div>
      <div class="bl-pager-pages">
        <button type="button" class="bl-page-btn" data-page="${state.page - 1}" ${state.page <= 1 ? 'disabled' : ''}>Prev</button>
        ${pagesHtml.join('')}
        <button type="button" class="bl-page-btn" data-page="${state.page + 1}" ${state.page >= totalPages ? 'disabled' : ''}>Next</button>
      </div>`;

    pagerEl.querySelectorAll('[data-page]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.page = Number(btn.dataset.page);
        syncUrl();
        renderTable();
      });
    });

    const ps = pagerEl.querySelector('#bl-page-size');
    if (ps) {
      ps.addEventListener('change', () => {
        state.pageSize = Number(ps.value) || 25;
        state.page = 1;
        syncUrl();
        renderTable();
      });
    }
  };

  const updateMarketplace = () => {
    const filtered = SITES.filter((s) => matchesSite(s, state));
    lastSortedList = sortSites(filtered);

    if (resultCountEl) {
      resultCountEl.textContent = `Showing ${filtered.length} of ${SITES.length} ${SITES.length === 1 ? 'site' : 'sites'}`;
    }
    if (mobileShowBtn) {
      mobileShowBtn.textContent = `Show ${filtered.length} ${filtered.length === 1 ? 'site' : 'sites'}`;
    }

    const missingNote = document.getElementById('bl-missing-note');
    if (missingNote) {
      const excl = countExcludedForMissing();
      if (excl > 0) {
        missingNote.style.display = 'block';
        missingNote.textContent = `${excl} ${excl === 1 ? 'site is' : 'sites are'} hidden because metrics are missing. Enable "Include sites with missing values" to include them.`;
      } else {
        missingNote.style.display = 'none';
      }
    }

    renderActiveChips();
    syncUrl();
    renderTable();
  };

  /* ---------------------------------------------------------
     9. Cart Drawer, Focus Trap & Checkout Form
  --------------------------------------------------------- */
  const fabEl = document.getElementById('bl-cart-fab');
  const fabBadge = document.getElementById('bl-fab-badge');
  const fabTotal = document.getElementById('bl-fab-total');
  const barSummary = document.getElementById('bl-bar-summary');
  const barBtn = document.getElementById('bl-bar-btn');

  const drawerBackdrop = document.getElementById('bl-drawer-backdrop');
  const drawerEl = document.getElementById('bl-drawer');
  const drawerClose = document.getElementById('bl-drawer-close');
  const drawerTitle = document.getElementById('bl-drawer-title');
  const undoBar = document.getElementById('bl-undo-bar');
  const cartEmpty = document.getElementById('bl-cart-empty');
  const cartFilled = document.getElementById('bl-cart-filled');
  const cartList = document.getElementById('bl-cart-list');
  const sumCount = document.getElementById('bl-sum-count');
  const sumTotal = document.getElementById('bl-sum-total');

  let drawerOpener = null;

  const renderCartUI = (bumpBadge = false) => {
    const { count, validCount, total } = getCartTotals();

    if (fabBadge) {
      fabBadge.textContent = String(count);
      if (bumpBadge) {
        fabBadge.classList.remove('bl-bump');
        void fabBadge.offsetWidth;
        fabBadge.classList.add('bl-bump');
        setTimeout(() => fabBadge.classList.remove('bl-bump'), 220);
      }
    }
    if (fabTotal) fabTotal.textContent = fmtMoney(total);
    if (barSummary) barSummary.textContent = `${count} ${count === 1 ? 'site' : 'sites'}, ${fmtMoney(total)}`;
    if (drawerTitle) drawerTitle.textContent = `Your order (${count} ${count === 1 ? 'site' : 'sites'})`;
    if (sumCount) sumCount.textContent = String(validCount);
    if (sumTotal) sumTotal.textContent = fmtMoney(total);

    if (undoBar) {
      if (lastRemoved) {
        undoBar.style.display = 'flex';
        undoBar.innerHTML = `<span>Removed <strong>${esc(lastRemoved.label)}</strong>.</span><button type="button" class="bl-reset-link" id="bl-undo-btn">Undo</button>`;
        const uBtn = undoBar.querySelector('#bl-undo-btn');
        if (uBtn) {
          uBtn.addEventListener('click', () => {
            if (lastRemoved && !cart.ids.includes(lastRemoved.id)) {
              cart.ids.splice(Math.min(lastRemoved.idx, cart.ids.length), 0, lastRemoved.id);
              saveCart();
            }
            lastRemoved = null;
            clearTimeout(undoTimer);
            renderCartUI(true);
            renderTable();
          });
        }
      } else {
        undoBar.style.display = 'none';
        undoBar.innerHTML = '';
      }
    }

    if (!cart.ids.length) {
      if (cartEmpty) cartEmpty.style.display = 'block';
      if (cartFilled) cartFilled.style.display = 'none';
      return;
    }

    if (cartEmpty) cartEmpty.style.display = 'none';
    if (cartFilled) cartFilled.style.display = 'block';

    if (cartList) {
      cartList.innerHTML = cart.ids.map((id) => {
        const s = SITE_MAP.get(id);
        if (!s) {
          return `<li class="bl-cart-item">
            <div class="bl-cart-item-top">
              <div>
                <div class="bl-cart-item-domain">${esc(id)}</div>
                <div class="bl-cart-item-meta" style="color:var(--error)">No longer listed (excluded from total)</div>
              </div>
              <button type="button" class="bl-remove-btn" data-cart-remove="${esc(id)}">Remove</button>
            </div>
          </li>`;
        }
        const d = cart.details[id] || { targetUrl: '', anchor: '' };
        const linkStr = s.linkCount ? `${s.linkCount} ${s.linkType}` : s.linkType;
        return `<li class="bl-cart-item">
          <div class="bl-cart-item-top">
            <div>
              <div class="bl-cart-item-domain">${esc(s.domain)}</div>
              <div class="bl-cart-item-meta">DA ${s.da ?? '—'} / DR ${s.dr ?? '—'} · ${esc(linkStr)}</div>
            </div>
            <div class="bl-cart-item-right">
              <span class="bl-cart-item-price tabular">${esc(fmtMoney(s.price))}</span>
              <button type="button" class="bl-remove-btn" data-cart-remove="${esc(id)}">Remove</button>
            </div>
          </div>
          <details class="bl-link-details">
            <summary class="bl-link-details-summary">Add link details</summary>
            <div class="bl-link-details-fields">
              <label class="bl-range-label">Target URL (optional)
                <input class="bl-small-input" type="url" data-detail-url="${esc(id)}" value="${esc(d.targetUrl || '')}" placeholder="https://yoursite.com/page">
              </label>
              <label class="bl-range-label">Anchor text (optional)
                <input class="bl-small-input" type="text" data-detail-anchor="${esc(id)}" value="${esc(d.anchor || '')}" placeholder="e.g. commercial hvac guide">
              </label>
            </div>
          </details>
        </li>`;
      }).join('');

      cartList.querySelectorAll('[data-cart-remove]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.cartRemove;
          const idx = cart.ids.indexOf(id);
          if (idx === -1) return;
          const s = SITE_MAP.get(id);
          cart.ids.splice(idx, 1);
          saveCart();
          lastRemoved = { id, idx, label: s ? s.domain : id };
          clearTimeout(undoTimer);
          undoTimer = setTimeout(() => {
            lastRemoved = null;
            renderCartUI();
          }, 5000);
          renderCartUI(true);
          renderTable();
        });
      });

      cartList.querySelectorAll('[data-detail-url]').forEach((inp) => {
        inp.addEventListener('input', () => {
          const id = inp.dataset.detailUrl;
          cart.details[id] = cart.details[id] || {};
          cart.details[id].targetUrl = inp.value;
          saveCart();
        });
      });

      cartList.querySelectorAll('[data-detail-anchor]').forEach((inp) => {
        inp.addEventListener('input', () => {
          const id = inp.dataset.detailAnchor;
          cart.details[id] = cart.details[id] || {};
          cart.details[id].anchor = inp.value;
          saveCart();
        });
      });
    }
  };

  const getFocusable = (root) =>
    Array.from(root.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])'))
      .filter((el) => el.offsetParent !== null);

  const openDrawer = (opener) => {
    if (!drawerBackdrop) return;
    drawerOpener = opener || null;
    drawerBackdrop.classList.remove('bl-is-leaving');
    drawerBackdrop.classList.add('bl-is-open');
    document.body.style.overflow = 'hidden';
    renderCartUI();
    if (drawerClose) drawerClose.focus();
  };

  const closeDrawer = () => {
    if (!drawerBackdrop || !drawerBackdrop.classList.contains('bl-is-open')) return;
    drawerBackdrop.classList.add('bl-is-leaving');
    setTimeout(() => {
      drawerBackdrop.classList.remove('bl-is-open', 'bl-is-leaving');
      document.body.style.overflow = '';
      if (drawerOpener) drawerOpener.focus();
    }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200);
  };

  const initCheckoutAndDrawer = () => {
    if (fabEl) fabEl.addEventListener('click', () => openDrawer(fabEl));
    if (barBtn) barBtn.addEventListener('click', () => openDrawer(barBtn));
    if (drawerClose) drawerClose.addEventListener('click', closeDrawer);
    const backBtn = document.getElementById('bl-back-to-list');
    if (backBtn) backBtn.addEventListener('click', closeDrawer);

    if (drawerBackdrop) {
      drawerBackdrop.addEventListener('click', (e) => {
        if (e.target === drawerBackdrop) closeDrawer();
      });
    }

    document.addEventListener('keydown', (e) => {
      if (!drawerBackdrop || !drawerBackdrop.classList.contains('bl-is-open')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        closeDrawer();
        return;
      }
      if (e.key === 'Tab' && drawerEl) {
        const list = getFocusable(drawerEl);
        if (!list.length) return;
        const first = list[0];
        const last = list[list.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    });

    // Restore saved customer details
    const cust = safeGet(CUST_KEY);
    const nameEl = document.getElementById('bl-co-name');
    const waEl = document.getElementById('bl-co-wa');
    const emailEl = document.getElementById('bl-co-email');
    const siteEl = document.getElementById('bl-co-site');
    if (cust) {
      if (nameEl && cust.name) nameEl.value = cust.name;
      if (waEl && cust.wa) waEl.value = cust.wa;
      if (emailEl && cust.email) emailEl.value = cust.email;
    }

    const form = document.getElementById('bl-checkout-form');
    const statusBox = document.getElementById('bl-co-status');
    const urlWarn = document.getElementById('bl-url-warn');

    const setErr = (input, msg) => {
      if (!input) return;
      const errEl = document.getElementById(input.getAttribute('aria-describedby'));
      if (msg) {
        input.setAttribute('aria-invalid', 'true');
        if (errEl) errEl.textContent = msg;
      } else {
        input.removeAttribute('aria-invalid');
        if (errEl) errEl.textContent = '';
      }
    };

    [nameEl, waEl, emailEl, siteEl].forEach((el) => {
      if (el) el.addEventListener('input', () => setErr(el, ''));
    });

    const validateForm = () => {
      let ok = true;
      let firstBad = null;

      if (!nameEl || !nameEl.value.trim()) {
        setErr(nameEl, 'Please enter your name.');
        ok = false;
        firstBad = firstBad || nameEl;
      }

      const waVal = waEl ? waEl.value.trim() : '';
      const waDigits = waVal.replace(/\D/g, '');
      if (!waVal || !/^[+\d\s-]+$/.test(waVal) || waDigits.length < 7) {
        setErr(waEl, 'Enter a valid WhatsApp number (digits, +, spaces or -).');
        ok = false;
        firstBad = firstBad || waEl;
      }

      if (emailEl && emailEl.value.trim()) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailEl.value.trim())) {
          setErr(emailEl, 'Enter a valid email address or leave blank.');
          ok = false;
          firstBad = firstBad || emailEl;
        }
      }

      if (siteEl) {
        let raw = siteEl.value.trim();
        if (raw && !/^https?:\/\//i.test(raw)) {
          raw = 'https://' + raw;
          siteEl.value = raw;
        }
        try {
          const parsed = new URL(raw);
          if (!parsed.hostname.includes('.')) throw new Error('Invalid');
        } catch {
          setErr(siteEl, 'Enter a valid website URL (e.g. https://yoursite.com).');
          ok = false;
          firstBad = firstBad || siteEl;
        }
      }

      if (!ok && firstBad) firstBad.focus();
      return ok;
    };

    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!validateForm()) {
          if (statusBox) {
            statusBox.className = 'form-status error is-visible';
            statusBox.textContent = 'Please check the highlighted fields above.';
          }
          return;
        }

        const order = buildOrderMessage();
        if (!order.validItems.length) {
          if (statusBox) {
            statusBox.className = 'form-status error is-visible';
            statusBox.textContent = 'Add at least one listed site before sending an order.';
          }
          return;
        }

        safeSet(CUST_KEY, { name: order.name, wa: order.wa, email: order.email });

        if (CFG.orderWebhookUrl) {
          try {
            fetch(CFG.orderWebhookUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                orderId: order.orderId,
                name: order.name,
                whatsapp: order.wa,
                email: order.email,
                website: order.siteUrl,
                content: order.contentChoice,
                notes: order.notes,
                total: order.total,
                sites: order.validItems.map((s) => ({
                  id: s.id,
                  domain: s.domain,
                  price: s.price,
                  details: cart.details[s.id] || null
                }))
              }),
              keepalive: true
            }).catch(() => {});
          } catch {
            /* Ignore webhook errors */
          }
        }

        const adminDigits = String(CFG.whatsappNumber || '').replace(/\D/g, '');
        const encoded = encodeURIComponent(order.text);

        if (adminDigits) {
          const waUrl = `https://wa.me/${adminDigits}?text=${encoded}`;
          if (urlWarn) {
            if (waUrl.length > 1900) {
              urlWarn.style.display = 'block';
              urlWarn.textContent = 'Your order list is long. If WhatsApp trims the message, click "Copy order text" and paste it into the chat.';
            } else {
              urlWarn.style.display = 'none';
            }
          }
          const win = window.open(waUrl, '_blank', 'noopener');
          if (statusBox) {
            statusBox.className = 'form-status success is-visible';
            statusBox.innerHTML =
              `${win ? 'Order message opened.' : 'Popup was blocked by your browser.'} If WhatsApp did not open, use <strong>Copy order text</strong> or <a href="${esc(waUrl)}" target="_blank" rel="noopener">open WhatsApp link</a>. ` +
              `<button type="button" class="bl-reset-link" id="bl-post-clear">Clear cart</button>`;
            const pc = statusBox.querySelector('#bl-post-clear');
            if (pc) {
              pc.addEventListener('click', () => {
                cart = { ids: [], details: {} };
                saveCart();
                renderCartUI(true);
                renderTable();
              });
            }
          }
        } else {
          const subject = encodeURIComponent(`Backlink order ${order.orderId}`);
          const mailUrl = `mailto:${encodeURIComponent(CFG.fallbackEmail || 'hello@rankeminence.com')}?subject=${subject}&body=${encoded}`;
          window.open(mailUrl, '_blank', 'noopener');
          if (statusBox) {
            statusBox.className = 'form-status success is-visible';
            statusBox.innerHTML =
              `Email draft opened for <strong>${esc(CFG.fallbackEmail)}</strong>. You can also use <strong>Copy order text</strong>. ` +
              `<button type="button" class="bl-reset-link" id="bl-post-clear">Clear cart</button>`;
            const pc = statusBox.querySelector('#bl-post-clear');
            if (pc) {
              pc.addEventListener('click', () => {
                cart = { ids: [], details: {} };
                saveCart();
                renderCartUI(true);
                renderTable();
              });
            }
          }
        }
      });
    }

    const copyBtn = document.getElementById('bl-copy-btn');
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        const order = buildOrderMessage();
        const ok = await copyText(order.text);
        if (ok) {
          copyBtn.textContent = 'Copied';
          setTimeout(() => { copyBtn.textContent = 'Copy order text'; }, 1600);
        }
      });
    }

    const clearTrig = document.getElementById('bl-clear-trigger');
    const clearConfirm = document.getElementById('bl-clear-confirm');
    const clearYes = document.getElementById('bl-clear-yes');
    const clearNo = document.getElementById('bl-clear-no');

    if (clearTrig && clearConfirm) {
      clearTrig.addEventListener('click', () => {
        clearTrig.style.display = 'none';
        clearConfirm.style.display = 'inline';
      });
      if (clearNo) {
        clearNo.addEventListener('click', () => {
          clearConfirm.style.display = 'none';
          clearTrig.style.display = 'inline';
        });
      }
      if (clearYes) {
        clearYes.addEventListener('click', () => {
          cart = { ids: [], details: {} };
          saveCart();
          clearConfirm.style.display = 'none';
          clearTrig.style.display = 'inline';
          renderCartUI(true);
          renderTable();
        });
      }
    }
  };

  /* ---------------------------------------------------------
     10. Global Wiring (Search, Sort, Columns, Mobile Filters, Storage Sync)
  --------------------------------------------------------- */
  const initControls = () => {
    const searchEl = document.getElementById('bl-search');
    let searchTimer = null;
    if (searchEl) {
      searchEl.value = state.q;
      searchEl.addEventListener('input', () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
          state.q = searchEl.value;
          state.page = 1;
          updateMarketplace();
        }, 150);
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = (document.activeElement && document.activeElement.tagName) || '';
        if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) && searchEl) {
          e.preventDefault();
          searchEl.focus();
        }
      }
    });

    const sortEl = document.getElementById('bl-sort');
    if (sortEl) {
      syncSortSelect();
      sortEl.addEventListener('change', () => {
        state.sort = sortEl.value;
        state.page = 1;
        syncSortSelect();
        updateMarketplace();
      });
    }

    if (colsBtn && colsPopover) {
      const toggleCols = (open) => {
        colsPopover.classList.toggle('bl-is-open', open);
        colsBtn.setAttribute('aria-expanded', String(open));
      };
      colsBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleCols(!colsPopover.classList.contains('bl-is-open'));
      });
      const colsClose = document.getElementById('bl-cols-close');
      if (colsClose) colsClose.addEventListener('click', () => toggleCols(false));
      document.addEventListener('click', (e) => {
        if (colsPopover.classList.contains('bl-is-open') && !colsPopover.contains(e.target) && e.target !== colsBtn) {
          toggleCols(false);
        }
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && colsPopover.classList.contains('bl-is-open')) {
          toggleCols(false);
          colsBtn.focus();
        }
      });
    }

    const colsReset = document.getElementById('bl-cols-reset');
    const colsAll = document.getElementById('bl-cols-all');
    if (colsReset) colsReset.addEventListener('click', resetDefaultColumns);
    if (colsAll) colsAll.addEventListener('click', showAllColumns);

    const layoutEl = document.getElementById('bl-layout');
    const desktopFilterBtn = document.getElementById('bl-desktop-filter-btn');
    const savedFiltersOpen = safeGet(FILTERS_KEY);
    let filtersOpen = savedFiltersOpen === null ? true : Boolean(savedFiltersOpen);

    const applyDesktopFilterState = () => {
      if (layoutEl) layoutEl.classList.toggle('bl-layout--no-filters', !filtersOpen);
      if (desktopFilterBtn) {
        desktopFilterBtn.textContent = filtersOpen ? 'Hide filters' : 'Show filters';
        desktopFilterBtn.setAttribute('aria-expanded', String(filtersOpen));
      }
      syncScrollState();
    };

    if (desktopFilterBtn) {
      desktopFilterBtn.addEventListener('click', () => {
        filtersOpen = !filtersOpen;
        safeSet(FILTERS_KEY, filtersOpen);
        applyDesktopFilterState();
      });
    }
    applyDesktopFilterState();

    if (scrollEl) {
      scrollEl.addEventListener('scroll', syncScrollState, { passive: true });
    }
    window.addEventListener('resize', syncScrollState, { passive: true });

    const sidebar = document.getElementById('bl-sidebar');
    const sidebarClose = document.getElementById('bl-sidebar-close');
    if (mobileFilterBtn && sidebar) {
      mobileFilterBtn.addEventListener('click', () => {
        sidebar.classList.add('bl-is-open');
        if (sidebarClose) sidebarClose.focus();
      });
    }
    const closeSidebar = () => {
      if (sidebar) sidebar.classList.remove('bl-is-open');
    };
    if (sidebarClose) sidebarClose.addEventListener('click', closeSidebar);
    if (mobileShowBtn) mobileShowBtn.addEventListener('click', closeSidebar);

    window.addEventListener('storage', (e) => {
      if (e.key === CART_KEY) {
        cart = loadCart();
        renderCartUI();
        renderTable();
      }
      if (e.key === COLS_KEY) {
        visibleCols = loadVisibleCols();
        checkSortColVisible();
        renderColumnsControls();
        updateMarketplace();
      }
      if (e.key === FILTERS_KEY) {
        const next = safeGet(FILTERS_KEY);
        filtersOpen = next === null ? true : Boolean(next);
        applyDesktopFilterState();
      }
    });
  };

  /* ---------------------------------------------------------
     11. Boot
  --------------------------------------------------------- */
  loadStateFromUrl();
  initHeaderAndConfig();
  checkSortColVisible();
  renderColumnsControls();
  renderFilters();
  initControls();
  initCheckoutAndDrawer();
  renderCartUI();
  updateMarketplace();
  playHeroAnimation();
})();
