// auth.js — handles the login & register forms.
const showError = (msg) => {
  const el = document.getElementById('error');
  el.textContent = msg;
  el.hidden = false;
};

function redirectFor(user) {
  // Everyone lands on the dashboard after auth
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
      redirectFor(data.user);
    } catch (err) {
      showError(err.message);
    }
  });
}
