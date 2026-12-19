/* ZanAi — настройки: провайдеры (OpenAI-совместимые, Anthropic, Gemini), ключи, модели, облачный релей */
(function () {
  'use strict';
  const Z = window.Zan;
  const esc = Z.esc;

  // direct: true — провайдер отдаёт CORS-заголовки и доступен из России:
  // работает прямо из браузера iPhone БЕЗ облачного релея.
  const PRESETS = [
    { key: 'openrouter', label: 'OpenRouter', type: 'openai', baseUrl: 'https://openrouter.ai/api/v1', model: '', hint: 'sk-or-…', models: ['openai/gpt-4o-mini', 'anthropic/claude-sonnet-4.5', 'google/gemini-2.5-flash', 'deepseek/deepseek-chat'], direct: true },
    { key: 'deepseek', label: 'DeepSeek', type: 'openai', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', hint: 'sk-…', models: ['deepseek-chat', 'deepseek-reasoner'], direct: true },
    { key: 'mistral', label: 'Mistral', type: 'openai', baseUrl: 'https://api.mistral.ai/v1', model: 'mistral-small-latest', hint: '…', models: ['mistral-large-latest', 'mistral-small-latest', 'open-mistral-nemo'], direct: true },
    { key: 'openai', label: 'OpenAI', type: 'openai', baseUrl: 'https://api.openai.com/v1', model: '', hint: 'sk-…', models: ['gpt-4o', 'gpt-4o-mini', 'gpt-4.1', 'gpt-4.1-mini', 'o4-mini'] },
    { key: 'anthropic', label: 'Anthropic (Claude)', type: 'anthropic', baseUrl: 'https://api.anthropic.com', model: '', hint: 'sk-ant-…', models: ['claude-sonnet-4-5', 'claude-opus-4-1', 'claude-3-5-haiku-latest'] },
    { key: 'gemini', label: 'Google Gemini', type: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: '', hint: 'AIza…', models: ['gemini-2.5-flash', 'gemini-2.5-pro'] },
    { key: 'nvidia', label: 'NVIDIA', type: 'openai', baseUrl: 'https://integrate.api.nvidia.com/v1', model: '', hint: 'nvapi-…', models: ['nemotron-3-ultra', 'nemotron-4-ultra', 'llama-3.1-nemotron-70b-instruct', 'llama-3.3-nemotron-super-49b-v1'] },
    { key: 'ollama', label: 'Ollama (локально)', type: 'openai', baseUrl: 'http://localhost:11434/v1', model: '', hint: 'ключ не нужен', models: [] },
    { key: 'lmstudio', label: 'LM Studio (локально)', type: 'openai', baseUrl: 'http://localhost:1234/v1', model: '', hint: 'ключ не нужен', models: [] },
    { key: 'custom', label: 'Свой OpenAI-совместимый', type: 'openai', baseUrl: '', model: '', hint: 'ключ или пусто для localhost', models: [] }
  ];
  // Пометить пресеты, которые работают без релея, в быстрой стартовой строке
  const PRESET_BADGE = (p) => (p.direct ? ' <span class="chip ok" style="margin-left:6px;padding:1px 7px;font-size:10.5px">без релея</span>' : '');
  const TYPE_LABEL = { openai: 'OpenAI-совместимый', anthropic: 'Anthropic Messages API', gemini: 'Google Gemini API' };
  const TYPE_ICO = { openai: 'sparkles', anthropic: 'brain', gemini: 'layers' };

  let draft = null; // { id|null, name, type, baseUrl, apiKey, model, hasKey, models, preset, saving, fetching }
  let notice = '';

  Z.presetForProvider = function (p) {
    if (!p) return PRESETS[0];
    const byBase = PRESETS.find((x) => x.baseUrl && p.baseUrl && x.baseUrl.replace(/\/+$/, '') === String(p.baseUrl).replace(/\/+$/, ''));
    if (byBase) return byBase;
    return PRESETS.find((x) => x.key === p.preset) || PRESETS.find((x) => x.type === p.type) || PRESETS[0];
  };

  Z.providerModels = function (p) {
    const out = [];
    const seen = new Set();
    const add = (m) => {
      m = String(m == null ? '' : m).trim();
      if (!m || seen.has(m)) return;
      seen.add(m); out.push(m);
    };
    if (p.model) add(p.model);
    if (Array.isArray(p.models)) p.models.forEach(add);
    if (!out.length) {
      const pre = Z.presetForProvider(p);
      (pre.models || []).forEach(add);
    }
    return out;
  };

  function startAdd(presetKey) {
    const pre = PRESETS.find((x) => x.key === presetKey) || PRESETS[0];
    draft = { id: null, name: pre.label, type: pre.type, baseUrl: pre.baseUrl, apiKey: '', model: pre.model || '', hasKey: false, models: [], preset: pre.key, saving: false, fetching: false };
    notice = '';
  }
  function startEdit(p) {
    const pre = Z.presetForProvider(p);
    draft = { id: p.id, name: p.name || '', type: p.type || 'openai', baseUrl: p.baseUrl || '', apiKey: '', model: p.model || '', hasKey: !!p.hasKey, models: Array.isArray(p.models) ? p.models.slice() : [], preset: p.preset || pre.key, saving: false, fetching: false };
    notice = '';
  }

  Z.renderProviders = function (body) {
    const providers = Z.state.providers || [];
    const activeId = Z.settings().activeProviderId || '';
    let html = '';
    html += '<h3 class="sec-title">Провайдеры и модели</h3>';
    html += '<p class="sec-desc">Подключите облачный API (OpenAI, Anthropic, Gemini, OpenRouter, DeepSeek…) или локальный сервер (Ollama, LM Studio, llama.cpp). ' +
      'API-ключи шифруются в вашем браузере (AES-GCM, мастер-пароль) и хранятся только у вас. ' +
      'Выбранная ниже модель используется в новых сообщениях; её можно переключить в верхней панели чата.</p>';

    // ---- Облачный релей (Cloudflare Worker) для обхода CORS ----
    const relayUrl = String(Z.settings().relayUrl || '').trim();
    const relayToken = String(Z.settings().relayToken || '').trim();
    const isWeb = true; // веб-версия
    if (isWeb) {
      html += '<div class="form-card"><h4>' + Z.icon('globe') + ' Облачный релей (необязательно)</h4>' +
        '<p class="sec-desc" style="margin-top:6px"><b>DeepSeek, OpenRouter и Mistral работают без релея</b> — они отдают CORS-заголовки и доступны из России, так что годятся для iPhone сразу. ' +
        'Релей нужен только для OpenAI, Claude и Gemini — они блокируют запросы из браузера. ' +
        'Важно: Cloudflare в России недоступен, поэтому для этих провайдеров используйте релей на другом хостинге (или просто выберите провайдера с пометкой «без релея»).</p>' +
        '<div class="field"><label>URL Cloudflare Worker</label><input type="url" id="rlUrl" class="mono" value="' + esc(relayUrl) + '" placeholder="https://zanai-relay.ваш-аккаунт.workers.dev" spellcheck="false"></div>' +
        '<div class="field"><label>Токен (X-Relay-Token) <em>если задан в Worker — необязательно</em></label>' +
        '<input type="password" id="rlToken" class="mono" value="' + esc(relayToken) + '" placeholder="оставьте пустым, если не использовали" autocomplete="off" spellcheck="false"></div>' +
        '<div class="form-actions"><button class="btn primary" id="rlSave">' + Z.icon('check') + ' Сохранить релей</button>' +
        '<button class="btn ghost" id="rlClear">' + Z.icon('trash') + ' Убрать</button></div></div>';
    }

    html += '<div class="row-actions"><button class="btn primary" id="pvAdd">' + Z.icon('plus') + ' Добавить провайдера</button>' +
      (isWeb ? '' : '<button class="btn ghost" id="pvOpenState" title="Папка с state.json и secrets.json">' + Z.icon('folder') + ' Папка данных</button>') + '</div>';

    if (!draft) {
      const pre = PRESETS[0];
      html += '<div class="form-card"><h4>' + Z.icon('sparkles') + ' Быстрый старт</h4>' +
        '<div class="preset-row"><span class="pr-label">Шаблон</span>' +
        PRESETS.map((p) => '<button class="preset" data-quick="' + esc(p.key) + '">' + esc(p.label) + PRESET_BADGE(p) + '</button>').join('') +
        '</div><p class="sec-desc" style="margin:0">Нажмите на шаблон — откроется форма с уже заполненными адресом и типом API. Останется вставить ключ и выбрать модель. ' +
        'Провайдеры с пометкой <b>«без релея»</b> (OpenRouter, DeepSeek, Mistral) работают прямо из браузера и доступны из России.</p></div>';
    }

    if (draft) {
      const d = draft;
      const allModels = [];
      const seen = new Set();
      const addM = (m) => { if (m && !seen.has(m)) { seen.add(m); allModels.push(m); } };
      if (d.model) addM(d.model);
      (d.models || []).forEach(addM);
      const pre = PRESETS.find((x) => x.key === d.preset) || PRESETS[0];
      (pre.models || []).forEach(addM);
      html += '<div class="form-card" id="pvForm"><h4>' + Z.icon(d.id ? 'edit' : 'plus') + (d.id ? ' Изменить провайдера' : ' Новый провайдер') + '</h4>';
      html += '<div class="preset-row"><span class="pr-label">Шаблон</span>' +
        PRESETS.map((p) => '<button class="preset' + (p.key === d.preset ? ' active' : '') + '" data-preset="' + esc(p.key) + '">' + esc(p.label) + PRESET_BADGE(p) + '</button>').join('') + '</div>';
      html += '<div class="form-grid">';
      html += '<div class="field"><label>Название</label><input type="text" id="pvName" value="' + esc(d.name) + '" placeholder="Например, OpenAI — рабочий"></div>';
      html += '<div class="field"><label>Тип API</label><select id="pvType">' +
        ['openai', 'anthropic', 'gemini'].map((t) => '<option value="' + t + '"' + (d.type === t ? ' selected' : '') + '>' + TYPE_LABEL[t] + '</option>').join('') + '</select></div>';
      html += '<div class="field full"><label>Базовый URL <em>без /chat/completions</em></label><input type="text" id="pvBase" class="mono" value="' + esc(d.baseUrl) + '" placeholder="https://api.openai.com/v1" spellcheck="false"></div>';
      html += '<div class="field"><label>API-ключ ' + (d.hasKey ? '<em>ключ уже сохранён — оставьте пустым, чтобы не менять</em>' : '') + '</label>' +
        '<input type="password" id="pvKey" class="mono" value="' + esc(d.apiKey) + '" placeholder="' + esc(d.hasKey ? '•••••••• (сохранён)' : pre.hint) + '" autocomplete="off" spellcheck="false"></div>';
      html += '<div class="field"><label>Модель по умолчанию</label><input type="text" id="pvModel" class="mono" list="pvModelList" value="' + esc(d.model) + '" placeholder="например, gpt-4o-mini" spellcheck="false">' +
        '<datalist id="pvModelList">' + allModels.map((m) => '<option value="' + esc(m) + '"></option>').join('') + '</datalist>' +
        '<small>' + (d.models && d.models.length ? 'Загружено моделей: ' + d.models.length + '. Начните вводить название или выберите из списка.' : 'Можно ввести вручную или нажать «Загрузить модели» после указания ключа.') + '</small></div>';
      html += '</div>';
      if (notice) html += '<div class="help-box info" style="margin-bottom:0"><span class="ico">' + Z.icon('info') + '</span><div>' + esc(notice) + '</div></div>';
      html += '<div class="form-actions" style="justify-content:space-between">' +
        '<button class="btn ghost" id="pvFetch"' + (d.fetching ? ' disabled' : '') + '>' + Z.icon('refresh') + (d.fetching ? ' Загрузка…' : ' Сохранить и загрузить модели') + '</button>' +
        '<div style="display:flex;gap:8px"><button class="btn ghost" id="pvCancel">Отмена</button><button class="btn primary" id="pvSave"' + (d.saving ? ' disabled' : '') + '>' + Z.icon('check') + ' Сохранить</button></div></div>';
      html += '</div>';
    }

    html += '<h4 class="sec-sub">Подключённые провайдеры (' + providers.length + ')</h4>';
    if (!providers.length) {
      html += '<div class="empty-state">Пока ни один провайдер не подключён.<br>Выберите шаблон выше и вставьте API-ключ — после этого можно будет общаться с моделью.</div>';
    }
    for (const p of providers) {
      const models = Z.providerModels(p);
      const isActive = p.id === activeId;
      const pre = Z.presetForProvider(p);
      html += '<div class="card' + (isActive ? '' : '') + '" data-pid="' + esc(p.id) + '">';
      html += '<div class="card-head"><div class="card-ico ' + (p.type === 'anthropic' ? 'gold' : p.type === 'gemini' ? 'blue' : '') + '">' + Z.icon(TYPE_ICO[p.type] || 'sparkles') + '</div>';
      html += '<div class="card-main"><div class="card-title">' + esc(p.name || pre.label) +
        (isActive ? '<span class="chip ok"><i></i>активен</span>' : '') +
        (p.hasKey ? '<span class="chip ok">' + Z.icon('key') + ' ключ сохранён</span>' : (Z.isLocalUrl(p.baseUrl) ? '<span class="chip info">локальный · без ключа</span>' : '<span class="chip err">нет ключа</span>')) +
        '</div>';
      html += '<div class="card-sub">' + esc(TYPE_LABEL[p.type] || p.type) + ' · ' + esc(p.baseUrl || '—') + '</div>';
      html += '<div class="chips" style="margin-top:8px">' +
        '<span class="chip">' + Z.icon('layers') + ' моделей: ' + models.length + '</span>' +
        (p.model ? '<span class="chip ok">по умолчанию: ' + esc(p.model) + '</span>' : '<span class="chip warn">модель не выбрана</span>') + '</div>';
      html += '</div><div class="card-actions">' +
        (!isActive ? '<button class="btn sm" data-act="activate">' + Z.icon('check') + ' Активен</button>' : '') +
        '<button class="btn sm ghost" data-act="models">' + Z.icon('refresh') + ' Модели</button>' +
        '<button class="btn sm ghost" data-act="edit">' + Z.icon('edit') + ' Изменить</button>' +
        '<button class="btn sm danger" data-act="delete">' + Z.icon('trash') + '</button>' +
        '</div></div></div>';
    }
    body.innerHTML = html;

    const $ = (id) => body.querySelector('#' + id);
    const bindDraftInputs = () => {
      const name = $('pvName'), type = $('pvType'), base = $('pvBase'), key = $('pvKey'), model = $('pvModel');
      if (name) name.oninput = () => { draft.name = name.value; };
      if (type) type.onchange = () => { draft.type = type.value; };
      if (base) base.oninput = () => { draft.baseUrl = base.value; };
      if (key) key.oninput = () => { draft.apiKey = key.value; };
      if (model) model.oninput = () => { draft.model = model.value; };
      body.querySelectorAll('[data-preset]').forEach((btn) => {
        btn.onclick = () => {
          const p = PRESETS.find((x) => x.key === btn.dataset.preset);
          if (!p) return;
          draft.preset = p.key;
          draft.type = p.type;
          draft.baseUrl = p.baseUrl;
          if (!draft.id) { draft.name = p.label; draft.model = p.model || ''; }
          if (p.key !== 'custom') draft.models = draft.models && draft.models.length ? draft.models : [];
          render();
        };
      });
    };
    bindDraftInputs();

    // Облачный релей: сохранить / убрать
    const rlSaveBtn = $('rlSave');
    if (rlSaveBtn) rlSaveBtn.onclick = async () => {
      const u = ($('rlUrl') ? $('rlUrl').value : '').trim();
      const t = ($('rlToken') ? $('rlToken').value : '').trim();
      if (u && !/^https?:\/\//i.test(u)) { Z.toast('URL должен начинаться с https://', 'warn'); return; }
      const patch = { relayUrl: u, relayToken: t };
      Z.state.settings = Object.assign({}, Z.state.settings, patch);
      if (Z.applySettings) Z.applySettings();
      try { await Z.saveState(); Z.toast(u ? 'Релей сохранён: ' + u : 'Релей убран', u ? 'ok' : 'info'); } catch (e) { Z.toast(e.message, 'err'); }
    };
    const rlClear = $('rlClear');
    if (rlClear) rlClear.onclick = async () => {
      Z.state.settings = Object.assign({}, Z.state.settings, { relayUrl: '', relayToken: '' });
      if (Z.applySettings) Z.applySettings();
      try { await Z.saveState(); Z.toast('Облачный релей убран. Запросы пойдут напрямую (OpenRouter/DeepSeek — ок, OpenAI/Claude — CORS).', 'info', 6000); } catch (e) { Z.toast(e.message, 'err'); }
    };

    body.querySelectorAll('[data-quick]').forEach((btn) => {
      btn.onclick = () => { startAdd(btn.dataset.quick); render(); const k = $('pvKey'); if (k) k.focus(); };
    });
    const addBtn = $('pvAdd');
    if (addBtn) addBtn.onclick = () => { startAdd('openai'); render(); const k = $('pvKey'); if (k) k.focus(); const f = $('pvForm'); if (f) f.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
    const openState = $('pvOpenState');
    if (openState) openState.onclick = () => Z.api('app.openPath', { path: Z.info.dataDir || '' }).catch((e) => Z.toast(e.message, 'err'));

    if (draft) {
      const cancel = $('pvCancel'); if (cancel) cancel.onclick = () => { draft = null; notice = ''; render(); };
      const save = $('pvSave'); if (save) save.onclick = () => saveDraft(false);
      const fetchBtn = $('pvFetch'); if (fetchBtn) fetchBtn.onclick = () => saveDraft(true);
    }

    body.querySelectorAll('.card[data-pid]').forEach((card) => {
      const id = card.dataset.pid;
      card.querySelectorAll('[data-act]').forEach((btn) => {
        btn.onclick = () => handleCardAction(id, btn.dataset.act, btn);
      });
    });
  };

  function render() { Z.fire('settings.rerender'); }

  async function handleCardAction(id, act, btn) {
    const p = Z.providerById(id);
    if (!p) return;
    if (act === 'edit') { startEdit(p); render(); const f = document.getElementById('pvForm'); if (f) f.scrollIntoView({ block: 'nearest' }); return; }
    if (act === 'delete') {
      const ok = await Z.confirm('Удалить провайдера?', 'Провайдер «' + (p.name || id) + '» и его API-ключ будут удалены. История чатов сохранится.', 'Удалить', true);
      if (!ok) return;
      Z.state.providers = Z.state.providers.filter((x) => x.id !== id);
      if (Z.settings().activeProviderId === id) {
        const first = Z.state.providers[0];
        Z.state.settings.activeProviderId = first ? first.id : '';
        Z.state.settings.activeModel = first ? (Z.providerModels(first)[0] || '') : '';
      }
      try { await Z.saveState(); Z.fire('toast', { text: 'Провайдер удалён', kind: 'ok' }); } catch (e) { Z.toast(e.message, 'err'); }
      return;
    }
    if (act === 'activate') {
      const models = Z.providerModels(p);
      Z.state.settings.activeProviderId = p.id;
      Z.state.settings.activeModel = p.model || models[0] || '';
      try { await Z.saveState(); Z.toast('Активный провайдер: ' + (p.name || p.id), 'ok'); } catch (e) { Z.toast(e.message, 'err'); }
      return;
    }
    if (act === 'models') {
      if (!p.hasKey && !Z.isLocalUrl(p.baseUrl)) { Z.toast('Сначала укажите API-ключ: «Изменить» → ключ → «Сохранить»', 'warn'); return; }
      btn.classList.add('busy'); btn.disabled = true;
      try {
        const res = await Z.api('providers.models', { providerId: id });
        if (res.state) Z.state = res.state;
        const n = (res.models || []).length;
        Z.toast(n ? ('Загружено моделей: ' + n) : 'Сервер не вернул список моделей', n ? 'ok' : 'warn');
        Z.fire('state.changed', Z.state);
      } catch (e) { Z.toast('Не удалось получить модели: ' + e.message, 'err', 8000); }
      btn.classList.remove('busy'); btn.disabled = false;
    }
  }

  async function saveDraft(andFetch) {
    if (!draft) return;
    const d = draft;
    d.name = (d.name || '').trim(); d.baseUrl = (d.baseUrl || '').trim(); d.model = (d.model || '').trim(); d.apiKey = (d.apiKey || '').trim();
    if (!d.baseUrl) { Z.toast('Укажите базовый URL API', 'warn'); return; }
    if (!/^https?:\/\//i.test(d.baseUrl)) { d.baseUrl = 'https://' + d.baseUrl; }
    if (!d.name) d.name = (PRESETS.find((x) => x.key === d.preset) || PRESETS[0]).label;
    if (!d.id && !d.apiKey && !Z.isLocalUrl(d.baseUrl)) { Z.toast('Вставьте API-ключ (или укажите localhost для локального сервера)', 'warn'); return; }
    if (!d.id && !d.model) {
      const pre = PRESETS.find((x) => x.key === d.preset);
      if (pre && pre.models && pre.models.length) d.model = pre.models[0];
    }
    d.saving = true; notice = ''; render();
    try {
      let provider;
      if (d.id) {
        provider = Z.providerById(d.id);
        if (!provider) throw new Error('Провайдер не найден');
        provider.name = d.name; provider.type = d.type; provider.baseUrl = d.baseUrl; provider.model = d.model;
        provider.preset = d.preset;
        if (d.apiKey) provider.apiKey = d.apiKey;
        if (Array.isArray(d.models) && d.models.length) provider.models = d.models.slice();
      } else {
        provider = { id: Z.uid('pr_'), name: d.name, type: d.type, baseUrl: d.baseUrl, model: d.model, preset: d.preset, models: d.models || [], apiKey: d.apiKey };
        Z.state.providers.push(provider);
      }
      await Z.saveState();
      const fresh = Z.providerById(provider.id);
      d.id = provider.id; d.hasKey = !!(fresh && fresh.hasKey); d.apiKey = ''; d.saving = false;
      if (!Z.settings().activeProviderId) {
        Z.state.settings.activeProviderId = provider.id;
        Z.state.settings.activeModel = provider.model || Z.providerModels(provider)[0] || '';
        await Z.saveState();
      }
      Z.toast('Провайдер сохранён', 'ok');
      if (andFetch) {
        d.fetching = true; render();
        try {
          const res = await Z.api('providers.models', { providerId: provider.id });
          if (res.state) Z.state = res.state;
          const models = res.models || [];
          d.models = models.slice();
          const p2 = Z.providerById(provider.id);
          if (p2 && p2.model) d.model = p2.model;
          notice = models.length ? ('Загружено моделей: ' + models.length + '. Выберите модель в поле выше или в верхней панели чата.') : 'Сервер вернул пустой список моделей — введите название модели вручную.';
          if (!Z.settings().activeModel) {
            const m = d.model || models[0] || '';
            if (m) { Z.state.settings.activeModel = m; await Z.saveState(); }
          }
          Z.fire('state.changed', Z.state);
        } catch (e) {
          notice = 'Провайдер сохранён, но список моделей получить не удалось: ' + e.message;
          Z.fire('state.changed', Z.state);
        }
        d.fetching = false;
      } else {
        render();
      }
    } catch (e) {
      d.saving = false;
      Z.toast(e.message || 'Не удалось сохранить', 'err');
      render();
    }
  }

  Z.isLocalUrl = function (u) {
    try {
      const h = new URL(String(u || '')).hostname.toLowerCase();
      return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h.endsWith('.local') || /^192\.168\./.test(h) || /^10\./.test(h);
    } catch (e) { return false; }
  };

  Z.renderProvidersTab = function (body) {
    notice = notice || '';
    Z.renderProviders(body);
  };
})();
