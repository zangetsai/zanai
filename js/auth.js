/* ZanAi — вход и регистрация через Google / Telegram через ваш backend (например, Render).
 *
 * Frontend (GitHub Pages) не может сам выполнить OAuth — нужен сервер, который:
 *   - принимает OAuth-колбэки Google/Telegram;
 *   - выдаёт одноразовый код или токен;
 *   - отдаёт профиль (имя, email, аватар, provider).
 *
 * Этот модуль общается с вашим API и хранит токен/профиль в localStorage
 * (ключ 'zanai:auth'). Локальное веб-поведение (чат, ключи, шифрование) не меняется:
 * вход нужен для отображения профиля и будущей синхронизации/привязки.
 *
 * КАК НАСТРОИТЬ:
 *   1. Укажите CONFIG.backend — адрес вашего сервера на Render (без слэша в конце).
 *   2. Если пути/формат отличаются от примеров — поправьте функции
 *      authorize(), exchange(), me(), logout() под ваш API.
 */
(function () {
  'use strict';
  const Z = window.Zan;
  const esc = Z.esc;

  // ============================================================
  //  КОНФИГУРАЦИЯ BACKEND — впишите свои значения
  // ============================================================
  const CONFIG = {
    // Базовый адрес вашего API (Render-сервер), напр. 'https://zewai.onrender.com'
    backend: '',
    // Пути эндпоинтов (относительно backend). Поправьте под ваш сервер.
    endpoints: {
      // Начало OAuth: возвращает { url } — куда перевести браузер (страница Google/Telegram).
      authorize: '/auth/google',
      // Обмен кода на токен: возвращает { token, user } или { accessToken, ... }.
      // Поле для кода и имя токена задаются ниже (codeField/tokenField).
      exchange: '/auth/callback',
      // Профиль по токену: GET, возвращает { user: {...} }.
      me: '/auth/me',
      // Выход: POST. Может быть пустым (''), если у сервера нет такого эндпоинта.
      logout: '/auth/logout'
    },
    // Названия полей в query при возврате из Google/Telegram.
    // Обычно Google/Telegram возвращают ?code=... (или ?authorization_code=...).
    codeField: 'code',
    // Какие поля ответа exchange считать токеном и профилем.
    tokenPath: 'token',        // путь к токену (точкой: 'accessToken' → accessToken)
    userPath: 'user',          // путь к профилю
    meUserPath: 'user'         // где профиль в ответе /auth/me
  };

  const STORE_KEY = 'zanai:auth';
  const state = loadState();

  // Позволяет переопределить конфиг из вне (для тестов и подстройки без правки файла):
  // window.ZAN_AUTH_CONFIG = { backend: 'https://...', endpoints: {...} } до загрузки страницы.
  if (window.ZAN_AUTH_CONFIG && typeof window.ZAN_AUTH_CONFIG === 'object') {
    if (window.ZAN_AUTH_CONFIG.backend) CONFIG.backend = window.ZAN_AUTH_CONFIG.backend;
    if (window.ZAN_AUTH_CONFIG.endpoints && typeof window.ZAN_AUTH_CONFIG.endpoints === 'object') {
      CONFIG.endpoints = Object.assign({}, CONFIG.endpoints, window.ZAN_AUTH_CONFIG.endpoints);
    }
  }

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

  function getPath(obj, path) {
    if (!path) return undefined;
    return String(path).split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
  }

  const authUrl = () => String(CONFIG.backend || '').replace(/\/+$/, '');

  async function api(path, opts = {}) {
    const base = authUrl();
    if (!base) throw new Error('Auth: не задан адрес backend (js/auth.js → CONFIG.backend)');
    const url = base + path;
    const headers = { ...(opts.headers || {}) };
    if (state.token) headers['Authorization'] = 'Bearer ' + state.token;
    if (opts.json !== false) headers['Content-Type'] = 'application/json';
    const res = await fetch(url, {
      method: opts.method || 'GET',
      headers,
      body: opts.json === false ? opts.body : (opts.body ? JSON.stringify(opts.body) : undefined)
    });
    let data = null;
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) {
      const msg = (data && (data.error || data.message)) || ('HTTP ' + res.status);
      const e = new Error(msg); e.status = res.status; e.data = data;
      throw e;
    }
    return data;
  }

  // Начало OAuth у выбранного провайдера: получаем URL и открываем его
  async function authorize(provider) {
    const base = authUrl();
    if (!base) throw new Error('Auth: не задан адрес backend (js/auth.js → CONFIG.backend)');
    // 1) пробуем через API (сервер вернёт url)
    let url = '';
    try {
      const res = await fetch(base + CONFIG.endpoints.authorize, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider }) });
      if (res.ok) {
        const d = await res.json().catch(() => ({}));
        url = (d && (d.url || d.authUrl || d.redirect)) || '';
      }
    } catch (e) {}
    // 2) запасной вариант: прямой переход на сервер (GET) — сервер сам редиректит на Google/Telegram
    if (!url) {
      url = base + CONFIG.endpoints.authorize + '?provider=' + encodeURIComponent(provider);
    }
    window.location.href = url;
    return { opening: true, url };
  }

  // Обработка возврата с Google/Telegram: достать code из query и обменять на токен
  async function handleCallback() {
    const qs = new URLSearchParams(window.location.search);
    const code = qs.get(CONFIG.codeField);
    if (!code) return { handled: false };
    // убираем параметр из адреса, чтобы не светить код
    if (window.history && window.history.replaceState) {
      qs.delete(CONFIG.codeField);
      window.history.replaceState(null, '', window.location.pathname + (qs.toString() ? '?' + qs.toString() : '') + window.location.hash);
    }
    if (!authUrl()) return { handled: true, error: 'Auth: не задан адрес backend (js/auth.js → CONFIG.backend)' };
    try {
      const d = await api(CONFIG.endpoints.exchange, {
        method: 'POST',
        body: { [CONFIG.codeField]: code, provider: qs.get('provider') || '' }
      });
      const token = getPath(d, CONFIG.tokenPath);
      let user = getPath(d, CONFIG.userPath) || (typeof d.user === 'string' ? { name: d.user } : null);
      if (typeof user === 'string') user = null;
      if (token) state.token = token;
      if (user) state.user = user;
      saveState();
      applyProfile();
      return { handled: true, user: state.user };
    } catch (e) {
      console.error('auth callback error:', e);
      return { handled: true, error: e.message };
    }
  }

  async function refreshMe() {
    const base = authUrl();
    if (!base || !state.token || !CONFIG.endpoints.me) return null;
    try {
      const d = await api(CONFIG.endpoints.me, { method: 'GET' });
      state.user = getPath(d, CONFIG.meUserPath) || state.user;
      saveState();
      applyProfile();
      return state.user;
    } catch (e) {
      if (e.status === 401) { state.token = ''; state.user = null; saveState(); applyProfile(); }
      return null;
    }
  }

  async function logout() {
    const base = authUrl();
    const old = state.token;
    if (base && old && CONFIG.endpoints.logout) {
      try { await api(CONFIG.endpoints.logout, { method: 'POST', json: false, body: '' }); } catch (e) {}
    }
    state.token = ''; state.user = null; saveState();
    applyProfile();
    return {};
  }

  function applyProfile() {
    const user = state && state.user;
    if (user && typeof user === 'object' && user.name) {
      const u = {
        name: user.name || 'Профиль',
        email: user.email || (user.username ? '@' + user.username : 'Аккаунт'),
        avatar: user.avatar || user.picture || user.photo_url || '',
        provider: (user.provider || 'backend')
      };
      setProfileSafe(u);
    } else if (Z.profile && Z.profile.backendBound) {
      setProfileSafe(null);
    }
  }

  // Не переопределяем Z.setProfile из profile.js — используем его через обёртку,
  // а себе сохраняем исходную реализацию до загрузки auth.js.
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
    get session() { return { token: state.token, user: state.user }; },
    get loggedIn() { return !!(state.token && state.user); },
    authorize, handleCallback, refreshMe, logout,
    authorizeGoogle: () => authorize('google'),
    authorizeTelegram: () => authorize('telegram')
  };

  // Обрабатываем возврат с OAuth сразу при загрузке
  if (document.readyState === 'complete') { Z.auth.handleCallback(); }
  else window.addEventListener('load', () => Z.auth.handleCallback());

  // Если уже есть сохранённый профиль — показываем его в сайдбаре после загрузки
  window.addEventListener('load', () => {
    if (state && state.user && state.user.name) applyProfile();
  });
})();
