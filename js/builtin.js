/* ZanAi — встроенный (скрытый) провайдер и автоматическое переключение моделей.
 *
 * Провайдер не попадает в списки «Настройки → Провайдеры» и в выпадающий список
 * моделей: он используется автоматически, когда у пользователя нет своего
 * рабочего провайдера. Модели из списка entries перебираются по порядку:
 * если у текущей закончился лимит (429/402/quota/balance), ключ отклонён,
 * модель пропала или упала сеть — запрос автоматически повторяется на следующей.
 * «Остывшая» модель временно исключается из перебора (до сброса лимита).
 *
 * ВНИМАНИЕ: всё, что лежит в этом файле, попадает в публичную сборку сайта
 * (GitHub Pages). Любой пользователь может открыть исходник и увидеть ключи.
 * Используйте ключи с ограниченным балансом/лимитом и не давайте им лишних прав.
 * Если ключи нужно реально спрятать — держите их на своём прокси-сервере,
 * а здесь укажите только его URL (baseUrl) без ключа.
 */
(function () {
  'use strict';
  const Z = window.Zan;
  const BUILTIN_ID = '__builtin__';

  // ============================================================
  //  КОНФИГУРАЦИЯ — впишите свои ключи и модели
  // ============================================================
  // Порядок записей = приоритет (первая — основная, остальные — запасные).
  // Поля записи: type: 'openai' (по умолчанию) | 'anthropic' | 'gemini',
  //              baseUrl, apiKey (или keys: ['...', '...'] — несколько ключей),
  //              model, label (необязательно — короткое имя для уведомлений).
  // Подходят провайдеры с CORS (работают из России напрямую, без релея):
  //   OpenRouter  https://openrouter.ai/api/v1   (у бесплатных моделей суффикс :free)
  //   DeepSeek    https://api.deepseek.com/v1
  //   Mistral     https://api.mistral.ai/v1
  const CONFIG = {
    enabled: true,
    name: 'ZanAi',
    entries: [
      // { type: 'openai', baseUrl: 'https://openrouter.ai/api/v1', apiKey: 'sk-or-v1-…', model: 'deepseek/deepseek-chat-v3.1:free', label: 'DeepSeek' },
      // { type: 'openai', baseUrl: 'https://api.deepseek.com/v1', apiKey: 'sk-…', model: 'deepseek-chat', label: 'DeepSeek Chat' },
      // { type: 'openai', baseUrl: 'https://api.mistral.ai/v1', apiKey: '…', model: 'mistral-small-latest', label: 'Mistral Small' },
    ]
  };

  const STORE_KEY = 'zanai:builtin_state';
  let store = loadStore();
  let entries = expand(CONFIG.entries);
  let configured = false; // true после configure() — используется в тестах

  function loadStore() {
    try {
      const v = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (v && typeof v === 'object') { if (!v.cool || typeof v.cool !== 'object') v.cool = {}; return v; }
    } catch (e) {}
    return { cool: {} };
  }
  function saveStore() {
    try {
      const now = Date.now();
      Object.keys(store.cool || {}).forEach((k) => { if (!(store.cool[k] > now)) delete store.cool[k]; });
      localStorage.setItem(STORE_KEY, JSON.stringify(store));
    } catch (e) {}
  }
  function hash(str) {
    let h = 5381;
    for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }

  function expand(raw) {
    const out = [];
    (Array.isArray(raw) ? raw : []).forEach((e) => {
      if (!e || !e.baseUrl || !e.model) return;
      const type = e.type || 'openai';
      const baseUrl = String(e.baseUrl).trim().replace(/\/+$/, '');
      const model = String(e.model).trim();
      const keys = Array.isArray(e.keys) && e.keys.length ? e.keys : [e.apiKey || ''];
      keys.forEach((k, ki) => {
        const apiKey = String(k || '').trim();
        const labelBase = e.label ? String(e.label) : model;
        out.push({
          key: hash(type + '|' + baseUrl + '|' + model + '|' + apiKey),
          type, baseUrl, apiKey, model,
          label: labelBase + (keys.length > 1 ? ' #' + (ki + 1) : ''),
          provider: e.provider || CONFIG.name || 'ZanAi',
          index: out.length
        });
      });
    });
    return out;
  }

  // ============================================================
  //  Классификация ошибок и «остывание» моделей
  // ============================================================
  function quotaCooldownMs() {
    const now = Date.now();
    const d = new Date(now);
    d.setHours(24, 0, 0, 0); // до следующей местной полуночи (суточные лимиты)
    return Math.max(3600e3, d.getTime() - now);
  }

  // Возвращает { kind, ms, label } — на сколько и почему исключаем модель
  function classify(err) {
    const st = Number(err && err.status) || 0;
    const txt = String((err && err.body) || '') + ' ' + String((err && err.message) || '');
    const low = txt.toLowerCase();
    const daily = /per[-_ ]?day|daily|free-models-per-day|requests per day|day limit/.test(low);
    const quota = st === 402 || /insufficient[_ ]quota|insufficient[_ ]balance|insufficient credits|not enough credits|out of credits|credit balance|exceeded your current quota|quota exceeded|billing|balance/.test(low);
    if (quota || daily) return { kind: 'quota', ms: quotaCooldownMs(), label: 'лимит исчерпан' };
    if (st === 429 || /rate.?limit|too many requests|requests per (minute|second)|per-min|tokens per min/.test(low)) return { kind: 'rate', ms: 90 * 1000, label: 'слишком много запросов' };
    if (st === 401 || st === 403 || /invalid.*key|unauthorized|incorrect api key|authentication|forbidden/.test(low)) return { kind: 'auth', ms: 24 * 3600e3, label: 'ключ отклонён' };
    if (st === 404 || /no endpoints found|not a valid model|unknown model|model.*(not found|does not exist)/.test(low)) return { kind: 'model', ms: 6 * 3600e3, label: 'модель недоступна' };
    if (st === 400) return { kind: 'model', ms: 3600e3, label: 'запрос отклонён' };
    if (st >= 500 || /failed to fetch|networkerror|load failed|network request failed|fetch failed|timeout|aborted network/.test(low)) return { kind: 'net', ms: 2 * 60e3, label: 'сеть недоступна' };
    return { kind: 'other', ms: 10 * 60e3, label: 'ошибка' };
  }

  function coolUntil(e) {
    const t = Number(store.cool && store.cool[e.key]) || 0;
    return t > Date.now() ? t : 0;
  }

  // Сначала «свежие» модели в порядке конфигурации, затем остывшие (кто раньше освободится)
  function sortedEntries() {
    const fresh = [], cooled = [];
    for (const e of entries) (coolUntil(e) ? cooled : fresh).push(e);
    cooled.sort((a, b) => coolUntil(a) - coolUntil(b));
    return fresh.concat(cooled);
  }

  function candidates(preferredModel) {
    const base = sortedEntries();
    if (!preferredModel) return base;
    const pref = base.find((e) => e.model === preferredModel);
    if (!pref) return base;
    return [pref].concat(base.filter((e) => e !== pref));
  }

  function reportSuccess(e) {
    if (!e) return;
    if (store.cool && store.cool[e.key]) { delete store.cool[e.key]; saveStore(); }
  }
  function reportFailure(e, err) {
    const info = classify(err);
    if (e) { store.cool = store.cool || {}; store.cool[e.key] = Date.now() + info.ms; saveStore(); }
    return info;
  }

  // ============================================================
  //  Публичный интерфейс
  // ============================================================
  function available() { return !!(CONFIG.enabled && entries.length); }
  function currentEntry() { return sortedEntries()[0] || null; }
  function currentModel() { const e = currentEntry(); return e ? e.model : ''; }

  function provider() {
    const m = currentModel();
    return {
      id: BUILTIN_ID, name: CONFIG.name || 'ZanAi', builtin: true, hasKey: true,
      type: 'openai', baseUrl: '', model: m, models: m ? [m] : [], preset: 'builtin'
    };
  }

  // Для тестов/отладки: задать список моделей в рантайме (не сохраняется в конфиг)
  function configure(list, opts) {
    entries = expand(list || []);
    configured = true;
    if (opts && opts.name) CONFIG.name = opts.name;
    store = { cool: {} };
    saveStore();
    return describe();
  }

  // Описание без секретов (для отладки/тестов)
  function describe() {
    const cur = currentEntry();
    return {
      available: available(),
      active: cur ? cur.model : '',
      entries: entries.map((e) => ({ label: e.label, model: e.model, provider: e.provider, coolUntil: coolUntil(e) }))
    };
  }

  Z.BUILTIN_ID = BUILTIN_ID;
  Z.builtin = {
    available, configure, describe, provider, currentModel, currentEntry,
    candidates, reportSuccess, reportFailure, classify,
    get configured() { return configured; },
    get entriesCount() { return entries.length; }
  };

  // Встроенный провайдер участвует в общих проверках, но отсутствует в state.providers,
  // поэтому не виден ни в настройках, ни в списке моделей.
  const _origProviderById = Z.providerById;
  Z.providerById = function (id) {
    if (id === BUILTIN_ID) return available() ? provider() : null;
    return _origProviderById ? _origProviderById(id) : null;
  };
  const _origProviderModels = Z.providerModels;
  Z.providerModels = function (p) {
    if (p && p.builtin) return p.model ? [p.model] : [];
    return _origProviderModels ? _origProviderModels(p) : [];
  };
})();
