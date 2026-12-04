/* ==========================================================================
   Rankeminence — Buy Backlinks Marketplace Logic
   Filters, sorting, pagination, currency, columns, tooltips, cart & WhatsApp
   ========================================================================== */

(function () {
  'use strict';

  var DATA = Array.isArray(window.BACKLINKS_DATA) ? window.BACKLINKS_DATA : [];
  var CFG = Object.assign({
    whatsappNumber: '',
    pkrRate: 280,
    markupPercent: 0,
    defaultCurrency: 'USD',
    defaultTat: '24–72 hours',
    metricsVerifiedDate: 'Dec 05, 2026'
  }, window.BACKLINKS_CONFIG || {});

  var STORAGE_CART_KEY = 're_backlinks_cart_v1';
  var STORAGE_PREF_KEY = 're_backlinks_prefs_v1';
  var MAX_CART_ITEMS = 20;

  var DEFAULT_FILTERS = {
    q: '',
    priceMin: 10,
    priceMax: 50000,
    daMin: 0,
    daMax: 100,
    drMin: 0,
    drMax: 100,
    paMin: null,
    paMax: null,
    ssMax: null,
    ldMin: null,
    trafficSource: 'ahrefs',
    trafficBucket: '',
    countries: [],
    niches: [],
    types: [],
    sampleOnly: false,
    includeMissing: false,
    hidePaused: true
  };

  var state = {
    filters: JSON.parse(JSON.stringify(DEFAULT_FILTERS)),
    sort: 'dr-desc',
    currency: CFG.defaultCurrency || 'USD',
    density: 'comfortable',
    perPage: 25,
    page: 1,
    showAllCountries: false,
    showAllNiches: false,
    visibleCols: { dr: true, da: true, pa: true, ss: true, traffic: true, country: true, type: true },
    expandedRows: {},
    expandedCartFields: {},
    cart: [],
    lastRemoved: null,
    undoTimer: null
  };

  var dataById = {};
  DATA.forEach(function (item) {
    // Apply optional admin markup cleanly
    var base = item.sell_usd != null ? item.sell_usd : item.cost_usd;
    item._priceUsd = base != null ? Math.round(base * (1 + (Number(CFG.markupPercent) || 0) / 100)) : null;
    dataById[item.id] = item;
  });

  /* ------------------------------------------------------------------------
     Helpers: Formatting, escaping, log price slider, metrics
     ------------------------------------------------------------------------ */
  function escHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatCompact(n) {
    if (n == null || isNaN(n)) return '—';
    if (n >= 1e9) return (n / 1e9).toFixed(1).replace(/\.0$/, '') + 'B';
    if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
    if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
    return n.toLocaleString();
  }

  function formatFull(n) {
    if (n == null || isNaN(n)) return 'Not available';
    return n.toLocaleString();
  }

  function formatUsd(n) {
    if (n == null || isNaN(n)) return '—';
    return '$' + n.toLocaleString();
  }

  function usdToPkr(usd) {
    if (usd == null || isNaN(usd)) return null;
    return Math.round(usd * CFG.pkrRate);
  }

  function formatPkr(usd) {
    var pkr = usdToPkr(usd);
    if (pkr == null) return '—';
    return 'PKR ' + pkr.toLocaleString();
  }

  function sliderToPrice(val) {
    var v = Math.max(0, Math.min(100, Number(val)));
    if (v <= 0) return 10;
    if (v >= 100) return 50000;
    var raw = 10 * Math.pow(5000, v / 100);
    if (raw < 100) return Math.round(raw / 5) * 5;
    if (raw < 1000) return Math.round(raw / 25) * 25;
    if (raw < 10000) return Math.round(raw / 100) * 100;
    return Math.round(raw / 500) * 500;
  }

  function priceToSlider(price) {
    var p = Math.max(10, Math.min(50000, Number(price) || 10));
    return Math.round((Math.log(p / 10) / Math.log(5000)) * 100);
  }

  function getTrafficVal(item, src) {
    return (src || state.filters.trafficSource) === 'semrush' ? item.traffic_semrush : item.traffic_ahrefs;
  }

  function computeTrend(item) {
    if (item.traffic_semrush == null || !item.traffic_semrush_prev) return null;
    var pct = Math.round(((item.traffic_semrush - item.traffic_semrush_prev) / item.traffic_semrush_prev) * 100);
    if (pct === 0) return null;
    return pct;
  }

  function ssMeta(ss) {
    if (ss == null) return { text: '—', cls: '', title: 'Not available' };
    if (ss <= 3) return { text: ss + ' Low', cls: 'bl-ss-low', title: 'Low spam score (0–3%)' };
    if (ss <= 10) return { text: ss + ' Med', cls: 'bl-ss-med', title: 'Medium spam score (4–10%)' };
    return { text: ss + ' High', cls: 'bl-ss-high', title: 'High spam score (11%+)' };
  }

  function linkTypeMeta(type) {
    if (type === 'nofollow') return { label: 'Nofollow', cls: 'bl-type-nofollow', check: false };
    if (type === 'no-link') return { label: 'No link', cls: 'bl-type-nolink', check: false };
    return { label: 'Dofollow', cls: 'bl-type-dofollow', check: true };
  }

  /* ------------------------------------------------------------------------
     Storage: Preferences & Cart Revalidation
     ------------------------------------------------------------------------ */
  function loadPrefs() {
    try {
      var raw = localStorage.getItem(STORAGE_PREF_KEY);
      if (!raw) return;
      var prefs = JSON.parse(raw);
      if (prefs.currency === 'USD' || prefs.currency === 'PKR') state.currency = prefs.currency;
      if (prefs.density === 'comfortable' || prefs.density === 'compact') state.density = prefs.density;
    } catch (e) {}
  }

  function savePrefs() {
    try {
      localStorage.setItem(STORAGE_PREF_KEY, JSON.stringify({
        currency: state.currency,
        density: state.density
      }));
    } catch (e) {}
  }

  function loadCart() {
    var notes = [];
    try {
      var raw = localStorage.getItem(STORAGE_CART_KEY);
      if (!raw) return;
      var saved = JSON.parse(raw);
      if (!Array.isArray(saved)) return;
      var cleaned = [];
      saved.forEach(function (entry) {
        var site = dataById[entry.id];
        if (!site) return;
        var priceChanged = entry.priceAtAdd != null && site._priceUsd != null && entry.priceAtAdd !== site._priceUsd;
        if (priceChanged) {
          notes.push('Price updated for ' + site.domain + ' (' + formatUsd(entry.priceAtAdd) + ' -> ' + formatUsd(site._priceUsd) + ').');
        }
        if (site.status === 'paused') {
          notes.push(site.domain + ' is currently paused and marked unavailable.');
        }
        cleaned.push({
          id: site.id,
          targetUrl: entry.targetUrl || '',
          anchorText: entry.anchorText || '',
          priceAtAdd: site._priceUsd,
          priceUpdated: priceChanged
        });
      });
      state.cart = cleaned;
      if (notes.length) showDrawerNotice(notes.join(' '));
    } catch (e) {}
  }

  function saveCart() {
    try {
      localStorage.setItem(STORAGE_CART_KEY, JSON.stringify(state.cart));
    } catch (e) {}
  }

  window.addEventListener('storage', function (e) {
    if (e.key === STORAGE_CART_KEY) {
      loadCart();
      renderAll();
      renderCartDrawer();
    } else if (e.key === STORAGE_PREF_KEY) {
      loadPrefs();
      syncControlButtons();
      renderAll();
      renderCartDrawer();
    }
  });

  /* ------------------------------------------------------------------------
     URL Query Sync (?da=50-100&country=United%20States,India&type=dofollow)
     ------------------------------------------------------------------------ */
  function readUrlParams() {
    var params = new URLSearchParams(window.location.search);
    if (!params.toString()) return;
    var f = state.filters;
    if (params.has('q')) f.q = params.get('q') || '';
    if (params.has('price')) {
      var pr = params.get('price').split('-');
      f.priceMin = Number(pr[0]) || 10;
      f.priceMax = Number(pr[1]) || 50000;
    }
    if (params.has('da')) {
      var da = params.get('da').split('-');
      f.daMin = Number(da[0]) || 0;
      f.daMax = Number(da[1]) || 100;
    }
    if (params.has('dr')) {
      var dr = params.get('dr').split('-');
      f.drMin = Number(dr[0]) || 0;
      f.drMax = Number(dr[1]) || 100;
    }
    if (params.has('pa')) {
      var pa = params.get('pa').split('-');
      f.paMin = pa[0] ? Number(pa[0]) : null;
      f.paMax = pa[1] ? Number(pa[1]) : null;
    }
    if (params.has('ss')) f.ssMax = Number(params.get('ss'));
    if (params.has('ld')) f.ldMin = Number(params.get('ld'));
    if (params.get('src') === 'semrush' || params.get('src') === 'ahrefs') f.trafficSource = params.get('src');
    if (params.has('traffic')) f.trafficBucket = params.get('traffic') || '';
    if (params.has('country')) f.countries = params.get('country').split(',').filter(Boolean);
    if (params.has('niche')) f.niches = params.get('niche').split(',').filter(Boolean);
    if (params.has('type')) f.types = params.get('type').split(',').filter(Boolean);
    if (params.get('sample') === '1') f.sampleOnly = true;
    if (params.get('missing') === '1') f.includeMissing = true;
    if (params.get('paused') === '0') f.hidePaused = false;
    if (params.has('sort')) state.sort = params.get('sort') || 'dr-desc';
  }

  function writeUrlParams() {
    var f = state.filters;
    var p = new URLSearchParams();
    if (f.q) p.set('q', f.q);
    if (f.priceMin !== 10 || f.priceMax !== 50000) p.set('price', f.priceMin + '-' + f.priceMax);
    if (f.daMin !== 0 || f.daMax !== 100) p.set('da', f.daMin + '-' + f.daMax);
    if (f.drMin !== 0 || f.drMax !== 100) p.set('dr', f.drMin + '-' + f.drMax);
    if (f.paMin != null || f.paMax != null) p.set('pa', (f.paMin != null ? f.paMin : '') + '-' + (f.paMax != null ? f.paMax : ''));
    if (f.ssMax != null) p.set('ss', String(f.ssMax));
    if (f.ldMin != null) p.set('ld', String(f.ldMin));
    if (f.trafficSource !== 'ahrefs') p.set('src', f.trafficSource);
    if (f.trafficBucket) p.set('traffic', f.trafficBucket);
    if (f.countries.length) p.set('country', f.countries.join(','));
    if (f.niches.length) p.set('niche', f.niches.join(','));
    if (f.types.length) p.set('type', f.types.join(','));
    if (f.sampleOnly) p.set('sample', '1');
    if (f.includeMissing) p.set('missing', '1');
    if (!f.hidePaused) p.set('paused', '0');
    if (state.sort !== 'dr-desc') p.set('sort', state.sort);

    var qs = p.toString();
    var target = window.location.pathname + (qs ? '?' + qs : '') + window.location.hash;
    window.history.replaceState(null, '', target);
  }

  /* ------------------------------------------------------------------------
     Filtering & Sorting Logic
     ------------------------------------------------------------------------ */
  function matchesFilters(item, f) {
    if (f.hidePaused && item.status === 'paused') return false;

    if (f.q) {
      var q = f.q.toLowerCase();
      var hay = [
        item.domain,
        item.family || '',
        item.niches.join(' '),
        item.top_country || ''
      ].join(' ').toLowerCase();
      if (hay.indexOf(q) === -1) return false;
    }

    if (f.priceMin > 10 || f.priceMax < 50000) {
      if (item._priceUsd == null) {
        if (!f.includeMissing) return false;
      } else if (item._priceUsd < f.priceMin || item._priceUsd > f.priceMax) {
        return false;
      }
    }

    if (f.daMin > 0 || f.daMax < 100) {
      if (item.da == null) {
        if (!f.includeMissing) return false;
      } else if (item.da < f.daMin || item.da > f.daMax) {
        return false;
      }
    }

    if (f.drMin > 0 || f.drMax < 100) {
      if (item.dr == null) {
        if (!f.includeMissing) return false;
      } else if (item.dr < f.drMin || item.dr > f.drMax) {
        return false;
      }
    }

    if (f.paMin != null || f.paMax != null) {
      if (item.pa == null) {
        if (!f.includeMissing) return false;
      } else {
        if (f.paMin != null && item.pa < f.paMin) return false;
        if (f.paMax != null && item.pa > f.paMax) return false;
      }
    }

    if (f.ssMax != null) {
      if (item.spam_score == null) {
        if (!f.includeMissing) return false;
      } else if (item.spam_score > f.ssMax) {
        return false;
      }
    }

    if (f.ldMin != null) {
      if (item.linking_domains == null) {
        if (!f.includeMissing) return false;
      } else if (item.linking_domains < f.ldMin) {
        return false;
      }
    }

    if (f.trafficBucket) {
      var parts = f.trafficBucket.split('-').map(Number);
      var t = getTrafficVal(item, f.trafficSource);
      if (t == null) {
        if (!f.includeMissing) return false;
      } else if (t < parts[0] || t >= parts[1]) {
        return false;
      }
    }

    if (f.countries.length) {
      if (!item.top_country || f.countries.indexOf(item.top_country) === -1) return false;
    }

    if (f.niches.length) {
      var hasNiche = item.niches.some(function (n) { return f.niches.indexOf(n) !== -1; });
      if (!hasNiche) return false;
    }

    if (f.types.length && f.types.indexOf(item.link_type) === -1) return false;

    if (f.sampleOnly && !item.sample_available) return false;

    return true;
  }

  function sortItems(list) {
    var mode = state.sort;
    return list.slice().sort(function (a, b) {
      if (mode === 'dr-desc') return (b.dr || -1) - (a.dr || -1);
      if (mode === 'dr-asc') return (a.dr || 999) - (b.dr || 999);
      if (mode === 'da-desc') return (b.da || -1) - (a.da || -1);
      if (mode === 'da-asc') return (a.da || 999) - (b.da || 999);
      if (mode === 'traffic-desc') return (getTrafficVal(b) || -1) - (getTrafficVal(a) || -1);
      if (mode === 'traffic-asc') return (getTrafficVal(a) || 9e12) - (getTrafficVal(b) || 9e12);
      if (mode === 'price-asc') return (a._priceUsd || 9e12) - (b._priceUsd || 9e12);
      if (mode === 'price-desc') return (b._priceUsd || -1) - (a._priceUsd || -1);
      return 0;
    });
  }

  function getActiveChips() {
    var f = state.filters;
    var chips = [];
    if (f.q) chips.push({ key: 'q', label: 'Search: "' + f.q + '"', clear: function () { f.q = ''; } });
    if (f.priceMin > 10 || f.priceMax < 50000) {
      chips.push({
        key: 'price',
        label: 'Price: ' + formatUsd(f.priceMin) + '–' + formatUsd(f.priceMax),
        clear: function () { f.priceMin = 10; f.priceMax = 50000; }
      });
    }
    if (f.daMin > 0 || f.daMax < 100) {
      chips.push({
        key: 'da',
        label: 'DA: ' + f.daMin + '–' + f.daMax,
        clear: function () { f.daMin = 0; f.daMax = 100; }
      });
    }
    if (f.drMin > 0 || f.drMax < 100) {
      chips.push({
        key: 'dr',
        label: 'DR: ' + f.drMin + '–' + f.drMax,
        clear: function () { f.drMin = 0; f.drMax = 100; }
      });
    }
    if (f.trafficBucket) {
      var lblMap = {
        '0-1000': 'Under 1K',
        '1000-10000': '1K–10K',
        '10000-100000': '10K–100K',
        '100000-1000000': '100K–1M',
        '1000000-9999999999': '1M+'
      };
      chips.push({
        key: 'traffic',
        label: (f.trafficSource === 'semrush' ? 'Semrush' : 'Ahrefs') + ': ' + (lblMap[f.trafficBucket] || f.trafficBucket),
        clear: function () { f.trafficBucket = ''; }
      });
    }
    f.countries.forEach(function (c) {
      chips.push({
        key: 'country-' + c,
        label: 'Country: ' + c,
        clear: function () { f.countries = f.countries.filter(function (x) { return x !== c; }); }
      });
    });
    f.niches.forEach(function (n) {
      chips.push({
        key: 'niche-' + n,
        label: 'Niche: ' + n,
        clear: function () { f.niches = f.niches.filter(function (x) { return x !== n; }); }
      });
    });
    f.types.forEach(function (t) {
      chips.push({
        key: 'type-' + t,
        label: 'Type: ' + linkTypeMeta(t).label,
        clear: function () { f.types = f.types.filter(function (x) { return x !== t; }); }
      });
    });
    if (f.paMin != null || f.paMax != null) {
      chips.push({
        key: 'pa',
        label: 'PA: ' + (f.paMin != null ? f.paMin : 0) + '–' + (f.paMax != null ? f.paMax : 100),
        clear: function () { f.paMin = null; f.paMax = null; }
      });
    }
    if (f.ssMax != null) {
      chips.push({
        key: 'ss',
        label: 'SS <= ' + f.ssMax,
        clear: function () { f.ssMax = null; }
      });
    }
    if (f.ldMin != null) {
      chips.push({
        key: 'ld',
        label: 'Domains >= ' + formatCompact(f.ldMin),
        clear: function () { f.ldMin = null; }
      });
    }
    if (f.sampleOnly) chips.push({ key: 'sample', label: 'Sample available', clear: function () { f.sampleOnly = false; } });
    if (f.includeMissing) chips.push({ key: 'missing', label: 'Include missing data', clear: function () { f.includeMissing = false; } });
    if (!f.hidePaused) chips.push({ key: 'paused', label: 'Showing paused sites', clear: function () { f.hidePaused = true; } });
    return chips;
  }

  function findNarrowestFilter(chips) {
    var best = null;
    chips.forEach(function (chip) {
      var snap = JSON.stringify(state.filters);
      chip.clear();
      var countWithout = DATA.filter(function (item) { return matchesFilters(item, state.filters); }).length;
      state.filters = JSON.parse(snap);
      if (countWithout > 0 && (!best || countWithout > best.count)) {
        best = { chip: chip, count: countWithout };
      }
    });
    return best;
  }

  /* ------------------------------------------------------------------------
     Sidebar Taxonomy Facets (Countries, Niches, Link Types)
     ------------------------------------------------------------------------ */
  var countryStats = [];
  var nicheStats = [];
  var typeStats = [];

  function computeFacets() {
    var cMap = {};
    var nMap = {};
    var tMap = { dofollow: 0, nofollow: 0, 'no-link': 0 };
    DATA.forEach(function (item) {
      if (item.top_country) cMap[item.top_country] = (cMap[item.top_country] || 0) + 1;
      item.niches.forEach(function (n) { nMap[n] = (nMap[n] || 0) + 1; });
      tMap[item.link_type] = (tMap[item.link_type] || 0) + 1;
    });
    countryStats = Object.keys(cMap).sort(function (a, b) { return cMap[b] - cMap[a]; }).map(function (k) { return { name: k, count: cMap[k] }; });
    nicheStats = Object.keys(nMap).sort(function (a, b) { return nMap[b] - nMap[a]; }).map(function (k) { return { name: k, count: nMap[k] }; });
    typeStats = [
      { id: 'dofollow', name: 'Dofollow', count: tMap.dofollow || 0 },
      { id: 'nofollow', name: 'Nofollow', count: tMap.nofollow || 0 },
      { id: 'no-link', name: 'No link', count: tMap['no-link'] || 0 }
    ];
  }

  function renderHeroStats() {
    var elSites = document.getElementById('stat-sites');
    var elDr = document.getElementById('stat-dr');
    var elCountries = document.getElementById('stat-countries');
    var elNiches = document.getElementById('stat-niches');
    var liveSites = DATA.filter(function (x) { return x.status !== 'paused'; });
    var maxDr = DATA.reduce(function (m, x) { return Math.max(m, x.dr || 0); }, 0);
    if (elSites) elSites.textContent = String(liveSites.length);
    if (elDr) elDr.textContent = String(maxDr);
    if (elCountries) elCountries.textContent = String(countryStats.length);
    if (elNiches) elNiches.textContent = String(nicheStats.length);

    var dDesk = document.getElementById('bl-verified-date');
    var dMob = document.getElementById('bl-verified-mobile');
    if (dDesk) dDesk.textContent = 'Metrics last verified: ' + CFG.metricsVerifiedDate;
    if (dMob) dMob.textContent = 'Verified ' + CFG.metricsVerifiedDate;
  }

  function renderCountryChecklist() {
    var container = document.getElementById('f-country-list');
    var toggleBtn = document.getElementById('f-country-toggle');
    var q = (document.getElementById('f-country-search').value || '').trim().toLowerCase();
    var filtered = q ? countryStats.filter(function (c) { return c.name.toLowerCase().indexOf(q) !== -1; }) : countryStats;
    var limit = (q || state.showAllCountries) ? filtered.length : 5;

    container.innerHTML = filtered.slice(0, limit).map(function (c) {
      var checked = state.filters.countries.indexOf(c.name) !== -1 ? 'checked' : '';
      return '<label class="bl-check-row">' +
        '<span class="bl-check-left">' +
        '<input type="checkbox" class="bl-checkbox" data-filter-country="' + escHtml(c.name) + '" ' + checked + '>' +
        '<span>' + escHtml(c.name) + '</span>' +
        '</span>' +
        '<span class="bl-count-pill">' + c.count + '</span>' +
        '</label>';
    }).join('');

    if (toggleBtn) {
      if (q || countryStats.length <= 5) {
        toggleBtn.hidden = true;
      } else {
        toggleBtn.hidden = false;
        toggleBtn.textContent = state.showAllCountries ? 'Show top 5' : 'Show all ' + countryStats.length;
      }
    }
  }

  function renderNicheChecklist() {
    var container = document.getElementById('f-niche-list');
    var toggleBtn = document.getElementById('f-niche-toggle');
    var limit = state.showAllNiches ? nicheStats.length : 7;

    container.innerHTML = nicheStats.slice(0, limit).map(function (n) {
      var checked = state.filters.niches.indexOf(n.name) !== -1 ? 'checked' : '';
      return '<label class="bl-check-row">' +
        '<span class="bl-check-left">' +
        '<input type="checkbox" class="bl-checkbox" data-filter-niche="' + escHtml(n.name) + '" ' + checked + '>' +
        '<span>' + escHtml(n.name) + '</span>' +
        '</span>' +
        '<span class="bl-count-pill">' + n.count + '</span>' +
        '</label>';
    }).join('');

    if (toggleBtn) {
      toggleBtn.textContent = state.showAllNiches ? 'Show top 7' : 'Show all ' + nicheStats.length;
    }
  }

  function renderTypeChecklist() {
    var container = document.getElementById('f-type-list');
    container.innerHTML = typeStats.map(function (t) {
      var checked = state.filters.types.indexOf(t.id) !== -1 ? 'checked' : '';
      return '<label class="bl-check-row">' +
        '<span class="bl-check-left">' +
        '<input type="checkbox" class="bl-checkbox" data-filter-type="' + escHtml(t.id) + '" ' + checked + '>' +
        '<span>' + escHtml(t.name) + '</span>' +
        '</span>' +
        '<span class="bl-count-pill">' + t.count + '</span>' +
        '</label>';
    }).join('');
  }

  /* ------------------------------------------------------------------------
     Sync UI Controls with State
     ------------------------------------------------------------------------ */
  function updateRangeFill(fillId, minVal, maxVal, ceiling) {
    var el = document.getElementById(fillId);
    if (!el) return;
    var leftPct = Math.max(0, Math.min(100, (minVal / ceiling) * 100));
    var rightPct = Math.max(0, Math.min(100, (maxVal / ceiling) * 100));
    el.style.left = leftPct + '%';
    el.style.width = Math.max(0, rightPct - leftPct) + '%';
  }

  function syncControlButtons() {
    var f = state.filters;
    var sInput = document.getElementById('f-search');
    if (sInput && document.activeElement !== sInput) sInput.value = f.q;

    var pMinIn = document.getElementById('f-price-min');
    var pMaxIn = document.getElementById('f-price-max');
    if (pMinIn && document.activeElement !== pMinIn) pMinIn.value = f.priceMin > 10 ? f.priceMin : '';
    if (pMaxIn && document.activeElement !== pMaxIn) pMaxIn.value = f.priceMax < 50000 ? f.priceMax : '';

    var psMin = document.getElementById('f-price-slider-min');
    var psMax = document.getElementById('f-price-slider-max');
    var s1 = priceToSlider(f.priceMin);
    var s2 = priceToSlider(f.priceMax);
    if (psMin) psMin.value = s1;
    if (psMax) psMax.value = s2;
    updateRangeFill('f-price-fill', s1, s2, 100);
    document.getElementById('f-price-readout').textContent = formatUsd(f.priceMin) + ' – ' + formatUsd(f.priceMax);

    document.getElementById('f-da-min').value = f.daMin;
    document.getElementById('f-da-max').value = f.daMax;
    updateRangeFill('f-da-fill', f.daMin, f.daMax, 100);
    document.getElementById('f-da-readout').textContent = f.daMin + ' – ' + f.daMax;

    document.getElementById('f-dr-min').value = f.drMin;
    document.getElementById('f-dr-max').value = f.drMax;
    updateRangeFill('f-dr-fill', f.drMin, f.drMax, 100);
    document.getElementById('f-dr-readout').textContent = f.drMin + ' – ' + f.drMax;

    document.querySelectorAll('[data-price-bucket]').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-price-bucket') === (f.priceMin + '-' + f.priceMax));
    });
    document.querySelectorAll('[data-da-min]').forEach(function (btn) {
      btn.classList.toggle('is-active', f.daMin === Number(btn.getAttribute('data-da-min')) && f.daMax === 100);
    });
    document.querySelectorAll('[data-dr-min]').forEach(function (btn) {
      btn.classList.toggle('is-active', f.drMin === Number(btn.getAttribute('data-dr-min')) && f.drMax === 100);
    });
    document.querySelectorAll('[data-traffic-source]').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-traffic-source') === f.trafficSource);
    });
    document.querySelectorAll('[data-traffic-bucket]').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-traffic-bucket') === f.trafficBucket);
    });
    document.querySelectorAll('[data-ss-max]').forEach(function (btn) {
      var val = btn.getAttribute('data-ss-max');
      var active = val === '' ? f.ssMax == null : f.ssMax === Number(val);
      btn.classList.toggle('is-active', active);
    });

    var paMin = document.getElementById('f-pa-min');
    var paMax = document.getElementById('f-pa-max');
    if (paMin && document.activeElement !== paMin) paMin.value = f.paMin != null ? f.paMin : '';
    if (paMax && document.activeElement !== paMax) paMax.value = f.paMax != null ? f.paMax : '';
    var ldMin = document.getElementById('f-ld-min');
    if (ldMin && document.activeElement !== ldMin) ldMin.value = f.ldMin != null ? f.ldMin : '';

    document.getElementById('f-sample-only').checked = f.sampleOnly;
    document.getElementById('f-include-missing').checked = f.includeMissing;
    document.getElementById('f-hide-paused').checked = f.hidePaused;

    document.getElementById('bl-sort-select').value = state.sort;
    document.getElementById('bl-sort-mobile').value = state.sort;

    document.querySelectorAll('[data-currency]').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-currency') === state.currency);
    });
    document.querySelectorAll('[data-density]').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-density') === state.density);
    });
    document.getElementById('bl-table').classList.toggle('is-compact', state.density === 'compact');

    renderCountryChecklist();
    renderNicheChecklist();
    renderTypeChecklist();
    updateColumnVisibility();
  }

  function updateColumnVisibility() {
    var table = document.getElementById('bl-table');
    if (!table) return;
    Object.keys(state.visibleCols).forEach(function (col) {
      var show = state.visibleCols[col];
      table.querySelectorAll('[data-col="' + col + '"]').forEach(function (cell) {
        cell.hidden = !show;
      });
    });
  }

  function countVisibleColumns() {
    var n = 3; // Website, Price, Action always shown
    Object.keys(state.visibleCols).forEach(function (c) {
      if (state.visibleCols[c]) n++;
    });
    return n;
  }

  /* ------------------------------------------------------------------------
     Render Table, Mobile List, Chips, Pagination
     ------------------------------------------------------------------------ */
  function isInCart(id) {
    return state.cart.some(function (x) { return x.id === id; });
  }

  function renderExpandedDetailsHtml(item) {
    var trend = computeTrend(item);
    var trendHtml = trend == null ? '' :
      ' <span class="' + (trend >= 0 ? 'bl-trend-up' : 'bl-trend-down') + '">(' + (trend >= 0 ? '↑ ' : '↓ ') + Math.abs(trend) + '%)</span>';
    var sampleHtml = item.sample_url
      ? '<a href="' + escHtml(item.sample_url) + '" target="_blank" rel="noopener" class="link-underline">Open live sample ↗</a>'
      : (item.sample_available
        ? '<span class="t-mono-sm" style="color: var(--vermilion-dark);">Available on WhatsApp request</span>'
        : '<span class="t-mono-sm" style="color: var(--ink-muted);">Not listed</span>');

    return '<div class="bl-detail-grid">' +
      '<div class="bl-detail-item"><span class="t-label-sm" style="color: var(--ink-muted);">Linking domains</span><span class="t-mono-md tabular" title="' + formatFull(item.linking_domains) + '">' + formatCompact(item.linking_domains) + '</span></div>' +
      '<div class="bl-detail-item"><span class="t-label-sm" style="color: var(--ink-muted);">Inbound links</span><span class="t-mono-md tabular" title="' + formatFull(item.inbound_links) + '">' + formatCompact(item.inbound_links) + '</span></div>' +
      '<div class="bl-detail-item"><span class="t-label-sm" style="color: var(--ink-muted);">Ahrefs traffic</span><span class="t-mono-md tabular" title="' + formatFull(item.traffic_ahrefs) + '">' + formatCompact(item.traffic_ahrefs) + (item.traffic_ahrefs_estimate ? ' (est.)' : '') + '</span></div>' +
      '<div class="bl-detail-item"><span class="t-label-sm" style="color: var(--ink-muted);">Semrush (curr / prev)</span><span class="t-mono-md tabular">' + formatCompact(item.traffic_semrush) + ' / ' + formatCompact(item.traffic_semrush_prev) + trendHtml + '</span></div>' +
      '<div class="bl-detail-item"><span class="t-label-sm" style="color: var(--ink-muted);">Top country traffic</span><span class="t-mono-md tabular" title="' + formatFull(item.top_country_traffic) + '">' + escHtml(item.top_country || '—') + ': ' + formatCompact(item.top_country_traffic) + '</span></div>' +
      '<div class="bl-detail-item"><span class="t-label-sm" style="color: var(--ink-muted);">Turnaround (TAT)</span><span class="t-mono-md">' + escHtml(CFG.defaultTat) + '</span></div>' +
      '<div class="bl-detail-item"><span class="t-label-sm" style="color: var(--ink-muted);">Article terms</span><span class="t-body-sm">Your draft or writing quote</span></div>' +
      '<div class="bl-detail-item"><span class="t-label-sm" style="color: var(--ink-muted);">Sample post</span>' + sampleHtml + '</div>' +
      '</div>' +
      (item.note ? '<div class="bl-detail-note">Note: ' + escHtml(item.note) + '</div>' : '');
  }

  function renderRowTraffic(item) {
    var primarySrc = state.filters.trafficSource;
    var secSrc = primarySrc === 'ahrefs' ? 'semrush' : 'ahrefs';
    var priVal = getTrafficVal(item, primarySrc);
    var secVal = getTrafficVal(item, secSrc);
    var priEst = primarySrc === 'ahrefs' && item.traffic_ahrefs_estimate;
    var trend = computeTrend(item);
    var trendSpan = (primarySrc === 'semrush' || secSrc === 'semrush') && trend != null
      ? ' <span class="' + (trend >= 0 ? 'bl-trend-up' : 'bl-trend-down') + '">' + (trend >= 0 ? '↑' : '↓') + Math.abs(trend) + '%</span>'
      : '';

    return '<div title="' + (primarySrc === 'ahrefs' ? 'Ahrefs: ' + formatFull(item.traffic_ahrefs) + ' | Semrush: ' + formatFull(item.traffic_semrush) : 'Semrush: ' + formatFull(item.traffic_semrush) + ' | Ahrefs: ' + formatFull(item.traffic_ahrefs)) + '">' +
      '<span class="t-mono-md" style="display: block; font-weight: 600; color: var(--ink);">' + formatCompact(priVal) +
      (priEst ? '<abbr class="bl-est-tag" title="Round figure — verify before ordering">est.</abbr>' : '') +
      '</span>' +
      '<span class="t-mono-sm" style="display: block; color: var(--ink-muted);">' +
      (secSrc === 'semrush' ? 'Sem ' : 'Ahr ') + formatCompact(secVal) + trendSpan +
      '</span>' +
      '</div>';
  }

  function renderAll() {
    writeUrlParams();

    var chips = getActiveChips();
    var filtered = sortItems(DATA.filter(function (item) { return matchesFilters(item, state.filters); }));
    var totalPages = Math.max(1, Math.ceil(filtered.length / state.perPage));
    if (state.page > totalPages) state.page = totalPages;

    var start = (state.page - 1) * state.perPage;
    var pageItems = filtered.slice(start, start + state.perPage);

    // Update counts
    var totalPool = state.filters.hidePaused
      ? DATA.filter(function (x) { return x.status !== 'paused'; }).length
      : DATA.length;
    var countText = filtered.length === 0
      ? 'Showing 0 of ' + totalPool + ' sites'
      : 'Showing ' + (start + 1) + '–' + (start + pageItems.length) + ' of ' + filtered.length + ' sites';
    document.getElementById('bl-result-count').textContent = countText;
    document.getElementById('bl-result-count-mobile').textContent = countText;
    document.getElementById('bl-mobile-apply').textContent = 'Show ' + filtered.length + ' site' + (filtered.length === 1 ? '' : 's');
    var mobFilterCount = document.getElementById('bl-mobile-filter-count');
    mobFilterCount.textContent = chips.length ? '(' + chips.length + ')' : '';

    // Active chips bars
    var chipsHtml = chips.map(function (ch) {
      return '<button type="button" class="bl-active-chip" data-remove-chip="' + escHtml(ch.key) + '">' +
        '<span>' + escHtml(ch.label) + '</span>' +
        '<span aria-hidden="true">✕</span>' +
        '</button>';
    }).join('') + (chips.length ? '<button type="button" class="bl-link-btn" data-clear-chips="1">Clear all</button>' : '');
    document.getElementById('bl-active-chips').innerHTML = chipsHtml;
    document.getElementById('bl-chips-mobile').innerHTML = chipsHtml;

    // Empty state vs rows
    var emptyEl = document.getElementById('bl-empty-state');
    var tableWrap = document.querySelector('.bl-table-wrap');
    var mobList = document.getElementById('bl-mobile-list');
    var pagEl = document.getElementById('bl-pagination');

    if (filtered.length === 0) {
      emptyEl.hidden = false;
      tableWrap.style.display = 'none';
      mobList.style.display = 'none';
      pagEl.style.display = 'none';

      var narrowest = findNarrowestFilter(chips);
      var hintEl = document.getElementById('bl-empty-hint');
      var relaxBtn = document.getElementById('bl-empty-relax');
      if (narrowest) {
        hintEl.textContent = 'Removing "' + narrowest.chip.label + '" reveals ' + narrowest.count + ' matching site' + (narrowest.count === 1 ? '' : 's') + '.';
        relaxBtn.textContent = 'Remove "' + narrowest.chip.label + '"';
        relaxBtn.hidden = false;
        relaxBtn.onclick = function () {
          narrowest.chip.clear();
          state.page = 1;
          syncControlButtons();
          renderAll();
        };
      } else {
        hintEl.textContent = 'Try loosening one or more filters, or request a specific domain below.';
        relaxBtn.hidden = true;
      }
      return;
    }

    emptyEl.hidden = true;
    tableWrap.style.display = '';
    mobList.style.display = '';
    pagEl.style.display = '';

    // Desktop Table Rows
    var tbody = document.getElementById('bl-table-body');
    var colspan = countVisibleColumns();
    var deskHtml = '';

    pageItems.forEach(function (item) {
      var inCart = isInCart(item.id);
      var paused = item.status === 'paused';
      var ss = ssMeta(item.spam_score);
      var lt = linkTypeMeta(item.link_type);
      var expanded = !!state.expandedRows[item.id];
      var mainPrice = state.currency === 'PKR' ? formatPkr(item._priceUsd) : formatUsd(item._priceUsd);
      var altPrice = state.currency === 'PKR' ? formatUsd(item._priceUsd) : formatPkr(item._priceUsd);
      var sampleBtn = item.sample_url
        ? '<a href="' + escHtml(item.sample_url) + '" target="_blank" rel="noopener" class="bl-sample-btn">Sample</a>'
        : (item.sample_available ? '<button type="button" class="bl-sample-btn" data-sample-domain="' + escHtml(item.domain) + '">Sample</button>' : '');

      var rowClasses = ['bl-row'];
      if (inCart) rowClasses.push('is-in-cart');
      if (paused) rowClasses.push('is-paused');

      deskHtml += '<tr class="' + rowClasses.join(' ') + '" data-id="' + escHtml(item.id) + '">' +
        '<td>' +
        '<div class="bl-domain-line">' +
        '<span class="bl-domain-name" title="' + escHtml(item.domain) + '">' + escHtml(item.domain) + '</span>' +
        '<a href="https://' + escHtml(item.domain) + '" target="_blank" rel="noopener nofollow" class="bl-visit-link" title="Visit ' + escHtml(item.domain) + ' in a new tab" aria-label="Visit ' + escHtml(item.domain) + '">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>' +
        '</a>' +
        '</div>' +
        '<span class="bl-niche-line">' + escHtml(item.niches.join(', ')) + '</span>' +
        '<div class="bl-row-sublinks">' + sampleBtn + (paused ? '<span class="bl-paused-tag">Paused</span>' : '') + '</div>' +
        '</td>' +
        '<td class="bl-num" data-col="dr">' + (item.dr != null ? item.dr : '<span title="Not available">—</span>') + '</td>' +
        '<td class="bl-num" data-col="da">' + (item.da != null ? item.da : '<span title="Not available">—</span>') + '</td>' +
        '<td class="bl-num" data-col="pa">' + (item.pa != null ? item.pa : '<span title="Not available">—</span>') + '</td>' +
        '<td data-col="ss"><span class="t-mono-sm tabular ' + ss.cls + '" title="' + escHtml(ss.title) + '">' + escHtml(ss.text) + '</span></td>' +
        '<td data-col="traffic">' + renderRowTraffic(item) + '</td>' +
        '<td data-col="country">' +
        '<span class="t-body-sm" style="display: block;">' + escHtml(item.top_country || '—') + '</span>' +
        '<span class="t-mono-sm tabular" style="display: block; color: var(--ink-muted);" title="' + formatFull(item.top_country_traffic) + '">' + formatCompact(item.top_country_traffic) + '</span>' +
        '</td>' +
        '<td data-col="type"><span class="bl-type-badge ' + lt.cls + '">' +
        (lt.check ? '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>' : '') +
        escHtml(lt.label) + '</span></td>' +
        '<td class="bl-price-cell"><span class="bl-price-main">' + escHtml(mainPrice) + '</span><span class="bl-price-alt">' + escHtml(altPrice) + '</span></td>' +
        '<td>' +
        '<div class="bl-action-cell">' +
        '<button type="button" class="bl-cart-btn' + (inCart ? ' is-added' : '') + '" data-toggle-cart="' + escHtml(item.id) + '" ' + (paused ? 'disabled' : '') + '>' +
        (paused ? 'Paused' : (inCart ? '✓ In cart' : 'Add to cart')) +
        '</button>' +
        '<button type="button" class="bl-expand-btn" data-toggle-expand="' + escHtml(item.id) + '" aria-expanded="' + String(expanded) + '" aria-label="Details for ' + escHtml(item.domain) + '">' +
        '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" aria-hidden="true">' +
        (expanded ? '<polyline points="18 15 12 9 6 15"></polyline>' : '<polyline points="6 9 12 15 18 9"></polyline>') +
        '</svg></button></div></td></tr>';

      if (expanded) {
        deskHtml += '<tr class="bl-expand-row"><td colspan="' + colspan + '">' + renderExpandedDetailsHtml(item) + '</td></tr>';
      }
    });

    tbody.innerHTML = deskHtml;
    updateColumnVisibility();

    // Mobile Stacked Cards
    var mobHtml = '';
    pageItems.forEach(function (item) {
      var inCart = isInCart(item.id);
      var paused = item.status === 'paused';
      var ss = ssMeta(item.spam_score);
      var lt = linkTypeMeta(item.link_type);
      var expanded = !!state.expandedRows[item.id];
      var mainPrice = state.currency === 'PKR' ? formatPkr(item._priceUsd) : formatUsd(item._priceUsd);
      var altPrice = state.currency === 'PKR' ? formatUsd(item._priceUsd) : formatPkr(item._priceUsd);
      var priTraffic = getTrafficVal(item);

      var cls = ['bl-mobile-item'];
      if (inCart) cls.push('is-in-cart');
      if (paused) cls.push('is-paused');

      mobHtml += '<article class="' + cls.join(' ') + '" data-id="' + escHtml(item.id) + '">' +
        '<div class="bl-mobile-top">' +
        '<div style="min-width: 0;">' +
        '<div class="bl-domain-line">' +
        '<span class="bl-domain-name" title="' + escHtml(item.domain) + '">' + escHtml(item.domain) + '</span>' +
        '<a href="https://' + escHtml(item.domain) + '" target="_blank" rel="noopener nofollow" class="bl-visit-link" aria-label="Visit ' + escHtml(item.domain) + '">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>' +
        '</a></div>' +
        '<span class="bl-niche-line">' + escHtml(item.niches.join(', ')) + (paused ? ' · Paused' : '') + '</span>' +
        '</div>' +
        '<div class="bl-price-cell" style="flex-shrink: 0;">' +
        '<span class="bl-price-main">' + escHtml(mainPrice) + '</span>' +
        '<span class="bl-price-alt">' + escHtml(altPrice) + '</span>' +
        '</div></div>' +

        '<div class="bl-mobile-metrics">' +
        '<div class="bl-mobile-metric"><span class="t-label-sm" style="color: var(--ink-muted);">DR</span><span class="t-mono-md tabular">' + (item.dr != null ? item.dr : '—') + '</span></div>' +
        '<div class="bl-mobile-metric"><span class="t-label-sm" style="color: var(--ink-muted);">DA</span><span class="t-mono-md tabular">' + (item.da != null ? item.da : '—') + '</span></div>' +
        '<div class="bl-mobile-metric"><span class="t-label-sm" style="color: var(--ink-muted);">PA</span><span class="t-mono-md tabular">' + (item.pa != null ? item.pa : '—') + '</span></div>' +
        '<div class="bl-mobile-metric"><span class="t-label-sm" style="color: var(--ink-muted);">SS</span><span class="t-mono-sm tabular ' + ss.cls + '">' + escHtml(ss.text) + '</span></div>' +
        '<div class="bl-mobile-metric"><span class="t-label-sm" style="color: var(--ink-muted);">' + (state.filters.trafficSource === 'semrush' ? 'Semrush' : 'Ahrefs') + '</span><span class="t-mono-md tabular">' + formatCompact(priTraffic) + '</span></div>' +
        '<div class="bl-mobile-metric"><span class="t-label-sm" style="color: var(--ink-muted);">Country</span><span class="t-body-sm" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">' + escHtml(item.top_country || '—') + '</span></div>' +
        '<div class="bl-mobile-metric"><span class="t-label-sm" style="color: var(--ink-muted);">Type</span><span class="t-mono-sm">' + escHtml(lt.label) + '</span></div>' +
        '<div class="bl-mobile-metric"><span class="t-label-sm" style="color: var(--ink-muted);">Links</span><span class="t-mono-sm tabular">' + formatCompact(item.linking_domains) + '</span></div>' +
        '</div>' +

        (expanded ? '<div style="padding: 12px; background-color: var(--paper-slip); border: 1px solid var(--rule);">' + renderExpandedDetailsHtml(item) + '</div>' : '') +

        '<div class="bl-mobile-actions">' +
        '<button type="button" class="bl-cart-btn' + (inCart ? ' is-added' : '') + '" data-toggle-cart="' + escHtml(item.id) + '" ' + (paused ? 'disabled' : '') + '>' +
        (paused ? 'Paused' : (inCart ? '✓ In cart' : 'Add to cart')) +
        '</button>' +
        '<button type="button" class="bl-expand-btn" data-toggle-expand="' + escHtml(item.id) + '" aria-expanded="' + String(expanded) + '" aria-label="Details for ' + escHtml(item.domain) + '">' +
        '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" aria-hidden="true">' +
        (expanded ? '<polyline points="18 15 12 9 6 15"></polyline>' : '<polyline points="6 9 12 15 18 9"></polyline>') +
        '</svg></button></div></article>';
    });
    mobList.innerHTML = mobHtml;

    // Pagination buttons
    renderPagination(totalPages);

    // Sort header visual indicators
    document.querySelectorAll('#bl-table thead th').forEach(function (th) {
      var btn = th.querySelector('[data-sort-col]');
      if (!btn) return;
      var col = btn.getAttribute('data-sort-col');
      var parts = state.sort.split('-');
      var activeCol = parts[0];
      var dir = parts[1];
      var isThis = activeCol === col;
      btn.classList.toggle('is-sorted', isThis);
      btn.querySelector('.bl-sort-arrow').textContent = isThis ? (dir === 'asc' ? '↑' : '↓') : '';
      if (th.hasAttribute('aria-sort')) {
        th.setAttribute('aria-sort', isThis ? (dir === 'asc' ? 'ascending' : 'descending') : 'none');
      }
    });
  }

  function renderPagination(totalPages) {
    var box = document.getElementById('bl-page-buttons');
    var cur = state.page;
    var pages = [];
    for (var p = 1; p <= totalPages; p++) {
      if (p === 1 || p === totalPages || Math.abs(p - cur) <= 1) {
        pages.push(p);
      } else if (pages[pages.length - 1] !== '...') {
        pages.push('...');
      }
    }
    var html = '<button type="button" class="bl-page-btn" data-page="' + (cur - 1) + '" ' + (cur <= 1 ? 'disabled' : '') + '>Prev</button>';
    pages.forEach(function (item) {
      if (item === '...') {
        html += '<span class="t-mono-sm" style="color: var(--ink-muted); padding-inline: 4px;">...</span>';
      } else {
        html += '<button type="button" class="bl-page-btn' + (item === cur ? ' is-current' : '') + '" data-page="' + item + '">' + item + '</button>';
      }
    });
    html += '<button type="button" class="bl-page-btn" data-page="' + (cur + 1) + '" ' + (cur >= totalPages ? 'disabled' : '') + '>Next</button>';
    box.innerHTML = html;
  }

  /* ------------------------------------------------------------------------
     Cart State, Undo, Drawer Focus Trap, WhatsApp Checkout
     ------------------------------------------------------------------------ */
  function getCartTotalUsd() {
    return state.cart.reduce(function (sum, entry) {
      var site = dataById[entry.id];
      if (!site || site.status === 'paused' || site._priceUsd == null) return sum;
      return sum + site._priceUsd;
    }, 0);
  }

  function getActiveCartCount() {
    return state.cart.filter(function (entry) {
      var site = dataById[entry.id];
      return site && site.status !== 'paused';
    }).length;
  }

  function updateCartBadges(bump) {
    var count = getActiveCartCount();
    var totalUsd = getCartTotalUsd();
    var sumStr = state.currency === 'PKR' ? formatPkr(totalUsd) : formatUsd(totalUsd);

    var badge = document.getElementById('bl-cart-count');
    badge.textContent = String(count);
    document.getElementById('bl-cart-total').textContent = sumStr;
    document.getElementById('bl-mobile-cart-summary').textContent = count + ' site' + (count === 1 ? '' : 's') + ', ' + sumStr;
    document.getElementById('bl-floating-cart').setAttribute('aria-label', 'Open order cart with ' + count + ' items totaling ' + sumStr);

    if (bump) {
      badge.classList.remove('is-bump');
      void badge.offsetWidth;
      badge.classList.add('is-bump');
    }
  }

  function showDrawerNotice(msg) {
    var el = document.getElementById('bl-drawer-notice');
    if (!el) return;
    if (!msg) {
      el.hidden = true;
      el.textContent = '';
    } else {
      el.textContent = msg;
      el.hidden = false;
    }
  }

  function toggleCartItem(id) {
    var site = dataById[id];
    if (!site || site.status === 'paused') return;

    var idx = state.cart.findIndex(function (x) { return x.id === id; });
    if (idx !== -1) {
      var removed = state.cart.splice(idx, 1)[0];
      triggerUndo(removed, idx);
      saveCart();
      renderAll();
      renderCartDrawer();
      updateCartBadges(false);
    } else {
      if (state.cart.length >= MAX_CART_ITEMS) {
        showDrawerNotice('Maximum ' + MAX_CART_ITEMS + ' sites per WhatsApp order so your message link is not cut off. Send this batch first or remove one item.');
        openCartDrawer();
        return;
      }
      state.cart.push({
        id: site.id,
        targetUrl: '',
        anchorText: '',
        priceAtAdd: site._priceUsd,
        priceUpdated: false
      });
      showDrawerNotice('');
      saveCart();
      renderAll();
      renderCartDrawer();
      updateCartBadges(true);
    }
  }

  function triggerUndo(removedEntry, originalIndex) {
    var site = dataById[removedEntry.id];
    if (!site) return;
    state.lastRemoved = { entry: removedEntry, index: originalIndex };
    var undoBar = document.getElementById('bl-undo-bar');
    document.getElementById('bl-undo-label').textContent = 'Removed ' + site.domain;
    undoBar.hidden = false;
    clearTimeout(state.undoTimer);
    state.undoTimer = setTimeout(function () {
      undoBar.hidden = true;
      state.lastRemoved = null;
    }, 5000);
  }

  function renderCartDrawer() {
    var count = getActiveCartCount();
    var totalUsd = getCartTotalUsd();
    document.getElementById('bl-drawer-count').textContent = '(' + count + ' site' + (count === 1 ? '' : 's') + ')';

    var itemsBox = document.getElementById('bl-drawer-items');
    var emptyBox = document.getElementById('bl-drawer-empty');
    var checkoutBox = document.getElementById('bl-drawer-checkout');

    if (state.cart.length === 0) {
      itemsBox.innerHTML = '';
      emptyBox.hidden = false;
      checkoutBox.hidden = true;
      updateCartBadges(false);
      return;
    }

    emptyBox.hidden = true;
    checkoutBox.hidden = false;

    itemsBox.innerHTML = state.cart.map(function (entry) {
      var site = dataById[entry.id];
      if (!site) return '';
      var paused = site.status === 'paused';
      var openFields = !!state.expandedCartFields[site.id];
      var mainP = state.currency === 'PKR' ? formatPkr(site._priceUsd) : formatUsd(site._priceUsd);
      var altP = state.currency === 'PKR' ? formatUsd(site._priceUsd) : formatPkr(site._priceUsd);
      var lt = linkTypeMeta(site.link_type).label;

      return '<div class="bl-drawer-item' + (paused ? ' is-unavailable' : '') + '">' +
        '<div class="bl-drawer-item-top">' +
        '<div style="min-width: 0;">' +
        '<span class="t-mono-md" style="display: block; font-weight: 600;' + (paused ? 'text-decoration: line-through;' : '') + '">' + escHtml(site.domain) + '</span>' +
        '<span class="t-mono-sm" style="color: var(--ink-muted);">DR ' + (site.dr != null ? site.dr : '—') + ' / DA ' + (site.da != null ? site.da : '—') + ' / ' + escHtml(lt) + '</span>' +
        (paused ? '<span class="t-mono-sm" style="display: block; color: var(--vermilion-dark);">No longer available (paused)</span>' : '') +
        (entry.priceUpdated ? '<span class="t-mono-sm" style="display: block; color: var(--vermilion-dark);">Price updated</span>' : '') +
        '</div>' +
        '<div class="bl-price-cell" style="flex-shrink: 0;">' +
        '<span class="bl-price-main">' + escHtml(mainP) + '</span>' +
        '<span class="bl-price-alt">' + escHtml(altP) + '</span>' +
        '</div></div>' +
        '<div class="bl-drawer-item-actions">' +
        '<button type="button" class="bl-link-btn" style="color: var(--ink-muted);" data-toggle-cart-fields="' + escHtml(site.id) + '">' + (openFields ? 'Hide link details' : 'Add link details (target URL, anchor)') + '</button>' +
        '<button type="button" class="bl-link-btn" data-remove-cart="' + escHtml(site.id) + '">Remove</button>' +
        '</div>' +
        (openFields ? '<div class="bl-drawer-item-fields">' +
          '<div><label class="t-mono-sm" style="display: block; color: var(--ink-muted); margin-bottom: 3px;">Target URL</label>' +
          '<input type="url" class="bl-filter-input" placeholder="https://yoursite.com/page" value="' + escHtml(entry.targetUrl) + '" data-cart-url="' + escHtml(site.id) + '"></div>' +
          '<div><label class="t-mono-sm" style="display: block; color: var(--ink-muted); margin-bottom: 3px;">Anchor text</label>' +
          '<input type="text" class="bl-filter-input" placeholder="e.g. SEO services" value="' + escHtml(entry.anchorText) + '" data-cart-anchor="' + escHtml(site.id) + '"></div>' +
          '</div>' : '') +
        '</div>';
    }).join('');

    document.getElementById('bl-sum-sites').textContent = String(count);
    document.getElementById('bl-sum-primary').textContent = state.currency === 'PKR' ? formatPkr(totalUsd) : formatUsd(totalUsd);
    document.getElementById('bl-sum-alt').textContent = 'About ' + (state.currency === 'PKR' ? formatUsd(totalUsd) : formatPkr(totalUsd));

    var warnEl = document.getElementById('bl-wa-length-warn');
    if (warnEl) warnEl.hidden = state.cart.length < 12;

    updateCartBadges(false);
  }

  /* Order Message & WhatsApp Checkout */
  function generateOrderId() {
    var now = new Date();
    var y = now.getFullYear();
    var m = String(now.getMonth() + 1).padStart(2, '0');
    var d = String(now.getDate()).padStart(2, '0');
    var rand = String(Math.floor(1000 + Math.random() * 9000));
    return 'RE-' + y + m + d + '-' + rand;
  }

  function buildOrderMessage(orderId) {
    var name = (document.getElementById('order-name').value || '').trim() || 'Not provided';
    var wa = (document.getElementById('order-wa').value || '').trim() || 'Not provided';
    var email = (document.getElementById('order-email').value || '').trim();
    var siteToPromote = (document.getElementById('order-site').value || '').trim() || 'Not provided';
    var notes = (document.getElementById('order-notes').value || '').trim();
    var articleRadio = document.querySelector('input[name="article-opt"]:checked');
    var contentText = (articleRadio && articleRadio.value === 'write') ? 'Please write article (quote needed)' : 'I will send my own article';

    var activeItems = state.cart.filter(function (entry) {
      var s = dataById[entry.id];
      return s && s.status !== 'paused';
    });

    var lines = [
      'New order ' + orderId,
      'Name: ' + name,
      'WhatsApp: ' + wa
    ];
    if (email) lines.push('Email: ' + email);
    lines.push('Website to promote: ' + siteToPromote);
    lines.push('Content: ' + contentText);
    lines.push('');

    if (activeItems.length) {
      lines.push('Sites (' + activeItems.length + '):');
      activeItems.forEach(function (entry, i) {
        var s = dataById[entry.id];
        var line = (i + 1) + '. ' + s.domain + ' | DR ' + (s.dr != null ? s.dr : '-') + ' | DA ' + (s.da != null ? s.da : '-') + ' | ' + s.link_type + ' | ' + formatUsd(s._priceUsd);
        if (entry.targetUrl) line += ' | Target: ' + entry.targetUrl;
        if (entry.anchorText) line += ' | Anchor: ' + entry.anchorText;
        lines.push(line);
      });
      var totalUsd = getCartTotalUsd();
      lines.push('');
      lines.push('Total: ' + formatUsd(totalUsd) + ' (about ' + formatPkr(totalUsd) + ')');
    } else {
      lines.push('Inquiry: Requesting custom site or shortlist');
    }

    if (notes) lines.push('Notes: ' + notes);
    return lines.join('\n');
  }

  /* Drawer Focus Management & Open/Close */
  var lastTriggerEl = null;
  var drawerEl = document.getElementById('bl-cart-drawer');
  var backdropEl = document.getElementById('bl-drawer-backdrop');

  function openCartDrawer(trigger) {
    lastTriggerEl = trigger || document.activeElement;
    renderCartDrawer();
    backdropEl.hidden = false;
    drawerEl.hidden = false;
    void drawerEl.offsetWidth;
    backdropEl.classList.add('is-open');
    drawerEl.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    document.getElementById('bl-drawer-close').focus();
  }

  function closeCartDrawer() {
    backdropEl.classList.remove('is-open');
    drawerEl.classList.remove('is-open');
    document.body.style.overflow = '';
    setTimeout(function () {
      if (!drawerEl.classList.contains('is-open')) {
        drawerEl.hidden = true;
        backdropEl.hidden = true;
      }
    }, 220);
    if (lastTriggerEl && typeof lastTriggerEl.focus === 'function') {
      lastTriggerEl.focus();
    }
  }

  /* ------------------------------------------------------------------------
     Metric Tooltips (? Help Buttons & Sample Notice)
     ------------------------------------------------------------------------ */
  var METRIC_DOCS = {
    dr: {
      title: 'Domain Rating (DR — Ahrefs)',
      body: 'Measures the relative strength of a domain\'s backlink profile in Ahrefs on a 0–100 logarithmic scale. It evaluates links, not search traffic or relevance.',
      links: '<a href="blog-detail.html" class="link-underline" style="font-size:13px;">Domain Authority explained</a><a href="tools.html#cat-links" class="link-underline" style="font-size:13px;">Backlink Quality Checker</a>'
    },
    da: {
      title: 'Domain Authority (DA — Moz)',
      body: 'Moz\'s 0–100 score estimating how well a root domain tends to rank. Google does not use DA as a ranking signal—use it alongside real organic traffic.',
      links: '<a href="blog-detail.html" class="link-underline" style="font-size:13px;">Domain Authority explained</a><a href="tools.html#cat-links" class="link-underline" style="font-size:13px;">DA, PA &amp; SS Checker</a>'
    },
    pa: {
      title: 'Page Authority (PA — Moz)',
      body: 'Moz\'s 0–100 prediction for an individual page\'s ranking strength. Useful alongside DA to compare homepage vs. section authority.',
      links: '<a href="tools.html#cat-links" class="link-underline" style="font-size:13px;">Check DA, PA &amp; SS</a>'
    },
    ss: {
      title: 'Moz Spam Score (SS)',
      body: 'Percentage of sites with similar link/structural features that Moz found penalized or banned. Lower is safer: 0–3% Low, 4–10% Medium, 11%+ High risk.',
      links: '<a href="tools.html#cat-links" class="link-underline" style="font-size:13px;">DA, PA &amp; SS Checker</a>'
    },
    traffic: {
      title: 'Monthly Organic Traffic',
      body: 'Estimated monthly search visits tracked separately in Ahrefs and Semrush. Toggle the source switch in the left sidebar to filter by either tool.',
      links: '<a href="blog-detail.html" class="link-underline" style="font-size:13px;">Why traffic matters more than DA</a>'
    },
    type: {
      title: 'Link Attributes',
      body: 'Dofollow passes standard editorial link equity; Nofollow marks links with rel="nofollow"; No link indicates a publication mention without a clickable outbound hyperlink.',
      links: '<a href="tools.html#cat-links" class="link-underline" style="font-size:13px;">Dofollow &amp; Nofollow Checker</a>'
    }
  };

  var tooltipEl = document.getElementById('bl-tooltip');
  function showTooltip(anchorEl, title, bodyHtml, linksHtml) {
    document.getElementById('bl-tooltip-title').textContent = title;
    document.getElementById('bl-tooltip-body').textContent = bodyHtml;
    document.getElementById('bl-tooltip-links').innerHTML = linksHtml || '';
    tooltipEl.hidden = false;

    var rect = anchorEl.getBoundingClientRect();
    var top = Math.min(window.innerHeight - tooltipEl.offsetHeight - 12, rect.bottom + 8);
    var left = Math.max(12, Math.min(window.innerWidth - tooltipEl.offsetWidth - 12, rect.left - 40));
    tooltipEl.style.top = Math.max(12, top) + 'px';
    tooltipEl.style.left = left + 'px';
  }

  function hideTooltip() {
    tooltipEl.hidden = true;
  }

  /* ------------------------------------------------------------------------
     Event Wiring
     ------------------------------------------------------------------------ */
  var searchTimer = null;
  document.getElementById('f-search').addEventListener('input', function (e) {
    var val = e.target.value.trim();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      state.filters.q = val;
      state.page = 1;
      renderAll();
    }, 150);
  });

  // "/" keyboard shortcut focuses search
  document.addEventListener('keydown', function (e) {
    if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
      e.preventDefault();
      var s = document.getElementById('f-search');
      s.focus();
      s.select();
    } else if (e.key === 'Escape') {
      if (!drawerEl.hidden) closeCartDrawer();
      if (!tooltipEl.hidden) hideTooltip();
      document.getElementById('bl-cols-menu').hidden = true;
      document.getElementById('bl-cols-btn').setAttribute('aria-expanded', 'false');
      var side = document.getElementById('bl-filters-aside');
      if (side.classList.contains('is-open')) side.classList.remove('is-open');
    }
  });

  // Price inputs & dual sliders
  function onPriceInputChange() {
    var minV = Number(document.getElementById('f-price-min').value);
    var maxV = Number(document.getElementById('f-price-max').value);
    state.filters.priceMin = minV > 0 ? Math.min(minV, 50000) : 10;
    state.filters.priceMax = maxV > 0 ? Math.max(maxV, state.filters.priceMin) : 50000;
    state.page = 1;
    syncControlButtons();
    renderAll();
  }
  document.getElementById('f-price-min').addEventListener('input', onPriceInputChange);
  document.getElementById('f-price-max').addEventListener('input', onPriceInputChange);

  document.getElementById('f-price-slider-min').addEventListener('input', function (e) {
    var s1 = Number(e.target.value);
    var s2 = Number(document.getElementById('f-price-slider-max').value);
    if (s1 > s2) s1 = s2;
    state.filters.priceMin = sliderToPrice(s1);
    state.page = 1;
    syncControlButtons();
    renderAll();
  });

  document.getElementById('f-price-slider-max').addEventListener('input', function (e) {
    var s2 = Number(e.target.value);
    var s1 = Number(document.getElementById('f-price-slider-min').value);
    if (s2 < s1) s2 = s1;
    state.filters.priceMax = sliderToPrice(s2);
    state.page = 1;
    syncControlButtons();
    renderAll();
  });

  // DA / DR dual sliders
  document.getElementById('f-da-min').addEventListener('input', function (e) {
    var v = Math.min(Number(e.target.value), state.filters.daMax);
    state.filters.daMin = v;
    state.page = 1;
    syncControlButtons();
    renderAll();
  });
  document.getElementById('f-da-max').addEventListener('input', function (e) {
    var v = Math.max(Number(e.target.value), state.filters.daMin);
    state.filters.daMax = v;
    state.page = 1;
    syncControlButtons();
    renderAll();
  });
  document.getElementById('f-dr-min').addEventListener('input', function (e) {
    var v = Math.min(Number(e.target.value), state.filters.drMax);
    state.filters.drMin = v;
    state.page = 1;
    syncControlButtons();
    renderAll();
  });
  document.getElementById('f-dr-max').addEventListener('input', function (e) {
    var v = Math.max(Number(e.target.value), state.filters.drMin);
    state.filters.drMax = v;
    state.page = 1;
    syncControlButtons();
    renderAll();
  });

  // PA / LD / Checkboxes in More Filters
  function syncNumericOptional(id, key) {
    document.getElementById(id).addEventListener('input', function (e) {
      var raw = e.target.value.trim();
      state.filters[key] = raw === '' ? null : Number(raw);
      state.page = 1;
      renderAll();
    });
  }
  syncNumericOptional('f-pa-min', 'paMin');
  syncNumericOptional('f-pa-max', 'paMax');
  syncNumericOptional('f-ld-min', 'ldMin');

  document.getElementById('f-sample-only').addEventListener('change', function (e) {
    state.filters.sampleOnly = e.target.checked;
    state.page = 1;
    renderAll();
  });
  document.getElementById('f-include-missing').addEventListener('change', function (e) {
    state.filters.includeMissing = e.target.checked;
    state.page = 1;
    renderAll();
  });
  document.getElementById('f-hide-paused').addEventListener('change', function (e) {
    state.filters.hidePaused = e.target.checked;
    state.page = 1;
    renderAll();
  });

  // Country search & toggles
  document.getElementById('f-country-search').addEventListener('input', renderCountryChecklist);
  document.getElementById('f-country-toggle').addEventListener('click', function () {
    state.showAllCountries = !state.showAllCountries;
    renderCountryChecklist();
  });
  document.getElementById('f-niche-toggle').addEventListener('click', function () {
    state.showAllNiches = !state.showAllNiches;
    renderNicheChecklist();
  });

  // Global delegated click & change handlers
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.hasAttribute('data-filter-country')) {
      var c = t.getAttribute('data-filter-country');
      if (t.checked) {
        if (state.filters.countries.indexOf(c) === -1) state.filters.countries.push(c);
      } else {
        state.filters.countries = state.filters.countries.filter(function (x) { return x !== c; });
      }
      state.page = 1;
      renderAll();
    } else if (t.hasAttribute('data-filter-niche')) {
      var n = t.getAttribute('data-filter-niche');
      if (t.checked) {
        if (state.filters.niches.indexOf(n) === -1) state.filters.niches.push(n);
      } else {
        state.filters.niches = state.filters.niches.filter(function (x) { return x !== n; });
      }
      state.page = 1;
      renderAll();
    } else if (t.hasAttribute('data-filter-type')) {
      var ty = t.getAttribute('data-filter-type');
      if (t.checked) {
        if (state.filters.types.indexOf(ty) === -1) state.filters.types.push(ty);
      } else {
        state.filters.types = state.filters.types.filter(function (x) { return x !== ty; });
      }
      state.page = 1;
      renderAll();
    } else if (t.hasAttribute('data-col')) {
      state.visibleCols[t.getAttribute('data-col')] = t.checked;
      updateColumnVisibility();
      renderAll();
    }
  });

  document.addEventListener('click', function (e) {
    var target = e.target;

    // Close tooltip or col menu if clicking outside
    if (!target.closest('#bl-tooltip') && !target.closest('.bl-help-btn') && !target.closest('[data-sample-domain]')) {
      hideTooltip();
    }
    if (!target.closest('.bl-col-picker-wrap')) {
      document.getElementById('bl-cols-menu').hidden = true;
      document.getElementById('bl-cols-btn').setAttribute('aria-expanded', 'false');
    }

    var btn = target.closest('button, a');
    if (!btn) return;

    if (btn.hasAttribute('data-price-bucket')) {
      var p = btn.getAttribute('data-price-bucket').split('-').map(Number);
      var same = state.filters.priceMin === p[0] && state.filters.priceMax === p[1];
      state.filters.priceMin = same ? 10 : Math.max(10, p[0]);
      state.filters.priceMax = same ? 50000 : p[1];
      state.page = 1;
      syncControlButtons();
      renderAll();
    } else if (btn.hasAttribute('data-da-min')) {
      var dm = Number(btn.getAttribute('data-da-min'));
      state.filters.daMin = (state.filters.daMin === dm && state.filters.daMax === 100) ? 0 : dm;
      state.filters.daMax = 100;
      state.page = 1;
      syncControlButtons();
      renderAll();
    } else if (btn.hasAttribute('data-dr-min')) {
      var rm = Number(btn.getAttribute('data-dr-min'));
      state.filters.drMin = (state.filters.drMin === rm && state.filters.drMax === 100) ? 0 : rm;
      state.filters.drMax = 100;
      state.page = 1;
      syncControlButtons();
      renderAll();
    } else if (btn.hasAttribute('data-traffic-source')) {
      state.filters.trafficSource = btn.getAttribute('data-traffic-source');
      syncControlButtons();
      renderAll();
    } else if (btn.hasAttribute('data-traffic-bucket')) {
      var tb = btn.getAttribute('data-traffic-bucket');
      state.filters.trafficBucket = state.filters.trafficBucket === tb ? '' : tb;
      state.page = 1;
      syncControlButtons();
      renderAll();
    } else if (btn.hasAttribute('data-ss-max')) {
      var val = btn.getAttribute('data-ss-max');
      state.filters.ssMax = val === '' ? null : Number(val);
      state.page = 1;
      syncControlButtons();
      renderAll();
    } else if (btn.hasAttribute('data-currency')) {
      state.currency = btn.getAttribute('data-currency');
      savePrefs();
      syncControlButtons();
      renderAll();
      renderCartDrawer();
    } else if (btn.hasAttribute('data-density')) {
      state.density = btn.getAttribute('data-density');
      savePrefs();
      syncControlButtons();
    } else if (btn.hasAttribute('data-sort-col')) {
      var col = btn.getAttribute('data-sort-col');
      var parts = state.sort.split('-');
      if (parts[0] === col) {
        state.sort = col + '-' + (parts[1] === 'desc' ? 'asc' : 'desc');
      } else {
        state.sort = col + '-' + (col === 'price' ? 'asc' : 'desc');
      }
      state.page = 1;
      syncControlButtons();
      renderAll();
    } else if (btn.hasAttribute('data-remove-chip')) {
      var key = btn.getAttribute('data-remove-chip');
      var found = getActiveChips().find(function (ch) { return ch.key === key; });
      if (found) {
        found.clear();
        state.page = 1;
        syncControlButtons();
        renderAll();
      }
    } else if (btn.hasAttribute('data-clear-chips')) {
      resetAllFilters();
    } else if (btn.hasAttribute('data-page')) {
      var nextP = Number(btn.getAttribute('data-page'));
      if (nextP >= 1) {
        state.page = nextP;
        renderAll();
        document.getElementById('marketplace').scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } else if (btn.hasAttribute('data-toggle-cart')) {
      toggleCartItem(btn.getAttribute('data-toggle-cart'));
    } else if (btn.hasAttribute('data-toggle-expand')) {
      var id = btn.getAttribute('data-toggle-expand');
      state.expandedRows[id] = !state.expandedRows[id];
      renderAll();
    } else if (btn.hasAttribute('data-remove-cart')) {
      toggleCartItem(btn.getAttribute('data-remove-cart'));
    } else if (btn.hasAttribute('data-toggle-cart-fields')) {
      var fid = btn.getAttribute('data-toggle-cart-fields');
      state.expandedCartFields[fid] = !state.expandedCartFields[fid];
      renderCartDrawer();
    } else if (btn.hasAttribute('data-metric')) {
      var doc = METRIC_DOCS[btn.getAttribute('data-metric')];
      if (doc) showTooltip(btn, doc.title, doc.body, doc.links);
    } else if (btn.hasAttribute('data-sample-domain')) {
      var dom = btn.getAttribute('data-sample-domain');
      showTooltip(
        btn,
        'Sample Post — ' + dom,
        'A verified sample placement is logged for this publisher. Add the site to your cart or send a quick WhatsApp message to receive the live sample URL.',
        '<a href="#not-listed" class="link-underline" style="font-size:13px;" onclick="document.getElementById(\'bl-tooltip\').hidden=true;">Request sample via WhatsApp</a>'
      );
    } else if (btn.hasAttribute('data-empty-preset')) {
      resetAllFilters(true);
      var preset = btn.getAttribute('data-empty-preset');
      if (preset === 'da50-under100') {
        state.filters.daMin = 50;
        state.filters.priceMax = 100;
      } else if (preset === 'dofollow-us') {
        state.filters.types = ['dofollow'];
        state.filters.countries = ['United States'];
      } else if (preset === 'low-ss') {
        state.filters.ssMax = 2;
      }
      state.page = 1;
      syncControlButtons();
      renderAll();
      closeCartDrawer();
    }
  });

  // Per-item target URL & anchor text persistence
  document.getElementById('bl-drawer-items').addEventListener('input', function (e) {
    var t = e.target;
    if (t.hasAttribute('data-cart-url')) {
      var item = state.cart.find(function (x) { return x.id === t.getAttribute('data-cart-url'); });
      if (item) { item.targetUrl = t.value; saveCart(); }
    } else if (t.hasAttribute('data-cart-anchor')) {
      var item2 = state.cart.find(function (x) { return x.id === t.getAttribute('data-cart-anchor'); });
      if (item2) { item2.anchorText = t.value; saveCart(); }
    }
  });

  function resetAllFilters(silent) {
    state.filters = JSON.parse(JSON.stringify(DEFAULT_FILTERS));
    state.page = 1;
    if (!silent) {
      syncControlButtons();
      renderAll();
    }
  }

  document.getElementById('bl-reset-all').addEventListener('click', function () { resetAllFilters(); });
  document.getElementById('bl-mobile-clear').addEventListener('click', function () { resetAllFilters(); });
  document.getElementById('bl-empty-clear').addEventListener('click', function () { resetAllFilters(); });

  // Sort & Pagination selects
  function onSortChange(e) {
    state.sort = e.target.value;
    state.page = 1;
    syncControlButtons();
    renderAll();
  }
  document.getElementById('bl-sort-select').addEventListener('change', onSortChange);
  document.getElementById('bl-sort-mobile').addEventListener('change', onSortChange);
  document.getElementById('bl-per-page').addEventListener('change', function (e) {
    state.perPage = Number(e.target.value) || 25;
    state.page = 1;
    renderAll();
  });

  // Columns dropdown
  document.getElementById('bl-cols-btn').addEventListener('click', function () {
    var menu = document.getElementById('bl-cols-menu');
    var willOpen = menu.hidden;
    menu.hidden = !willOpen;
    this.setAttribute('aria-expanded', String(willOpen));
  });

  // Mobile filter sheet
  document.getElementById('bl-open-filters').addEventListener('click', function () {
    document.getElementById('bl-filters-aside').classList.add('is-open');
  });
  document.getElementById('bl-mobile-apply').addEventListener('click', function () {
    document.getElementById('bl-filters-aside').classList.remove('is-open');
  });

  // Cart drawer triggers
  document.getElementById('bl-floating-cart').addEventListener('click', function () { openCartDrawer(this); });
  document.getElementById('bl-mobile-view-cart').addEventListener('click', function () { openCartDrawer(this); });
  document.getElementById('bl-drawer-close').addEventListener('click', closeCartDrawer);
  backdropEl.addEventListener('click', closeCartDrawer);
  document.getElementById('bl-clear-cart').addEventListener('click', function () {
    state.cart = [];
    saveCart();
    renderAll();
    renderCartDrawer();
  });

  // Undo button
  document.getElementById('bl-undo-btn').addEventListener('click', function () {
    if (!state.lastRemoved) return;
    if (state.cart.length >= MAX_CART_ITEMS) return;
    state.cart.splice(state.lastRemoved.index, 0, state.lastRemoved.entry);
    state.lastRemoved = null;
    clearTimeout(state.undoTimer);
    document.getElementById('bl-undo-bar').hidden = true;
    saveCart();
    renderAll();
    renderCartDrawer();
    updateCartBadges(true);
  });

  // Request unlisted site CTA -> opens WhatsApp/order drawer ready for inquiry
  document.getElementById('bl-request-site-btn').addEventListener('click', function () {
    var orderId = generateOrderId();
    var msg = 'Hi Rankeminence (' + orderId + ') — I am looking for guest post / backlink placements not listed on the table. Target niche / domain: ';
    var base = CFG.whatsappNumber ? 'https://wa.me/' + CFG.whatsappNumber.replace(/\D/g, '') : 'https://wa.me/';
    var url = base + '?text=' + encodeURIComponent(msg);
    var win = window.open(url, '_blank', 'noopener');
    if (!win) window.location.href = url;
  });

  // Order form submit -> WhatsApp
  document.getElementById('bl-order-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var orderId = generateOrderId();
    var message = buildOrderMessage(orderId);
    var num = (CFG.whatsappNumber || '').replace(/\D/g, '');
    var waUrl = (num ? 'https://wa.me/' + num : 'https://wa.me/') + '?text=' + encodeURIComponent(message);

    document.getElementById('bl-order-status').textContent = 'Order ' + orderId + ' formatted for WhatsApp.';
    var popup = window.open(waUrl, '_blank', 'noopener');
    if (!popup) window.location.href = waUrl;
  });

  // Copy Order Text fallback
  document.getElementById('bl-copy-order').addEventListener('click', function () {
    var btn = this;
    var orderId = generateOrderId();
    var text = buildOrderMessage(orderId);
    var done = function () {
      btn.textContent = 'Copied! (' + orderId + ')';
      setTimeout(function () { btn.textContent = 'Copy order text'; }, 2500);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { fallbackCopy(text); done(); });
    } else {
      fallbackCopy(text);
      done();
    }
  });

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
  }

  // Tooltip close & Hero vetting sheet replay
  document.getElementById('bl-tooltip-close').addEventListener('click', hideTooltip);
  document.getElementById('bl-replay-vetting').addEventListener('click', function () {
    var sheet = document.getElementById('bl-vetting-sheet');
    sheet.classList.remove('is-animating');
    void sheet.offsetWidth;
    sheet.classList.add('is-animating');
  });

  // FAQ Accordions
  document.querySelectorAll('#faq .faq-trigger').forEach(function (trigger) {
    trigger.addEventListener('click', function () {
      var item = trigger.closest('.faq-item');
      var isOpen = item.classList.toggle('is-open');
      trigger.setAttribute('aria-expanded', String(isOpen));
    });
  });

  /* Boot */
  computeFacets();
  renderHeroStats();
  loadPrefs();
  loadCart();
  readUrlParams();
  syncControlButtons();
  renderAll();
  renderCartDrawer();
})();
