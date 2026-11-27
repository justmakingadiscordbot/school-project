// deck.js — animated presentation controller for AL Anwar Portal.
// Keyboard, touch, dots, autoplay, fullscreen, counters and ambient sparks.
(() => {
  const slides = [...document.querySelectorAll('.slide')];
  if (!slides.length) return;

  const dotsHost = document.getElementById('db-dots');
  const countEl = document.getElementById('db-count');
  const prevBtn = document.getElementById('db-prev');
  const nextBtn = document.getElementById('db-next');
  const playBtn = document.getElementById('db-play');
  const fullBtn = document.getElementById('db-full');

  let index = 0;
  let autoplay = null;
  let touchX = null;
  const counterRuns = new WeakMap();

  // ---------- dots ----------
  slides.forEach((s, i) => {
    const b = document.createElement('button');
    b.className = 'db-dot';
    b.type = 'button';
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-label', `Slide ${i + 1}: ${s.dataset.title || ''}`);
    b.addEventListener('click', () => go(i));
    dotsHost.appendChild(b);
  });
  const dots = [...dotsHost.children];

  // ---------- ambient sparks ----------
  const sparks = document.getElementById('sparks');
  if (sparks) {
    for (let i = 0; i < 26; i++) {
      const s = document.createElement('span');
      s.className = 'spark';
      s.style.left = (Math.random() * 100).toFixed(2) + '%';
      s.style.animationDuration = (9 + Math.random() * 12).toFixed(1) + 's';
      s.style.animationDelay = (-Math.random() * 18).toFixed(1) + 's';
      const sz = (1.5 + Math.random() * 2.5).toFixed(1);
      s.style.width = s.style.height = sz + 'px';
      s.style.opacity = '0';
      sparks.appendChild(s);
    }
  }

  // ---------- navigation ----------
  function go(i, { silent = false } = {}) {
    const next = Math.max(0, Math.min(slides.length - 1, i));
    if (next === index && slides[next].classList.contains('is-active')) return;

    slides.forEach((s) => s.classList.remove('is-active'));
    index = next;
    const cur = slides[index];
    void cur.offsetWidth; // restart the entrance choreography
    cur.classList.add('is-active');
    cur.scrollTop = 0;

    dots.forEach((d, di) => d.classList.toggle('on', di === index));
    countEl.textContent = `${index + 1} / ${slides.length}`;

    if (!silent) {
      try { history.replaceState(null, '', `#s=${index + 1}`); } catch { /* file:// */ }
    }

    runCounters(cur);
    resetAutoplay();
  }

  const next = () => go(index + 1);
  const prev = () => go(index - 1);

  // ---------- animated counters ----------
  function runCounters(scope) {
    scope.querySelectorAll('[data-count]').forEach((el) => {
      const target = Number(el.dataset.count) || 0;
      const suffix = el.dataset.suffix || '';
      const prevRun = counterRuns.get(el);
      if (prevRun) cancelAnimationFrame(prevRun);
      const dur = 1100;
      const start = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - start) / dur);
        const eased = 1 - Math.pow(1 - t, 3);
        el.textContent = Math.round(target * eased).toLocaleString() + suffix;
        if (t < 1) counterRuns.set(el, requestAnimationFrame(step));
        else { el.textContent = target.toLocaleString() + suffix; counterRuns.delete(el); }
      };
      el.textContent = '0' + suffix;
      counterRuns.set(el, requestAnimationFrame(step));
    });
  }

  // ---------- autoplay ----------
  function resetAutoplay() {
    if (!autoplay) return;
    clearInterval(autoplay);
    autoplay = setInterval(() => {
      if (index >= slides.length - 1) go(0);
      else next();
    }, 9500);
  }
  function toggleAutoplay() {
    if (autoplay) {
      clearInterval(autoplay);
      autoplay = null;
      playBtn.classList.remove('on');
      playBtn.textContent = '▶';
      playBtn.setAttribute('aria-pressed', 'false');
    } else {
      autoplay = setInterval(() => {
        if (index >= slides.length - 1) go(0);
        else next();
      }, 9500);
      playBtn.classList.add('on');
      playBtn.textContent = '❚❚';
      playBtn.setAttribute('aria-pressed', 'true');
    }
  }

  // ---------- fullscreen ----------
  function toggleFull() {
    const el = document.documentElement;
    if (!document.fullscreenElement) {
      (el.requestFullscreen || el.webkitRequestFullscreen || (() => {})).call(el);
    } else {
      (document.exitFullscreen || document.webkitExitFullscreen || (() => {})).call(document);
    }
  }

  // ---------- wire controls ----------
  prevBtn.addEventListener('click', prev);
  nextBtn.addEventListener('click', next);
  playBtn.addEventListener('click', toggleAutoplay);
  fullBtn.addEventListener('click', toggleFull);

  document.addEventListener('keydown', (e) => {
    if (e.target.matches('input, textarea, select')) return;
    switch (e.key) {
      case 'ArrowRight': case 'PageDown': case ' ':
        e.preventDefault(); next(); break;
      case 'ArrowLeft': case 'PageUp':
        e.preventDefault(); prev(); break;
      case 'Home': e.preventDefault(); go(0); break;
      case 'End': e.preventDefault(); go(slides.length - 1); break;
      case 'f': case 'F': toggleFull(); break;
      case 'p': case 'P': toggleAutoplay(); break;
      default: break;
    }
  });

  // ---------- touch swipe ----------
  document.addEventListener('touchstart', (e) => {
    touchX = e.touches[0]?.clientX ?? null;
  }, { passive: true });
  document.addEventListener('touchend', (e) => {
    if (touchX == null) return;
    const dx = (e.changedTouches[0]?.clientX ?? touchX) - touchX;
    touchX = null;
    if (Math.abs(dx) < 55) return;
    if (dx < 0) next(); else prev();
  }, { passive: true });

  // ---------- deep link ----------
  function fromHash() {
    const m = /#s=(\d+)/.exec(location.hash);
    return m ? Number(m[1]) - 1 : 0;
  }
  window.addEventListener('hashchange', () => go(fromHash(), { silent: true }));

  // start
  index = -1;
  go(fromHash());
})();
