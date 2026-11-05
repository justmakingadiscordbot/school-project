// api.js — single API client module for every page.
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

  const get = (p) => request(p);
  const post = (p, body) => request(p, { method: 'POST', body });
  const patch = (p, body) => request(p, { method: 'PATCH', body });
  const del = (p) => request(p, { method: 'DELETE' });

  return { get, post, patch, del, user, token, saveSession, clearSession, requireLogin };
})();
