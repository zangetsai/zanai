/* ZanCode — глобальное состояние приложения и сохранение настроек */
(function () {
  'use strict';
  const Z = window.Zan;

  Z.state = { settings: {}, providers: [], sessions: [], mcpServers: [], transfers: [] };
  Z.plugins = [];
  Z.commands = [];
  Z.mcpStatuses = [];
  Z.info = {};
  Z.uiPlugins = []; // UI-расширения плагинов (загруженные)
  Z._saveChain = Promise.resolve();

  Z.settings = function () { return (Z.state && Z.state.settings) || {}; };

  Z.ready = async function () {
    const r = await Z.api('app.ready');
    Z.state = r.state || Z.state;
    if (!Z.state.settings) Z.state.settings = {};
    if (!Array.isArray(Z.state.providers)) Z.state.providers = [];
    if (!Array.isArray(Z.state.sessions)) Z.state.sessions = [];
    if (!Array.isArray(Z.state.mcpServers)) Z.state.mcpServers = [];
    if (!Array.isArray(Z.state.transfers)) Z.state.transfers = [];
    Z.plugins = r.plugins || [];
    Z.commands = r.commands || [];
    Z.mcpStatuses = r.mcp || [];
    Z.info = r.info || {};
    if (Z.setProfile) {
      if (Z.info.platform === 'web') {
        Z.setProfile({ name: 'ZanAi', email: 'Локальное хранилище · браузер · AES-GCM', provider: 'local' });
      } else {
        Z.setProfile(r.profile || null);
      }
    }
    Z.applySettings();
    Z.fire('state.changed', Z.state);
  };

  // Сохраняет текущее Z.state на бэкенд (сериализовано, чтобы не терять изменения)
  Z.saveState = function () {
    const p = Z._saveChain.catch(() => {}).then(async () => {
      const snapshot = JSON.parse(JSON.stringify(Z.state));
      const res = await Z.api('state.save', { state: snapshot });
      Z.state = res.state;
      if (!Array.isArray(Z.state.sessions)) Z.state.sessions = [];
      if (!Array.isArray(Z.state.providers)) Z.state.providers = [];
      if (!Array.isArray(Z.state.mcpServers)) Z.state.mcpServers = [];
      if (!Array.isArray(Z.state.transfers)) Z.state.transfers = [];
      Z.applySettings();
      Z.fire('state.changed', Z.state);
      return Z.state;
    });
    Z._saveChain = p;
    return p;
  };

  Z.saveSettings = async function (patch) {
    if (!patch) return Z.state;
    Z.state.settings = Object.assign({}, Z.state.settings, patch);
    Z.applySettings();
    return Z.saveState();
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

  Z.providerById = function (id) {
    return (Z.state.providers || []).find((p) => p && p.id === id) || null;
  };
  Z.sessionById = function (id) {
    return (Z.state.sessions || []).find((s) => s && s.id === id) || null;
  };
  Z.mcpStatus = function (serverId) {
    return (Z.mcpStatuses || []).find((s) => s && s.serverId === serverId) || null;
  };
  Z.mcpConfig = function (serverId) {
    return (Z.state.mcpServers || []).find((s) => s && s.id === serverId) || null;
  };
  Z.enabledPlugins = function () {
    return (Z.plugins || []).filter((p) => p && p.enabled && p.valid !== false);
  };

  // События MCP
  Z.on('mcp.status', (ev) => {
    const arr = Z.mcpStatuses || [];
    const idx = arr.findIndex((s) => s && s.serverId === ev.serverId);
    const item = { serverId: ev.serverId, name: ev.name, transport: ev.transport, status: ev.status, tools: ev.tools || [] };
    if (ev.error) item.error = ev.error;
    if (idx >= 0) arr[idx] = item; else arr.push(item);
    Z.mcpStatuses = arr;
    Z.fire('mcp.updated', Z.mcpStatuses);
  });

  // События передач файлов
  Z.on('transfer.update', (ev) => {
    Z.state.transfers = Array.isArray(ev.transfers) ? ev.transfers : [];
    Z.fire('transfers.updated', Z.state.transfers);
  });
  Z.on('transfer.progress', (ev) => {
    Z.fire('transfer.progress', ev);
    const rec = (Z.state.transfers || []).find((t) => t && t.id === ev.id);
    if (rec) { rec.bytes = ev.bytes; rec.total = ev.total; }
  });
})();
