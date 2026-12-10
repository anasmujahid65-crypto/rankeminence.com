/* Rankeminence — Shared Interactive Scripts */
(() => {
  'use strict';

  const esc = (str) =>
    String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  /* ---------------------------------------------------------
     1. Mobile Navigation Drawer
  --------------------------------------------------------- */
  const menuBtn = document.getElementById('menu-toggle');
  const drawer = document.getElementById('mobile-drawer');

  if (menuBtn && drawer) {
    const closeDrawer = () => {
      drawer.classList.remove('is-open');
      menuBtn.setAttribute('aria-expanded', 'false');
    };

    menuBtn.addEventListener('click', () => {
      const next = !drawer.classList.contains('is-open');
      drawer.classList.toggle('is-open', next);
      menuBtn.setAttribute('aria-expanded', String(next));
    });

    drawer.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', closeDrawer);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && drawer.classList.contains('is-open')) {
        closeDrawer();
        menuBtn.focus();
      }
    });

    window.addEventListener('resize', () => {
      if (window.innerWidth > 960 && drawer.classList.contains('is-open')) {
        closeDrawer();
      }
    });
  }

  /* ---------------------------------------------------------
     2. Audit & Contact Form Validation + Feedback
  --------------------------------------------------------- */
  document.querySelectorAll('form[data-audit-form]').forEach((form) => {
    form.setAttribute('novalidate', '');
    const statusBox = form.querySelector('.form-status');
    const submitBtn = form.querySelector('button[type="submit"]');

    const setFieldError = (input, msg) => {
      const errId = input.getAttribute('aria-describedby');
      const errEl = errId ? document.getElementById(errId) : null;
      if (msg) {
        input.setAttribute('aria-invalid', 'true');
        if (errEl) errEl.textContent = msg;
      } else {
        input.removeAttribute('aria-invalid');
        if (errEl) errEl.textContent = '';
      }
    };

    form.querySelectorAll('input, textarea').forEach((el) => {
      el.addEventListener('input', () => setFieldError(el, ''));
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      let valid = true;
      let firstInvalid = null;

      const nameInput = form.querySelector('input[name="name"]');
      const emailInput = form.querySelector('input[name="email"]');
      const siteInput = form.querySelector('input[name="site"]');
      const msgInput = form.querySelector('textarea[name="message"]');
      const needInput = form.querySelector('input[name="need"]:checked');

      if (nameInput && nameInput.hasAttribute('required')) {
        if (!nameInput.value.trim()) {
          setFieldError(nameInput, 'Please enter your name.');
          valid = false;
          firstInvalid = firstInvalid || nameInput;
        }
      }

      if (emailInput) {
        const emailVal = emailInput.value.trim();
        const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal);
        if (!emailOk) {
          setFieldError(emailInput, 'Enter a valid work email address (e.g. you@company.com).');
          valid = false;
          firstInvalid = firstInvalid || emailInput;
        }
      }

      if (siteInput) {
        let rawUrl = siteInput.value.trim();
        if (rawUrl && !/^https?:\/\//i.test(rawUrl)) {
          rawUrl = 'https://' + rawUrl;
          siteInput.value = rawUrl;
        }
        try {
          const parsed = new URL(rawUrl);
          if (!parsed.hostname.includes('.')) throw new Error('Invalid host');
        } catch {
          setFieldError(siteInput, 'Enter a valid website URL (e.g. https://yoursite.com).');
          valid = false;
          firstInvalid = firstInvalid || siteInput;
        }
      }

      if (!valid) {
        if (statusBox) {
          statusBox.className = 'form-status error is-visible';
          statusBox.textContent = 'Please fix the highlighted fields above before sending.';
        }
        if (firstInvalid) firstInvalid.focus();
        return;
      }

      const originalBtnText = submitBtn ? submitBtn.textContent : '';
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Preparing request...';
      }

      setTimeout(() => {
        const siteVal = siteInput ? siteInput.value.trim() : '';
        const emailVal = emailInput ? emailInput.value.trim() : '';
        const needVal = needInput ? needInput.value.toUpperCase() : 'SEO Audit';
        const notesVal = msgInput ? msgInput.value.trim() : '';
        const subject = encodeURIComponent(`Free SEO Audit Request: ${siteVal}`);
        const body = encodeURIComponent(
          `Website: ${siteVal}\nEmail: ${emailVal}\nFocus: ${needVal}\n${notesVal ? 'Notes: ' + notesVal : ''}`
        );

        if (statusBox) {
          statusBox.className = 'form-status success is-visible';
          statusBox.innerHTML =
            `<strong>Request ready for ${esc(siteVal)}</strong><br>` +
            `We have logged your ${esc(needVal)} audit request for <b>${esc(emailVal)}</b>. ` +
            `Because this is a static preview site without a live mail server, click ` +
            `<a href="mailto:hello@rankeminence.com?subject=${subject}&body=${body}"><strong>send via email app</strong></a> ` +
            `or write directly to <a href="mailto:hello@rankeminence.com">hello@rankeminence.com</a>.`;
        }

        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = originalBtnText;
        }
        form.reset();
      }, 320);
    });
  });

  /* ---------------------------------------------------------
     3. Blog Category Filtering (blog.html)
  --------------------------------------------------------- */
  const blogGrid = document.getElementById('blog-grid');
  const filterBtns = document.querySelectorAll('[data-filter]');
  const filterCount = document.getElementById('blog-count');
  const blogEmpty = document.getElementById('blog-empty');

  if (blogGrid && filterBtns.length) {
    const cards = Array.from(blogGrid.querySelectorAll('[data-category]'));

    const applyFilter = (cat) => {
      let visible = 0;
      cards.forEach((card) => {
        const match = cat === 'all' || card.dataset.category === cat;
        card.style.display = match ? '' : 'none';
        if (match) visible += 1;
      });

      filterBtns.forEach((btn) => {
        const active = btn.dataset.filter === cat;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });

      if (filterCount) {
        filterCount.textContent = `${visible} ${visible === 1 ? 'article' : 'articles'}`;
      }
      if (blogEmpty) {
        blogEmpty.style.display = visible === 0 ? 'block' : 'none';
      }
    };

    filterBtns.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const cat = btn.dataset.filter || 'all';
        applyFilter(cat);
        const url = new URL(window.location.href);
        if (cat === 'all') url.searchParams.delete('category');
        else url.searchParams.set('category', cat);
        window.history.replaceState({}, '', url);
      });
    });

    const initialCat = new URLSearchParams(window.location.search).get('category') || 'all';
    applyFilter(initialCat);
  }

  /* ---------------------------------------------------------
     4. Case Study Detail Modal (index.html & portfolio.html)
  --------------------------------------------------------- */
  const CASE_STUDIES = {
    hvac: {
      tag: 'Sample Case Study · Local Trade',
      title: 'Northstar HVAC & Plumbing',
      summary: 'Rebuilt local service architecture, cleaned up duplicate city pages, and earned 9 regional trade placements.',
      metrics: [
        { val: '420 → 3,900', label: 'Monthly organic visits' },
        { val: '14 pages', label: 'Service pages rewritten' },
        { val: '6 months', label: 'Engagement window' }
      ],
      challenge: 'Service pages competed for the same commercial repair keywords, mobile speed scored 48, and zero editorial links pointed to core revenue pages.',
      actions: [
        'Month 1: Consolidated 22 overlapping doorway pages into 14 clear service-and-region hubs.',
        'Month 2: Compressed hero assets and deferred third-party chat scripts, improving mobile LCP from 4.6s to 1.9s.',
        'Months 3–6: Published answer-first maintenance guides and placed 9 editorial links on regional building and facility trade sites.'
      ]
    },
    accounting: {
      tag: 'Sample Case Study · B2B SaaS',
      title: 'LedgerFlow B2B Accounting',
      summary: 'Mapped bottom-of-funnel comparison terms, shipped structured writer briefs, and built high-relevance finance links.',
      metrics: [
        { val: '1,180 → 9,480', label: 'Monthly organic visits' },
        { val: '28 briefs', label: 'Answer-first guides shipped' },
        { val: '12 links', label: 'Vetted finance publications' }
      ],
      challenge: 'Existing blog posts chased broad glossary definitions with zero conversion path and long 400-word introductions before answering the search query.',
      actions: [
        'Month 1: Audited top 40 posts, pruned 11 dead pages, and linked every guide to product comparison pages.',
        'Months 2–4: Wrote 5-line keyword briefs and switched every article to an answer-first opening summary.',
        'Months 4–6: Secured 12 editorial bylines and resource mentions on accounting and CFO newsletters.'
      ]
    },
    hardware: {
      tag: 'Sample Case Study · E-commerce',
      title: 'Oakridge Home Supply',
      summary: 'Fixed faceted-navigation crawl waste, trimmed heavy theme scripts, and mapped 60 product category pages.',
      metrics: [
        { val: '2.4x', label: 'Organic quote leads' },
        { val: '60 pages', label: 'Category pages mapped' },
        { val: '1.8s LCP', label: 'Post-cleanup mobile load' }
      ],
      challenge: 'Search engines were crawling thousands of filter parameter URLs instead of high-margin product categories, while duplicate title tags diluted CTR.',
      actions: [
        'Month 1: Blocked crawl traps via canonicals and robots directives; rewrote 60 category titles and meta descriptions.',
        'Month 2: Removed 3 unused storefront scripts and standardized internal linking from buying guides to categories.',
        'Months 3–6: Measured CTR and lead growth weekly inside Search Console and the free SEO tools.'
      ]
    }
  };

  const modalBackdrop = document.getElementById('case-modal-backdrop');
  if (modalBackdrop) {
    const closeBtn = document.getElementById('case-modal-close');
    const mTag = document.getElementById('case-modal-tag');
    const mTitle = document.getElementById('case-modal-title');
    const mSummary = document.getElementById('case-modal-summary');
    const mMetrics = document.getElementById('case-modal-metrics');
    const mChallenge = document.getElementById('case-modal-challenge');
    const mActions = document.getElementById('case-modal-actions');
    let lastTrigger = null;

    const closeModal = () => {
      modalBackdrop.classList.remove('is-open');
      document.body.style.overflow = '';
      if (lastTrigger) lastTrigger.focus();
    };

    const openModal = (id, trigger) => {
      const data = CASE_STUDIES[id];
      if (!data) return;
      lastTrigger = trigger || null;
      mTag.textContent = data.tag;
      mTitle.textContent = data.title;
      mSummary.textContent = data.summary;
      mMetrics.innerHTML = data.metrics
        .map((m) => `<div class="modal-metric-box"><strong>${esc(m.val)}</strong><span>${esc(m.label)}</span></div>`)
        .join('');
      mChallenge.textContent = data.challenge;
      mActions.innerHTML = data.actions.map((a) => `<li>${esc(a)}</li>`).join('');
      modalBackdrop.classList.add('is-open');
      document.body.style.overflow = 'hidden';
      if (closeBtn) closeBtn.focus();
    };

    document.querySelectorAll('[data-case-study]').forEach((el) => {
      el.addEventListener('click', () => openModal(el.dataset.caseStudy, el));
    });

    if (closeBtn) closeBtn.addEventListener('click', closeModal);
    modalBackdrop.addEventListener('click', (e) => {
      if (e.target === modalBackdrop) closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modalBackdrop.classList.contains('is-open')) {
        closeModal();
      }
    });
  }

  /* ---------------------------------------------------------
     5. Free SEO Tools Directory Filtering & Active Tile (tools.html)
  --------------------------------------------------------- */
  const toolsGrid = document.getElementById('tools-grid');
  const toolFilterBtns = document.querySelectorAll('[data-tool-filter]');
  const toolsCountEl = document.getElementById('tools-count');

  if (toolsGrid && toolFilterBtns.length) {
    const tiles = Array.from(toolsGrid.querySelectorAll('[data-tool-cat]'));

    const applyToolFilter = (cat) => {
      let visible = 0;
      tiles.forEach((tile) => {
        const match = cat === 'all' || tile.dataset.toolCat === cat;
        tile.style.display = match ? '' : 'none';
        if (match) visible += 1;
      });

      toolFilterBtns.forEach((btn) => {
        const active = btn.dataset.toolFilter === cat;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });

      if (toolsCountEl) {
        toolsCountEl.textContent = `Showing ${visible} ${visible === 1 ? 'tool' : 'tools'}`;
      }
    };

    toolFilterBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const cat = btn.dataset.toolFilter || 'all';
        applyToolFilter(cat);
        const url = new URL(window.location.href);
        if (cat === 'all') url.searchParams.delete('category');
        else url.searchParams.set('category', cat);
        window.history.replaceState({}, '', url);
      });
    });

    tiles.forEach((tile) => {
      tile.addEventListener('click', () => {
        tiles.forEach((t) => {
          const isMe = t === tile;
          t.classList.toggle('is-selected', isMe);
          t.setAttribute('aria-pressed', String(isMe));
        });
      });
    });

    const initialToolCat = new URLSearchParams(window.location.search).get('category') || 'all';
    const validCat = Array.from(toolFilterBtns).some((b) => b.dataset.toolFilter === initialToolCat)
      ? initialToolCat
      : 'all';
    applyToolFilter(validCat);
  }
})();
