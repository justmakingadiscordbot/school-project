// auth.js — handles the login & register forms with inline error feedback.
const showError = (msg) => {
  const el = document.getElementById('error');
  el.textContent = msg;
  el.hidden = false;
  // Re-trigger the shake animation
  el.style.animation = 'none';
  void el.offsetWidth;
  el.style.animation = '';
};

function redirectFor() {
  location.href = 'dashboard.html';
}

const loginForm = document.getElementById('login-form');
if (loginForm) {
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const data = await API.post('/auth/login', {
        email: document.getElementById('email').value,
        password: document.getElementById('password').value,
      });
      API.saveSession(data);
      API.toast(`Welcome back, ${data.user.name}!`, 'gold');
      redirectFor(data.user);
    } catch (err) {
      showError(err.message);
    }
  });
}

const registerForm = document.getElementById('register-form');
if (registerForm) {
  registerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const data = await API.post('/auth/register', {
        name: document.getElementById('name').value,
        email: document.getElementById('email').value,
        password: document.getElementById('password').value,
      });
      API.saveSession(data);
      API.toast(`Account created — welcome, ${data.user.name}!`, 'gold');
      redirectFor(data.user);
    } catch (err) {
      showError(err.message);
    }
  });
}
