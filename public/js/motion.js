// motion.js — global animation controller for AL Anwar Portal.
// Progressive enhancement only: every effect is additive, cheap, and
// disabled when the user asks for reduced motion. Safe to load on any page.
(() => {
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canHover = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  function boot() {
    const body = document.body;
    if (!body) return;
    body.classList.add('motion-on');
    if (reduce) return;

    addProgressBar();
    setupReveal();
    setupStagger();
    setupTilt();
    setupRipple();
    setupCounters();
    setupProgressBars();
  }

  // ---------- top scroll-progress hairline ----------
  function addProgressBar() {
    if (document.querySelector('.m-progress')) return;
    const bar = document.createElement('div');
    bar.className = 'm-progress';
    bar.setAttribute('aria-hidden', 'true');
    document.body.appendChild(bar);
    let ticking = false;
    const update = () => {
      const h = document.documentElement;
      const max = h.scrollHeight - h.clientHeight;
      const p = max > 0 ? Math.min(1, h.scrollTop / max) : 0;
      bar.style.transform = `scaleX(${p})`;
      ticking = false;
    };
    window.addEventListener('scroll', () => {
      if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }, { passive: true });
    window.addEventListener('resize', update, { passive: true });
    update();
  }

  // ---------- scroll reveal for cards without an existing reveal ----------
  function setupReveal() {
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) {
          e.target.classList.add('m-in');
          io.unobserve(e.target);
        }
      }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.06 });

    const mark = (root) => {
      const nodes = root.querySelectorAll('.card, .page-head, .review-card, .panel-card');
      nodes.forEach((el) => {
        if (el.classList.contains('reveal') || el.classList.contains('m-reveal')) return;
        if (el.closest('.rail') || el.closest('.tour') || el.closest('#tour-root')) return;
        el.classList.add('m-reveal');
        io.observe(el);
      });
    };
    mark(document);

    // pages build cards after their API calls resolve — keep watching
    const mo = new MutationObserver((muts) => {
      for (const m of muts) {
        m.addedNodes.forEach((n) => {
          if (n.nodeType === 1) mark(n.parentNode || document);
        });
      }
    });
    mo.observe(document.body, { childList: true, subtree: true });
  }

  // ---------- stagger card grids that do not animate themselves ----------
  function setupStagger() {
    const CARD = '.stat-card, .pack-card, .item-card, .review-card';
    const apply = () => {
      document.querySelectorAll('.stat-grid, .ann-list, .pack-grid, .item-grid, .cards, .review-grid')
        .forEach((grid) => {
          const kids = [...grid.children].filter((c) => c.matches(CARD));
          if (kids.length < 2) return;
          if (kids.some((k) => k.classList.contains('reveal') || k.classList.contains('m-stagger'))) return;
          grid.classList.add('m-stagger');
          kids.forEach((k, i) => k.style.setProperty('--m-i', i));
        });
    };
    apply();
    const mo = new MutationObserver(() => apply());
    mo.observe(document.body, { childList: true, subtree: true });
  }

  // ---------- pointer tilt + gold glow ----------
  function setupTilt() {
    // The dashboard keeps its original, calmer card lift. The 3D tilt made
    // the stat cards feel unstable, so opt this page out of the pointer effect.
    if (document.body.classList.contains('dashboard-page')) return;
    if (!canHover) return;
    const targets = '.pack-card, .stat-card, .item-card, .review-card';
    document.querySelectorAll(targets).forEach((el) => el.classList.add('m-tilt'));
    document.addEventListener('pointermove', (e) => {
      const card = e.target.closest(targets);
      if (!card) return;
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      card.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
      card.style.setProperty('--my', (y * 100).toFixed(1) + '%');
      card.style.transform =
        `perspective(900px) rotateX(${((0.5 - y) * 3).toFixed(2)}deg) ` +
        `rotateY(${((x - 0.5) * 3).toFixed(2)}deg) translateY(-3px)`;
    }, { passive: true });
    document.addEventListener('pointerout', (e) => {
      const card = e.target.closest(targets);
      if (card && !card.contains(e.relatedTarget)) card.style.transform = '';
    }, { passive: true });
    // newly rendered cards join the tilt set
    const mo = new MutationObserver(() => {
      document.querySelectorAll(targets).forEach((el) => el.classList.add('m-tilt'));
    });
    mo.observe(document.body, { childList: true, subtree: true });
  }

  // ---------- button ripple ----------
  function setupRipple() {
    const SEL = '.btn, .rail-links a, .rail-fab, .tag, .lang-switch button';
    document.addEventListener('pointerdown', (e) => {
      const el = e.target.closest(SEL);
      if (!el) return;
      if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
      if (getComputedStyle(el).overflow === 'visible') el.style.overflow = 'hidden';
      const r = el.getBoundingClientRect();
      const size = Math.max(r.width, r.height) * 2.2;
      const ink = document.createElement('span');
      ink.className = 'm-ripple';
      ink.style.width = ink.style.height = size + 'px';
      ink.style.left = (e.clientX - r.left - size / 2) + 'px';
      ink.style.top = (e.clientY - r.top - size / 2) + 'px';
      el.appendChild(ink);
      setTimeout(() => ink.remove(), 640);
    }, { passive: true });
  }

  // ---------- animated stat counters ----------
  function setupCounters() {
    // The dashboard owns its counters through API.countUp. A second counter
    // here raced the first one and made the numbers flicker back through 0.
    if (document.body.classList.contains('dashboard-page')) return;
    const running = new WeakMap();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        animate(e.target);
        io.unobserve(e.target);
      }
    }, { threshold: 0.4 });

    const seen = new WeakSet();
    const register = () => {
      document.querySelectorAll('.stat-num').forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        io.observe(el);
        // numbers can arrive after the API call — replay once when they change
        let last = el.textContent;
        new MutationObserver(() => {
          if (el.textContent !== last) {
            last = el.textContent;
            animate(el);
          }
        }).observe(el, { childList: true, characterData: true, subtree: true });
      });
    };

    function animate(el) {
      // Progress readouts are live text, not statistics — animating them fights
      // the code that writes them (that is what produced "-0%" and "45,965%").
      if (el.closest('[data-no-count]') || el.closest('#tz-progress, #tz-pdf-progress')) return;
      const raw = String(el.textContent || '').trim();
      const m = raw.match(/^(-?[\d,]+(?:\.\d+)?)(.*)$/);
      if (!m) return;
      const target = Number(m[1].replace(/,/g, ''));
      const suffix = m[2] || '';
      if (!Number.isFinite(target) || target === 0) return;
      const decimals = (m[1].split('.')[1] || '').length;
      // never let two counters fight over the same element
      const previous = running.get(el);
      if (previous) cancelAnimationFrame(previous);
      const start = performance.now();
      const dur = 950;
      el.classList.add('m-counting');
      const step = (now) => {
        const t = Math.min(1, (now - start) / dur);
        const eased = 1 - Math.pow(1 - t, 3);
        const val = target * eased;
        el.textContent = (decimals ? val.toFixed(decimals) : Math.round(val).toLocaleString()) + suffix;
        if (t < 1) running.set(el, requestAnimationFrame(step));
        else { running.delete(el); el.textContent = m[1] + suffix; el.classList.remove('m-counting'); }
      };
      running.set(el, requestAnimationFrame(step));
    }

    register();
    new MutationObserver(register).observe(document.body, { childList: true, subtree: true });
  }

  // ---------- striped progress fills ----------
  function setupProgressBars() {
    document.querySelectorAll('[id$="-progress-bar"], .practice-progress > div').forEach((el) => el.classList.add('m-bar'));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
