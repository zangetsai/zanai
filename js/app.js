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

    // Мобильное меню (drawer) и нижняя навигация
    const sidebar = $('sidebar'), sbBackdrop = $('sbBackdrop');
    const openSidebar = () => { if (sidebar) sidebar.classList.add('open'); if (sbBackdrop) sbBackdrop.classList.add('show'); };
    const closeSidebar = () => { if (sidebar) sidebar.classList.remove('open'); if (sbBackdrop) sbBackdrop.classList.remove('show'); };
    Z.openSidebar = openSidebar; Z.closeSidebar = closeSidebar;
    const menuTop = $('btnMenuTop'); if (menuTop) menuTop.addEventListener('click', openSidebar);
    // гамбургеры внутри перерисовываемого welcome — через делегирование
    document.addEventListener('click', (e) => {
      const t = e.target && e.target.closest ? e.target.closest('[data-open-sidebar]') : null;
      if (t) { e.preventDefault(); openSidebar(); }
    });
    if (sbBackdrop) sbBackdrop.addEventListener('click', closeSidebar);
    const brand = $('btnBrand'); if (brand) brand.addEventListener('click', () => { closeSidebar(); if (Z.chatNew) Z.chatNew(true); });
    ['btnProfile', 'sbUser'].forEach((id) => { const el = $(id); if (el) el.addEventListener('click', closeSidebar); });

    $('btnSettings').addEventListener('click', () => { closeSidebar(); Z.openSettings(Z.settingsTab || 'providers'); });
    const under = document.querySelector('.under-composer a'); if (under) under.addEventListener('click', (e) => { e.preventDefault(); Z.openSite(Z.SITE); });

    // нижняя таб-панель (только мобильные): Главная / История / Избранное / Профиль
    document.querySelectorAll('#mtabbar [data-mtab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.mtab;
        if (tab === 'home') {
          closeSidebar();
          if (Z.chatNew) Z.chatNew(true);
        } else if (tab === 'history') {
          if (Z.chat && Z.chat.setSessionFilter) Z.chat.setSessionFilter('all');
          openSidebar();
        } else if (tab === 'fav') {
          if (Z.chat && Z.chat.setSessionFilter) Z.chat.setSessionFilter('fav');
          openSidebar();
        } else if (tab === 'profile') {
          closeSidebar();
          if (Z.openProfile) Z.openProfile();
        }
      });
    });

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
        if (sidebar && sidebar.classList.contains('open')) { e.preventDefault(); closeSidebar(); return; }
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
  //  Мобильный логотип: наклон за гироскопом + drag пальцем
  // ============================================================

  function initMobileLogo() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    let gx = 0, gy = 0;          // целевые углы rotateX / rotateY (градусы)
    let cx = 0, cy = 0;          // сглаженные текущие углы
    let raf = 0;
    let gyroOn = false, base = null;
    let dragId = null, sx = 0, sy = 0, moved = 0;

    const render = () => {
      const img = document.getElementById('mhLogoImg');
      const logo = document.getElementById('mhLogo');
      if (!img) { raf = 0; return; }
      cx += (gx - cx) * 0.15;
      cy += (gy - cy) * 0.15;
      img.style.transform = 'perspective(720px) rotateX(' + cx.toFixed(2) + 'deg) rotateY(' + cy.toFixed(2) + 'deg)';
      if (logo) {
        // параллакс свечения и тени — противоположно наклону
        logo.style.setProperty('--px', (cy / 34).toFixed(3));
        logo.style.setProperty('--py', (cx / 26).toFixed(3));
      }
      const settled = Math.abs(gx - cx) < 0.03 && Math.abs(gy - cy) < 0.03;
      if (!settled || dragId !== null) raf = requestAnimationFrame(render);
      else { raf = 0; cx = gx; cy = gy; img.style.transform = 'perspective(720px) rotateX(' + gx.toFixed(2) + 'deg) rotateY(' + gy.toFixed(2) + 'deg)'; }
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(render); };

    // --- Гироскоп ---
    function onOrientation(e) {
      if (e.gamma == null && e.beta == null) return;
      if (dragId !== null) return;
      const beta = Number(e.beta) || 0, gamma = Number(e.gamma) || 0;
      // Запоминаем исходное положение телефона в момент включения как «нулевое»
      if (!base) base = { beta: beta, gamma: gamma };
      let dg = gamma - base.gamma;
      if (dg > 180) dg -= 360; if (dg < -180) dg += 360;
      gx = clamp((base.beta - beta) * 0.55, -24, 24); // наклон вперёд/назад
      gy = clamp(dg * 0.8, -32, 32);                  // поворот влево/вправо
      kick();
    }

    async function requestGyro() {
      if (gyroOn) return;
      const DOE = window.DeviceOrientationEvent;
      if (!DOE) { Z.toast('Гироскоп недоступен — логотип можно наклонять пальцем', 'warn'); return; }
      try {
        if (typeof DOE.requestPermission === 'function') {
          const res = await DOE.requestPermission();
          if (res !== 'granted') { Z.toast('Нет доступа к гироскопу. Проведите пальцем по логотипу — он наклонится.', 'warn', 5000); return; }
        }
        base = null;
        window.addEventListener('deviceorientation', onOrientation, { passive: true });
        gyroOn = true;
        const mh = document.getElementById('mhome');
        if (mh) mh.classList.add('gyro-on');
        Z.toast('Гироскоп включён — наклоните телефон', 'ok');
      } catch (err) {
        Z.toast('Не удалось включить гироскоп: ' + (err && err.message ? err.message : err), 'warn');
      }
    }
    Z.enableGyro = requestGyro;
    Z.isGyroOn = () => gyroOn;

    // --- Drag / тап по логотипу ---
    function onDown(e) {
      const t = e.target;
      const logo = t && t.closest ? t.closest('#mhLogo') : null;
      if (!logo || dragId !== null) return;
      dragId = e.pointerId; sx = e.clientX; sy = e.clientY; moved = 0;
      try { logo.setPointerCapture && logo.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    }
    function onMove(e) {
      if (dragId === null || e.pointerId !== dragId) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      moved = Math.max(moved, Math.abs(dx) + Math.abs(dy));
      if (moved < 6) return;
      gy = clamp(dx * 0.32, -34, 34);
      gx = clamp(-dy * 0.32, -26, 26);
      kick();
    }
    function onUp(e) {
      if (dragId === null || e.pointerId !== dragId) return;
      const wasTap = moved < 8;
      dragId = null;
      if (wasTap) {
        if (!gyroOn) requestGyro();
        gx = 0; gy = 0; base = null; // повторный тап — перецентрировать
        kick();
        return;
      }
      // отпустили после перетаскивания: без гироскопа возвращаемся в ноль
      if (!gyroOn) { gx = 0; gy = 0; }
      kick();
    }

    document.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    window.addEventListener('pointercancel', onUp, { passive: true });
    // кнопка-подсказка «нажмите, чтобы включить гироскоп» внутри мобильного welcome
    document.addEventListener('click', (e) => {
      const t = e.target && e.target.closest ? e.target.closest('[data-enable-gyro]') : null;
      if (t) { e.preventDefault(); requestGyro(); }
    });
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
    initMobileLogo();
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
