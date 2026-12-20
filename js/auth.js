/* ZanAi — вход и регистрация через ваш backend (ZanCode Auth: zancode-auth.onrender.com).
 *
 * Frontend (GitHub Pages) не может сам выполнить OAuth — запросы идут к вашему
 * серверу авторизации. Этот модуль:
 *   - вызывает /api/auth/google/start → получает url Google и открывает его;
 *   - после входа сервер редиректит обратно на ZanAi с ?session=<token>;
 *   - сохраняет токен/профиль в localStorage ('zanai:auth');
 *   - GET /api/auth/me возвращает профиль вошедшего.
 *
 * ВАЖНО: сервер должен отдавать CORS-заголовки (Access-Control-Allow-Origin),
 * иначе браузер на GitHub Pages заблокирует запросы. См. РАЗДЕЛ «CORS» ниже.
 *
 * Чтобы включить бэкенд — укажите CONFIG.backend (адрес сервера) и при желании
 * поправьте endpoints/форматы под свой API.
 */
(function () {
  'use strict';
  const Z = window.Zan;
  const esc = Z.esc;

  // ============================================================
  //  КОНФИГУРАЦИЯ BACKEND — впишите адрес своего сервера
  // ============================================================
  const CONFIG = {
    // Базовый адрес вашего API авторизации (без слэша в конце)
    backend: 'https://zancode-auth.onrender.com',

    // Пути эндпоинтов (относительно backend)
    endpoints: {
      // Начало Google OAuth (web): POST { client:'web' } → { url } (редирект на Google)
      googleStart: '/api/auth/google/start',
      // Возврат после входа: сервер редиректит на ZanAi с ?session=<token>.
      // (сервер также отдаёт готовую страницу /oauth/done)
      // Профиль по токену: GET с Authorization: Bearer <token> → объект пользователя
      me: '/api/auth/me',
      // Выход: POST
      logout: '/api/auth/logout'
    },

    // Параметр в query, где сервер передаёт токен после входа
    sessionField: 'session',

    // Браузерный маршрут Google (полная страница-редирект, используется вместо прямого fetch)
    // true  — открываем url через window.location (нужно, чтобы сервер потом вернул ?session на ZanAi)
    // false — используем api fetch (требует CORS и подходит, если бэкенд настроен на веб)
    googleViaRedirect: true
  };

  // Позволяет переопределить конфиг извне (для тестов и подстройки без правки файла):
  // window.ZAN_AUTH_CONFIG = { backend: 'https://...', endpoints: {...} } до загрузки страницы.
  if (window.ZAN_AUTH_CONFIG && typeof window.ZAN_AUTH_CONFIG === 'object') {
    if ('backend' in window.ZAN_AUTH_CONFIG) CONFIG.backend = String(window.ZAN_AUTH_CONFIG.backend || '');
    if (window.ZAN_AUTH_CONFIG.endpoints && typeof window.ZAN_AUTH_CONFIG.endpoints === 'object') {
      CONFIG.endpoints = Object.assign({}, CONFIG.endpoints, window.ZAN_AUTH_CONFIG.endpoints);
    }
    if (window.ZAN_AUTH_CONFIG.sessionField) CONFIG.sessionField = window.ZAN_AUTH_CONFIG.sessionField;
  }

  const STORE_KEY = 'zanai:auth';
  const state = loadState();
  const TOKEN_KEY = 'zancode.session';

  function loadState() {
    try {
      const v = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (v && typeof v === 'object') return v;
    } catch (e) {}
    return { token: '', user: null };
  }
  function saveState() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {}
  }

  const authUrl = () => String(CONFIG.backend || '').replace(/\/+$/, '');

  async function api(path, opts = {}) {
    const base = authUrl();
    if (!base) throw new Error('Auth: не задан адрес backend (js/auth.js → CONFIG.backend)');
    const url = base + path;
    const headers = { ...(opts.headers || {}) };
    const tok = state.token || localStorage.getItem(TOKEN_KEY);
    if (tok) headers['Authorization'] = 'Bearer ' + tok;
    if (opts.json !== false) headers['Content-Type'] = 'application/json';
    const res = await fetch(url, {
      method: opts.method || 'GET',
      headers,
      body: opts.json === false ? opts.body : (opts.body ? JSON.stringify(opts.body) : undefined)
    });
    let data = null;
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) {
      const msg = (data && (data.detail || data.error || data.message)) || ('HTTP ' + res.status);
      const e = new Error(typeof msg === 'string' ? msg : 'Auth error'); e.status = res.status; e.data = data;
      throw e;
    }
    return data;
  }

  // Начало Google OAuth
  async function authorizeGoogle() {
    const base = authUrl();
    if (!base) throw new Error('Auth: не задан адрес backend (js/auth.js → CONFIG.backend)');
    // вариант через /web/ клиент: serverny возвращает url
    if (CONFIG.googleViaRedirect) {
      // получаем url через прямой fetch (на время, пока CORS не починен — просто откроем url)
      let url = '';
      try {
        const r = await fetch(base + CONFIG.endpoints.googleStart, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client: 'web' }) });
        if (r.ok) { const d = await r.json().catch(() => ({})); url = (d && d.url) || ''; }
      } catch (e) { /* CORS может блокировать — тогда пробуем полный редирект */ }
      if (!url) url = base + CONFIG.endpoints.googleStart + '?client=web';
      window.location.href = url;
      return { opening: true, url };
    }
    // вариант через fetch-API (требует CORS)
    const d = await api(CONFIG.endpoints.googleStart, { method: 'POST', body: { client: 'web' } });
    if (d && d.url) { window.location.href = d.url; return { opening: true, url: d.url }; }
    throw new Error('Auth: сервер не вернул url для Google');
  }

  const authorizeTelegram = null; // бэкенд Telegram пока не поддерживает

  // Обработка возврата с Google: достать ?session= из query и сохранить
  async function handleCallback() {
    const qs = new URLSearchParams(window.location.search);
    const session = qs.get(CONFIG.sessionField);
    if (!session) return { handled: false };
    localSetToken(session);
    // убираем параметр из адреса
    if (window.history && window.history.replaceState) {
      qs.delete(CONFIG.sessionField);
      window.history.replaceState(null, '', window.location.pathname + (qs.toString() ? '?' + qs.toString() : '') + window.location.hash);
    }
    try {
      const user = await api(CONFIG.endpoints.me, { method: 'GET' });
      state.token = session; state.user = user; saveState();
      applyProfile();
      return { handled: true, user };
    } catch (e) {
      console.error('auth me error:', e);
      return { handled: true, error: e.message };
    }
  }

  async function refreshMe() {
    if (!state.token && !localStorage.getItem(TOKEN_KEY)) return null;
    try {
      const user = await api(CONFIG.endpoints.me, { method: 'GET' });
      state.token = state.token || localStorage.getItem(TOKEN_KEY); state.user = user; saveState();
      applyProfile();
      return user;
    } catch (e) {
      if (e.status === 401) { state.token = ''; state.user = null; saveState(); }
      return null;
    }
  }

  async function logout() {
    try { if (authUrl()) await api(CONFIG.endpoints.logout, { method: 'POST', json: false, body: '' }); } catch (e) {}
    state.token = ''; state.user = null; saveState();
    localStorage.removeItem(TOKEN_KEY);
    applyProfile();
    return {};
  }

  function localGetToken() { return state.token || localStorage.getItem(TOKEN_KEY) || ''; }
  function localSetToken(t) { try { localStorage.setItem(TOKEN_KEY, t); } catch (e) {} }

  function applyProfile() {
    const user = state && state.user;
    if (user && typeof user === 'object' && (user.name || user.email)) {
      const u = {
        name: user.name || user.email || 'Профиль',
        email: user.email || (user.username ? '@' + user.username : 'Аккаунт'),
        avatar: user.avatar || user.picture || user.photo_url || '',
        provider: (user.provider || 'backend')
      };
      setProfileSafe(u);
    } else if (Z.profile && Z.profile.backendBound) {
      setProfileSafe(null);
    }
  }

  const origSetProfile = typeof Z.setProfile === 'function' ? Z.setProfile : null;
  function setProfileSafe(user) {
    if (origSetProfile) origSetProfile(user);
    else Z.profile = user && typeof user === 'object' ? user : null;
  }

  // ============================================================
  //  Публичный интерфейс
  // ============================================================
  Z.auth = {
    config: CONFIG,
    get session() { return { token: localGetToken(), user: state.user }; },
    get loggedIn() { return !!(localGetToken() && state.user); },
    authorize: authorizeGoogle,
    authorizeGoogle, authorizeTelegram,
    handleCallback, refreshMe, logout
  };

  // Обрабатываем возврат с OAuth сразу при загрузке
  if (document.readyState === 'complete') { Z.auth.handleCallback(); }
  else window.addEventListener('load', () => Z.auth.handleCallback());

  // Если уже есть профиль — показываем его в сайдбаре после загрузки
  window.addEventListener('load', () => {
    if (state && state.user && state.user.name) applyProfile();
  });
})();
