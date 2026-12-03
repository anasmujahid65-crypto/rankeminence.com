/* ==========================================================================
   Rankeminence — UI Behavior (No backend / no functional tool logic)
   1. Sticky header height CSS variable (--header-h)
   2. Responsive mobile navigation drawer toggle
   3. Static form submit guard (UI-only, prevents page reload)
   4. Sticky Services index active-section highlight
   5. Tools directory UI category filter & search filter
   6. Blog list UI category filter & search filter
   7. Blog reading progress indicator & Table of Contents highlight
   ========================================================================== */

(function () {
  'use strict';

  /* 1. Sync --header-h for sticky sub-bars & sidebars */
  var siteHeader = document.querySelector('.site-header');
  var syncHeaderHeight = function () {
    if (!siteHeader) return;
    document.documentElement.style.setProperty('--header-h', siteHeader.offsetHeight + 'px');
  };
  syncHeaderHeight();
  window.addEventListener('resize', syncHeaderHeight, { passive: true });

  /* 2. Mobile Navigation Drawer */
  var menuToggle = document.querySelector('.menu-toggle');
  var mobileNav = document.getElementById('mobile-nav');

  if (menuToggle && mobileNav) {
    var closeMenu = function () {
      mobileNav.classList.remove('is-open');
      menuToggle.setAttribute('aria-expanded', 'false');
    };

    menuToggle.addEventListener('click', function () {
      var isOpen = mobileNav.classList.toggle('is-open');
      menuToggle.setAttribute('aria-expanded', String(isOpen));
    });

    mobileNav.querySelectorAll('a').forEach(function (link) {
      link.addEventListener('click', closeMenu);
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && mobileNav.classList.contains('is-open')) {
        closeMenu();
        menuToggle.focus();
      }
    });
  }

  /* 3. Static Forms (UI-only: prevent accidental form navigation) */
  document.querySelectorAll('form[data-static-form="true"]').forEach(function (form) {
    form.addEventListener('submit', function (event) {
      event.preventDefault();
    });
  });

  /* 4. Services Page: Sticky In-Page Index Observer */
  var serviceIndexLinks = document.querySelectorAll('.service-index-link');
  var serviceSections = document.querySelectorAll('.service-section');

  if (serviceIndexLinks.length && serviceSections.length && 'IntersectionObserver' in window) {
    var serviceObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var activeId = entry.target.id;
        serviceIndexLinks.forEach(function (link) {
          link.classList.toggle('is-active', link.getAttribute('data-target') === activeId);
        });
      });
    }, { rootMargin: '-25% 0px -60% 0px' });

    serviceSections.forEach(function (section) {
      serviceObserver.observe(section);
    });
  }

  /* 5. Free SEO Tools Page: UI Category Tabs & Search Filter */
  var toolSearchInput = document.getElementById('tool-search');
  var filterChips = document.querySelectorAll('.filter-chip[data-filter]');
  var toolGroups = document.querySelectorAll('.tool-group');
  var emptyState = document.getElementById('no-tool-match');

  if (filterChips.length && toolGroups.length) {
    var activeFilter = 'all';

    var applyToolFilter = function () {
      var query = toolSearchInput ? toolSearchInput.value.trim().toLowerCase() : '';
      var totalVisible = 0;

      toolGroups.forEach(function (group) {
        var cat = group.getAttribute('data-category');
        var groupMatches = activeFilter === 'all' || activeFilter === cat;

        if (!groupMatches) {
          group.classList.add('is-hidden');
          return;
        }

        var cards = group.querySelectorAll('.tool-card');
        var visibleInGroup = 0;

        cards.forEach(function (card) {
          var searchable = ((card.getAttribute('data-name') || '') + ' ' + card.textContent).toLowerCase();
          var matchesQuery = !query || searchable.indexOf(query) !== -1;
          card.classList.toggle('is-hidden', !matchesQuery);
          if (matchesQuery) {
            visibleInGroup++;
            totalVisible++;
          }
        });

        group.classList.toggle('is-hidden', visibleInGroup === 0);
      });

      if (emptyState) {
        emptyState.classList.toggle('is-hidden', totalVisible > 0);
      }
    };

    filterChips.forEach(function (chip) {
      chip.addEventListener('click', function () {
        activeFilter = chip.getAttribute('data-filter') || 'all';
        filterChips.forEach(function (btn) {
          var isSelected = btn === chip;
          btn.classList.toggle('is-active', isSelected);
          btn.setAttribute('aria-selected', String(isSelected));
        });
        applyToolFilter();
      });
    });

    if (toolSearchInput) {
      toolSearchInput.addEventListener('input', applyToolFilter);
    }
  }

  /* 6. Blog List Page: UI Category Tabs & Search Filter */
  var blogSearchInput = document.getElementById('blog-search');
  var blogFilterChips = document.querySelectorAll('.filter-chip[data-blog-filter]');
  var blogLeadSection = document.getElementById('blog-lead-section');
  var blogCards = document.querySelectorAll('.blog-archive-card');
  var blogEmptyState = document.getElementById('no-blog-match');
  var blogCountLabel = document.getElementById('blog-archive-count');

  if (blogFilterChips.length && blogCards.length) {
    var activeBlogFilter = 'all';

    var applyBlogFilter = function () {
      var query = blogSearchInput ? blogSearchInput.value.trim().toLowerCase() : '';
      var visibleCount = 0;

      if (blogLeadSection) {
        var leadCat = blogLeadSection.getAttribute('data-category') || '';
        var leadText = ((blogLeadSection.getAttribute('data-name') || '') + ' ' + blogLeadSection.textContent).toLowerCase();
        var showLead = (activeBlogFilter === 'all' || activeBlogFilter === leadCat) && (!query || leadText.indexOf(query) !== -1);
        blogLeadSection.classList.toggle('is-hidden', !showLead);
        if (showLead) visibleCount++;
      }

      var gridVisible = 0;
      blogCards.forEach(function (card) {
        var cardCat = card.getAttribute('data-category') || '';
        var cardText = ((card.getAttribute('data-name') || '') + ' ' + card.textContent).toLowerCase();
        var showCard = (activeBlogFilter === 'all' || activeBlogFilter === cardCat) && (!query || cardText.indexOf(query) !== -1);
        card.classList.toggle('is-hidden', !showCard);
        if (showCard) {
          visibleCount++;
          gridVisible++;
        }
      });

      if (blogCountLabel) {
        blogCountLabel.textContent = gridVisible + (gridVisible === 1 ? ' article' : ' articles');
      }

      if (blogEmptyState) {
        blogEmptyState.classList.toggle('is-hidden', visibleCount > 0);
      }
    };

    blogFilterChips.forEach(function (chip) {
      chip.addEventListener('click', function () {
        activeBlogFilter = chip.getAttribute('data-blog-filter') || 'all';
        blogFilterChips.forEach(function (btn) {
          var isSelected = btn === chip;
          btn.classList.toggle('is-active', isSelected);
          btn.setAttribute('aria-selected', String(isSelected));
        });
        applyBlogFilter();
      });
    });

    if (blogSearchInput) {
      blogSearchInput.addEventListener('input', applyBlogFilter);
    }
  }

  /* 7. Blog Detail Page: Reading Progress Bar & TOC Highlight */
  var progressFill = document.getElementById('reading-progress');
  if (progressFill) {
    var updateProgress = function () {
      var doc = document.documentElement;
      var maxScroll = doc.scrollHeight - doc.clientHeight;
      var ratio = maxScroll > 0 ? Math.min(1, Math.max(0, window.scrollY / maxScroll)) : 0;
      progressFill.style.transform = 'scaleX(' + ratio + ')';
    };

    window.addEventListener('scroll', updateProgress, { passive: true });
    updateProgress();
  }

  var tocLinks = document.querySelectorAll('.toc-link[data-target]');
  var tocSections = document.querySelectorAll('.toc-section');

  if (tocLinks.length && tocSections.length && 'IntersectionObserver' in window) {
    var tocObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var activeId = entry.target.id;
        tocLinks.forEach(function (link) {
          link.classList.toggle('is-active', link.getAttribute('data-target') === activeId);
        });
      });
    }, { rootMargin: '-25% 0px -60% 0px' });

    tocSections.forEach(function (section) {
      tocObserver.observe(section);
    });
  }
})();
