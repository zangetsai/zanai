/* ZanAi — веб-бэкенд для браузера (PWA, iPhone/Safari/Chrome)
 * Полный функционал чата: провайдеры, модели, стриминг, сессии,
 * шифрование API-ключей (AES-GCM + PBKDF2), облачный релей для обхода CORS.
 * API совместим с bridge.js: Z.api, Z.on, Z.fire, Z.state, Z.settings, ...
 */
(function () {
  'use strict';

  const Z = (window.ZanAi = window.Zan = Object.assign({}, window.Zan, {
    NAME: 'ZanAi',
    SITE: 'https://zangetsai.github.io/'
  }));
  const listeners = new Map();
  const pending = new Map();
  let seq = 1;

  if (!Z.api) Z.api = async function () { throw new Error('ZanAi bridge не инициализирован'); };
  const _origApi = Z.api;

  // ============================================================
  //  Глобальные объекты состояния (если state.js ещё не задал)
  // ============================================================
  if (!Z.state) Z.state = { settings: {}, providers: [], sessions: [], mcpServers: [], transfers: [] };
  if (!Array.isArray(Z.plugins)) Z.plugins = [];
  if (!Array.isArray(Z.commands)) Z.commands = [];
  if (!Array.isArray(Z.mcpStatuses)) Z.mcpStatuses = [];
  Z.info = Object.assign({ version: '1.0.0-web', platform: 'web', name: 'ZanAi' }, Z.info);
  Z.uiPlugins = Z.uiPlugins || [];

  // ============================================================
  //  События
  // ============================================================
  if (!Z.on) Z.on = function (type, fn) {
    if (!listeners.has(type)) listeners.set(type, []);
    listeners.get(type).push(fn);
    return () => Z.off(type, fn);
  };
  if (!Z.off) Z.off = function (type, fn) {
    const arr = listeners.get(type);
    if (!arr) return;
    const i = arr.indexOf(fn);
    if (i >= 0) arr.splice(i, 1);
  };
  Z.fire = function (type, data) {
    const arr = listeners.get(type);
    if (!arr) return;
    // как в нативном bridge: в событие всегда добавляется его тип (ev.type)
    const payload = (data && typeof data === 'object') ? Object.assign({}, data, { type: data.type || type }) : data;
    for (const fn of arr.slice()) {
      try { fn(payload); } catch (e) { console.error('listener ' + type, e); }
    }
  };

  // ============================================================
  //  Утилиты шифрования (AES-GCM + PBKDF2, 150k итераций)
  // ============================================================
  const CRYPTO = {
    async deriveKey(password, salt) {
      const enc = new TextEncoder();
      const baseKey = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
      return crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' },
        baseKey,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
      );
    },
    async encrypt(data, password) {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const key = await this.deriveKey(password, salt);
      const enc = new TextEncoder();
      const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(data));
      return { salt: Array.from(salt), iv: Array.from(iv), ct: Array.from(new Uint8Array(ciphertext)) };
    },
    async decrypt(obj, password) {
      const key = await this.deriveKey(password, new Uint8Array(obj.salt));
      const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(obj.iv) }, key, new Uint8Array(obj.ct));
      return new TextDecoder().decode(decrypted);
    }
  };

  // ============================================================
  //  Хранилище (localStorage + IndexedDB для больших данных)
  // ============================================================
  const PREFIX = 'zanai:';
  const STORAGE = {
    async get(key) {
      const v = localStorage.getItem(PREFIX + key);
      return v ? JSON.parse(v) : null;
    },
    async set(key, value) {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    },
    async remove(key) {
      localStorage.removeItem(PREFIX + key);
    },
    async clear() {
      Object.keys(localStorage).filter(k => k.startsWith(PREFIX)).forEach(k => localStorage.removeItem(k));
    }
  };

  // ============================================================
  //  Мастер-пароль для шифрования ключей
  // ============================================================
  let masterPassword = null;
  let cryptoReady = false;

  function passwordManager() {
    return {
      async ensure() {
        if (masterPassword) return masterPassword;
        const stored = await STORAGE.get('master_key_hash');
        if (stored) {
          const pw = await Z.prompt(
            'Мастер-пароль ZanAi',
            'Введите мастер-пароль, которым зашифрованы ваши API-ключи.',
            '', 'Мастер-пароль', true
          );
          if (pw === null) throw new Error('Мастер-пароль не введён');
          if (!pw) {
            const again = await Z.prompt(
              'Мастер-пароль ZanAi',
              'Пустой пароль не подойдёт. Введите мастер-пароль:',
              '', 'Мастер-пароль', true
            );
            if (!again) throw new Error('Мастер-пароль не введён');
            return this._set(again);
          }
          const test = await STORAGE.get('test_enc');
          if (test) {
            try { await CRYPTO.decrypt(test, pw); }
            catch (e) { throw new Error('Неверный мастер-пароль'); }
          }
          masterPassword = pw; cryptoReady = true;
          return pw;
        }
        const pw = await Z.prompt(
          'Создайте мастер-пароль',
          'ZanAi зашифрует все API-ключи этим паролем (AES-GCM). Его невозможно восстановить, если вы его забудете.',
          '', 'Придумайте пароль', true
        );
        if (pw === null || !pw) throw new Error('Мастер-пароль не задан');
        const confirm = pw && (await Z.prompt('Подтвердите пароль', 'Повторите мастер-пароль, чтобы не ошибиться:', '', 'Повторите пароль', true));
        if (confirm !== pw) throw new Error('Пароли не совпадают');
        return this._set(pw);
      },
      async _set(pw) {
        masterPassword = pw; cryptoReady = true;
        const testEnc = await CRYPTO.encrypt('test', pw);
        await STORAGE.set('test_enc', testEnc);
        await STORAGE.set('master_key_hash', 'set');
        return pw;
      },
      clear() { masterPassword = null; cryptoReady = false; }
    };
  }
  const SESSION = passwordManager();

  // ============================================================
  //  Загрузка/сохранение состояния
  // ============================================================
  async function loadState() {
    try {
      const saved = await STORAGE.get('state');
      if (saved) {
        Z.state = saved;
        if (!Z.state.settings) Z.state.settings = {};
        if (!Array.isArray(Z.state.providers)) Z.state.providers = [];
        if (!Array.isArray(Z.state.sessions)) Z.state.sessions = [];
        if (!Array.isArray(Z.state.mcpServers)) Z.state.mcpServers = [];
        if (!Array.isArray(Z.state.transfers)) Z.state.transfers = [];
        sanitizeProviderKeys();
      }
      if (Z.applySettings) Z.applySettings();
      Z.fire('state.changed', Z.state);
    } catch (e) {
      console.error('loadState error:', e);
    }
  }

  async function saveState() {
    sanitizeProviderKeys();
    try {
      await STORAGE.set('state', Z.state);
    } catch (e) {
      console.error('saveState error:', e);
    }
  }

  // Убирает открытые ключи из состояния (в зашифрованное хранилище)
  function sanitizeProviderKeys() {
    const providers = Array.isArray(Z.state.providers) ? Z.state.providers : [];
    for (const p of providers) {
      if (p && typeof p.apiKey === 'string' && p.apiKey) {
        p.hasKey = true;
        // синхронно запомнить для отложенного шифрования
        (async () => { try { await encryptKey(p.id, p.apiKey); } catch (e) { console.error('encrypt key', e); } })();
        delete p.apiKey;
      }
    }
  }

  Z.saveState = saveState;
  Z.saveSettings = async function (patch) {
    if (!patch) return Z.state;
    Z.state.settings = Object.assign({}, Z.state.settings, patch);
    if (Z.applySettings) Z.applySettings();
    await saveState();
    return Z.state;
  };
  Z.settings = function () { return (Z.state && Z.state.settings) || {}; };

  // ============================================================
  //  API-ключи: зашифрованное хранилище
  // ============================================================
  async function getKeyStore() {
    await SESSION.ensure();
    const stored = await STORAGE.get('keys');
    return stored || {};
  }
  async function setKeyStore(store) {
    await SESSION.ensure();
    await STORAGE.set('keys', store);
  }
  async function encryptKey(providerId, apiKey) {
    const store = await getKeyStore();
    const encrypted = await CRYPTO.encrypt(apiKey, masterPassword);
    store[providerId] = encrypted;
    await setKeyStore(store);
  }
  async function decryptKey(providerId) {
    const store = await getKeyStore();
    const obj = store[providerId];
    if (!obj) return null;
    try { return await CRYPTO.decrypt(obj, masterPassword); }
    catch (e) { return null; }
  }
  async function removeKey(providerId) {
    const store = await getKeyStore();
    delete store[providerId];
    await setKeyStore(store);
  }

  Z.getProviderKey = async function (providerId) {
    const p = Z.providerById(providerId);
    if (!p) return null;
    if (Z.isLocalUrl(p.baseUrl)) return ''; // локальные серверы не требуют ключа
    return decryptKey(providerId);
  };

  // ============================================================
  //  Облачный релей (Cloudflare Worker) — обход CORS для OpenAI/Claude
  // ============================================================
  function relayFor(urlStr) {
    const relay = String(Z.settings().relayUrl || '').trim().replace(/\/+$/, '');
    if (!relay) return null;
    let u;
    try { u = new URL(urlStr); } catch (e) { return null; }
    const host = u.host; // api.openai.com / openrouter.ai/api (host: origin)
    const out = relay + u.pathname + u.search;
    return { url: out, headers: { 'X-Target-Host': host }, relay: true };
  }

  function applyRelay(urlStr, headers) {
    const r = relayFor(urlStr);
    if (!r) return { url: urlStr, headers };
    const h = Object.assign({}, headers || {}, r.headers);
    const token = String(Z.settings().relayToken || '').trim();
    if (token) h['X-Relay-Token'] = token;
    // origin — исходный, чтобы серверы видели корректный host в заголовках
    delete h['Origin'];
    return { url: r.url, headers: h };
  }

  // ============================================================
  //  Провайдеры: шаблоны и списки моделей
  // ============================================================
  const PROVIDER_DEFAULTS = {
    openai: { path: '/chat/completions', headers: { 'Authorization': 'Bearer {key}', 'Content-Type': 'application/json' } },
    anthropic: { path: '/v1/messages', headers: { 'x-api-key': '{key}', 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' } },
    gemini: { path: '/models/{model}:streamGenerateContent?key={key}', headers: { 'Content-Type': 'application/json' } }
  };

  async function fetchModels(provider) {
    const key = await Z.getProviderKey(provider.id);
    const base = provider.baseUrl.replace(/\/+$/, '');
    const type = provider.type || 'openai';
    const def = PROVIDER_DEFAULTS[type] || PROVIDER_DEFAULTS.openai;

    try {
      let url, headers;
      if (type === 'gemini') {
        url = base + def.path.replace('{key}', key).replace('{model}', '');
        headers = def.headers;
      } else {
        url = base + def.path;
        headers = Object.fromEntries(Object.entries(def.headers).map(([k, v]) => [k, v.replace('{key}', key)]));
      }
      const pr = applyRelay(url, headers);
      const res = await fetch(pr.url, { method: 'GET', headers: pr.headers });
      if (!res.ok) throw new Error(res.status + ' ' + res.statusText);
      const data = await res.json();
      let models = [];
      if (type === 'openai' || type === 'anthropic' || type === 'custom') {
        models = (data.data || data.models || []).map(m => m.id || m.name).filter(Boolean);
      } else if (type === 'gemini') {
        models = (data.models || []).map(m => (m.name ? m.name.replace('models/', '') : '')).filter(Boolean);
      }
      return models.filter(m => !m.includes('embedding') && !m.includes('moderation') && !m.includes('tts') && !m.includes('realtime'));
    } catch (e) {
      console.error('fetchModels error:', e);
      throw e;
    }
  }

  // ============================================================
  //  Чат: нестриминг и стриминг (+ отмена через AbortController)
  // ============================================================
  async function chatRequest(payload, signal, builtinEntry) {
    const { providerId } = payload;
    const entry = builtinEntry || null;
    const provider = entry ? null : Z.providerById(providerId);
    if (!entry && !provider) throw new Error('Провайдер не найден');

    let key, base, type, model;
    if (entry) {
      // Встроенный провайдер: параметры берём из записи цепочки
      key = entry.apiKey || '';
      base = String(entry.baseUrl || '').replace(/\/+$/, '');
      type = entry.type || 'openai';
      model = entry.model;
    } else {
      key = await Z.getProviderKey(providerId);
      base = provider.baseUrl.replace(/\/+$/, '');
      type = provider.type || 'openai';
      model = payload.model;
    }
    const def = PROVIDER_DEFAULTS[type] || PROVIDER_DEFAULTS.openai;
    const s = Z.settings() || {};
    const temperature = Number.isFinite(Number(s.temperature)) ? Number(s.temperature) : 0.7;
    const maxTokens = Number.isFinite(Number(s.maxTokens)) ? Number(s.maxTokens) : 8192;
    const systemPrompt = String(s.systemPrompt || '').trim();

    // Формируем историю сообщений (системный промпт добавляется отдельно)
    const history = (payload.messages && payload.messages.length) ? payload.messages.slice() : [{ role: 'user', content: payload.text || '' }];
    if (systemPrompt) {
      history.unshift({ role: 'system', content: systemPrompt });
    }
    // Встроенный провайдер: фиксированная идентичность (zan 1.0.0 / ZanGet Group)
    if (entry && Z.builtin && Z.builtin.identityPrompt) {
      history.unshift({ role: 'system', content: Z.builtin.identityPrompt() });
    }
    if (history[history.length - 1] && (payload.text || payload.text === '')) {
      // если текст передан отдельно — обновляем последнее пользовательское сообщение
    }
    if (payload.images && payload.images.length) {
      const lastUser = history.filter(m => m.role === 'user').pop();
      if (lastUser) lastUser.content = [
        { type: 'text', text: lastUser.content },
        ...payload.images.map(img => ({ type: 'image_url', image_url: { url: typeof img === 'string' ? img : img.dataUrl || img.url } }))
      ];
    }

    const historyFinal = history.filter(m => m && m.role); // сохраняем системный первым элементом
    let url, headers, body;
    if (type === 'gemini') {
      url = base + '/models/' + model + ':streamGenerateContent?key=' + encodeURIComponent(key || '');
      headers = { 'Content-Type': 'application/json' };
      const sysIdx = historyFinal.findIndex(m => m.role === 'system');
      const systemInstruction = sysIdx >= 0 ? historyFinal[sysIdx].content : undefined;
      const contents = historyFinal.filter(m => m.role !== 'system').map(m => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: Array.isArray(m.content) ? m.content : [{ text: m.content }]
      }));
      body = JSON.stringify({
        ...(systemInstruction ? { systemInstruction: { parts: [{ text: systemInstruction }] } } : {}),
        contents,
        generationConfig: { maxOutputTokens: maxTokens, temperature }
      });
    } else if (type === 'anthropic') {
      url = base + '/v1/messages';
      headers = { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' };
      const sysIdx = historyFinal.findIndex(m => m.role === 'system');
      const system = sysIdx >= 0 ? historyFinal[sysIdx].content : undefined;
      const userMsgs = historyFinal.filter(m => m.role !== 'system').map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content }));
      body = JSON.stringify({
        model,
        max_tokens: maxTokens,
        temperature,
        ...(system ? { system } : {}),
        messages: userMsgs
      });
    } else {
      // OpenAI-совместимый
      url = base + '/chat/completions';
      headers = { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' };
      body = JSON.stringify({ model, messages: historyFinal, temperature, max_tokens: maxTokens, stream: true });
    }

    let pr;
    if (entry) {
      // Встроенная запись: напрямую, если у провайдера есть CORS, либо через релей
      let relayUrl = '';
      if (entry.relay && Z.builtin && Z.builtin.relayUrl) relayUrl = Z.builtin.relayUrl(entry);
      if (entry.relay) {
        if (!relayUrl) {
          const e = new Error('Для встроенной модели нужен CORS-релей: укажите relayUrl в js/builtin.js (см. worker/relay-worker.js) или в «Настройки → Провайдеры → Облачный релей»');
          e.status = 0; e.body = 'relay missing';
          throw e;
        }
        let u = null;
        try { u = new URL(url); } catch (e) { u = null; }
        if (u) {
          // путь и query передаём заголовком, чтобы релей был обычной функцией без
          // динамических маршрутов (Vercel и др. так надёжнее)
          const h = Object.assign({}, headers, {
            'X-Target-Host': u.host,
            'X-Target-Path': u.pathname + u.search
          });
          const token = Z.builtin.relayToken ? Z.builtin.relayToken() : '';
          if (token) h['X-Relay-Token'] = token;
          delete h['Origin'];
          pr = { url: relayUrl, headers: h };
        } else {
          pr = { url, headers };
        }
      } else {
        pr = { url, headers };
      }
    } else {
      pr = applyRelay(url, headers);
    }
    const res = await fetch(pr.url, {
      method: 'POST',
      headers: pr.headers,
      body,
      signal: signal || undefined
    });
    if (!res.ok) {
      const err = await res.text().catch(() => '');
      let msg = res.status + ' ' + (err || res.statusText);
      // понятные подсказки
      if (res.status === 401 || res.status === 403) msg = 'Неверный API-ключ (401/403). Проверьте ключ провайдера в «Настройки → Провайдеры».';
      else if (res.status === 404 || res.status === 400) msg = 'Модель не найдена или адрес неверен (' + res.status + '). Проверьте модель и базовый URL.';
      else if (res.status === 429) msg = 'Превышен лимит запросов (429). Подождите или проверьте баланс API.';
      else if (res.status === 402) msg = 'Закончился баланс или лимит API (402).';
      const e = new Error(msg);
      e.status = res.status; e.body = err || '';
      throw e;
    }
    return res;
  }

  // Чтение SSE-потока ответа (общее для обычных и встроенных провайдеров)
  async function* readSseStream(response) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        if (line.startsWith('data: ')) {
          const data = line.slice(6).trim();
          if (data === '[DONE]') { return; }
          try {
            const parsed = JSON.parse(data);
            yield parsed;
          } catch (e) { /* ignore */ }
        }
      }
    }
  }

  async function* chatStream(payload, signal) {
    const isBuiltin = payload.providerId === '__builtin__';
    const builtin = isBuiltin && Z.builtin && Z.builtin.available() ? Z.builtin : null;
    if (!builtin) {
      const response = await chatRequest(payload, signal);
      yield* readSseStream(response);
      return;
    }

    // Вопрос об идентичности модели: отвечаем фиксированной фразой, без запроса к API
    const lastUser = (payload.messages || []).slice().reverse().find((m) => m && m.role === 'user');
    const question = (lastUser && typeof lastUser.content === 'string') ? lastUser.content : (payload.text || '');
    const canned = builtin.identityAnswer ? builtin.identityAnswer(question) : '';
    if (canned) {
      yield { choices: [{ delta: { content: canned } }] };
      return;
    }

    // Встроенный провайдер: перебираем цепочку моделей, пока какая-нибудь не ответит
    const entries = builtin.candidates(payload.model);
    if (!entries.length) throw new Error('Встроенный провайдер не настроен');
    let lastErr = null;
    let announced = payload.model || '';
    const notify = (info) => { if (typeof payload.__onSwitch === 'function') { try { payload.__onSwitch(info); } catch (e) {} } };

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (signal && signal.aborted) { const a = new Error('Генерация остановлена'); a.name = 'AbortError'; throw a; }
      let yielded = false;
      try {
        const response = await chatRequest(payload, signal, entry);
        for await (const chunk of readSseStream(response)) {
          // некоторые шлюзы (OpenRouter и др.) отдают ошибку внутри 200-потока
          if (!yielded && chunk && chunk.error) {
            const em = (chunk.error && chunk.error.message) || (typeof chunk.error === 'string' ? chunk.error : 'Ошибка модели');
            const er = new Error(em);
            er.status = Number(chunk.error && chunk.error.code) || 0;
            er.body = typeof chunk.error === 'string' ? chunk.error : JSON.stringify(chunk.error);
            throw er;
          }
          yielded = true;
          yield chunk;
        }
        builtin.reportSuccess(entry);
        if (entry.model !== announced) notify({ from: announced, to: entry.model, toLabel: entry.label, failed: false, reason: '' });
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') throw e;
        if (yielded) throw e; // ответ уже пошёл пользователю — пересесть на другую модель нельзя
        lastErr = e;
        const cls = builtin.reportFailure(entry, e);
        const next = entries[i + 1] || null;
        if (next) {
          announced = next.model;
          notify({ from: entry.model, fromLabel: entry.label, to: next.model, toLabel: next.label, failed: true, reason: cls.label, error: e.message || '' });
        }
      }
    }
    throw new Error('Все встроенные модели сейчас недоступны' + (lastErr ? ' (последняя ошибка: ' + lastErr.message + ')' : ''));
  }

  // ============================================================
  //  Сессии
  // ============================================================
  function createSession(data = {}) {
    const prof = Z.providerById(data.providerId || Z.settings().activeProviderId || '');
    return {
      id: Z.uid('sess_'),
      title: data.title || 'Новый чат',
      messages: data.messages || [],
      providerId: data.providerId || (prof ? prof.id : ''),
      model: data.model || (prof ? prof.model || Z.providerModels(prof)[0] : '') || '',
      mode: data.mode || 'agent',
      usage: { input_tokens: 0, output_tokens: 0, total_tokens: 0 },
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
  }

  // Активные стримы для отмены
  const activeStreams = new Map();

  // ============================================================
  //  Z.api — веб-реализация (заменяет C++ core)
  // ============================================================
  Z.api = async function (method, params = {}) {
    const id = 'r' + (seq++);
    try {
      switch (method) {

        // ---------- App ----------
        case 'app.ready': {
          await loadState();
          return {
            state: Z.state,
            plugins: Z.plugins,
            commands: Z.commands,
            mcp: Z.mcpStatuses,
            info: {
              version: '1.0.0-web',
              platform: 'web',
              name: 'ZanAi',
              dataDir: '',
              uiDir: '',
              pluginsDir: '',
              siteUrl: Z.SITE,
              downloadDir: '',
              statePath: '',
              accountsPath: '',
              logPath: ''
            },
            profile: null,
            web: true
          };
        }
        case 'app.openPath':
          Z.toast('В веб-версии нет доступа к файлам компьютера', 'warn');
          return {};

        // ---------- State ----------
        case 'state.save':
          await saveState();
          return { state: Z.state };

        // ---------- Sessions ----------
        case 'chat.send': {
          const payload = params;
          if (!payload.providerId) {
            const readyProf = (Z.state.providers || []).find(p => p.hasKey || Z.isLocalUrl(p.baseUrl));
            const prof = readyProf || ((Z.builtin && Z.builtin.available()) ? Z.builtin.provider() : (Z.state.providers || [])[0]);
            payload.providerId = prof ? prof.id : '';
          }
          if (!payload.model) {
            const prof = Z.providerById(payload.providerId);
            payload.model = payload.model || (prof ? prof.model || Z.providerModels(prof)[0] : '');
          }
          if (payload.providerId === '__builtin__' && Z.builtin && Z.builtin.available() && !payload.model) payload.model = Z.builtin.currentModel();
          let sess = payload.sessionId ? Z.sessionById(payload.sessionId) : null;
          if (!sess) {
            sess = createSession({ providerId: payload.providerId, model: payload.model, mode: payload.mode });
            Z.state.sessions.unshift(sess);
          } else {
            sess.updatedAt = Date.now();
          }
          const sessionId = sess.id;

          // пользовательское сообщение
          const userMsg = { role: 'user', content: payload.text, images: payload.images || [], timestamp: Date.now() };
          sess.messages.push(userMsg);

          // история для запроса
          const history = sess.messages.filter(m => m.role === 'user' || m.role === 'assistant')
            .map(m => ({ role: m.role, content: m.content }));

          const reqId = 'r' + (seq++);
          const controller = new AbortController();
          activeStreams.set(reqId, controller);
          Z.fire('chat.start', { reqId, sessionId });

          (async () => {
            let assistantMsg = { role: 'assistant', content: '', reasoning: '', tool_calls: [], timestamp: Date.now() };
            let fullText = '', fullReasoning = '';
            let cancelled = false;
            // Автопереключение встроенной модели: обновляем сессию и сообщаем интерфейсу
            const onSwitch = (info) => {
              if (!info || !info.to) return;
              sess.providerId = '__builtin__';
              sess.model = info.to;
              const st = Z.state.settings || (Z.state.settings = {});
              if (!st.activeProviderId || st.activeProviderId === '__builtin__' || !Z.providerById(st.activeProviderId)) st.activeProviderId = '__builtin__';
              if (st.activeProviderId === '__builtin__') st.activeModel = info.to;
              Z.fire('chat.model_switch', {
                reqId, sessionId, from: info.from || '', fromLabel: info.fromLabel || info.from || '',
                to: info.to, toLabel: info.toLabel || info.to, model: info.to,
                failed: !!info.failed, reason: info.reason || '', error: info.error || ''
              });
            };
            try {
              for await (const chunk of chatStream({ ...payload, sessionId, messages: history, __onSwitch: onSwitch }, controller.signal)) {
                const choice = (chunk.choices && chunk.choices[0]) || {};
                const d = choice.delta || {};
                if (typeof d.content === 'string' && d.content) {
                  fullText += d.content;
                  Z.fire('chat.delta', { reqId, delta: d.content });
                }
                if (typeof d.reasoning_content === 'string' && d.reasoning_content) {
                  fullReasoning += d.reasoning_content;
                  Z.fire('chat.reasoning', { reqId, delta: d.reasoning_content });
                }
                if (d.reasoning) {
                  const r = (typeof d.reasoning === 'string') ? d.reasoning : (d.reasoning.content || '');
                  if (r) { fullReasoning += r; Z.fire('chat.reasoning', { reqId, delta: r }); }
                }
              }
              assistantMsg.content = fullText;
              assistantMsg.reasoning = fullReasoning;
            } catch (e) {
              if (e && e.name === 'AbortError') {
                cancelled = true;
                assistantMsg.content = fullText;
                assistantMsg.reasoning = fullReasoning;
              } else {
                // ошибка модели
                Z.fire('chat.error', { reqId, error: e.message, sessionId });
                activeStreams.delete(reqId);
                await saveState();
                return;
              }
            }
            sess.messages.push(assistantMsg);
            if (cancelled) assistantMsg.cancelled = true;
            sess.updatedAt = Date.now();
            Z.fire('chat.turn_end', { reqId, sessionId, message: assistantMsg });
            Z.fire('chat.done', { reqId, sessionId, session: sess, cancelled });
            activeStreams.delete(reqId);
            await saveState();
          })();

          return { sessionId, reqId, session: sess, userMessage: userMsg };
        }

        case 'chat.cancel': {
          const { reqId } = params;
          const c = activeStreams.get(reqId);
          if (c) { try { c.abort(); } catch (e) {} }
          else Z.toast('Нет активной генерации', 'info');
          return {};
        }

        case 'sessions.create':
          return { session: createSession(params) };

        case 'sessions.rename': {
          const { id, title } = params;
          const s = Z.sessionById(id);
          if (!s) throw new Error('Сессия не найдена');
          s.title = title; s.updatedAt = Date.now();
          await saveState();
          return { title };
        }

        case 'sessions.delete': {
          const { id } = params;
          Z.state.sessions = (Z.state.sessions || []).filter(s => s && s.id !== id);
          await saveState();
          return {};
        }

        case 'sessions.clear': {
          Z.state.sessions = [];
          await saveState();
          return {};
        }

        // ---------- Providers ----------
        case 'providers.list': {
          const force = params.forceRefresh;
          if (force) {
            for (const p of Z.state.providers) {
              if (p.hasKey || Z.isLocalUrl(p.baseUrl)) {
                try {
                  const models = await fetchModels(p);
                  p.models = models;
                  if (models.length && !p.model) p.model = models[0];
                } catch (e) { console.error('fetch models for', p.id, e); }
              }
            }
            await saveState();
          }
          return { providers: Z.state.providers };
        }

        case 'providers.models': {
          const { providerId } = params;
          const p = Z.providerById(providerId);
          if (!p) throw new Error('Провайдер не найден');
          const models = await fetchModels(p);
          p.models = models;
          if (models.length && !p.model) p.model = models[0];
          await saveState();
          return { models, state: Z.state };
        }

        // ---------- Profile ----------
        case 'profile.login':
          Z.toast('В веб-версии аккаунт не нужен: ключи хранятся только в вашем браузере (зашифрованы)', 'info');
          return { profile: { local: true } };
        case 'profile.logout':
          SESSION.clear();
          return {};
        case 'app.ready.profile':
          return { profile: null };

        // ---------- Approval ----------
        case 'approval.resolve':
          Z.toast('Инструменты агента доступны в десктопном приложении ZanCode', 'warn');
          return { ok: false };

        // ---------- Site ----------
        case 'site.open': {
          window.open(Z.siteUrl(params.url), '_blank');
          return {};
        }

        // ---------- Tools / Plugins / MCP ----------
        case 'plugins.list':
        case 'mcp.list':
        case 'mcp.start':
        case 'mcp.stop':
        case 'tools.execute':
          return { result: null, webUnsupported: true };

        // ---------- Files ----------
        case 'fs.read':
        case 'fs.write':
        case 'fs.list':
        case 'fs.remove':
        case 'fs.pickFolder':
        case 'fs.pickFile':
          return { error: 'webUnsupported' };

        // ---------- UI-плагины ----------
        case 'plugins.ui':
          return { ui: Z.uiPlugins || [] };

        default:
          throw new Error('Неизвестный метод: ' + method);
      }
    } catch (e) {
      throw e;
    }
  };

  // ============================================================
  //  Модальные диалоги (вместо window.prompt — важно для iOS PWA)
  // ============================================================
  function mountModal() {
    if (document.getElementById('zanai-modal')) return;
    const div = document.createElement('div');
    div.id = 'zanai-modal';
    div.className = 'modal';
    div.hidden = true;
    div.innerHTML =
      '<div class="modal-backdrop" style="position:absolute;inset:0;background:rgba(0,0,0,0.55);z-index:1"></div>' +
      '<div class="dialog-panel glass-strong" role="dialog" aria-modal="true" style="position:relative;z-index:2;max-width:420px;width:90vw;margin:auto;box-shadow:0 30px 90px rgba(0,0,0,0.7)">' +
      '<h3 data-zanai="title" style="margin:0 0 6px"></h3>' +
      '<p data-zanai="text" style="margin:0 0 14px;opacity:.75;line-height:1.5;font-size:14px"></p>' +
      '<input data-zanai="input" type="password" style="width:100%;box-sizing:border-box;padding:12px 14px;border-radius:12px;border:1px solid var(--line-strong,#18332c);background:rgba(3,10,8,.7);color:var(--text,#e6f4ef);font-size:16px;outline:none">' +
      '<div style="display:flex;justify-content:flex-end;gap:10px;margin-top:16px">' +
      '<button data-zanai="cancel" class="btn ghost">Отмена</button>' +
      '<button data-zanai="ok" class="btn primary">ОК</button></div></div>';
    document.body.appendChild(div);
    div.appendChild = div.appendChild; // no-op to avoid confusion
  }

  function ensureModal() {
    mountModal();
    return document.getElementById('zanai-modal');
  }

  Z.prompt = function (title, text, value, placeholder, password) {
    return new Promise(function (resolve) {
      const modal = ensureModal();
      const titleEl = modal.querySelector('[data-zanai="title"]');
      const textEl = modal.querySelector('[data-zanai="text"]');
      const inputEl = modal.querySelector('[data-zanai="input"]');
      const okBtn = modal.querySelector('[data-zanai="ok"]');
      const cancelBtn = modal.querySelector('[data-zanai="cancel"]');
      titleEl.textContent = title;
      textEl.textContent = text;
      inputEl.type = password ? 'password' : 'text';
      inputEl.value = value || '';
      inputEl.placeholder = placeholder || '';
      modal.hidden = false;
      inputEl.focus();
      function done(val) {
        modal.hidden = true;
        okBtn.onclick = null; cancelBtn.onclick = null;
        inputEl.onkeydown = null;
        resolve(val);
      }
      okBtn.onclick = () => done(inputEl.value);
      cancelBtn.onclick = () => done(null);
      inputEl.onkeydown = (e) => { if (e.key === 'Enter') done(inputEl.value); if (e.key === 'Escape') done(null); };
    });
  };

  Z.confirm = function (title, text, okText, danger) {
    return new Promise(function (resolve) {
      const modal = ensureModal();
      const titleEl = modal.querySelector('[data-zanai="title"]');
      const textEl = modal.querySelector('[data-zanai="text"]');
      const inputEl = modal.querySelector('[data-zanai="input"]');
      const okBtn = modal.querySelector('[data-zanai="ok"]');
      const cancelBtn = modal.querySelector('[data-zanai="cancel"]');
      titleEl.textContent = title;
      textEl.textContent = text;
      inputEl.hidden = true;
      okBtn.textContent = okText || 'ОК';
      okBtn.className = 'btn ' + (danger ? 'danger' : 'primary');
      modal.hidden = false;
      function done(val) {
        modal.hidden = true;
        okBtn.onclick = null; cancelBtn.onclick = null; inputEl.onkeydown = null;
        inputEl.hidden = false; inputEl.type = 'password';
        okBtn.textContent = 'ОК'; okBtn.className = 'btn primary';
        resolve(val);
      }
      okBtn.onclick = () => done(true);
      cancelBtn.onclick = () => done(false);
      inputEl.onkeydown = (e) => { if (e.key === 'Escape') done(false); };
    });
  };

  Z.dialog = function (opts) {
    if (opts && opts.type === 'confirm') return Z.confirm(opts.title, opts.text, opts.okText || 'ОК', opts.danger);
    return Promise.resolve(null);
  };

  Z.toast = function (text, kind, ms) {
    const box = document.getElementById('toasts');
    if (!box) return;
    const el = document.createElement('div');
    el.className = 'toast' + (kind ? ' ' + kind : '');
    const ico = kind === 'err' ? 'alert' : kind === 'warn' ? 'info' : 'check';
    el.innerHTML = '<span class="ico">' + Z.icon(ico) + '</span><span>' + Z.esc(text) + '</span>';
    box.appendChild(el);
    const life = ms || (kind === 'err' ? 6500 : 3800);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 280); }, life);
    return el;
  };

  // ============================================================
  //  Иконки
  // ============================================================
  const ICONS = {
    plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6L6 18', minus: 'M5 12h14', check: 'M4.5 12.5l5 5 10-11', chevron: 'M6 9l6 6 6-6', right: 'M9 6l6 6-6 6',
    send: 'M12 19V5M6 11l6-6 6 6', stop: 'M7 7h10v10H7z', paperclip: 'M21 11.5l-8.8 8.8a5 5 0 0 1-7.1-7.1l8.2-8.2a3.3 3.3 0 0 1 4.7 4.7l-8 8a1.7 1.7 0 0 1-2.4-2.4l7.2-7.2',
    globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.6 2.6 3.9 5.6 3.9 9s-1.3 6.4-3.9 9c-2.6-2.6-3.9-5.6-3.9-9S9.4 5.6 12 3z',
    sliders: 'M4 6h9M17 6h3M15 4v4M4 12h3M11 12h9M9 10v4M4 18h11M19 18h1M17 16v4',
    sparkles: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z',
    plug: 'M9 3v5M15 3v5M7 8h10v3a5 5 0 0 1-10 0V8zM12 16v5',
    puzzle: 'M10 4a2 2 0 1 1 4 0v1h3a1 1 0 0 1 1 1v3h1a2 2 0 1 1 0 4h-1v3a1 1 0 0 1-1 1h-3v-1a2 2 0 1 0-4 0v1H7a1 1 0 0 1-1-1v-3H5a2 2 0 1 1 0-4h1V6a1 1 0 0 1 1-1h3V4z',
    folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z',
    file: 'M6 3h8l4 4v14H6V3zM14 3v4h4', download: 'M12 4v11M7 11l5 5 5-5M5 20h14', upload: 'M12 16V5M7 9l5-5 5 5M5 20h14',
    trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6', refresh: 'M20 11a8 8 0 1 0-2.3 6M20 5v6h-6', external: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4', code: 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16',
    bug: 'M8 8a4 4 0 0 1 8 0v6a4 4 0 0 1-8 0V8zM4 10h4M16 10h4M4 15h4M16 15h4M9 20l1-2M15 20l-1-2M9 4l1 2M15 4l-1 2',
    play: 'M7 5l12 7-12 7V5z', terminal: 'M4 6h16v12H4zM7 10l3 2-3 2M12 14h4',
    key: 'M14 7a4 4 0 1 1-3.5 5.9L4 19.4V21h3v-2h2v-2h2l1-1a4 4 0 0 0 2-9zM15.5 8.5h.01',
    shield: 'M12 3l8 3v6c0 5-3.4 8-8 9-4.6-1-8-4-8-9V6l8-3zM8.5 12l2.5 2.5 4.5-5',
    info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5M12 8h.01', alert: 'M12 4l9 16H3L12 4zM12 10v4M12 17h.01', copy: 'M9 9h11v11H9V9zM5 15H4V4h11v1',
    edit: 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4', close: 'M6 6l12 12M18 6L6 18', minimize: 'M5 12h14', maximize: 'M5 5h14v14H5z', restore: 'M8 8V4h12v12h-4M4 8h12v12H4z',
    message: 'M4 5h16v11H9l-5 4V5z', brain: 'M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 1V4H9zM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 1V4h3z',
    clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2', fileText: 'M6 3h8l4 4v14H6V3zM14 3v4h4M9 12h6M9 16h6', link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
    layers: 'M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5M3 17l9 5 9-5', user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4.5 20c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5',
    userPlus: 'M10 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM3 20c1.2-3.6 3.9-5.5 7-5.5s5.8 1.9 7 5.5M19 7v6M16 10h6', logIn: 'M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5M9 12h11M16 8l4 4-4 4', logOut: 'M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5M15 8l4 4-4 4M19 12H9',
    lock: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5zM12 14v3', mail: 'M4 6h16v12H4zM4 7l8 6 8-6', eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 2.5 12 2.5 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
    arrowLeft: 'M19 12H5M11 6l-6 6 6 6', wifi: 'M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 19.5h.01M3 9a15 15 0 0 1 18 0',
    phone: 'M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM8.5 4h7M10 18.5h4',
    menu: 'M4 7h16M4 12h16M4 17h16',
    bell: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4l2-2zM10 20a2 2 0 0 0 4 0',
    home: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1v-8z',
    star: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 17l-5.2 2.6 1-5.8L3.5 9.7l5.9-.9L12 3.5z',
    image: 'M4 5h16v14H4zM4 16.5l4.5-4.5 3.5 3.5 2.5-2.5L20 17.5M8.5 9.5h.01',
    plane: 'M21 3L10 14M21 3l-6.5 18-4.5-7-7-4.5L21 3z'
  };
  Z.icon = function (name) { const d = ICONS[name] || ICONS.info; return '<svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg>'; };
  Z.hydrateIcons = function (root) {
    (Z.$$('[data-ico]', root || document) || []).forEach((el) => {
      const name = el.getAttribute('data-ico');
      if (!name || name === '1') return;
      if (el.dataset.icoDone === name) return;
      el.innerHTML = Z.icon(name);
      el.dataset.icoDone = name;
    });
  };

  // ============================================================
  //  Утилиты
  // ============================================================
  Z.esc = function (s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };
  Z.escAttr = Z.esc;
  Z.$ = function (sel, root) { return (root || document).querySelector(sel); };
  Z.$$ = function (sel, root) { return Array.from((root || document).querySelectorAll(sel)); };
  Z.uid = function (prefix) { return (prefix || 'u_') + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); };
  Z.debounce = function (fn, ms) { let t = 0; return function () { const args = arguments, self = this; clearTimeout(t); t = setTimeout(() => fn.apply(self, args), ms); }; };
  Z.sleep = function (ms) { return new Promise((r) => setTimeout(r, ms)); };
  Z.fmtBytes = function (n) { n = Number(n) || 0; if (n < 1024) return n + ' Б'; if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' КБ'; if (n < 1024 * 1024 * 1024) return (n / 1048576).toFixed(1) + ' МБ'; return (n / 1073741824).toFixed(2) + ' ГБ'; };
  Z.fmtMs = function (ms) { ms = Number(ms) || 0; if (ms < 1000) return Math.max(0, Math.round(ms)) + ' мс'; return (ms / 1000).toFixed(ms < 10000 ? 1 : 0) + ' с'; };
  Z.fmtTime = function (ts) { if (!ts) return ''; const d = new Date(ts), now = new Date(); const p = (x) => String(x).padStart(2, '0'); const hm = p(d.getHours()) + ':' + p(d.getMinutes()); if (d.toDateString() === now.toDateString()) return hm; return p(d.getDate()) + '.' + p(d.getMonth() + 1) + ' ' + hm; };
  Z.fmtTokens = function (n) { n = Number(n) || 0; if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M'; if (n >= 10000) return (n / 1000).toFixed(0) + 'K'; if (n >= 1000) return (n / 1000).toFixed(1) + 'K'; return String(n); };

  Z.siteUrl = function (raw) {
    let u = String(raw == null ? '' : raw).trim();
    if (!u) return Z.SITE;
    if (/^https?:\/\//i.test(u)) {
      try { const parsed = new URL(u); if (parsed.hostname.toLowerCase() === 'zangetsai.github.io') return 'https://zangetsai.github.io' + parsed.pathname + parsed.search + parsed.hash; } catch (e) {}
      return Z.SITE;
    }
    if (u.startsWith('//')) return Z.siteUrl('https:' + u);
    if (/^zangetsai\.github\.io(\/|$)/i.test(u)) return 'https://' + u;
    if (u.startsWith('#')) return Z.SITE + u;
    if (u.startsWith('/')) return 'https://zangetsai.github.io' + u;
    return 'https://zangetsai.github.io/' + u;
  };
  Z.openSite = function (url) { window.open(Z.siteUrl(url), '_blank'); };

  Z.isLocalUrl = function (u) {
    try {
      const h = new URL(String(u || '')).hostname.toLowerCase();
      return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h.endsWith('.local') || /^192\.168\./.test(h) || /^10\./.test(h);
    } catch (e) { return false; }
  };

  Z.providerById = function (id) { return (Z.state.providers || []).find(p => p && p.id === id) || null; };
  Z.sessionById = function (id) { return (Z.state.sessions || []).find(s => s && s.id === id) || null; };
  Z.mcpStatus = function (serverId) { return (Z.mcpStatuses || []).find(s => s && s.serverId === serverId) || null; };
  Z.mcpConfig = function (serverId) { return (Z.state.mcpServers || []).find(s => s && s.id === serverId) || null; };
  Z.enabledPlugins = function () { return (Z.plugins || []).filter(p => p && p.enabled && p.valid !== false); };

  Z.copyText = async function (text, btn) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      if (btn) { const old = btn.innerHTML; btn.innerHTML = Z.icon('check') + '<span>Скопировано</span>'; setTimeout(() => btn.innerHTML = old, 1400); }
      return true;
    } catch (e) { return false; }
  };

  Z.applySettings = function () {
    const s = Z.settings();
    const root = document.documentElement;
    const blur = Number(s.glassBlur);
    if (Number.isFinite(blur) && blur >= 0 && blur <= 60) root.style.setProperty('--glass-blur', blur + 'px');
    const stage = document.getElementById('stage');
    if (stage) stage.classList.toggle('no-orb', s.showOrb === false);
    const app = document.getElementById('app');
    if (app) app.classList.toggle('sb-collapsed', !!s.sidebarCollapsed);
  };

  // ============================================================
  //  RenderMarkdown (упрощённый; markdown.js может переопределить)
  // ============================================================
  Z.renderMarkdown = function (text) {
    if (!text) return '';
    return String(text)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/```(\w*)\n([\s\S]*?)```/g, '<pre><code class="lang-$1">$2</code></pre>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>')
      .replace(/^### (.+)$/gm, '<h3>$1</h3>')
      .replace(/^## (.+)$/gm, '<h2>$1</h2>')
      .replace(/^# (.+)$/gm, '<h1>$1</h1>')
      .replace(/^\- (.+)$/gm, '<li>$1</li>')
      .replace(/(<li>.*<\/li>)/s, '<ul>$1</ul>')
      .replace(/\n/g, '<br>');
  };

  // ============================================================
  //  Инициализация
  // ============================================================
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
  function init() {
    if (window.__zanaiInit) return;
    window.__zanaiInit = true;
    loadState().then(() => Z.fire('state.ready', Z.state));
  }

  if (typeof module !== 'undefined') module.exports = Z;
})();
