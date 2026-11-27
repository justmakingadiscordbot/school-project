// auth.js — login & register forms: inline error shake, password reveal, strength meter.

// already signed in? skip the form and go straight to the portal (or setup)
(async () => {
  if (!API.token()) return;
  try {
    const me = await API.get('/auth/me');
    redirectFor(me);
  } catch {
    API.clearSession(); // stale token — show the form normally
  }
})();

const showError = (msg) => {
  const el = document.getElementById('error');
  el.textContent = msg;
  el.hidden = false;
  // Re-trigger the shake animation
  el.style.animation = 'none';
  void el.offsetWidth;
  el.style.animation = '';
};

// signed-in accounts without a school go to the setup page to create or join one
function redirectFor(user) {
  location.href = user && user.school_id ? 'dashboard.html' : 'setup.html';
}

// password reveal — the eye button on every auth page
document.querySelectorAll('.pw-eye').forEach((btn) => {
  btn.addEventListener('click', () => {
    const input = document.getElementById(btn.dataset.pw);
    if (!input) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.classList.toggle('open', show);
    btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    // the eye above looks away while the password is visible
    if (window.spMascot) window.spMascot.setPasswordVisible(show);
  });
});

// password strength meter (register page)
const meter = document.getElementById('meter');
if (meter) {
  const note = document.getElementById('meter-note');
  const pwInput = document.getElementById('password');
  const labelFor = (score, hasValue) =>
    !hasValue ? '' :
    score === 0 ? 'Too short — use at least 6 characters' :
    score === 1 ? 'Weak — add numbers or a longer phrase' :
    score === 2 ? 'Good — decent protection' :
    'Strong — nice one';

  pwInput.addEventListener('input', () => {
    const v = pwInput.value;
    let score = 0;
    if (v.length >= 6) score += 1;
    if (v.length >= 9 && /\d/.test(v) && /[a-zA-Z]/.test(v)) score += 1;
    if (v.length >= 12 && /[^A-Za-z0-9]/.test(v)) score += 1;
    meter.dataset.score = v ? String(score) : '0';
    note.textContent = labelFor(score, v);
  });
}

// run a submit handler with the button showing its spinner
async function submitWithLoading(button, action) {
  button.classList.add('loading');
  button.disabled = true;
  try {
    await action();
  } finally {
    button.classList.remove('loading');
    button.disabled = false;
  }
}

const loginForm = document.getElementById('login-form');
if (loginForm) {
  loginForm.addEventListener('submit', (e) => {
    e.preventDefault();
    submitWithLoading(document.getElementById('login-go'), async () => {
      try {
        const data = await API.post('/auth/login', {
          userId: document.getElementById('userId').value,
          password: document.getElementById('password').value,
        });
        API.saveSession(data);
        API.toast(`Welcome back, ${data.user.name}!`, 'gold');
        // let the book open before the page changes
        if (window.spMascot) await window.spMascot.success();
        redirectFor(data.user);
      } catch (err) {
        if (window.spMascot) window.spMascot.wrong();
        showError(err.message);
      }
    });
  });
}

// one-click test accounts: a single toggle reveals one button per tier.
// Clicking a tier fills the real form and submits it, so the normal login path
// (API.post + saveSession + redirect) runs unchanged.
const taToggle = document.getElementById('ta-toggle');
if (taToggle && loginForm) {
  const taList = document.getElementById('ta-list');
  taToggle.addEventListener('click', () => {
    const open = taList.hidden;
    taList.hidden = !open;
    taToggle.classList.toggle('is-open', open);
    taToggle.setAttribute('aria-expanded', String(open));
  });

  taList.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-user]');
    if (!btn) return;
    document.getElementById('userId').value = btn.dataset.user;
    document.getElementById('password').value = btn.dataset.pass;
    loginForm.requestSubmit();
  });
}

const registerForm = document.getElementById('register-form');
if (registerForm) {
  registerForm.addEventListener('submit', (e) => {
    e.preventDefault();
    submitWithLoading(document.getElementById('reg-go'), async () => {
      try {
        const data = await API.post('/auth/register', {
          name: document.getElementById('name').value,
          email: document.getElementById('email').value,
          password: document.getElementById('password').value,
        });
        API.saveSession(data);
        API.toast(`Account created — welcome, ${data.user.name}!`, 'gold');
        redirectFor(data.user); // new accounts have no school yet → setup page
      } catch (err) {
        showError(err.message);
      }
    });
  });
}
