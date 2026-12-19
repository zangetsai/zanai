/* ZanCode — плагины: список, включение/отключение, пример, инструкция по формату */
(function () {
  'use strict';
  const Z = window.Zan;
  const esc = Z.esc;

  const MANIFEST_EXAMPLE = `{
  "id": "wordcount",
  "name": "Счётчик слов",
  "version": "1.0.0",
  "description": "Пример плагина: инструмент, команда и UI-расширение.",
  "enabled": true,
  "tools": [{
    "name": "count_chars",
    "description": "Считает символы и слова в тексте.",
    "type": "command",
    "command": "$a = $env:ZANCODE_ARGS | ConvertFrom-Json; ...",
    "parameters": { "type": "object", "properties": { "text": { "type": "string" } }, "required": ["text"] }
  }],
  "commands": [{ "id": "count_prompt", "title": "Посчитать символы", "prompt": "Посчитай символы: " }],
  "ui": { "script": "ui.js", "style": "ui.css" }
}`;

  Z.applyPluginsPayload = function (res) {
    if (!res) return;
    if (Array.isArray(res.plugins)) Z.plugins = res.plugins;
    if (Array.isArray(res.commands)) Z.commands = res.commands;
    if (res.state) Z.state = res.state;
    if (res.ui) Z.loadPluginUi && Z.loadPluginUi(res.ui);
    Z.fire('plugins.updated', Z.plugins);
    Z.fire('state.changed', Z.state);
  };

  Z.renderPlugins = function (body) {
    const isWeb = Z.info.platform === 'web';
    if (isWeb) {
      body.innerHTML =
        '<h3 class="sec-title">Плагины</h3>' +
        '<p class="sec-desc">Плагины ZanCode — это папки с <code>plugin.json</code> на вашем компьютере: они добавляют инструменты (команды PowerShell или HTTP-запросы), команды меню «/» и UI-расширения. В веб-версии плагины не выполняются — они работают только в настольном приложении <b>ZanCode</b> для Windows.</p>' +
        '<div class="card"><div class="card-head"><div class="card-ico purple">' + Z.icon('puzzle') + '</div><div class="card-main">' +
        '<div class="card-title">Плагины — на компьютере</div>' +
        '<p class="card-desc">Браузер не может запускать PowerShell-команды и редактировать файлы вашего ПК. Плагинами, MCP и файловой системой пользуйтесь в настольном ZanCode.</p>' +
        '</div><div class="card-actions"><span class="chip muted">веб-версия</span></div></div>';
      return;
    }
    const list = Z.plugins || [];
    const enabledCount = list.filter((p) => p.enabled && p.valid !== false).length;
    const dir = (Z.info && Z.info.pluginsDir) || '';
    let html = '';
    html += '<h3 class="sec-title">Плагины</h3>';
    html += '<p class="sec-desc">Плагин — это папка в <code>' + esc(dir || '%APPDATA%\\ZanCode\\plugins') + '</code> с файлом <code>plugin.json</code>. ' +
      'Плагины добавляют инструменты для модели (команды PowerShell или HTTP-запросы), команды в меню «/» и UI-расширения рабочего стола. ' +
      'Инструменты плагинов выполняются только после вашего подтверждения (если не включён авто-режим).</p>';
    html += '<div class="row-actions">' +
      '<button class="btn primary" id="plSample">' + Z.icon('plus') + ' Создать пример плагина</button>' +
      '<button class="btn ghost" id="plReload">' + Z.icon('refresh') + ' Обновить список</button>' +
      '<button class="btn ghost" id="plFolder">' + Z.icon('folder') + ' Открыть папку плагинов</button>' +
      '<span class="chip ' + (enabledCount ? 'ok' : 'muted') + '" style="margin-left:auto"><i></i>активно: ' + enabledCount + ' из ' + list.length + '</span>' +
      '</div>';

    if (!list.length) {
      html += '<div class="empty-state">Плагинов пока нет. Нажмите «Создать пример плагина» — появится «Счётчик слов» с инструментом, командой и UI-карточкой на экране приветствия.</div>';
    }
    for (const p of list) {
      const valid = p.valid !== false;
      const tools = Array.isArray(p.tools) ? p.tools : [];
      const cmds = Array.isArray(p.commands) ? p.commands : [];
      html += '<div class="card' + (p.enabled && valid ? '' : ' off') + '" data-plugin="' + esc(p.id) + '">';
      html += '<div class="card-head"><div class="card-ico purple">' + Z.icon('puzzle') + '</div><div class="card-main">';
      html += '<div class="card-title">' + esc(p.name || p.id) + '<span class="chip muted">v' + esc(p.version || '0.0.0') + '</span>' +
        (p.enabled && valid ? '<span class="chip ok"><i></i>включён</span>' : '<span class="chip warn"><i></i>выключен</span>') +
        (!valid ? '<span class="chip err">ошибка manifest</span>' : '') +
        (p.hasUi ? '<span class="chip purple">UI</span>' : '') + '</div>';
      html += '<div class="card-sub">' + esc(p.id) + (p.dir ? ' · ' + esc(p.dir) : '') + '</div>';
      if (p.description) html += '<p class="card-desc">' + esc(p.description) + '</p>';
      if (!valid && p.error) html += '<div class="help-box" style="margin:8px 0 0;padding:8px 10px"><span class="ico">' + Z.icon('alert') + '</span><div>' + esc(p.error) + '</div></div>';
      html += '<div class="chips" style="margin-top:8px"><span class="chip info">' + Z.icon('terminal') + ' инструментов: ' + tools.length + '</span><span class="chip">/ команд: ' + cmds.length + '</span></div>';
      html += '</div><div class="card-actions">' +
        '<label class="switch" title="Включить или отключить плагин"><input type="checkbox" data-act="toggle"' + (p.enabled ? ' checked' : '') + (valid ? '' : ' disabled') + '><span class="track"></span></label>' +
        '<button class="btn sm ghost" data-act="open" title="Открыть папку плагина">' + Z.icon('folder') + '</button>' +
        '<button class="btn sm danger" data-act="delete" title="Удалить плагин">' + Z.icon('trash') + '</button>' +
        '</div></div>';
      if (tools.length) {
        html += '<div class="tool-mini-list">' + tools.map((t) =>
          '<div class="tool-mini"><b>' + esc(t.name) + '</b><span>' + esc(t.description || '') + (t.type === 'http' ? ' · HTTP' : '') + '</span></div>').join('') + '</div>';
      }
      if (cmds.length) {
        html += '<div class="chips" style="margin-top:9px">' + cmds.map((c) =>
          '<span class="chip purple">/' + esc(c.id || c.title || '') + ' — ' + esc(c.title || '') + '</span>').join('') + '</div>';
      }
      html += '</div>';
    }

    html += '<h4 class="sec-sub">Формат plugin.json</h4>';
    html += '<pre class="snippet">' + esc(MANIFEST_EXAMPLE) + '</pre>';
    html += '<div class="help-box info"><span class="ico">' + Z.icon('info') + '</span><div><b>Переменные окружения инструмента:</b> <code>ZANCODE_ARGS</code> (JSON аргументов), <code>ZANCODE_TOOL</code>, <code>ZANCODE_PLUGIN</code>, <code>ZANCODE_WORKSPACE</code>. ' +
      'Для HTTP-инструмента укажите <code>"type": "http"</code>, <code>"url"</code>, <code>"method"</code>, <code>"headers"</code> и <code>"body"</code> (строка с подстановками <code>{{поле}}</code> из аргументов).<br>' +
      '<b>UI-расширение</b> (<code>ui.script</code>) получает объект <code>api</code>: <code>api.call(method, params)</code>, <code>api.on(event, fn)</code>, <code>api.toast(text)</code>, <code>api.addWelcomeCard({title, text, prompt})</code>.</div></div>';
    body.innerHTML = html;

    const $ = (id) => body.querySelector('#' + id);
    if ($('plSample')) $('plSample').onclick = async () => {
      try { Z.applyPluginsPayload(await Z.api('plugins.createSample', {})); Z.toast('Пример плагина создан и включён', 'ok'); }
      catch (e) { Z.toast(e.message, 'err'); }
    };
    if ($('plReload')) $('plReload').onclick = async () => {
      try { Z.applyPluginsPayload(await Z.api('plugins.reload', {})); Z.toast('Список плагинов обновлён', 'ok'); }
      catch (e) { Z.toast(e.message, 'err'); }
    };
    if ($('plFolder')) $('plFolder').onclick = () => Z.api('plugins.openFolder', {}).catch((e) => Z.toast(e.message, 'err'));

    body.querySelectorAll('.card[data-plugin]').forEach((card) => {
      const id = card.dataset.plugin;
      const toggle = card.querySelector('[data-act="toggle"]');
      if (toggle) toggle.onchange = async () => {
        try {
          Z.applyPluginsPayload(await Z.api('plugins.toggle', { id, enabled: toggle.checked }));
          Z.toast(toggle.checked ? 'Плагин включён' : 'Плагин отключён', 'ok');
        } catch (e) { toggle.checked = !toggle.checked; Z.toast(e.message, 'err'); }
      };
      const open = card.querySelector('[data-act="open"]');
      if (open) open.onclick = () => Z.api('plugins.openFolder', { id }).catch((e) => Z.toast(e.message, 'err'));
      const del = card.querySelector('[data-act="delete"]');
      if (del) del.onclick = async () => {
        const ok = await Z.confirm('Удалить плагин?', 'Папка плагина «' + id + '» будет удалена с диска без возможности восстановления.', 'Удалить', true);
        if (!ok) return;
        try { Z.applyPluginsPayload(await Z.api('plugins.delete', { id })); Z.toast('Плагин удалён', 'ok'); }
        catch (e) { Z.toast(e.message, 'err'); }
      };
    });
  };
})();
