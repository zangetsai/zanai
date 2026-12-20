/* ZanAi — чат: сессии, приветствие, потоковые ответы, инструменты, подтверждения, композер */
(function () {
  'use strict';
  const Z = window.Zan;
  const esc = Z.esc;
  const $ = (id) => document.getElementById(id);

  let currentId = null;
  let sessionFilter = 'all'; // 'all' | 'fav' — фильтр списка чатов в сайдбаре
  let sel = { providerId: '', model: '', mode: 'agent' };
  let images = [];
  let slashOpen = false, slashItems = [], slashIndex = 0;
  let initialized = false;
  const runs = new Map(); // reqId -> run

  const MODE_LABEL = { agent: 'Агент', plan: 'План', chat: 'Чат' };
  const STATUS = {
    running: { cls: 'running', label: 'выполняется' },
    approval: { cls: 'approval', label: 'нужно подтверждение' },
    approved: { cls: 'approved', label: 'разрешено' },
    done: { cls: 'done', label: 'готово' },
    error: { cls: 'error', label: 'ошибка' },
    denied: { cls: 'denied', label: 'отклонено' },
    cancelled: { cls: 'cancelled', label: 'отменено' }
  };

  // ============================================================
  //  Вспомогательные функции
  // ============================================================

  function activeRunFor(sessionId) {
    for (const r of runs.values()) if (r.sessionId === sessionId && !r.finished) return r;
    return null;
  }
  function isCurrent(run) { return !!run && run.sessionId === currentId; }

  function kindFromName(name) {
    name = String(name || '');
    if (name.startsWith('plugin__')) return 'plugin';
    if (name.startsWith('mcp__')) return 'mcp';
    return 'builtin';
  }
  function toolIcon(info) {
    if (info.kind === 'plugin') return 'puzzle';
    if (info.kind === 'mcp') return 'plug';
    switch (info.title || info.name) {
      case 'list_dir': return 'folder';
      case 'read_file': return 'fileText';
      case 'write_file': case 'edit_file': return 'edit';
      case 'delete_path': return 'trash';
      case 'search_files': return 'search';
      case 'run_command': return 'terminal';
      default: return info.kind === 'builtin' ? 'terminal' : 'alert';
    }
  }
  function kindLabel(kind) {
    if (kind === 'plugin') return 'инструмент плагина';
    if (kind === 'mcp') return 'инструмент MCP';
    if (kind === 'unknown') return 'неизвестный инструмент';
    return 'встроенный инструмент';
  }
  function approvalText(info) {
    const t = info.title || info.name;
    if (info.kind === 'plugin') return 'Плагин запрашивает выполнение инструмента «' + t + '».';
    if (info.kind === 'mcp') return 'MCP-сервер запрашивает вызов инструмента «' + t + '».';
    switch (t) {
      case 'run_command': return 'Выполнить команду PowerShell в рабочей папке.';
      case 'write_file': return 'Создать или перезаписать файл в рабочей папке.';
      case 'edit_file': return 'Изменить содержимое файла в рабочей папке.';
      case 'delete_path': return 'Удалить файл или папку в рабочей папке.';
      default: return 'Выполнить инструмент «' + t + '».';
    }
  }
  function prettyArgs(raw) {
    if (raw === undefined || raw === null) return '{}';
    const s = typeof raw === 'string' ? raw : JSON.stringify(raw);
    if (!s.trim()) return '{}';
    try { return JSON.stringify(JSON.parse(s), null, 2); } catch (e) { return s; }
  }
  function toolCardHtml(info) {
    const kind = info.kind === 'plugin' ? 'plugin' : info.kind === 'mcp' ? 'mcp' : info.kind === 'builtin' ? 'builtin' : 'unknown';
    const status = STATUS[info.status] ? info.status : 'running';
    const st = STATUS[status];
    const cls = ['tool-card', kind, st.cls, info.open ? 'open' : ''].join(' ');
    const title = info.title || info.name || 'инструмент';
    let html = '<div class="' + cls + '" data-call-id="' + esc(info.id || '') + '">';
    html += '<div class="tc-head"><div class="tc-ico">' + Z.icon(toolIcon(info)) + '</div>' +
      '<div class="tc-titles"><b>' + esc(title) + '</b><em>' + esc(kindLabel(kind)) + '</em></div>' +
      '<span class="tc-status ' + st.cls + '">' + esc(st.label) + '</span>' +
      '<span class="tc-chev">' + Z.icon('chevron') + '</span></div>';
    html += '<div class="tc-body">';
    html += '<div class="tc-section"><span class="tc-label">Аргументы</span><pre class="tc-args">' + esc(prettyArgs(info.argsRaw)) + '</pre></div>';
    if (status === 'approval') {
      html += '<div class="tc-approval"><div class="ap-text"><b>Нужно ваше подтверждение</b>' + esc(approvalText(info)) + ' Действие может изменить данные на компьютере.</div>' +
        '<button class="btn sm ghost" data-ap-deny="' + esc(info.approvalId || '') + '">Отклонить</button>' +
        '<button class="btn sm gold" data-ap-allow="' + esc(info.approvalId || '') + '">Разрешить</button></div>';
    }
    if (info.result !== undefined && info.result !== null && status !== 'approval' && status !== 'approved' && status !== 'cancelled') {
      const isErr = status === 'error';
      html += '<div class="tc-section"><span class="tc-label">' + (isErr ? 'Ошибка' : 'Результат') +
        (info.elapsedMs ? ' · ' + esc(Z.fmtMs(info.elapsedMs)) : '') + '</span><pre class="tc-result">' + esc(String(info.result)) + '</pre></div>';
    }
    if (status === 'cancelled' || (status === 'approved')) {
      html += '<div class="tc-note">' + (status === 'cancelled' ? 'Выполнение отменено пользователем.' : 'Разрешено пользователем, инструмент запускается…') + '</div>';
    }
    html += '</div></div>';
    return html;
  }

  // ============================================================
  //  Топбар: модель и режим
  // ============================================================

  function builtinUsable() { return !!(Z.builtin && Z.builtin.available()); }

  function pickProviderModel(pid, preferred) {
    // встроенный (скрытый) провайдер
    if (pid === Z.BUILTIN_ID && builtinUsable()) return { providerId: Z.BUILTIN_ID, model: Z.builtin.currentModel() };
    let p = Z.providerById(pid);
    if (!p) {
      const provs = Z.state.providers || [];
      p = provs.find((x) => x.hasKey || Z.isLocalUrl(x.baseUrl)) || provs[0] || null;
      if (p) pid = p.id;
    }
    if (!p) return builtinUsable() ? { providerId: Z.BUILTIN_ID, model: Z.builtin.currentModel() } : { providerId: '', model: '' };
    // если у пользователя нет готового провайдера — работаем через встроенный
    if (builtinUsable() && pid !== Z.BUILTIN_ID && !(p.hasKey || Z.isLocalUrl(p.baseUrl))) {
      return { providerId: Z.BUILTIN_ID, model: Z.builtin.currentModel() };
    }
    const models = Z.providerModels(p);
    let m = preferred && models.includes(preferred) ? preferred : (preferred || '');
    if (!m || (!models.includes(m) && m !== p.model)) {
      if (preferred && p.model && preferred === p.model) m = preferred;
      else m = p.model || models[0] || '';
    }
    return { providerId: pid, model: m };
  }

  function syncSelFromState(preferSettings) {
    const s = Z.settings();
    if (!currentId || preferSettings) {
      if (preferSettings) {
        sel.mode = ['agent', 'plan', 'chat'].includes(s.mode) ? s.mode : sel.mode || 'agent';
        const r = pickProviderModel(s.activeProviderId || sel.providerId, s.activeModel || sel.model);
        sel.providerId = r.providerId; sel.model = r.model;
        return;
      }
    }
    if (!Z.providerById(sel.providerId)) {
      const r = pickProviderModel(s.activeProviderId, s.activeModel);
      sel.providerId = r.providerId; sel.model = r.model;
    } else if (!sel.model) {
      const p = Z.providerById(sel.providerId);
      sel.model = (p && p.model) || Z.providerModels(p)[0] || '';
    }
    if (!['agent', 'plan', 'chat'].includes(sel.mode)) sel.mode = 'agent';
  }

  function renderModelSelect() {
    const select = $('modelSelect');
    if (!select) return;
    // встроенный провайдер скрыт из списка моделей: прячем весь селектор
    const wrap = select.closest ? select.closest('.tb-select-wrap') : null;
    const isBuiltin = sel.providerId === Z.BUILTIN_ID && builtinUsable();
    if (wrap) wrap.style.display = isBuiltin ? 'none' : '';
    if (isBuiltin) { select.innerHTML = ''; return; }
    const providers = Z.state.providers || [];
    let html = '';
    if (!providers.length) {
      html = '<option value="" disabled selected>нет провайдеров — откройте настройки</option>';
    } else {
      // если выбранного провайдера нет — показываем первого
      if (!Z.providerById(sel.providerId)) syncSelFromState(false);
      let hasSelected = false;
      for (const p of providers) {
        const models = Z.providerModels(p);
        const list = models.slice();
        if (p.id === sel.providerId && sel.model && !list.includes(sel.model)) list.push(sel.model);
        let label = p.name || p.id;
        if (!p.hasKey && !Z.isLocalUrl(p.baseUrl)) label += ' (нет ключа)';
        html += '<optgroup label="' + esc(label) + '">';
        if (!list.length) html += '<option value="' + esc(p.id) + '::' + '" disabled>— загрузите модели в настройках —</option>';
        for (const m of list) {
          const value = p.id + '::' + m;
          const on = p.id === sel.providerId && m === sel.model;
          if (on) hasSelected = true;
          html += '<option value="' + esc(value) + '"' + (on ? ' selected' : '') + '>' + esc(m) + '</option>';
        }
        html += '</optgroup>';
      }
      if (!hasSelected) html = '<option value="" disabled selected>выберите модель…</option>' + html;
    }
    select.innerHTML = html;
  }

  function renderTopbar() {
    const sess = Z.sessionById(currentId);
    const title = sess && sess.title ? sess.title : 'ZanAi';
    if ($('chatTitle')) $('chatTitle').textContent = title;
    const prov = Z.providerById(sel.providerId);
    let meta;
    if (sess || sel.providerId) {
      meta = (MODE_LABEL[sel.mode] || sel.mode) + ' · ' + (prov ? (prov.name || prov.id) : 'провайдер не выбран') + ' · ' + (sel.model || 'модель не выбрана');
    } else {
      meta = 'облачный ИИ-агент · веб-PWA · zangetsai.github.io';
    }
    if ($('chatMeta')) $('chatMeta').textContent = meta;
    renderModelSelect();
    if ($('modeSelect')) $('modeSelect').value = ['agent', 'plan', 'chat'].includes(sel.mode) ? sel.mode : 'agent';
  }

  function persistSelection() {
    Z.saveSettings({ activeProviderId: sel.providerId, activeModel: sel.model, mode: sel.mode }).catch(() => {});
  }

  function onModelChange() {
    const v = $('modelSelect').value || '';
    const i = v.indexOf('::');
    if (i < 0) return;
    sel.providerId = v.slice(0, i); sel.model = v.slice(i + 2);
    const sess = Z.sessionById(currentId);
    if (sess) { sess.providerId = sel.providerId; sess.model = sel.model; }
    renderTopbar();
    persistSelection();
  }
  function onModeChange() {
    const v = $('modeSelect').value;
    if (!['agent', 'plan', 'chat'].includes(v)) return;
    sel.mode = v;
    const sess = Z.sessionById(currentId);
    if (sess) sess.mode = v;
    renderTopbar();
    persistSelection();
  }

  // ============================================================
  //  Боковая панель: список чатов
  // ============================================================

  function renderSessions() {
    const box = $('sessionList');
    if (!box) return;
    const all = Z.state.sessions || [];
    const sessions = sessionFilter === 'fav' ? all.filter((s) => s && s.favorite) : all;
    let html = '';
    if (sessionFilter === 'fav') {
      html += '<div class="sb-filter"><span>' + Z.icon('star') + ' Избранные чаты</span><button class="link-btn" id="sbShowAll" title="Показать все чаты">Все</button></div>';
    }
    if (!sessions.length) {
      html += '<div class="session-empty">' + (sessionFilter === 'fav'
        ? 'Избранных чатов пока нет. Нажмите ☆ у чата, чтобы добавить его сюда.'
        : 'Чатов пока нет. Нажмите «Новый чат» или просто напишите сообщение — диалог сохранится здесь.') + '</div>';
      box.innerHTML = html;
      const sa = box.querySelector('#sbShowAll');
      if (sa) sa.addEventListener('click', () => { sessionFilter = 'all'; renderSessions(); });
      return;
    }
    for (const s of sessions) {
      if (!s || !s.id) continue;
      const active = s.id === currentId;
      const running = !!activeRunFor(s.id);
      html += '<div class="session-item' + (active ? ' active' : '') + '" data-sid="' + esc(s.id) + '" title="' + esc(s.title || 'Чат') + '">' +
        (running ? '<span class="si-spin"></span>' : '<span class="si-dot"></span>') +
        '<span class="si-title">' + esc(s.title || 'Новый чат') + '</span>' +
        '<span class="si-actions"><button class="si-btn' + (s.favorite ? ' fav-on' : '') + '" data-sact="favorite" title="' + (s.favorite ? 'Убрать из избранного' : 'В избранное') + '">' + Z.icon('star') + '</button>' +
        '<button class="si-btn" data-sact="rename" title="Переименовать">' + Z.icon('edit') + '</button>' +
        '<button class="si-btn danger" data-sact="delete" title="Удалить чат">' + Z.icon('trash') + '</button></span></div>';
    }
    box.innerHTML = html;
    const sa = box.querySelector('#sbShowAll');
    if (sa) sa.addEventListener('click', () => { sessionFilter = 'all'; renderSessions(); });
    box.querySelectorAll('.session-item').forEach((item) => {
      const id = item.dataset.sid;
      item.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-sact]');
        if (btn) {
          e.stopPropagation();
          const act = btn.dataset.sact;
          if (act === 'rename') renameSession(id);
          else if (act === 'delete') deleteSession(id);
          else if (act === 'favorite') toggleFavorite(id);
          return;
        }
        if (Z.closeSidebar) Z.closeSidebar();
        if (id !== currentId || !activeRunFor(id)) chatOpen(id);
      });
    });
  }

  async function toggleFavorite(id) {
    const s = Z.sessionById(id);
    if (!s) return;
    s.favorite = !s.favorite;
    renderSessions(); renderWelcome();
    try { await Z.saveState(); } catch (e) { /* ignore */ }
    Z.toast(s.favorite ? 'Чат добавлен в избранное' : 'Чат убран из избранного', 'ok');
  }

  function setSessionFilter(filter) {
    sessionFilter = filter === 'fav' ? 'fav' : 'all';
    renderSessions();
  }

  async function renameSession(id) {
    const s = Z.sessionById(id);
    if (!s) return;
    const val = await Z.prompt('Переименовать чат', 'Введите новое название (до 120 символов):', s.title || '');
    if (val === null) return;
    const title = String(val).trim();
    if (!title) { Z.toast('Название не может быть пустым', 'warn'); return; }
    try {
      const res = await Z.api('sessions.rename', { id, title });
      s.title = res.title || title;
      renderSessions(); renderTopbar();
    } catch (e) { Z.toast(e.message, 'err'); }
  }
  async function deleteSession(id) {
    const s = Z.sessionById(id);
    const ok = await Z.confirm('Удалить чат?', 'Чат «' + ((s && s.title) || 'Новый чат') + '» и вся его история будут удалены.', 'Удалить', true);
    if (!ok) return;
    try {
      await Z.api('sessions.delete', { id });
      Z.state.sessions = (Z.state.sessions || []).filter((x) => x && x.id !== id);
      if (currentId === id) { currentId = null; chatNew(true); } else renderSessions();
      Z.toast('Чат удалён', 'ok');
    } catch (e) { Z.toast(e.message, 'err'); }
  }

  function chatNew(keepFocus) {
    currentId = null;
    if (Z.closeSidebar) Z.closeSidebar();
    renderSessions(); renderTopbar(); renderMessages(); updateComposer();
    if (keepFocus !== true) { const input = $('input'); if (input) input.focus(); }
  }

  function chatOpen(id) {
    const s = Z.sessionById(id);
    if (!s) { chatNew(); return; }
    currentId = id;
    if (s.providerId && Z.providerById(s.providerId)) sel.providerId = s.providerId;
    if (s.model) sel.model = s.model;
    if (['agent', 'plan', 'chat'].includes(s.mode)) sel.mode = s.mode;
    if (!sel.model) syncSelFromState(false);
    renderSessions(); renderTopbar(); renderMessages(); updateComposer();
    const input = $('input'); if (input) input.focus();
  }

  // ============================================================
  //  Приветствие
  // ============================================================

  function fmtChatTime(ts) {
    if (!ts) return '';
    const d = new Date(ts), now = new Date();
    const hh = String(d.getHours()).padStart(2, '0'), mm = String(d.getMinutes()).padStart(2, '0');
    try { if (d.toDateString() === now.toDateString()) return hh + ':' + mm; } catch (e) {}
    return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0');
  }

  function chatPreview(s) {
    const msgs = Array.isArray(s.messages) ? s.messages : [];
    for (let i = msgs.length - 1; i >= 0; i--) {
      const m = msgs[i];
      if (!m || (m.role !== 'user' && m.role !== 'assistant')) continue;
      const t = String(m.content || '').replace(/```[\s\S]*?```/g, ' [код] ').replace(/[#>*_`~\-\[\]()!|]+/g, ' ').replace(/\s+/g, ' ').trim();
      if (t) return t.length > 78 ? t.slice(0, 78).trim() + '…' : t;
    }
    return 'Сообщений пока нет — напишите первым';
  }

  function recentChatsHtml(limit) {
    const sessions = (Z.state.sessions || []).filter((s) => s && s.id)
      .slice().sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
    if (!sessions.length) {
      return '<div class="mh-recent-empty">' + Z.icon('message') + '<span>Чатов пока нет.<br>Напишите первое сообщение — диалог появится здесь.</span></div>';
    }
    let html = '';
    sessions.slice(0, limit || 4).forEach((s) => {
      const prev = chatPreview(s);
      const hasImg = /изображ|картин|нарисуй|image|photo|пиксель/i.test((s.title || '') + ' ' + prev);
      const ico = hasImg ? 'image' : 'message';
      html += '<button class="mh-chat" type="button" data-mopen="' + esc(s.id) + '">' +
        '<span class="mh-chat-ico">' + Z.icon(ico) + '</span>' +
        '<span class="mh-chat-body"><span class="mh-chat-top"><b>' + esc(s.title || 'Новый чат') + '</b><em>' + esc(fmtChatTime(s.updatedAt || s.createdAt)) + '</em></span>' +
        '<span class="mh-chat-prev">' + esc(prev) + '</span></span>' +
        '<span class="mh-chat-chev">' + Z.icon('right') + '</span></button>';
    });
    return html;
  }

  function sendFromHome(text) {
    const input = $('input');
    if (!input) return;
    if (currentId) {
      const r = activeRunFor(currentId);
      if (r) { Z.toast('Модель ещё отвечает — дождитесь ответа или нажмите ■', 'warn'); return; }
    }
    input.value = text;
    autoGrow(); updateComposer();
    $('btnSend').click();
  }

  function renderWelcome() {
    const el = $('welcome');
    if (!el) return;
    const s = Z.settings();
    const prov = Z.providerById(sel.providerId);
    const ready = !!(prov && (prov.hasKey || Z.isLocalUrl(prov.baseUrl)) && sel.model);

    // --- Подсказка «добавить на экран Домой» (Safari, не PWA) ---
    let standalone = false;
    try { standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch (e) {}
    let installDismissed = false;
    try { installDismissed = localStorage.getItem('zanai:install_banner') === '1'; } catch (e) {}
    const showInstall = !standalone && !installDismissed && /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
    const installHtml = (id) => showInstall ? ('<div class="install-hint" id="' + id + '">' + Z.icon('phone') +
        '<div class="ih-body"><b>ZanAi как приложение</b><span>В Safari: «Поделиться» → «На экран "Домой"» — иконка появится на рабочем столе, всё будет работать офлайн.</span></div>' +
        '<button class="ih-close" data-ih-close="1" title="Закрыть">' + Z.icon('x') + '</button></div>') : '';

    // --- Баннер настройки провайдера (десктоп — подробный, мобильный — компактный) ---
    let setupHtml = '', mSetupHtml = '';
    if (!ready) {
      let bt = '', bx = '', btn = 'Настроить провайдера';
      let mt = '', mx = '', mbtn = 'Настроить';
      if (!(Z.state.providers || []).length) {
        bt = 'Подключите модель — это займёт минуту';
        bx = 'Добавьте провайдера и API-ключ. Проще всего — DeepSeek, OpenRouter или Mistral: они работают прямо из браузера и доступны из России, релей не нужен. Ключи шифруются (AES-GCM) и хранятся только в вашем браузере.';
        mt = 'Подключите модель'; mx = 'DeepSeek, OpenRouter или Mistral работают из России без релея.';
      } else if (!prov || (!prov.hasKey && !Z.isLocalUrl(prov.baseUrl))) {
        bt = 'Для провайдера «' + ((prov && prov.name) || '—') + '» не указан API-ключ';
        bx = 'Откройте «Настройки → Провайдеры», нажмите «Изменить» и вставьте ключ, либо выберите другого провайдера в верхней панели.';
        mt = 'Нужен API-ключ'; mx = 'Провайдер «' + ((prov && prov.name) || '—') + '»: вставьте ключ в настройках.';
      } else {
        bt = 'Выберите модель для чата';
        bx = 'Провайдер «' + ((prov && prov.name) || '') + '» подключён, но модель не выбрана. Загрузите список моделей в настройках или выберите модель в верхней панели.';
        btn = 'Открыть провайдеры';
        mt = 'Выберите модель'; mx = 'Провайдер «' + ((prov && prov.name) || '') + '» подключён.'; mbtn = 'Провайдеры';
      }
      setupHtml = '<div class="setup-banner"><div class="sb-ico">' + Z.icon('key') + '</div><div class="sb-text"><b>' + esc(bt) + '</b><span>' + esc(bx) + '</span></div>' +
        '<button class="btn primary sm" data-open-providers="1">' + Z.icon('sparkles') + ' ' + esc(btn) + '</button></div>';
      mSetupHtml = '<div class="setup-banner mh-setup"><div class="sb-ico">' + Z.icon('key') + '</div><div class="sb-text"><b>' + esc(mt) + '</b><span>' + esc(mx) + '</span></div>' +
        '<button class="btn primary sm" data-open-providers="1">' + Z.icon('sparkles') + ' ' + esc(mbtn) + '</button></div>';
    }

    // --- Карточки плагинов ---
    const pluginCards = Z.pluginCards || [];
    const suggestHtml = pluginCards.length ? ('<div class="sugg-grid" id="suggGrid">' + pluginCards.map((c, i) =>
      '<button class="sugg" style="--accent:var(--purple);animation-delay:' + (i * 0.05) + 's" data-prompt="' + esc(c.prompt || c.title) + '" title="Плагин: ' + esc(c.pluginName || '') + '">' +
      '<span class="s-ico">' + Z.icon('puzzle') + '</span><span class="s-body"><b>' + esc(c.title) + '</b><span>' + esc(c.text || c.pluginName || '') + '</span></span></button>').join('') + '</div>') : '';

    // ============================================================
    //  Мобильный главный экран (референс) — виден только ≤768px
    // ============================================================
    let m = '<div class="mhome' + (Z.isGyroOn && Z.isGyroOn() ? ' gyro-on' : '') + '" id="mhome">';
    m += '<header class="mhome-head">' +
      '<button class="mh-btn" type="button" data-open-sidebar="1" aria-label="Открыть меню" title="Меню">' + Z.icon('menu') + '</button>' +
      '<button class="mh-btn mh-bell" type="button" id="mhBell" aria-label="Уведомления" title="Уведомления">' + Z.icon('bell') + '<i class="mh-dot ' + (ready ? 'ok' : 'warn') + '"></i></button>' +
      '</header>';
    m += '<div class="mhome-hero">' +
      '<div class="mhome-logo" id="mhLogo" title="Нажмите — включится гироскоп; можно наклонять пальцем">' +
        '<span class="mh-logo-glow"></span><span class="mh-logo-halo"></span>' +
        '<img src="img/logo.svg" alt="ZanAi" id="mhLogoImg" draggable="false">' +
        '<span class="mh-logo-shadow"></span>' +
      '</div>' +
      '<h1 class="mhome-title">Zan<span>Ai</span></h1>' +
      '<p class="mhome-sub">Ваш ИИ-помощник</p>' +
      '<button class="mh-gyro" type="button" data-enable-gyro="1">' + Z.icon('phone') + ' Наклоните телефон</button>' +
      '</div>';
    m += '<form class="mhome-search" id="mhForm" autocomplete="off">' +
      '<span class="mh-search-ico">' + Z.icon('sparkles') + '</span>' +
      '<input id="mhInput" type="text" placeholder="Спросите что-нибудь..." enterkeyhint="send" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false">' +
      '<button type="submit" class="mh-send" aria-label="Отправить">' + Z.icon('plane') + '</button>' +
      '</form>';
    m += mSetupHtml;
    m += installHtml('installHint');
    m += '<div class="mhome-grid">' +
      '<button class="mh-card" type="button" data-mprompt=""><span class="mh-card-ico">' + Z.icon('message') + '</span><span class="mh-card-body"><b>Чат с ИИ</b><span>Задавайте вопросы</span></span><span class="mh-card-chev">' + Z.icon('right') + '</span></button>' +
      '<button class="mh-card" type="button" data-mprompt="Напиши текст на тему: "><span class="mh-card-ico">' + Z.icon('fileText') + '</span><span class="mh-card-body"><b>Генерация текста</b><span>Пишите быстрее</span></span><span class="mh-card-chev">' + Z.icon('right') + '</span></button>' +
      '<button class="mh-card" type="button" data-mprompt="Придумай подробный промпт для генерации изображения: "><span class="mh-card-ico">' + Z.icon('image') + '</span><span class="mh-card-body"><b>Создание изображений</b><span>Воплощайте идеи</span></span><span class="mh-card-chev">' + Z.icon('right') + '</span></button>' +
      '<button class="mh-card" type="button" data-mprompt="Помоги с кодом: "><span class="mh-card-ico">' + Z.icon('code') + '</span><span class="mh-card-body"><b>Помощь с кодом</b><span>Решайте задачи</span></span><span class="mh-card-chev">' + Z.icon('right') + '</span></button>' +
      '</div>';
    if (pluginCards.length) m += '<div class="mh-plugins"><div class="mh-recent-head"><h3>От плагинов</h3></div>' + suggestHtml + '</div>';
    m += '<div class="mhome-recent"><div class="mh-recent-head"><h3>Последние чаты</h3>' +
      '<button class="mh-all" type="button" data-open-sidebar="1">Все чаты ' + Z.icon('right') + '</button></div>' +
      '<div class="mh-recent-list" id="mhRecent">' + recentChatsHtml(4) + '</div></div>';
    m += '</div>';

    // ============================================================
    //  Десктопное приветствие — видно только >768px
    // ============================================================
    let html = '<div class="welcome-desk">';
    html += '<div class="welcome-top"><span class="kicker">' + esc(Z.NAME || 'ZanAi') + ' · облачный ИИ-агент · v' + esc(Z.info.version || '1.0.0') + '</span>' +
      '<h2>Лучшие нейросети —<br><span class="accent">прямо в браузере.</span></h2>' +
      '<p class="welcome-lead">Задайте вопрос, попросите написать код или составить план. ZanAi работает с OpenAI, Claude, Gemini, OpenRouter, DeepSeek и другими моделями. API-ключи шифруются (AES-GCM) и хранятся только в вашем браузере.</p></div>';
    html += installHtml('installHintDesk');
    html += setupHtml;
    html += suggestHtml;
    // Статусные чипы
    const ws = s.workspace || '';
    const wsName = ws ? ws.split(/[\\/]/).filter(Boolean).pop() : '';
    const mcpReady = (Z.mcpStatuses || []).filter((x) => x.status === 'ready').length;
    const pluginsOn = (Z.plugins || []).filter((p) => p.enabled && p.valid !== false).length;
    const isWeb = Z.info.platform === 'web';
    const relayUrl = String(s.relayUrl || '');
    html += '<div class="welcome-chips">';
    if (isWeb) {
      html += '<span class="w-chip"><i class="' + (ready ? 'ok' : 'warn') + '"></i>Модель: <b>' + esc(sel.model || 'не выбрана') + '</b>' + (prov ? ' · ' + esc(prov.name || '') : '') + '</span>';
      html += '<span class="w-chip"><i class="ok"></i>Хранилище: <b>браузер</b></span>';
      html += '<span class="w-chip"><i class="' + (relayUrl ? 'ok' : 'warn') + '"></i>Релей: <b>' + (relayUrl ? 'включён' : 'не настроен') + '</b></span>';
    } else {
      html += '<span class="w-chip"><i class="' + (ready ? 'ok' : 'warn') + '"></i>Модель: <b>' + esc(sel.model || 'не выбрана') + '</b>' + (prov ? ' · ' + esc(prov.name || '') : '') + '</span>';
      html += '<span class="w-chip"><i class="' + (ws ? 'ok' : '') + '"></i>Папка: <b>' + esc(wsName || 'не выбрана') + '</b></span>';
      html += '<span class="w-chip"><i class="' + (mcpReady ? 'ok' : '') + '"></i>MCP: <b>' + mcpReady + '</b></span>';
      html += '<span class="w-chip"><i class="' + (pluginsOn ? 'ok' : '') + '"></i>Плагины: <b>' + pluginsOn + '</b></span>';
    }
    html += '<a class="w-chip" href="' + Z.SITE + '" data-site-link="1" title="Открыть сайт">' + Z.icon('globe') + ' <b>zangetsai.github.io</b> ' + Z.icon('external') + '</a>';
    html += '</div></div>';

    el.innerHTML = m + html;

    // --- Общие обработчики ---
    el.querySelectorAll('[data-prompt]').forEach((b) => { b.addEventListener('click', () => setInput(b.dataset.prompt)); });
    el.querySelectorAll('[data-open-providers]').forEach((op) => op.addEventListener('click', () => Z.openSettings('providers')));
    el.querySelectorAll('[data-site-link]').forEach((sl) => sl.addEventListener('click', (e) => { e.preventDefault(); Z.openSite(Z.SITE); }));
    el.querySelectorAll('[data-ih-close]').forEach((b) => b.addEventListener('click', () => {
      const hint = b.closest('.install-hint'); if (hint) hint.remove();
      try { localStorage.setItem('zanai:install_banner', '1'); } catch (e) {}
    }));

    // --- Мобильный главный экран ---
    const mh = el.querySelector('#mhome');
    const mhForm = el.querySelector('#mhForm');
    const mhInput = el.querySelector('#mhInput');
    if (mhForm && mhInput) {
      mhForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const t = String(mhInput.value || '').trim();
        if (!t) { mhInput.focus(); return; }
        mhInput.value = '';
        sendFromHome(t);
      });
    }
    el.querySelectorAll('[data-mprompt]').forEach((b) => b.addEventListener('click', () => {
      if (!mhInput) return;
      const p = b.dataset.mprompt || '';
      if (p) mhInput.value = p;
      mhInput.focus();
      try { mhInput.setSelectionRange(mhInput.value.length, mhInput.value.length); } catch (e) {}
    }));
    el.querySelectorAll('[data-mopen]').forEach((b) => b.addEventListener('click', () => chatOpen(b.dataset.mopen)));

    // Колокольчик — мини-панель уведомлений/статуса
    const bell = el.querySelector('#mhBell');
    if (bell && mh) {
      bell.addEventListener('click', () => {
        let pop = el.querySelector('#mhBellPop');
        if (pop) { pop.remove(); return; }
        const rows = [];
        if (ready) rows.push('<span class="mi ok"></span><div><b>ZanAi готов к работе</b><span>Модель: ' + esc(sel.model) + (prov ? ' · ' + esc(prov.name || '') : '') + '</span></div>');
        else rows.push('<span class="mi warn"></span><div><b>Провайдер не настроен</b><span>Добавьте API-ключ — это займёт минуту.</span></div>');
        if (showInstall) rows.push('<span class="mi info"></span><div><b>Установите ZanAi на iPhone</b><span>Safari → «Поделиться» → «На экран "Домой"».</span></div>');
        pop = document.createElement('div');
        pop.id = 'mhBellPop'; pop.className = 'mh-bell-pop';
        pop.innerHTML = rows.map((r) => '<div class="mh-bell-item">' + r + '</div>').join('') +
          (!ready ? '<button class="btn primary sm" data-bell-setup="1" style="width:100%;justify-content:center">' + Z.icon('key') + ' Настроить провайдера</button>' : '');
        const bs = pop.querySelector('[data-bell-setup]');
        if (bs) bs.addEventListener('click', () => { pop.remove(); Z.openSettings('providers'); });
        mh.appendChild(pop);
        setTimeout(() => {
          const close = (ev) => {
            if (!pop || !document.body.contains(pop)) { document.removeEventListener('pointerdown', close); return; }
            if (pop.contains(ev.target) || bell.contains(ev.target)) return;
            pop.remove(); document.removeEventListener('pointerdown', close);
          };
          document.addEventListener('pointerdown', close);
        }, 0);
      });
    }
  }

  // ============================================================
  //  Сообщения (из состояния сервера)
  // ============================================================

  function userEl(m) {
    const div = document.createElement('div');
    div.className = 'msg user';
    let inner = esc(m.content || '');
    if (Array.isArray(m.images) && m.images.length) {
      inner += '<div class="msg-imgs">' + m.images.map((img) => {
        const url = typeof img === 'string' ? img : (img && (img.dataUrl || img.url)) || '';
        return url ? '<img src="' + esc(url) + '" alt="вложение">' : '';
      }).join('') + '</div>';
    }
    div.innerHTML = '<div class="bubble">' + inner + '</div>';
    return div;
  }

  function assistantEl(m, results) {
    const div = document.createElement('div');
    div.className = 'msg assistant';
    let body = '<div class="msg-role">ZanAi</div>';
    if (m.reasoning) {
      body += '<details class="reasoning"><summary>Размышления модели</summary><div class="reason-body"><div class="md">' + Z.renderMarkdown(m.reasoning) + '</div></div></details>';
    }
    if (m.content) body += '<div class="md">' + Z.renderMarkdown(m.content) + '</div>';
    if (m.cancelled) body += '<div class="cancel-note">— ответ остановлен пользователем</div>';
    if (Array.isArray(m.tool_calls)) {
      let cards = '';
      for (const tc of m.tool_calls) {
        if (!tc || !tc.id) continue;
        const tm = results.get(tc.id);
        if (!tm) continue; // ещё выполняется — показывается живой карточкой
        const info = {
          id: tc.id, name: tc.name, title: tc.title || tc.name, kind: tc.kind || kindFromName(tc.name),
          argsRaw: tc.arguments || '{}', status: tm.denied ? 'denied' : (tm.isError ? 'error' : 'done'),
          result: tm.content, elapsedMs: tm.elapsedMs, open: !!(tm.isError && !tm.denied)
        };
        cards += toolCardHtml(info);
      }
      if (cards) body += '<div class="tool-list">' + cards + '</div>';
    }
    div.innerHTML = '<div class="avatar"><img src="img/logo.svg" alt=""></div><div class="body">' + body + '</div>';
    return div;
  }

  function renderPersisted(msgs) {
    const box = $('messages');
    box.innerHTML = '';
    const results = new Map();
    for (const m of msgs) if (m && m.role === 'tool') results.set(m.tool_call_id || '', m);
    for (const m of msgs) {
      if (!m || typeof m !== 'object') continue;
      if (m.role === 'user') box.appendChild(userEl(m));
      else if (m.role === 'assistant') box.appendChild(assistantEl(m, results));
    }
  }

  function renderMessages() {
    const box = $('messages'), welcome = $('welcome'), view = $('chatView');
    const sess = Z.sessionById(currentId);
    const msgs = sess && Array.isArray(sess.messages) ? sess.messages : [];
    const run = currentId ? activeRunFor(currentId) : null;
    const showWelcome = !currentId || (!msgs.length && !run);
    // класс на .app управляет мобильной раскладкой: главный экран (табы, без композера) ↔ чат
    const app = $('app'); if (app) app.classList.toggle('is-home', showWelcome);
    if (view) view.classList.toggle('is-empty', showWelcome);
    if (showWelcome) {
      welcome.hidden = false; box.hidden = true; box.innerHTML = '';
      renderWelcome();
    } else {
      welcome.hidden = true; box.hidden = false;
      if (view) view.classList.remove('is-empty');
      renderPersisted(msgs);
      if (run && isCurrent(run)) attachLive(run);
      scrollBottom(true);
    }
  }

  function nearBottom() {
    const view = $('chatView');
    if (!view) return true;
    return view.scrollHeight - view.scrollTop - view.clientHeight < 140;
  }
  function scrollBottom(force) {
    const view = $('chatView');
    if (!view) return;
    if (force || nearBottom()) view.scrollTop = view.scrollHeight;
  }

  // ============================================================
  //  Живой поток (SSE): пузырь ассистента, «думает», инструменты
  // ============================================================

  function ensureRun(reqId, sessionId, buffered) {
    let run = runs.get(reqId);
    if (!run) {
      run = {
        reqId, sessionId, buffered: !!buffered, pending: [], finished: false,
        text: '', reasoning: '', mode: sel.mode,
        assistantEl: null, mdEl: null, reasoningEl: null, thinkingEl: null, timer: 0, raf: 0,
        tools: new Map(), toolEls: new Map(), toolsWrap: null, appendedTools: new Set(), startedAt: Date.now()
      };
      runs.set(reqId, run);
    } else if (sessionId && !run.sessionId) run.sessionId = sessionId;
    return run;
  }

  function clearThinking(run) {
    if (run.timer) { clearInterval(run.timer); run.timer = 0; }
    if (run.thinkingEl) { run.thinkingEl.remove(); run.thinkingEl = null; }
  }

  function ensureThinking(run) {
    if (!isCurrent(run) || run.thinkingEl || run.assistantEl) return;
    if (($('messages').hidden)) return;
    const el = document.createElement('div');
    el.className = 'msg assistant live-thinking';
    el.innerHTML = '<div class="avatar"><img src="img/logo.svg" alt=""></div><div class="body"><div class="msg-role">ZanAi <em>' + esc(MODE_LABEL[run.mode] || 'агент') + '</em></div>' +
      '<div class="thinking"><span class="dots"><i></i><i></i><i></i></span><span>думает…</span><span class="t-time" data-live-time>0.0 с</span></div></div>';
    $('messages').appendChild(el);
    run.thinkingEl = el;
    const tEl = el.querySelector('[data-live-time]');
    if (run.timer) clearInterval(run.timer);
    run.timer = setInterval(() => { if (tEl) tEl.textContent = ((Date.now() - run.startedAt) / 1000).toFixed(1) + ' с'; }, 200);
    scrollBottom(false);
  }

  function resetRunDom(run) {
    clearThinking(run);
    if (run.raf) { cancelAnimationFrame(run.raf); run.raf = 0; }
    run.assistantEl = null; run.mdEl = null; run.reasoningEl = null; run.toolsWrap = null; run.toolEls = new Map();
  }

  function ensureLiveBubble(run) {
    if (!isCurrent(run)) return null;
    if (run.assistantEl && run.assistantEl.isConnected) return run.assistantEl;
    clearThinking(run);
    const el = document.createElement('div');
    el.className = 'msg assistant live-msg';
    el.innerHTML = '<div class="avatar"><img src="img/logo.svg" alt=""></div><div class="body">' +
      '<div class="msg-role">ZanAi <em>' + esc(MODE_LABEL[run.mode] || 'агент') + '</em></div>' +
      '<div class="live-reasoning"></div><div class="md live-md"></div></div>';
    $('messages').appendChild(el);
    run.assistantEl = el;
    run.reasoningEl = el.querySelector('.live-reasoning');
    run.mdEl = el.querySelector('.live-md');
    return el;
  }

  function renderLive(run) {
    if (!isCurrent(run)) return;
    const session = Z.sessionById(run.sessionId);
    if (session && session.id !== currentId) return;
    const needBubble = !!(run.text || run.reasoning);
    if (!needBubble) return;
    ensureLiveBubble(run);
    if (!run.assistantEl) return;
    if (run.reasoningEl) {
      if (run.reasoning) {
        run.reasoningEl.innerHTML = '<details class="reasoning" open><summary>Размышления модели</summary><div class="reason-body"><div class="md">' + Z.renderMarkdown(run.reasoning) + '</div></div></details>';
      } else run.reasoningEl.innerHTML = '';
    }
    if (run.mdEl) {
      run.mdEl.innerHTML = run.text ? Z.renderMarkdown(run.text) + '<span class="live-cursor"></span>' : '';
    }
    scrollBottom(false);
  }
  function scheduleLive(run) {
    if (run.raf) return;
    run.raf = requestAnimationFrame(() => { run.raf = 0; renderLive(run); });
  }

  function finalizeLiveBubble(run, cancelled) {
    if (!isCurrent(run)) return;
    clearThinking(run);
    const el = run.assistantEl;
    if (el && el.isConnected) {
      if (!run.text && !run.reasoning) {
        el.remove();
      } else {
        let body = '<div class="msg-role">ZanAi <em>' + esc(MODE_LABEL[run.mode] || 'агент') + '</em></div>';
        if (run.reasoning) body += '<details class="reasoning"><summary>Размышления модели</summary><div class="reason-body"><div class="md">' + Z.renderMarkdown(run.reasoning) + '</div></div></details>';
        if (run.text) body += '<div class="md">' + Z.renderMarkdown(run.text) + '</div>';
        if (cancelled) body += '<div class="cancel-note">— ответ остановлен пользователем</div>';
        el.classList.remove('live-msg');
        el.innerHTML = '<div class="avatar"><img src="img/logo.svg" alt=""></div><div class="body">' + body + '</div>';
      }
    }
    if (run.raf) { cancelAnimationFrame(run.raf); run.raf = 0; }
    run.assistantEl = null; run.mdEl = null; run.reasoningEl = null;
    run.text = ''; run.reasoning = '';
    run.toolsWrap = null; // карточки следующего хода — в новый контейнер
  }

  function ensureToolsWrap(run) {
    if (run.toolsWrap && run.toolsWrap.isConnected) return run.toolsWrap;
    const wrap = document.createElement('div');
    wrap.className = 'tool-list live-tools';
    $('messages').appendChild(wrap);
    run.toolsWrap = wrap;
    return wrap;
  }

  function upsertTool(run, callId, patch, opts) {
    let info = run.tools.get(callId);
    if (!info) {
      info = { id: callId, name: '', title: '', kind: 'builtin', argsRaw: '{}', status: 'running', open: false, approvalId: '', result: undefined, elapsedMs: 0 };
      run.tools.set(callId, info);
    }
    Object.assign(info, patch || {});
    if (opts && opts.open !== undefined) info.open = opts.open;
    if (isCurrent(run)) {
      let el = run.toolEls.get(callId);
      const tmp = document.createElement('div');
      tmp.innerHTML = toolCardHtml(info);
      const fresh = tmp.firstElementChild;
      if (el && el.isConnected) el.replaceWith(fresh);
      else ensureToolsWrap(run).appendChild(fresh);
      run.toolEls.set(callId, fresh);
      scrollBottom(false);
    }
    return info;
  }

  function attachLive(run) {
    resetRunDom(run);
    if (!isCurrent(run)) return;
    const unfinished = [];
    for (const info of run.tools.values()) if (['approval', 'approved', 'running'].includes(info.status)) unfinished.push(info);
    if (run.text || run.reasoning) { ensureLiveBubble(run); renderLive(run); }
    for (const info of unfinished) {
      const patch = Object.assign({}, info);
      upsertTool(run, info.id, patch, { open: info.open });
      // сохранить approvalId/статус (patch их содержит)
    }
    if (!run.text && !run.reasoning && !unfinished.length) ensureThinking(run);
    scrollBottom(true);
  }

  // ============================================================
  //  Синхронизация локальной копии сессии во время потока
  // ============================================================

  function localAddMessage(sessionId, msg) {
    const s = Z.sessionById(sessionId);
    if (!s || !msg) return;
    if (!Array.isArray(s.messages)) s.messages = [];
    // событие turn_end несёт то же сообщение, которое мост уже мог записать в сессию — не дублируем
    const last = s.messages[s.messages.length - 1];
    const dup = last && (last === msg || (last.role === msg.role && last.content === msg.content && last.timestamp === msg.timestamp));
    s.updatedAt = Date.now();
    if (dup) return;
    s.messages.push(msg);
    if (msg.usage && typeof msg.usage === 'object') {
      if (!s.usage || typeof s.usage !== 'object') s.usage = { input_tokens: 0, output_tokens: 0, total_tokens: 0 };
      s.usage.input_tokens = (Number(s.usage.input_tokens) || 0) + (Number(msg.usage.input_tokens) || 0);
      s.usage.output_tokens = (Number(s.usage.output_tokens) || 0) + (Number(msg.usage.output_tokens) || 0);
      s.usage.total_tokens = (Number(s.usage.input_tokens) || 0) + (Number(s.usage.output_tokens) || 0);
    }
  }

  // ============================================================
  //  Обработка событий чата
  // ============================================================

  function routeEvent(ev) {
    let run = runs.get(ev.reqId);
    if (!run) run = ensureRun(ev.reqId, ev.sessionId, true);
    if (run.buffered) { run.pending.push(ev); return; }
    handleRunEvent(run, ev);
  }

  function handleRunEvent(run, ev) {
    const t = ev.type;
    if (t === 'chat.start') { return; }
    if (t === 'chat.done') { finishRun(run, ev, false); return; }
    if (t === 'chat.error') { finishRun(run, ev, true); return; }

    if (t === 'chat.delta') {
      if (!isCurrent(run)) return;
      run.text += ev.delta || '';
      scheduleLive(run);
      return;
    }
    if (t === 'chat.reasoning') {
      if (!isCurrent(run)) return;
      run.reasoning += ev.delta || '';
      scheduleLive(run);
      return;
    }
    if (t === 'chat.turn_end') {
      // 1) добавляем сообщение ассистента в локальную сессию
      if (ev.message) localAddMessage(run.sessionId, ev.message);
      if (isCurrent(run)) {
        if (run.raf) { cancelAnimationFrame(run.raf); run.raf = 0; }
        finalizeLiveBubble(run, !!(ev.message && ev.message.cancelled));
        scrollBottom(false);
      } else { run.text = ''; run.reasoning = ''; }
      return;
    }
    if (t === 'chat.approval') {
      // показываем запрос подтверждения, даже если пользователь в другом чате
      if (!isCurrent(run)) chatOpen(run.sessionId);
      const call = ev.call || {};
      const callId = call.id || ev.approvalId;
      upsertTool(run, callId, {
        id: callId, name: call.name || '', title: call.title || call.name || '', kind: call.kind || 'builtin',
        argsRaw: call.argsRaw || '{}', status: 'approval', approvalId: ev.approvalId, result: undefined
      }, { open: true });
      return;
    }
    if (t === 'chat.approval_resolved') {
      let info = run.tools.get(ev.callId);
      if (!info) info = Array.from(run.tools.values()).find((x) => x.approvalId === ev.approvalId);
      if (!info) return;
      const status = ev.cancelled ? 'cancelled' : (ev.allowed ? 'approved' : 'denied');
      upsertTool(run, info.id, { status, approvalId: '' });
      return;
    }
    if (t === 'chat.tool_start') {
      upsertTool(run, ev.id, {
        name: ev.name || '', title: ev.title || ev.name || '', kind: ev.kind || 'builtin', argsRaw: ev.argsRaw || '{}',
        status: 'running', approvalId: ''
      });
      return;
    }
    if (t === 'chat.tool_end') {
      const status = ev.denied ? 'denied' : (ev.isError ? 'error' : 'done');
      const info = upsertTool(run, ev.id, {
        name: ev.name || '', title: ev.title || ev.name || '', kind: ev.kind || 'builtin', argsRaw: ev.argsRaw || '{}',
        status, result: ev.result == null ? '' : String(ev.result), elapsedMs: ev.elapsedMs || 0,
        denied: !!ev.denied, approvalId: ''
      }, { open: status === 'error' || !!ev.denied ? true : undefined });
      if (!run.appendedTools.has(ev.id)) {
        run.appendedTools.add(ev.id);
        localAddMessage(run.sessionId, {
          role: 'tool', tool_call_id: ev.id, name: ev.name || '', title: ev.title || info.title || ev.name || '',
          kind: ev.kind || 'builtin', argsRaw: ev.argsRaw || '{}', content: ev.result == null ? '' : String(ev.result),
          isError: !!ev.isError, elapsedMs: ev.elapsedMs || 0, denied: !!ev.denied
        });
      }
      return;
    }
  }

  function finishRun(run, ev, isError) {
    run.finished = true;
    clearThinking(run);
    if (run.raf) { cancelAnimationFrame(run.raf); run.raf = 0; }
    if (ev.session) {
      let s = Z.sessionById(ev.sessionId);
      if (!s) { s = { messages: [] }; Z.state.sessions.unshift(s); }
      Object.assign(s, ev.session);
      if (Array.isArray(ev.messages)) s.messages = ev.messages;
      else if (!Array.isArray(s.messages)) s.messages = [];
      Z.state.sessions = [s].concat((Z.state.sessions || []).filter((x) => x && x.id !== s.id));
    }
    runs.delete(run.reqId);
    const current = ev.sessionId === currentId;
    renderSessions();
    if (current) {
      renderTopbar();
      if (isError) {
        renderMessages();
        appendError(ev.error || 'Неизвестная ошибка');
        Z.toast('Ошибка запроса к модели', 'err');
      } else {
        renderMessages();
        if (ev.cancelled) Z.toast('Генерация остановлена', 'warn');
      }
    } else {
      renderTopbar();
    }
    updateComposer();
  }

  function appendError(error) {
    const box = $('messages');
    if (!box || box.hidden) return;
    const div = document.createElement('div');
    div.className = 'msg-error';
    div.innerHTML = '<span class="ico">' + Z.icon('alert') + '</span><div><b>Не удалось получить ответ</b><span>' + esc(error) + '</span>' +
      '<em>Проверьте API-ключ, базовый URL и название модели в «Настройках → Провайдеры». Технические подробности — в журнале app.log.</em></div>';
    box.appendChild(div);
    scrollBottom(true);
  }

  ['chat.start', 'chat.delta', 'chat.reasoning', 'chat.turn_end', 'chat.approval', 'chat.approval_resolved', 'chat.tool_start', 'chat.tool_end'].forEach((t) => Z.on(t, routeEvent));
  Z.on('chat.done', (ev) => {
    const run = runs.get(ev.reqId);
    if (run && run.buffered) { run.pending.push(ev); return; }
    if (run) { handleRunEvent(run, ev); return; }
    // ответ пришёл без активного запуска (например, после перезагрузки UI) — обновим состояние
    finishOrphan(ev, false);
  });
  Z.on('chat.error', (ev) => {
    const run = runs.get(ev.reqId);
    if (run && run.buffered) { run.pending.push(ev); return; }
    if (run) { handleRunEvent(run, ev); return; }
    finishOrphan(ev, true);
  });
  function finishOrphan(ev, isError) {
    if (ev.session) {
      let s = Z.sessionById(ev.sessionId);
      if (!s) { s = { messages: [] }; Z.state.sessions.unshift(s); }
      Object.assign(s, ev.session);
      if (Array.isArray(ev.messages)) s.messages = ev.messages;
      if (ev.sessionId === currentId) { renderMessages(); if (isError) appendError(ev.error || 'Ошибка'); }
    }
    renderSessions(); updateComposer();
  }

  // ============================================================
  //  Отправка сообщения и остановка
  // ============================================================

  function updateComposer() {
    const input = $('input'), sendBtn = $('btnSend');
    if (!input || !sendBtn) return;
    const run = currentId ? activeRunFor(currentId) : null;
    sendBtn.classList.toggle('stop', !!run);
    sendBtn.innerHTML = run ? Z.icon('stop') : Z.icon('send');
    sendBtn.title = run ? 'Остановить генерацию' : 'Отправить (Enter)';
    sendBtn.disabled = !run && !input.value.trim() && images.length === 0;
    // подсказка и контекст
    const hint = $('composerHint'), pill = $('ctxPill');
    const s = Z.settings();
    const ws = s.workspace || '';
    const wsName = ws ? ws.split(/[\\/]/).filter(Boolean).pop() : '';
    const sess = Z.sessionById(currentId);
    const usage = sess && sess.usage ? Number(sess.usage.total_tokens) || 0 : 0;
    if (hint) hint.textContent = run ? 'Модель отвечает… Enter — новая строка, кнопка ■ — остановить.' : (sel.mode === 'plan' ? 'Режим «План»: только чтение и поиск, без изменений.' : sel.mode === 'chat' ? 'Режим «Чат»: ответы без инструментов.' : 'Агент может читать и менять файлы только в рабочей папке.');
    if (pill) {
      const parts = [];
      if (wsName) parts.push('папка: ' + wsName);
      if (usage) parts.push(Z.fmtTokens(usage) + ' токенов');
      pill.textContent = parts.join(' · ');
      pill.hidden = !parts.length;
    }
  }

  function autoGrow() {
    const input = $('input');
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = Math.min(220, Math.max(26, input.scrollHeight)) + 'px';
  }

  function setInput(text) {
    const input = $('input');
    if (!input) return;
    input.value = text;
    autoGrow(); updateComposer(); hideSlash();
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }

  async function send() {
    const input = $('input');
    if (!input) return;
    const text = input.value.trim();
    const runExisting = currentId ? activeRunFor(currentId) : null;
    if (runExisting) return;
    if (!text && !images.length) return;
    // встроенный провайдер доступен, даже если пользователь не добавил свой
    if (!sel.providerId && builtinUsable()) { const r = pickProviderModel(Z.BUILTIN_ID); sel.providerId = r.providerId; sel.model = r.model; }
    if (!(Z.state.providers || []).length && !builtinUsable()) {
      Z.toast('Сначала добавьте провайдера и API-ключ в настройках', 'warn');
      Z.openSettings('providers');
      return;
    }
    if (!sel.providerId || !sel.model) {
      Z.toast('Выберите модель в верхней панели или в «Настройках → Провайдеры»', 'warn');
      return;
    }
    const payload = {
      sessionId: currentId || '', text,
      images: images.map((i) => i.dataUrl),
      providerId: sel.providerId, model: sel.model, mode: sel.mode
    };
    // очищаем поле сразу (при ошибке вернём текст)
    input.value = ''; autoGrow(); hideSlash();
    const prevImages = images.slice();
    images = []; renderAttach(); updateComposer();
    let res;
    try {
      res = await Z.api('chat.send', payload);
    } catch (e) {
      input.value = text; images = prevImages; renderAttach(); autoGrow(); updateComposer();
      Z.toast(e.message || 'Не удалось отправить сообщение', 'err');
      return;
    }
    // синхронизация сессии
    currentId = res.sessionId;
    let sess = Z.sessionById(res.sessionId);
    if (!sess) {
      sess = Object.assign({ messages: [], usage: { input_tokens: 0, output_tokens: 0, total_tokens: 0 } }, res.session || {});
      Z.state.sessions.unshift(sess);
    } else {
      Object.assign(sess, res.session || {});
    }
    if (!Array.isArray(sess.messages)) sess.messages = [];
    if (res.userMessage) {
      // мост уже мог добавить это сообщение в сессию — не дублируем
      const last = sess.messages[sess.messages.length - 1];
      if (!last || last.role !== 'user' || last.content !== res.userMessage.content || last.timestamp !== res.userMessage.timestamp) {
        sess.messages.push(res.userMessage);
      }
    }
    if (res.session) {
      sel.providerId = res.session.providerId || sel.providerId;
      sel.model = res.session.model || sel.model;
      sel.mode = res.session.mode || sel.mode;
    }
    let run = runs.get(res.reqId);
    if (!run) run = ensureRun(res.reqId, res.sessionId, true);
    run.sessionId = res.sessionId; run.mode = sel.mode; run.startedAt = Date.now(); run.buffered = true;
    renderTopbar(); renderSessions(); renderMessages();
    ensureThinking(run);
    updateComposer();
    // проигрываем события, пришедшие до ответа на chat.send
    run.buffered = false;
    const pend = run.pending.splice(0);
    for (const ev of pend) handleRunEvent(run, ev);
    updateComposer();
    const inp = $('input'); if (inp) inp.focus();
  }

  async function cancelCurrent() {
    const run = currentId ? activeRunFor(currentId) : null;
    if (!run) return;
    try { await Z.api('chat.cancel', { reqId: run.reqId }); Z.toast('Останавливаю генерацию…', 'warn'); }
    catch (e) { Z.toast(e.message, 'err'); }
  }

  // ============================================================
  //  Вложения (изображения)
  // ============================================================

  const MAX_IMAGES = 6;
  const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

  function renderAttach() {
    const strip = $('attachStrip'), btn = $('btnAttach');
    if (!strip) return;
    if (btn) btn.classList.toggle('active', images.length > 0);
    if (!images.length) { strip.hidden = true; strip.innerHTML = ''; return; }
    strip.hidden = false;
    strip.innerHTML = images.map((im, i) =>
      '<div class="attach-chip"><img src="' + esc(im.dataUrl) + '" alt=""><span>' + esc(im.name || ('изображение ' + (i + 1))) + '</span>' +
      '<button type="button" data-img-remove="' + i + '" title="Убрать">' + Z.icon('x') + '</button></div>').join('');
    strip.querySelectorAll('[data-img-remove]').forEach((b) => {
      b.addEventListener('click', () => { images.splice(Number(b.dataset.imgRemove), 1); renderAttach(); updateComposer(); });
    });
  }

  function addImageFiles(files) {
    const arr = Array.from(files || []);
    for (const f of arr) {
      if (!f || !/^image\//i.test(f.type)) { Z.toast('Можно прикреплять только изображения (PNG, JPEG, WebP, GIF)', 'warn'); continue; }
      if (f.size > MAX_IMAGE_BYTES) { Z.toast('Файл «' + f.name + '» больше 8 МБ', 'warn'); continue; }
      if (images.length >= MAX_IMAGES) { Z.toast('Не больше ' + MAX_IMAGES + ' изображений в одном сообщении', 'warn'); break; }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') { images.push({ name: f.name, dataUrl: reader.result }); renderAttach(); updateComposer(); }
      };
      reader.onerror = () => Z.toast('Не удалось прочитать файл', 'err');
      reader.readAsDataURL(f);
    }
  }

  // ============================================================
  //  Слэш-команды плагинов
  // ============================================================

  function hideSlash() {
    const menu = $('slashMenu');
    if (menu) menu.hidden = true;
    slashOpen = false; slashItems = []; slashIndex = 0;
  }
  function updateSlash() {
    const input = $('input'), menu = $('slashMenu');
    if (!input || !menu) return;
    const v = input.value;
    if (!v.startsWith('/') || v.includes('\n') || v.length > 60) { hideSlash(); return; }
    const q = v.slice(1).toLowerCase().trim();
    const all = Z.commands || [];
    slashItems = all.filter((c) => !q || (c.title || '').toLowerCase().includes(q) || (c.id || '').toLowerCase().includes(q) || (c.prompt || '').toLowerCase().includes(q));
    if (slashIndex >= slashItems.length) slashIndex = 0;
    if (!slashItems.length) {
      menu.innerHTML = '<div class="slash-empty">' + (all.length ? 'Команды не найдены.' : 'Команд плагинов нет. Включите плагин в «Настройках → Плагины» — его команды появятся здесь.') + '</div>';
    } else {
      menu.innerHTML = slashItems.map((c, i) =>
        '<button type="button" class="slash-item' + (i === slashIndex ? ' sel' : '') + '" data-slash="' + i + '">' +
        '<span class="si-ico">/</span><span><b>' + esc(c.title || c.id) + '</b><em>' + esc(c.pluginName || c.pluginId || '') + ' · ' + esc((c.prompt || '').replace(/\s+/g, ' ').slice(0, 90)) + '</em></span></button>').join('');
      menu.querySelectorAll('[data-slash]').forEach((b) => {
        b.addEventListener('mousedown', (e) => { e.preventDefault(); applySlash(Number(b.dataset.slash)); });
      });
    }
    menu.hidden = false; slashOpen = true;
  }
  function applySlash(i) {
    const c = slashItems[i];
    if (!c) return;
    setInput(c.prompt || '');
  }

  // ============================================================
  //  Привязка событий
  // ============================================================

  function init() {
    if (initialized) return;
    initialized = true;

    // выбор модели и режима
    $('modelSelect').addEventListener('change', onModelChange);
    $('modeSelect').addEventListener('change', onModeChange);

    // композер
    const input = $('input');
    // на телефоне подсказка про Enter/Shift+Enter не нужна и ломает высоту поля
    try { if (window.matchMedia('(max-width: 768px)').matches) input.placeholder = 'Спросите ZanAi…'; } catch (e) {}
    input.addEventListener('input', () => { autoGrow(); updateComposer(); updateSlash(); });
    input.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (slashOpen && slashItems.length) {
        if (e.key === 'ArrowDown') { e.preventDefault(); slashIndex = (slashIndex + 1) % slashItems.length; updateSlash(); return; }
        if (e.key === 'ArrowUp') { e.preventDefault(); slashIndex = (slashIndex - 1 + slashItems.length) % slashItems.length; updateSlash(); return; }
        if (e.key === 'Tab' || e.key === 'Enter') { e.preventDefault(); applySlash(slashIndex); return; }
        if (e.key === 'Escape') { e.preventDefault(); hideSlash(); return; }
      }
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
      if (e.key === 'Escape' && !input.value) { const r = currentId ? activeRunFor(currentId) : null; if (r) cancelCurrent(); }
    });
    input.addEventListener('blur', () => { setTimeout(() => { slashOpen = false; const m = $('slashMenu'); if (m && !m.matches(':hover')) m.hidden = true; }, 150); });
    input.addEventListener('paste', (e) => {
      const items = e.clipboardData && e.clipboardData.items ? Array.from(e.clipboardData.items) : [];
      const files = items.filter((it) => it.kind === 'file' && /^image\//i.test(it.type)).map((it) => it.getAsFile()).filter(Boolean);
      if (files.length) { e.preventDefault(); addImageFiles(files); }
    });

    $('btnSend').addEventListener('click', () => {
      const r = currentId ? activeRunFor(currentId) : null;
      if (r) cancelCurrent(); else send();
    });

    // вложения
    $('btnAttach').innerHTML = Z.icon('paperclip');
    $('btnAttach').addEventListener('click', () => $('fileInput').click());
    $('fileInput').addEventListener('change', (e) => { addImageFiles(e.target.files); e.target.value = ''; });
    $('btnSlash').addEventListener('click', () => {
      const inp = $('input');
      if (!inp.value.startsWith('/')) { inp.value = '/'; inp.focus(); autoGrow(); updateSlash(); }
      else { inp.focus(); updateSlash(); }
    });

    // drag & drop изображений
    const dropZones = [$('chatView'), $('composer')];
    dropZones.forEach((zone) => {
      if (!zone) return;
      zone.addEventListener('dragover', (e) => { if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) { e.preventDefault(); zone.classList.add('dragover'); } });
      zone.addEventListener('dragleave', () => zone.classList.remove('dragover'));
      zone.addEventListener('drop', (e) => {
        zone.classList.remove('dragover');
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) { e.preventDefault(); addImageFiles(e.dataTransfer.files); }
      });
    });

    // новый чат
    $('btnNewChat').addEventListener('click', () => chatNew());
    $('btnNewChatSmall').addEventListener('click', () => chatNew());

    // делегирование кликов в сообщениях (карточки инструментов, подтверждения)
    $('messages').addEventListener('click', (e) => {
      const t = e.target;
      if (!t || !t.closest) return;
      const allow = t.closest('[data-ap-allow]'), deny = t.closest('[data-ap-deny]');
      if (allow || deny) {
        const btn = allow || deny;
        const id = btn.dataset.apAllow || btn.dataset.apDeny;
        const box = btn.closest('.tc-approval');
        if (box) box.querySelectorAll('button').forEach((b) => { b.disabled = true; });
        Z.api('approval.resolve', { approvalId: id, allow: !!allow }).catch((err) => {
          Z.toast(err.message, 'err');
          if (box) box.querySelectorAll('button').forEach((b) => { b.disabled = false; });
        });
        return;
      }
      const head = t.closest('.tc-head');
      if (head) {
        const card = head.closest('.tool-card');
        if (!card) return;
        const open = card.classList.toggle('open');
        const callId = card.dataset.callId;
        for (const r of runs.values()) { const info = r.tools.get(callId); if (info) info.open = open; }
      }
    });

    // обновления состояния
    Z.on('state.changed', () => {
      if (!initialized) return;
      if (!currentId) syncSelFromState(true);
      else {
        if (!Z.providerById(sel.providerId)) syncSelFromState(false);
        const sess = Z.sessionById(currentId);
        if (sess) {
          if (sess.providerId && Z.providerById(sess.providerId) && sess.id !== currentId) sel.providerId = sess.providerId;
        }
      }
      renderTopbar(); renderSessions();
      if (!currentId) renderWelcome();
      updateComposer();
    });
    // Автоматическое переключение встроенной модели (лимит, сбой и т.п.)
    Z.on('chat.model_switch', (ev) => {
      if (!ev || !ev.to) return;
      const sess = Z.sessionById(ev.sessionId);
      if (sess) { sess.providerId = Z.BUILTIN_ID; sess.model = ev.to; }
      if (ev.sessionId === currentId || !currentId) {
        if (sel.providerId === Z.BUILTIN_ID || !Z.providerById(sel.providerId)) { sel.providerId = Z.BUILTIN_ID; sel.model = ev.to; }
        renderTopbar();
        if (ev.failed) {
          const from = ev.fromLabel || ev.from || 'модель';
          const to = ev.toLabel || ev.to || 'запасная модель';
          Z.toast('«' + from + '»: ' + (ev.reason || 'недоступна') + ' — подключена «' + to + '»', 'warn', 5000);
        }
      }
    });
    Z.on('plugin.welcome.updated', () => { if (!currentId) renderWelcome(); });
    Z.on('mcp.updated', () => { if (!currentId) renderWelcome(); });
    Z.on('plugins.updated', () => { if (!currentId) renderWelcome(); });

    syncSelFromState(true);
  }

  // ============================================================
  //  Публичный интерфейс
  // ============================================================
  Z.chat = {
    init,
    refreshAll: () => { if (!currentId) syncSelFromState(true); renderSessions(); renderTopbar(); renderMessages(); updateComposer(); },
    renderSessions, renderTopbar, renderWelcome, updateComposer, setSessionFilter,
    open: chatOpen, newChat: chatNew,
    get currentId() { return currentId; },
    hasActiveRuns: () => Array.from(runs.values()).some((r) => !r.finished)
  };
  Z.chatOpen = chatOpen;
  Z.chatNew = chatNew;
})();
