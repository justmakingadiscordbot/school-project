// single API client module for every page.
// Stores the JWT in localStorage and attaches it to every request.
const API = (() => {
  const TOKEN_KEY = 'school_project_token';
  const USER_KEY = 'school_project_user';

  function token() {
    return localStorage.getItem(TOKEN_KEY);
  }

  function saveSession(data) {
    localStorage.setItem(TOKEN_KEY, data.token);
    localStorage.setItem(USER_KEY, JSON.stringify(data.user));
  }

  function clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }

  function user() {
    try {
      return JSON.parse(localStorage.getItem(USER_KEY));
    } catch {
      return null;
    }
  }

  function requireLogin() {
    if (!token()) location.href = 'login.html';
    return user();
  }

  async function request(path, { method = 'GET', body } = {}) {
    const res = await fetch(`/api${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token() ? { Authorization: `Bearer ${token()}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && token()) {
      clearSession();
      location.href = 'login.html';
      return;
    }
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  // Send a File (or Blob) as the raw request body. PDFs used to travel as a
  // base64 data URL inside JSON, so a 60 MB book became an 80 MB JavaScript
  // string twice over (one to encode, one to stringify) and crashed the tab.
  async function upload(path, file, params = {}) {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== null && v !== undefined && v !== '')
    ).toString();
    const res = await fetch(`/api${path}${qs ? `?${qs}` : ''}`, {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
        ...(token() ? { Authorization: `Bearer ${token()}` } : {}),
      },
      body: file,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && token()) {
      clearSession();
      location.href = 'login.html';
      return;
    }
    if (!res.ok) throw new Error(data.error || `Upload failed (${res.status})`);
    return data;
  }

  const get = (p) => request(p);
  const post = (p, body) => request(p, { method: 'POST', body });
  const patch = (p, body) => request(p, { method: 'PATCH', body });
  const del = (p) => request(p, { method: 'DELETE' });

  // browser-direct links (downloads opened in a new tab) can't send headers —
  // append the session token as a query parameter instead.
  function authedUrl(path) {
    const t = token();
    if (!t) return path;
    return `${path}${path.includes('?') ? '&' : '?'}token=${encodeURIComponent(t)}`;
  }

  // shrink a photo before upload (fast uploads, small AI payloads) — returns a JPEG data URL
  function imageToDataUrl(file, max = 1024) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        const img = new Image();
        img.onerror = reject;
        img.onload = () => {
          const scale = Math.min(1, max / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  return { get, post, patch, del, upload, authedUrl, imageToDataUrl, user, token, saveSession, clearSession, requireLogin, ...UI() };
})();


function UI() {
  // Toasts (autoshow container)
  const ICONS = { ok: '', err: '', gold: '', info: '' };
  function ensureRoot() {
    let root = document.getElementById('toast-root');
    if (!root) {
      root = document.createElement('div');
      root.id = 'toast-root';
      document.body.appendChild(root);
    }
    return root;
  }

  function toast(message, kind = 'info') {
    if (!document.body) return setTimeout(() => toast(message, kind), 50);
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.innerHTML = `<i>${ICONS[kind] || ICONS.info}</i><span></span>`;
    el.querySelector('span').textContent = message;
    const root = ensureRoot();
    root.appendChild(el);
    setTimeout(() => el.remove(), 4000);
  }

  // Animated number counter for stat displays
  const countRuns = new WeakMap();
  function countUp(el, target, { suffix = '', duration = 900 } = {}) {
    const to = Number(target);
    if (!Number.isFinite(to)) { el.textContent = target ?? '—'; return; }

    // One counter per element: a second call must replace the first, never race it.
    const previous = countRuns.get(el);
    if (previous) {
      cancelAnimationFrame(previous.frame);
      clearTimeout(previous.timer);
      countRuns.delete(el);
    }

    // Never animate a negative value (an empty average used to flash as -1).
    const end = Math.max(0, to);
    if (end === 0 || duration <= 0) {
      el.textContent = `${Math.round(end)}${suffix}`;
      return;
    }

    const state = { frame: 0, timer: 0 };
    countRuns.set(el, state);
    const start = performance.now();
    function frame(now) {
      if (countRuns.get(el) !== state) return;
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3); // ease-out cubic
      el.textContent = `${Math.round(end * eased)}${suffix}`;
      if (p < 1) state.frame = requestAnimationFrame(frame);
      else {
        el.textContent = `${Math.round(end)}${suffix}`;
        countRuns.delete(el);
      }
    }
    state.frame = requestAnimationFrame(frame);
    // rAF is suspended in hidden/background tabs — never leave the counter at 0
    state.timer = setTimeout(() => {
      if (countRuns.get(el) === state) {
        el.textContent = `${Math.round(end)}${suffix}`;
        countRuns.delete(el);
      }
    }, duration + 80);
  }

  // Staggered reveal for children (adds .reveal with incremental delays)
  function reveal(selector, baseDelay = 0.05, step = 0.07) {
    document.querySelectorAll(selector).forEach((el, i) => {
      el.classList.add('reveal');
      el.style.setProperty('--d', `${(baseDelay + i * step).toFixed(2)}s`);
    });
  }

  // Ripple on every .btn (event delegation, works for injected buttons)
  function ripples() {
    document.addEventListener('pointerdown', (e) => {
      const btn = e.target.closest('.btn');
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height);
      const ripple = document.createElement('span');
      ripple.className = 'ripple';
      ripple.style.width = ripple.style.height = `${size}px`;
      ripple.style.left = `${e.clientX - rect.left - size / 2}px`;
      ripple.style.top = `${e.clientY - rect.top - size / 2}px`;
      btn.appendChild(ripple);
      setTimeout(() => ripple.remove(), 650);
    });
  }

  // escape user-provided text before it touches innerHTML (anti-XSS)
  function esc(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  ripples();
  return { toast, countUp, reveal, esc };
}
