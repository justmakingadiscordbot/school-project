// mascot.js — the reading eye above the login form.
// One inline SVG eye + book, animated entirely with CSS transforms:
//   · follows the pointer and watches the focused field
//   · blinks now and then
//   · closes while the password is revealed
//   · shakes "no" on a failed sign-in
//   · snaps its eyes shut with a red "!" when poked
//   · opens the book and flips pages on a successful sign-in
(() => {
  const mascot = document.getElementById('mascot');
  if (!mascot) return;
  const eye = mascot.querySelector('.mascot-eye');
  const note = document.getElementById('mascot-note');
  const userId = document.getElementById('userId');
  const password = document.getElementById('password');

  let focusTarget = null;
  let passwordVisible = false;
  let pokeTimer = null;
  let wrongTimer = null;
  let blinkTimer = null;

  const defaultNote = () =>
    passwordVisible
      ? 'I’m not looking — promise.'
      : 'Type your member ID and password. I’ll keep an eye out.';

  function setGaze(x, y) {
    eye.style.setProperty('--eye-x', `${x.toFixed(1)}px`);
    eye.style.setProperty('--eye-y', `${y.toFixed(1)}px`);
  }

  // ---- pointer following -------------------------------------------------
  function lookAt(clientX, clientY) {
    if (focusTarget || passwordVisible) return;
    const r = eye.getBoundingClientRect();
    if (!r.width) return;
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const dx = Math.max(-1, Math.min(1, (clientX - cx) / (window.innerWidth * 0.42)));
    const dy = Math.max(-1, Math.min(1, (clientY - cy) / (window.innerHeight * 0.55)));
    setGaze(dx * 13, dy * 7);
  }

  window.addEventListener('pointermove', (e) => lookAt(e.clientX, e.clientY), { passive: true });
  document.addEventListener('pointerleave', () => {
    if (!focusTarget && !passwordVisible) setGaze(0, 2);
  });

  // ---- watching the fields ----------------------------------------------
  function gazeForFocus() {
    if (passwordVisible) return setGaze(0, 2);
    if (focusTarget === userId) return setGaze(-9, 4);
    if (focusTarget === password) return setGaze(9, 4);
    setGaze(0, 2);
  }

  [userId, password].forEach((input) => {
    if (!input) return;
    input.addEventListener('focus', () => {
      focusTarget = input;
      gazeForFocus();
    });
    input.addEventListener('blur', () => {
      window.setTimeout(() => {
        if (document.activeElement !== userId && document.activeElement !== password) {
          focusTarget = null;
          gazeForFocus();
        }
      }, 120);
    });
    input.addEventListener('input', () => {
      if (passwordVisible && input === password) return;
      eye.classList.remove('is-typing');
      void eye.offsetWidth;
      eye.classList.add('is-typing');
      window.setTimeout(() => eye.classList.remove('is-typing'), 200);
    });
  });

  // ---- idle blinking -----------------------------------------------------
  function scheduleBlink() {
    blinkTimer = window.setTimeout(() => {
      if (!mascot.classList.contains('is-shy') && !mascot.classList.contains('is-angry') && !mascot.classList.contains('is-success')) {
        mascot.classList.add('is-blinking');
        window.setTimeout(() => mascot.classList.remove('is-blinking'), 150);
      }
      scheduleBlink();
    }, 3000 + Math.random() * 2800);
  }
  scheduleBlink();

  // ---- poke: angry shut, red "!", then reopen ---------------------------
  function poke() {
    if (mascot.classList.contains('is-angry') || mascot.classList.contains('is-success')) return;
    mascot.classList.remove('is-no', 'is-shy', 'is-blinking');
    mascot.classList.add('is-angry');
    note.textContent = 'Hey! I was reading that.';
    window.clearTimeout(pokeTimer);
    pokeTimer = window.setTimeout(() => {
      mascot.classList.remove('is-angry');
      note.textContent = defaultNote();
      gazeForFocus();
    }, 1150);
  }
  mascot.addEventListener('click', (e) => {
    if (e.target.closest('.pw-eye')) return;
    poke();
  });
  mascot.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      poke();
    }
  });

  // ---- public hooks used by auth.js -------------------------------------
  function setPasswordVisible(show) {
    passwordVisible = !!show;
    mascot.classList.toggle('is-shy', passwordVisible);
    if (passwordVisible) {
      note.textContent = 'I’m not looking — promise.';
      setGaze(0, 2);
    } else {
      note.textContent = defaultNote();
      gazeForFocus();
    }
  }

  function wrong() {
    mascot.classList.remove('is-angry', 'is-shy', 'is-success');
    mascot.classList.remove('is-no');
    void mascot.offsetWidth;
    mascot.classList.add('is-no');
    note.textContent = 'Hmm — that doesn’t match. Try again.';
    window.clearTimeout(wrongTimer);
    wrongTimer = window.setTimeout(() => {
      mascot.classList.remove('is-no');
      note.textContent = defaultNote();
    }, 1500);
  }

  // resolves once the book has finished opening — the caller then navigates
  function success() {
    return new Promise((resolve) => {
      window.clearTimeout(pokeTimer);
      window.clearTimeout(wrongTimer);
      window.clearTimeout(blinkTimer);
      mascot.classList.remove('is-no', 'is-angry', 'is-shy', 'is-blinking');
      mascot.classList.add('is-success');
      note.textContent = 'Welcome back — opening your portal…';
      document.body.classList.add('auth-success');
      setGaze(0, -5);
      window.setTimeout(resolve, 1100);
    });
  }

  // make the eye a real interactive control for keyboard/screen-reader users
  mascot.setAttribute('role', 'button');
  mascot.setAttribute('tabindex', '0');
  mascot.setAttribute('aria-label', 'Reading eye mascot — press Enter to poke it');

  window.spMascot = { setPasswordVisible, wrong, success, poke };
})();
