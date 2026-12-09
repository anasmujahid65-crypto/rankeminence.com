/* Rankeminence — Backlink marketplace
   Table <-> Cards view switch with a "snap to dust" transition.
   Drop-in add-on: load AFTER backlinks.js. */
(() => {
  'use strict';

  const tableCard = document.querySelector('.bl-table-card');
  const tbody = document.getElementById('bl-tbody');
  const scroller = document.getElementById('bl-table-scroll');
  const meta = document.querySelector('.bl-toolbar-meta');
  const market = document.getElementById('marketplace');
  if (!tableCard || !tbody || !scroller || !meta || !market) return;

  /* ---------------- Config ---------------- */
  const STORE_KEY = 'rk-bl-view';
  const OUT = { wave: 420, jitter: 140, durMin: 560, durMax: 780 };
  const IN = { wave: 360, jitter: 120, durMin: 480, durMax: 660 };
  const PALETTE = ['#E4570F', '#BF4308', '#FAD3B6', '#C7B9AA', '#1B1612', '#3B342E', '#FF8C52', '#6B5F55'];

  const SITE_LIST = Array.isArray(window.BACKLINK_SITES) ? window.BACKLINK_SITES : [];
  const SITE_BY_ID = new Map(SITE_LIST.map((s) => [s.id, s]));

  /* ---------------- Helpers ---------------- */
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const txt = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  const esc = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fmtTraffic = (n) => {
    if (n === null || n === undefined || !Number.isFinite(Number(n))) return '';
    const v = Number(n);
    if (v >= 1e9) return `${+(v / 1e9).toFixed(1)}B`;
    if (v >= 1e6) return `${+(v / 1e6).toFixed(1)}M`;
    if (v >= 1e3) return `${+(v / 1e3).toFixed(1)}K`;
    return String(v);
  };

  const ICON = {
    table:
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="4" x2="9" y2="20"/></svg>',
    cards:
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7.5" height="7.5" rx="1.8"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.8"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.8"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.8"/></svg>',
    ext:
      '<svg class="bl-ext-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
    pin:
      '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
    check:
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>',
    cart:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>'
  };

  /* ---------------- State ---------------- */
  let view = 'table';
  let busy = false;
  let queuedView = null;
  let dirty = true;
  let rafId = 0;
  const cardMap = new Map();

  /* ---------------- DOM: cards container ---------------- */
  const wrap = document.createElement('div');
  wrap.className = 'bl-cards-wrap';
  wrap.id = 'bl-cards-wrap';
  wrap.innerHTML = '<div class="bl-cards-grid" id="bl-cards" role="list" aria-label="Guest-post sites"></div>';
  scroller.insertAdjacentElement('afterend', wrap);
  const grid = wrap.firstElementChild;

  /* ---------------- DOM: view toggle ---------------- */
  const toggle = document.createElement('div');
  toggle.className = 'bl-view';
  toggle.setAttribute('role', 'group');
  toggle.setAttribute('aria-label', 'Switch between table and card view');
  toggle.innerHTML =
    '<span class="bl-view-label">View</span>' +
    '<div class="bl-view-switch" id="bl-view-switch" data-active="table">' +
    '<span class="bl-view-thumb" aria-hidden="true"></span>' +
    `<button type="button" class="bl-view-btn is-active" data-view="table" aria-pressed="true">${ICON.table}<span>Table</span></button>` +
    `<button type="button" class="bl-view-btn" data-view="cards" aria-pressed="false">${ICON.cards}<span>Cards</span></button>` +
    '</div>';
  meta.appendChild(toggle);
  const switchEl = toggle.querySelector('.bl-view-switch');
  const viewBtns = Array.from(toggle.querySelectorAll('.bl-view-btn'));

  const syncToggle = (v) => {
    switchEl.dataset.active = v;
    viewBtns.forEach((b) => {
      const on = b.dataset.view === v;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });
  };

  /* ---------------- Row -> data ---------------- */
  const kindOf = (td) => {
    const c = td.className || '';
    if (/bl-td-domain|bl-col-domain/.test(c)) return 'domain';
    if (/bl-td-action|bl-col-action/.test(c)) return 'action';
    if (/bl-td-price|bl-col-price/.test(c)) return 'price';
    const l = (td.dataset.label || '').trim().toLowerCase();
    if (/^da(\b|$)/.test(l)) return 'da';
    if (/^dr(\b|$)/.test(l)) return 'dr';
    if (/^as(\b|$)/.test(l)) return 'as';
    if (/^pa(\b|$)/.test(l)) return 'pa';
    if (/niche/.test(l)) return 'niche';
    if (/traffic/.test(l) && !/country/.test(l)) return 'traffic';
    if (/country/.test(l)) return 'country';
    if (/link/.test(l)) return 'link';
    if (/price/.test(l)) return 'price';
    if (/bl-col-niche/.test(c)) return 'niche';
    if (/bl-col-traffic/.test(c)) return 'traffic';
    if (/bl-col-country/.test(c)) return 'country';
    if (/bl-col-link/.test(c)) return 'link';
    if (td.querySelector('.bl-metric-dr')) return 'dr';
    if (/bl-col-metric/.test(c)) return 'da';
    return 'extra';
  };

  const parseRow = (tr) => {
    const d = {
      tr,
      siteId: '',
      domain: '',
      url: '',
      da: '',
      dr: '',
      as: '',
      pa: '',
      niche: '',
      traffic: '',
      tc: '',
      country: '',
      link: '',
      price: '',
      badges: [],
      extras: [],
      inCart: tr.classList.contains('bl-in-cart'),
      btnLabel: ''
    };
    Array.from(tr.children).forEach((td) => {
      if (!td.classList.contains('bl-td')) return;
      const k = kindOf(td);
      switch (k) {
        case 'domain': {
          const a = td.querySelector('.bl-domain-link');
          d.siteId = (a && a.dataset.siteId) || '';
          d.domain = txt(td.querySelector('.bl-domain-text')) || txt(a);
          d.url = (a && a.getAttribute('href')) || '';
          td.querySelectorAll('.bl-domain-cell > *').forEach((n) => {
            if (n.matches('.bl-expand-btn, .bl-domain-link, button, a')) return;
            const t = txt(n);
            if (t) d.badges.push(t);
          });
          break;
        }
        case 'da':
          d.da = txt(td.querySelector('.bl-metric-pill')) || txt(td).replace(/^DA\s*/i, '');
          break;
        case 'dr':
          d.dr = txt(td.querySelector('.bl-metric-pill')) || txt(td).replace(/^DR\s*/i, '');
          break;
        case 'as':
          d.as = txt(td.querySelector('.bl-metric-pill')) || txt(td).replace(/^AS\s*/i, '');
          break;
        case 'pa':
          d.pa = txt(td.querySelector('.bl-metric-pill')) || txt(td).replace(/^PA\s*/i, '');
          break;
        case 'niche':
          d.niche = txt(td.querySelector('.bl-niche-text')) || txt(td);
          break;
        case 'traffic':
          d.traffic = txt(td.querySelector('.bl-traffic-val')) || txt(td);
          d.tc = txt(td.querySelector('.bl-tc-code'));
          break;
        case 'country':
          d.country = txt(td);
          break;
        case 'link':
          d.link = txt(td);
          break;
        case 'price':
          d.price = txt(td.querySelector('.bl-price-val')) || txt(td);
          break;
        case 'action': {
          const b = td.querySelector('.bl-add-btn');
          d.btnLabel = txt(b);
          break;
        }
        default: {
          const label = (td.dataset.label || '').trim();
          const val = txt(td);
          if (label && val) d.extras.push({ label, value: val });
        }
      }
    });

    /* Enrich full metrics from BACKLINK_SITES so hidden table columns still appear on cards */
    const src = d.siteId ? SITE_BY_ID.get(d.siteId) : null;
    if (src) {
      if (!d.da && src.da !== null && src.da !== undefined) d.da = String(src.da);
      if (!d.dr && src.dr !== null && src.dr !== undefined) d.dr = String(src.dr);
      if (!d.as && src.as !== null && src.as !== undefined) d.as = String(src.as);
      if (!d.pa && src.pa !== null && src.pa !== undefined) d.pa = String(src.pa);
      if (!d.niche && src.niche) d.niche = src.niche;
      if (!d.traffic && src.traffic !== null && src.traffic !== undefined) {
        d.traffic = fmtTraffic(src.traffic);
        d.tc = src.trafficCountry || d.tc;
      }
      if (!d.country && src.country) d.country = src.country;
      if (!d.link && src.linkType) {
        const lt = src.linkType === 'dofollow' ? 'Dofollow' : 'Nofollow';
        d.link = src.linkCount ? `${src.linkCount} · ${lt}` : lt;
      }
      if (!d.price && src.price !== null && src.price !== undefined) {
        d.price = '$' + Number(src.price).toLocaleString('en-US');
      }
    }

    if (!d.domain) d.domain = txt(tr.querySelector('.bl-domain-link')) || 'unknown';
    if (!d.url) d.url = 'https://' + d.domain;
    if (!d.btnLabel) d.btnLabel = d.inCart ? 'In cart' : 'Add to cart';
    return d;
  };

  /* ---------------- Card rendering ---------------- */
  const tagClass = (t) => {
    const s = t.toLowerCase();
    if (/nofollow|sponsored|ugc/.test(s)) return 'bl-tag bl-tag--warn';
    if (/dofollow/.test(s)) return 'bl-tag bl-tag--ok';
    return 'bl-tag';
  };

  const ring = (label, val, mod) => {
    if (!val) return '';
    const n = parseFloat(String(val).replace(/[^\d.]/g, ''));
    const ok = Number.isFinite(n);
    return (
      '<div class="bl-metric">' +
      `<div class="bl-ring bl-ring--${mod}" style="--p:${ok ? clamp(n, 0, 100) : 0}"><span>${esc(ok ? val : '—')}</span></div>` +
      `<span class="bl-metric-label">${label}</span></div>`
    );
  };

  const cardHTML = (d) => {
    const tagList = d.link ? [d.link] : [];
    const seen = new Set(tagList.map((t) => t.toLowerCase()));
    d.badges.forEach((b) => {
      const bl = b.toLowerCase();
      if (!seen.has(bl) && !(d.link && d.link.toLowerCase().includes(bl))) {
        seen.add(bl);
        tagList.push(b);
      }
    });
    const tags = tagList.filter(Boolean).map((t) => `<span class="${tagClass(t)}">${esc(t)}</span>`).join('');

    const traffic = d.traffic
      ? '<div class="bl-metric bl-metric--traffic">' +
        `<strong>${esc(d.traffic)}</strong><span class="bl-metric-label">Traffic</span>` +
        (d.tc ? `<em class="bl-tc">Top ${esc(d.tc)}</em>` : '') +
        '</div>'
      : '';

    const metrics = ring('DR', d.dr, 'dr') + ring('DA', d.da, 'da') + traffic;

    const chips =
      (d.country ? `<span class="bl-chip">${ICON.pin}${esc(d.country)}</span>` : '') +
      (d.as ? `<span class="bl-chip" title="Authority Score (Semrush)"><b>AS</b> ${esc(d.as)}</span>` : '') +
      (d.pa ? `<span class="bl-chip" title="Moz Page Authority"><b>PA</b> ${esc(d.pa)}</span>` : '') +
      d.extras.map((x) => `<span class="bl-chip"><b>${esc(x.label)}:</b> ${esc(x.value)}</span>`).join('');

    return (
      '<span class="bl-card-check" aria-hidden="true">' + ICON.check + '</span>' +
      '<div class="bl-card-top">' +
      `<span class="bl-card-fav"><img src="https://www.google.com/s2/favicons?domain=${encodeURIComponent(d.domain)}&amp;sz=64" alt="" width="26" height="26" loading="lazy"><span>${esc(d.domain.charAt(0).toUpperCase())}</span></span>` +
      '<div class="bl-card-id">' +
      `<a class="bl-card-domain" href="${esc(d.url)}" target="_blank" rel="nofollow noopener noreferrer">${esc(d.domain)}${ICON.ext}</a>` +
      (tags ? `<div class="bl-card-tags">${tags}</div>` : '') +
      '</div></div>' +
      (d.niche ? `<p class="bl-card-niche">${esc(d.niche)}</p>` : '') +
      (metrics ? `<div class="bl-card-metrics">${metrics}</div>` : '') +
      (chips ? `<div class="bl-card-chips">${chips}</div>` : '') +
      '<div class="bl-card-foot">' +
      (d.price
        ? `<div class="bl-card-price"><strong>${esc(d.price)}</strong><span>per placement</span></div>`
        : '<div></div>') +
      `<button type="button" class="bl-card-btn" aria-label="${esc(d.btnLabel)}: ${esc(d.domain)}"><span class="bl-card-btn-ico"></span><span class="bl-card-btn-text">${esc(d.btnLabel)}</span></button>` +
      '</div>'
    );
  };

  const sigOf = (d) =>
    JSON.stringify([d.domain, d.url, d.da, d.dr, d.as, d.pa, d.niche, d.traffic, d.tc, d.country, d.link, d.price, d.badges, d.extras]);

  const applyCartState = (el, d) => {
    el.classList.toggle('is-in-cart', d.inCart);
    el._row = d.tr;
    el._domain = d.domain;
    const t = el.querySelector('.bl-card-btn-text');
    const ico = el.querySelector('.bl-card-btn-ico');
    const btn = el.querySelector('.bl-card-btn');
    if (t) t.textContent = d.btnLabel;
    if (ico) ico.innerHTML = d.inCart ? ICON.check : ICON.cart;
    if (btn) btn.setAttribute('aria-label', `${d.btnLabel}: ${d.domain}`);
  };

  const renderCards = () => {
    dirty = false;
    const rows = Array.from(tbody.querySelectorAll('tr.bl-tr')).filter((tr) => !tr.classList.contains('bl-detail-row'));
    const data = rows.map(parseRow);
    wrap.classList.toggle('bl-cards-empty', data.length === 0);

    const first = new Map();
    const doFlip = !busy && view === 'cards';
    if (doFlip) cardMap.forEach((el, k) => first.set(k, el.getBoundingClientRect()));

    const used = new Set();
    const order = [];
    const fresh = [];
    data.forEach((d) => {
      let key = d.domain.toLowerCase();
      let n = 1;
      while (used.has(key)) key = d.domain.toLowerCase() + '#' + ++n;
      used.add(key);

      let el = cardMap.get(key);
      const sig = sigOf(d);
      if (!el) {
        el = document.createElement('article');
        el.className = 'bl-card';
        el.setAttribute('role', 'listitem');
        el._sig = '';
        cardMap.set(key, el);
        fresh.push(el);
      }
      if (el._sig !== sig) {
        el._sig = sig;
        el.innerHTML = cardHTML(d);
      }
      applyCartState(el, d);
      order.push([key, el]);
    });

    cardMap.forEach((el, k) => {
      if (!used.has(k)) {
        el.remove();
        cardMap.delete(k);
      }
    });

    const frag = document.createDocumentFragment();
    order.forEach(([, el]) => frag.appendChild(el));
    grid.appendChild(frag);

    if (doFlip && !reduceMotion()) {
      order.forEach(([k, el]) => {
        const a = first.get(k);
        if (!a) return;
        const b = el.getBoundingClientRect();
        const dx = a.left - b.left;
        const dy = a.top - b.top;
        if (Math.abs(dx) + Math.abs(dy) < 2) return;
        el.animate(
          [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
          { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
        );
      });
    }
    if (!busy && view === 'cards') {
      fresh.forEach((el, i) => {
        el.style.animationDelay = Math.min(i * 35, 360) + 'ms';
        el.classList.add('bl-pop');
        el.addEventListener(
          'animationend',
          () => {
            el.classList.remove('bl-pop');
            el.style.animationDelay = '';
          },
          { once: true }
        );
      });
    }
  };

  const schedule = () => {
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      if (view === 'cards' && !busy) renderCards();
    });
  };

  /* Keep cards in sync with whatever backlinks.js renders (filters, sort, cart, paging) */
  new MutationObserver(() => {
    dirty = true;
    if (view === 'cards' && !busy) schedule();
  }).observe(tbody, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['class']
  });

  /* Card actions: proxy to the real row button so existing cart logic is reused */
  grid.addEventListener('click', (e) => {
    const btn = e.target.closest('.bl-card-btn');
    if (!btn) return;
    const el = btn.closest('.bl-card');
    if (!el) return;
    let row = el._row;
    if (!row || !row.isConnected) {
      row = Array.from(tbody.querySelectorAll('tr.bl-tr')).find(
        (tr) => txt(tr.querySelector('.bl-domain-text')) === el._domain || txt(tr.querySelector('.bl-domain-link')) === el._domain
      );
    }
    const real = row && row.querySelector('.bl-add-btn');
    if (real) real.click();
  });

  /* Favicon fallback to letter tile */
  grid.addEventListener(
    'error',
    (e) => {
      const t = e.target;
      if (t && t.tagName === 'IMG') {
        const fav = t.closest('.bl-card-fav');
        if (fav) fav.classList.add('is-fallback');
      }
    },
    true
  );

  /* ---------------- Snap / dust engine ---------------- */
  const collect = (v) =>
    v === 'table'
      ? Array.from(scroller.querySelectorAll('th.bl-th, td.bl-td, td.bl-detail-cell'))
      : Array.from(grid.children);

  const plan = (els, container, isCard, wave, jitter) => {
    const cr = container.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const out = [];
    els.forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      const left = Math.max(r.left, cr.left, 0);
      const top = Math.max(r.top, cr.top, 0);
      const right = Math.min(r.right, cr.right, vw);
      const bottom = Math.min(r.bottom, cr.bottom, vh);
      if (right - left < 2 || bottom - top < 2) return;
      const nx = clamp((r.left + r.width / 2 - cr.left) / Math.max(cr.width, 1), 0, 1);
      const ny = clamp((r.top + r.height / 2 - cr.top) / Math.max(cr.height, 1), 0, 1);
      out.push({
        el,
        isCard,
        cl: { left, top, w: right - left, h: bottom - top },
        delay: nx * wave + ny * 80 + Math.random() * jitter,
        dur: 0
      });
    });
    return out;
  };

  const prepBackgrounds = (planned) => {
    const els = planned.map((p) => p.el);
    els.forEach((el) => {
      el.style.willChange = 'transform, opacity';
      if (el.matches('td, th')) el.style.backgroundColor = getComputedStyle(el).backgroundColor;
    });
    tableCard.classList.add('bl-snapping');
    return () => {
      els.forEach((el) => {
        el.style.backgroundColor = '';
        el.style.willChange = '';
      });
      tableCard.classList.remove('bl-snapping');
    };
  };

  const animateOut = (planned) => {
    const useBlur = planned.length <= 36;
    return planned.map((p) => {
      const k = p.isCard ? 1.3 : 1;
      const dx = rnd(36, 140) * k;
      const dy = rnd(-120, 10) * k;
      const rot = rnd(-22, 22);
      const sc = rnd(0.8, 0.94);
      p.dur = rnd(OUT.durMin, OUT.durMax);
      const f0 = useBlur ? { opacity: 1, transform: 'translate3d(0,0,0) rotate(0deg) scale(1)', filter: 'blur(0px)' }
        : { opacity: 1, transform: 'translate3d(0,0,0) rotate(0deg) scale(1)' };
      const f1 = useBlur ? { opacity: 0.85, offset: 0.25, transform: `translate3d(${dx * 0.15}px,${dy * 0.15}px,0) rotate(${rot * 0.2}deg) scale(0.99)`, filter: 'blur(0.6px)' }
        : { opacity: 0.85, offset: 0.25, transform: `translate3d(${dx * 0.15}px,${dy * 0.15}px,0) rotate(${rot * 0.2}deg) scale(0.99)` };
      const f2 = useBlur ? { opacity: 0, transform: `translate3d(${dx}px,${dy}px,0) rotate(${rot}deg) scale(${sc})`, filter: 'blur(6px)' }
        : { opacity: 0, transform: `translate3d(${dx}px,${dy}px,0) rotate(${rot}deg) scale(${sc})` };
      return p.el.animate([f0, f1, f2], {
        duration: p.dur,
        delay: p.delay,
        easing: 'cubic-bezier(0.45, 0.05, 0.75, 0.5)',
        fill: 'both'
      });
    });
  };

  const animateIn = (planned) => {
    const useBlur = planned.length <= 36;
    return planned.map((p) => {
      const k = p.isCard ? 1.15 : 1;
      const dx = rnd(36, 120) * k;
      const dy = rnd(-100, 10) * k;
      const rot = rnd(-16, 16);
      const sc = rnd(0.84, 0.95);
      p.dur = rnd(IN.durMin, IN.durMax);
      const f0 = useBlur ? { opacity: 0, transform: `translate3d(${dx}px,${dy}px,0) rotate(${rot}deg) scale(${sc})`, filter: 'blur(6px)' }
        : { opacity: 0, transform: `translate3d(${dx}px,${dy}px,0) rotate(${rot}deg) scale(${sc})` };
      const f1 = useBlur ? { opacity: 0.82, offset: 0.7, transform: `translate3d(${dx * 0.12}px,${dy * 0.12}px,0) rotate(${rot * 0.1}deg) scale(0.995)`, filter: 'blur(0.8px)' }
        : { opacity: 0.82, offset: 0.7, transform: `translate3d(${dx * 0.12}px,${dy * 0.12}px,0) rotate(${rot * 0.1}deg) scale(0.995)` };
      const f2 = useBlur ? { opacity: 1, transform: 'translate3d(0,0,0) rotate(0deg) scale(1)', filter: 'blur(0px)' }
        : { opacity: 1, transform: 'translate3d(0,0,0) rotate(0deg) scale(1)' };
      return p.el.animate([f0, f1, f2], {
        duration: p.dur,
        delay: p.delay,
        easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)',
        fill: 'both'
      });
    });
  };

  const runDust = (planned, mode) =>
    new Promise((resolve) => {
      if (!planned.length) {
        resolve();
        return;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const W = window.innerWidth;
      const H = window.innerHeight;
      const cv = document.createElement('canvas');
      cv.className = 'bl-dust-canvas';
      cv.setAttribute('aria-hidden', 'true');
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      const ctx = cv.getContext('2d');
      if (!ctx) {
        resolve();
        return;
      }
      ctx.scale(dpr, dpr);

      const MAX = W < 700 ? 1200 : 2200;
      const counts = planned.map((p) => {
        const per = mode === 'out' ? 190 : 280;
        return clamp(Math.round((p.cl.w * p.cl.h) / per), 3, p.isCard ? 60 : 26);
      });
      const total = counts.reduce((a, b) => a + b, 0);
      const f = total > MAX ? MAX / total : 1;

      const parts = [];
      planned.forEach((p, i) => {
        const n = Math.max(2, Math.round(counts[i] * f));
        for (let j = 0; j < n; j++) {
          const pt = {
            x: p.cl.left + Math.random() * p.cl.w,
            y: p.cl.top + Math.random() * p.cl.h,
            size: rnd(1.1, 3.2),
            color: PALETTE[(Math.random() * PALETTE.length) | 0],
            round: Math.random() < 0.42,
            ph: rnd(0, 6.28),
            amp: rnd(4, 14)
          };
          if (mode === 'out') {
            pt.delay = p.delay + rnd(0, 200);
            pt.life = rnd(680, 1180);
            pt.vx = rnd(65, 220);
            pt.vy = rnd(-145, 20);
          } else {
            pt.delay = Math.max(0, p.delay - 120 + rnd(0, 150));
            pt.life = rnd(560, 920);
            pt.vx = rnd(65, 210);
            pt.vy = rnd(-135, 10);
          }
          parts.push(pt);
        }
      });

      cv.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:${H}px;pointer-events:none;z-index:160`;
      document.body.appendChild(cv);

      const end = parts.reduce((m, p) => Math.max(m, p.delay + p.life), 0) + 40;
      const start = performance.now();

      const frame = (now) => {
        const t = now - start;
        ctx.clearRect(0, 0, W, H);
        for (let i = 0; i < parts.length; i++) {
          const p = parts[i];
          const lt = t - p.delay;
          if (lt < 0 || lt > p.life) continue;
          const u = lt / p.life;
          let x;
          let y;
          let a;
          let s = p.size;
          if (mode === 'out') {
            const sec = lt / 1000;
            x = p.x + p.vx * sec;
            y = p.y + p.vy * sec + Math.sin(p.ph + sec * 6) * p.amp;
            a = Math.pow(1 - u, 1.2) * (u < 0.08 ? u / 0.08 : 1);
            s = p.size * (1 - u * 0.58);
          } else {
            const e = 1 - Math.pow(1 - u, 3);
            x = p.x + p.vx * (1 - e);
            y = p.y + p.vy * (1 - e) + Math.sin(p.ph + u * 5) * p.amp * (1 - e);
            a = (u < 0.7 ? u / 0.7 : (1 - u) / 0.3) * 0.9;
          }
          if (a <= 0.01) continue;
          ctx.globalAlpha = a;
          ctx.fillStyle = p.color;
          if (p.round) {
            ctx.beginPath();
            ctx.arc(x, y, s * 0.6, 0, 6.2832);
            ctx.fill();
          } else {
            ctx.fillRect(x, y, s, s);
          }
        }
        ctx.globalAlpha = 1;
        if (t < end) {
          requestAnimationFrame(frame);
        } else {
          cv.remove();
          resolve();
        }
      };
      requestAnimationFrame(frame);
    });

  /* ---------------- Switching ---------------- */
  const applyView = (v) => {
    view = v;
    tableCard.dataset.view = v;
    market.dataset.view = v;
    try {
      localStorage.setItem(STORE_KEY, v);
    } catch (_) {
      /* ignore */
    }
    if (v === 'cards' && dirty) renderCards();
    if (v === 'table') {
      requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    }
  };

  const setView = async (next) => {
    if (busy) {
      queuedView = next;
      return;
    }
    if (next === view) return;
    busy = true;
    queuedView = null;
    syncToggle(next);

    if (reduceMotion()) {
      applyView(next);
      busy = false;
      return;
    }

    const cleanup = [];
    try {
      tableCard.classList.add('bl-switching');
      const h0 = tableCard.offsetHeight;
      tableCard.style.height = h0 + 'px';

      /* 1) Snap the current view into dust */
      const fromCards = view === 'cards';
      const outContainer = fromCards ? wrap : scroller;
      const outPlan = plan(collect(view), outContainer, fromCards, OUT.wave, OUT.jitter);
      cleanup.push(prepBackgrounds(outPlan));
      const outAnims = animateOut(outPlan);
      const outTotal = outPlan.reduce((m, p) => Math.max(m, p.delay + p.dur), 0) + 50;
      await Promise.all([wait(outTotal), runDust(outPlan, 'out')]);
      outAnims.forEach((a) => a.cancel());
      cleanup.splice(0).forEach((fn) => fn());

      /* 2) Swap views + smoothly resize the card */
      applyView(next);
      tableCard.style.height = 'auto';
      const h1 = tableCard.offsetHeight;
      tableCard.style.height = h0 + 'px';
      void tableCard.offsetHeight;
      tableCard.style.transition = 'height 0.55s cubic-bezier(0.22, 1, 0.36, 1)';
      tableCard.style.height = h1 + 'px';

      /* 3) Reassemble the new view out of dust */
      const toCards = next === 'cards';
      const inContainer = toCards ? wrap : scroller;
      const inPlan = plan(collect(next), inContainer, toCards, IN.wave, IN.jitter);
      cleanup.push(prepBackgrounds(inPlan));
      const inAnims = animateIn(inPlan);
      const inTotal = inPlan.reduce((m, p) => Math.max(m, p.delay + p.dur), 0) + 50;
      await Promise.all([wait(inTotal), runDust(inPlan, 'in')]);
      inAnims.forEach((a) => a.cancel());
      cleanup.splice(0).forEach((fn) => fn());
    } finally {
      cleanup.splice(0).forEach((fn) => fn());
      tableCard.style.transition = '';
      tableCard.style.height = '';
      tableCard.classList.remove('bl-switching', 'bl-snapping');
      document.querySelectorAll('.bl-dust-canvas').forEach((c) => c.remove());
      busy = false;
      if (dirty && view === 'cards') schedule();
      if (queuedView && queuedView !== view) {
        const nextUp = queuedView;
        queuedView = null;
        setView(nextUp);
      } else {
        queuedView = null;
      }
    }
  };

  viewBtns.forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
  switchEl.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') setView('table');
    if (e.key === 'ArrowRight') setView('cards');
  });

  /* ---------------- Init ---------------- */
  tableCard.dataset.view = 'table';
  market.dataset.view = 'table';
  let saved = 'table';
  try {
    saved = localStorage.getItem(STORE_KEY) || 'table';
  } catch (_) {
    saved = 'table';
  }
  if (saved === 'cards') {
    syncToggle('cards');
    applyView('cards');
    schedule();
  }
})();
