/* ZanAi — сборка интерфейса: загрузка состояния, настройки, окно, сцена, горячие клавиши */
(function () {
  'use strict';
  const Z = window.Zan;
  const $ = (id) => document.getElementById(id);

  Z.settingsTab = 'providers';
  let settingsRenderTimer = 0;
  let lastSettingsScroll = 0;

  const TAB_RENDER = {
    providers: (b) => Z.renderProvidersTab(b),
    mcp: (b) => Z.renderMcp(b),
    plugins: (b) => Z.renderPlugins(b),
    site: (b) => Z.renderSite(b),
    general: (b) => Z.renderGeneral(b)
  };

  function updateMcpSummary() {
    const el = $('mcpSummary');
    if (!el) return;
    const statuses = Z.mcpStatuses || [];
    const ready = statuses.filter((s) => s.status === 'ready').length;
    const connecting = statuses.filter((s) => s.status === 'connecting').length;
    const errors = statuses.filter((s) => s.status === 'error').length;
    let dot = '', text = '';
    if (!statuses.length) { dot = ''; text = 'MCP: серверы не запущены'; }
    else if (errors && !ready && !connecting) { dot = 'err'; text = 'MCP: ошибка подключения (' + errors + ')'; }
    else if (connecting) { dot = 'warn'; text = 'MCP: подключение… ' + ready + '/' + statuses.length; }
    else { dot = 'ok'; text = 'MCP: подключено ' + ready + ' из ' + statuses.length; }
    el.innerHTML = '<span class="dot ' + dot + '"></span><span>' + Z.esc(text) + '</span>';
    el.title = statuses.map((s) => (s.name || s.serverId) + ' — ' + s.status).join('\n') || 'MCP-серверы не настроены';
  }

  function updateTabBadges() {
    const mcpStatuses = Z.mcpStatuses || [];
    const mcpReady = mcpStatuses.filter((s) => s.status === 'ready').length;
    const configs = (Z.state.mcpServers || []).length;
    const bm = $('tabBadgeMcp');
    if (bm) bm.textContent = configs ? (mcpReady + '/' + configs) : '';
    const pluginsOn = (Z.plugins || []).filter((p) => p.enabled && p.valid !== false).length;
    const bp = $('tabBadgePlugins');
    if (bp) bp.textContent = pluginsOn ? String(pluginsOn) : '';
  }

  function setSettingsTab(tab) {
    if (!TAB_RENDER[tab]) tab = 'providers';
    Z.settingsTab = tab;
    document.querySelectorAll('#settingsTabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  }

  Z.renderSettingsBody = function () {
    if ($('settingsModal').hidden) return;
    const body = $('settingsBody');
    if (!body) return;
    const tab = Z.settingsTab;
    if (tab !== 'general') lastSettingsScroll = body.scrollTop; else lastSettingsScroll = 0;
    const fn = TAB_RENDER[tab] || TAB_RENDER.providers;
    try { fn(body); } catch (e) { console.error('settings render', e); body.innerHTML = '<div class="help-box"><span class="ico">' + Z.icon('alert') + '</span><div>Ошибка отрисовки раздела: ' + Z.esc(e.message || e) + '</div></div>'; }
    Z.hydrateIcons(body);
    body.scrollTop = lastSettingsScroll;
    updateTabBadges();
  };

  function scheduleSettingsRender() {
    if (settingsRenderTimer) return;
    settingsRenderTimer = setTimeout(() => {
      settingsRenderTimer = 0;
      if ($('settingsModal').hidden) return;
      if (Z.settingsTab === 'general') return; // не мешаем вводу и перетаскиванию ползунков
      Z.renderSettingsBody();
    }, 0);
  }
  Z.fire && Z.on('settings.rerender', scheduleSettingsRender);

  Z.openSettings = function (tab) {
    if (tab) setSettingsTab(tab);
    const modal = $('settingsModal');
    modal.hidden = false;
    lastSettingsScroll = 0;
    Z.renderSettingsBody();
  };
  function closeSettings() {
    const modal = $('settingsModal');
    if (modal) modal.hidden = true;
  }
  Z.closeSettings = closeSettings;

  function bindSettings() {
    const modal = $('settingsModal');
    modal.querySelectorAll('[data-close-settings]').forEach((el) => el.addEventListener('click', closeSettings));
    document.querySelectorAll('#settingsTabs button').forEach((b) => {
      b.addEventListener('click', () => { setSettingsTab(b.dataset.tab); lastSettingsScroll = 0; Z.renderSettingsBody(); });
    });
  }

  // ============================================================
  //  Оконные кнопки, сайдбар, ссылки, горячие клавиши
  // ============================================================

  function bindChrome() {
    const call = (method, params, errPrefix) => Z.api(method, params).catch((e) => Z.toast((errPrefix || '') + e.message, 'err'));

    $('winMin').innerHTML = Z.icon('minimize');
    $('winToggle').innerHTML = Z.icon('restore');
    $('winClose').innerHTML = Z.icon('close');
    $('winMin').title = 'Свернуть';
    $('winToggle').title = 'Оконный / полноэкранный режим';
    $('winClose').title = 'Закрыть ZanAi';
    $('winMin').addEventListener('click', () => call('app.window', { action: 'minimize' }));
    $('winToggle').addEventListener('click', () => call('app.window', { action: 'toggle' }));
    $('winClose').addEventListener('click', async () => {
      if (Z.chat && Z.chat.hasActiveRuns && Z.chat.hasActiveRuns()) {
        const ok = await Z.confirm('Закрыть ZanAi?', 'Модель ещё отвечает. Закрыть приложение и остановить генерацию?', 'Закрыть', true);
        if (!ok) return;
      }
      call('app.quit', {});
    });

    // иконки кнопок
    $('btnCollapse').innerHTML = Z.icon('minimize');
    $('btnExpand').innerHTML = Z.icon('maximize');
    $('btnCollapse').title = 'Свернуть панель (Ctrl+B)';
    $('btnExpand').title = 'Показать панель (Ctrl+B)';
    $('btnCollapse').addEventListener('click', async () => { Z.state.settings.sidebarCollapsed = true; Z.applySettings(); try { await Z.saveState(); } catch (e) { /* ignore */ } });
    $('btnExpand').addEventListener('click', async () => { Z.state.settings.sidebarCollapsed = false; Z.applySettings(); try { await Z.saveState(); } catch (e) { /* ignore */ } });

    $('btnSettings').addEventListener('click', () => Z.openSettings(Z.settingsTab || 'providers'));
    const under = document.querySelector('.under-composer a'); if (under) under.addEventListener('click', (e) => { e.preventDefault(); Z.openSite(Z.SITE); });

    // перетаскивание окна за верхнюю панель (работает в оконном режиме)
    const topbar = $('topbar');
    topbar.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (e.target.closest('button, select, option, label, input, a, .tb-select-wrap, .win-controls')) return;
      call('app.window', { action: 'drag' });
    });
    topbar.addEventListener('dblclick', (e) => {
      if (e.target.closest('button, select, label, input, a, .tb-select-wrap, .win-controls')) return;
      call('app.window', { action: 'toggle' });
    });

    // горячие клавиши
    document.addEventListener('keydown', (e) => {
      const ctrl = e.ctrlKey || e.metaKey;
      if (e.key === 'Escape') {
        const dlg = $('dialog');
        if (dlg && !dlg.hidden) return;
        if (!$('profileModal').hidden) { e.preventDefault(); Z.closeProfile(); return; }
        if (!$('settingsModal').hidden) { e.preventDefault(); closeSettings(); return; }
      }
      if (ctrl && !e.shiftKey && !e.altKey && (e.key === 'n' || e.key === 'N' || e.code === 'KeyN')) {
        e.preventDefault();
        if (Z.chatNew) Z.chatNew();
        return;
      }
      if (ctrl && (e.key === ',' || e.code === 'Comma')) {
        e.preventDefault();
        Z.openSettings(Z.settingsTab || 'providers');
        return;
      }
      if (ctrl && !e.shiftKey && !e.altKey && (e.key === 'b' || e.key === 'B' || e.code === 'KeyB')) {
        e.preventDefault();
        Z.state.settings.sidebarCollapsed = !Z.state.settings.sidebarCollapsed;
        Z.applySettings();
        Z.saveState().catch(() => {});
        return;
      }
    });
  }

  // ============================================================
  //  Orb: наклон логотипа за указателем (как initHeroLogo на сайте)
  // ============================================================

  function initOrb() {
    const stage = $('orbStage');
    if (!stage) return;
    const img = stage.querySelector('.orb-core img');
    if (!img) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let hovering = false, rafId = 0, spin = 0, targetX = 0, targetY = 0, currentX = 0, currentY = 0;
    const render = () => {
      if (!hovering) { rafId = 0; img.style.transform = ''; return; }
      spin = (spin + 0.16) % 360;
      currentX += (targetX - currentX) * 0.14;
      currentY += (targetY - currentY) * 0.14;
      img.style.transform = 'perspective(900px) rotateX(' + currentX.toFixed(2) + 'deg) rotateY(' + (currentY + spin).toFixed(2) + 'deg)';
      rafId = requestAnimationFrame(render);
    };
    const stop = () => {
      if (!hovering) return;
      hovering = false;
      stage.classList.remove('is-tracking');
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      img.style.transform = '';
    };
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      const rect = stage.getBoundingClientRect();
      if (!rect.width) return;
      const pad = 30;
      const inside = e.clientX >= rect.left - pad && e.clientX <= rect.right + pad && e.clientY >= rect.top - pad && e.clientY <= rect.bottom + pad;
      const modalOpen = !$('settingsModal').hidden || !$('dialog').hidden || !$('profileModal').hidden;
      if (!inside || modalOpen) { stop(); return; }
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const ny = (e.clientY - rect.top) / rect.height - 0.5;
      targetY = Math.max(-1, Math.min(1, nx * 2)) * 26;
      targetX = -Math.max(-1, Math.min(1, ny * 2)) * 20;
      if (!hovering) { hovering = true; stage.classList.add('is-tracking'); }
      if (!rafId) rafId = requestAnimationFrame(render);
    }, { passive: true });
    window.addEventListener('blur', stop);
  }

  // ============================================================
  //  Запуск
  // ============================================================

  async function boot() {
    Z.hydrateIcons(document);
    Z.openSiteHandler = (url) => Z.api('site.open', { url }).catch((e) => Z.toast(e.message, 'err'));
    bindSettings();
    bindChrome();
    initOrb();
    if (Z.profileInit) Z.profileInit();

    try {
      await Z.ready();
    } catch (e) {
      console.error('ready failed', e);
      Z.toast('Не удалось загрузить состояние: ' + (e.message || e), 'err', 10000);
    }

    // UI-расширения включённых плагинов
    try {
      const ui = await Z.api('plugins.ui', {});
      Z.loadPluginUi((ui && ui.ui) || []);
    } catch (e) { /* не критично */ }

    Z.chat.init();
    Z.chat.refreshAll();
    updateMcpSummary();
    updateTabBadges();

    Z.on('state.changed', () => {
      updateMcpSummary();
      updateTabBadges();
      scheduleSettingsRender();
    });
    Z.on('mcp.updated', () => { updateMcpSummary(); updateTabBadges(); scheduleSettingsRender(); });
    Z.on('plugins.updated', () => { updateTabBadges(); scheduleSettingsRender(); });
    Z.on('transfers.updated', () => { /* site.js сам обновляет раздел */ });

    // фокус в поле ввода при запуске
    const input = $('input');
    if (input) setTimeout(() => input.focus(), 120);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
