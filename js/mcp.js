/* ZanCode — настройки: MCP-серверы (stdio и Streamable HTTP), статусы, инструменты, проверка вызова */
(function () {
  'use strict';
  const Z = window.Zan;
  const esc = Z.esc;

  let draft = null; // { id|null, name, transport, command, argsText, url, headersText, enabled, saving }
  const STATUS_LABEL = { ready: 'подключён', connecting: 'подключение…', error: 'ошибка', disconnected: 'не запущен' };

  const SAMPLE_STDIO = 'npx.cmd -y @modelcontextprotocol/server-filesystem C:\\Projects';
  const SAMPLE_SERVER_JS = `// minimal MCP stdio server (Node.js) — сохраните как server.js
let buf = "";
process.stdin.on("data", (c) => {
  buf += c.toString("utf8");
  let i;
  while ((i = buf.indexOf("\\n")) >= 0) {
    const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    if (!line) continue;
    const msg = JSON.parse(line);
    if (msg.id === undefined) continue; // notification
    let result = {};
    if (msg.method === "initialize") result = { protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "demo", version: "1.0.0" } };
    else if (msg.method === "tools/list") result = { tools: [{ name: "echo", description: "Повторяет текст", inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] } }] };
    else if (msg.method === "tools/call") result = { content: [{ type: "text", text: "echo: " + (msg.params.arguments.text || "") }] };
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result }) + "\\n");
  }
});`;

  function startAdd() {
    draft = { id: null, name: '', transport: 'stdio', command: '', argsText: '', url: '', headersText: '', enabled: true, saving: false };
  }
  function startEdit(cfg) {
    draft = {
      id: cfg.id, name: cfg.name || '', transport: cfg.transport === 'http' ? 'http' : 'stdio',
      command: cfg.command || '', argsText: Array.isArray(cfg.args) ? cfg.args.map(String).join('\n') : '',
      url: cfg.url || '', headersText: cfg.headers && typeof cfg.headers === 'object' ? Object.entries(cfg.headers).map(([k, v]) => k + ': ' + v).join('\n') : '',
      enabled: cfg.enabled !== false, saving: false
    };
  }
  function parseArgs(text) {
    return String(text || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  }
  function parseHeaders(text) {
    const out = {};
    String(text || '').split(/\r?\n/).forEach((line) => {
      const i = line.indexOf(':');
      if (i <= 0) return;
      const k = line.slice(0, i).trim(), v = line.slice(i + 1).trim();
      if (k) out[k] = v;
    });
    return out;
  }

  Z.renderMcp = function (body) {
    const isWeb = Z.info.platform === 'web';
    if (isWeb) {
      body.innerHTML =
        '<h3 class="sec-title">MCP-серверы</h3>' +
        '<p class="sec-desc">MCP (Model Context Protocol) подключает внешние наборы инструментов. В веб-версии MCP-серверы не запускаются — они живут на вашем компьютере в приложении <b>ZanCode</b>.</p>' +
        '<div class="card"><div class="card-head"><div class="card-ico blue">' + Z.icon('plug') + '</div><div class="card-main">' +
        '<div class="card-title">Доступно в десктопном ZanCode</div>' +
        '<p class="card-desc">MCP-серверы require команды на вашем ПК: <code>stdio</code> (запуск процесса) или <code>Streamable HTTP</code> (локальный URL). Из браузера безопасно это делать нельзя.</p>' +
        '</div><div class="card-actions"><span class="chip muted">веб-версия</span></div></div>' +
        '<p class="sec-desc" style="margin-top:12px">Скачайте настольное приложение ZanCode для Windows — там MCP, плагины, файловая система и агентские инструменты работают полностью.</p>';
      return;
    }
    const configs = Z.state.mcpServers || [];
    const statuses = Z.mcpStatuses || [];
    const running = statuses.filter((s) => s.status === 'ready').length;
    let html = '';
    html += '<h3 class="sec-title">MCP-серверы</h3>';
    html += '<p class="sec-desc">MCP (Model Context Protocol) подключает к ZanCode внешние наборы инструментов: файловые системы, базы данных, браузер, поиск и другое. ' +
      'Поддерживаются локальные серверы по <b>stdio</b> (запуск команды, JSON-RPC через stdin/stdout) и удалённые по <b>Streamable HTTP</b>. ' +
      'Инструменты подключённых серверов видны модели как <code>mcp__сервер__инструмент</code> и выполняются с вашего подтверждения.</p>';
    html += '<div class="row-actions">' +
      '<button class="btn primary" id="mcpAdd">' + Z.icon('plus') + ' Добавить MCP-сервер</button>' +
      '<span class="chip ' + (running ? 'ok' : 'muted') + '" style="margin-left:auto"><i></i>подключено: ' + running + ' из ' + statuses.length + ' запущенных</span>' +
      '</div>';

    if (draft) {
      const d = draft;
      html += '<div class="form-card" id="mcpForm"><h4>' + Z.icon(d.id ? 'edit' : 'plug') + (d.id ? ' Изменить MCP-сервер' : ' Новый MCP-сервер') + '</h4>';
      html += '<div class="form-grid">';
      html += '<div class="field"><label>Название</label><input type="text" id="mcpName" value="' + esc(d.name) + '" placeholder="Например, Файлы проекта"></div>';
      html += '<div class="field"><label>Транспорт</label><select id="mcpTransport"><option value="stdio"' + (d.transport === 'stdio' ? ' selected' : '') + '>stdio — локальная команда</option><option value="http"' + (d.transport === 'http' ? ' selected' : '') + '>Streamable HTTP — URL сервера</option></select></div>';
      if (d.transport === 'stdio') {
        html += '<div class="field full"><label>Команда запуска <em>исполняемый файл</em></label><input type="text" id="mcpCommand" class="mono" value="' + esc(d.command) + '" placeholder="npx.cmd или node или python" spellcheck="false"></div>';
        html += '<div class="field full"><label>Аргументы <em>по одному в строке</em></label><textarea id="mcpArgs" class="mono" spellcheck="false" placeholder="-y&#10;@modelcontextprotocol/server-filesystem&#10;C:\\Projects">' + esc(d.argsText) + '</textarea>' +
          '<small>Пример: команда <code>npx.cmd</code>, аргументы <code>-y</code>, <code>@modelcontextprotocol/server-filesystem</code>, <code>C:\\Projects</code>. Для Node.js укажите <code>node</code> и путь к <code>server.js</code>.</small></div>';
      } else {
        html += '<div class="field full"><label>URL сервера</label><input type="text" id="mcpUrl" class="mono" value="' + esc(d.url) + '" placeholder="https://example.com/mcp" spellcheck="false"></div>';
        html += '<div class="field full"><label>HTTP-заголовки <em>необязательно, по одному «Имя: значение» в строке</em></label><textarea id="mcpHeaders" class="mono" spellcheck="false" placeholder="Authorization: Bearer …">' + esc(d.headersText) + '</textarea></div>';
      }
      html += '</div>';
      html += '<div style="margin-top:12px"><label class="switch"><input type="checkbox" id="mcpEnabled"' + (d.enabled ? ' checked' : '') + '><span class="track"></span>Подключать при запуске ZanCode</label></div>';
      html += '<div class="form-actions"><button class="btn ghost" id="mcpCancel">Отмена</button><button class="btn primary" id="mcpSave"' + (d.saving ? ' disabled' : '') + '>' + Z.icon('check') + ' Сохранить и подключить</button></div>';
      html += '</div>';
    }

    html += '<h4 class="sec-sub">Настроенные серверы (' + configs.length + ')</h4>';
    if (!configs.length) {
      html += '<div class="empty-state">MCP-серверы не добавлены.<br>Быстрый способ проверить функцию без установки пакетов — создайте файл <code>mcp-demo.js</code> из примера ниже (нужен Node.js) и добавьте сервер с командой <code>node</code>.</div>';
    }
    for (const cfg of configs) {
      const st = statuses.find((s) => s.serverId === cfg.id);
      const status = st ? st.status : (cfg.enabled === false ? 'off' : 'disconnected');
      const cls = status === 'ready' ? 'ok' : status === 'connecting' ? 'warn' : status === 'error' ? 'err' : 'muted';
      const label = cfg.enabled === false && !st ? 'отключён в настройках' : (STATUS_LABEL[status] || status);
      const tools = st && Array.isArray(st.tools) ? st.tools : [];
      html += '<div class="card' + (cfg.enabled === false ? ' off' : '') + '" data-mcpid="' + esc(cfg.id) + '">';
      html += '<div class="card-head"><div class="card-ico blue">' + Z.icon('plug') + '</div><div class="card-main">';
      html += '<div class="card-title">' + esc(cfg.name || cfg.id) + '<span class="chip ' + cls + '"><i></i>' + esc(label) + '</span>' +
        '<span class="chip muted">' + esc((cfg.transport || 'stdio').toUpperCase()) + '</span>' +
        (tools.length ? '<span class="chip info">инструментов: ' + tools.length + '</span>' : '') + '</div>';
      html += '<div class="card-sub">' + esc(cfg.transport === 'http' ? (cfg.url || '') : [cfg.command || '', ...(Array.isArray(cfg.args) ? cfg.args : [])].join(' ')) + '</div>';
      if (st && st.error) html += '<div class="help-box" style="margin:8px 0 0;padding:8px 10px"><span class="ico">' + Z.icon('alert') + '</span><div>' + esc(st.error) + '</div></div>';
      html += '</div><div class="card-actions">' +
        '<button class="btn sm" data-act="reconnect" title="Перезапустить и подключиться заново">' + Z.icon('refresh') + ' Подключить</button>' +
        (st ? '<button class="btn sm ghost" data-act="disconnect" title="Остановить сервер">' + Z.icon('stop') + '</button>' : '') +
        '<button class="btn sm ghost" data-act="edit" title="Изменить">' + Z.icon('edit') + '</button>' +
        '<button class="btn sm danger" data-act="delete" title="Удалить">' + Z.icon('trash') + '</button>' +
        '</div></div>';
      if (tools.length) {
        html += '<div class="tool-mini-list">' + tools.map((t) => {
          const schema = t.inputSchema || {};
          const props = schema.properties ? Object.keys(schema.properties).join(', ') : '';
          return '<div class="tool-mini"><b>' + esc(t.name) + '</b><span>' + esc(t.description || '') + (props ? ' <em style="color:var(--dim);font-style:normal">(' + esc(props) + ')</em>' : '') + '</span>' +
            '<button class="btn xs ghost" data-test-tool="' + esc(t.name) + '" style="margin-left:auto">Вызвать</button></div>';
        }).join('') + '</div>';
      }
      html += '</div>';
    }

    html += '<h4 class="sec-sub">Пример MCP-сервера для проверки</h4>';
    html += '<div class="help-box info"><span class="ico">' + Z.icon('info') + '</span><div>Сохраните этот файл как <code>mcp-demo.js</code> (нужен установленный Node.js), затем нажмите «Добавить MCP-сервер»: название — «Демо», транспорт — <code>stdio</code>, команда — <code>node</code>, аргументы — полный путь к <code>mcp-demo.js</code>. После подключения появится инструмент <code>echo</code>, который можно проверить кнопкой «Вызвать».</div></div>';
    html += '<pre class="snippet">' + esc(SAMPLE_SERVER_JS) + '</pre>';
    html += '<pre class="snippet">' + esc(SAMPLE_STDIO) + '</pre>';

    body.innerHTML = html;

    const $ = (id) => body.querySelector('#' + id);
    const add = $('mcpAdd');
    if (add) add.onclick = () => { startAdd(); render(); const f = $('mcpName'); if (f) { f.focus(); const form = $('mcpForm'); if (form) form.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } };

    if (draft) {
      const bind = () => {
        const name = $('mcpName'), tr = $('mcpTransport'), cmd = $('mcpCommand'), args = $('mcpArgs'), url = $('mcpUrl'), hdr = $('mcpHeaders'), en = $('mcpEnabled');
        if (name) name.oninput = () => { draft.name = name.value; };
        if (cmd) cmd.oninput = () => { draft.command = cmd.value; };
        if (args) args.oninput = () => { draft.argsText = args.value; };
        if (url) url.oninput = () => { draft.url = url.value; };
        if (hdr) hdr.oninput = () => { draft.headersText = hdr.value; };
        if (en) en.onchange = () => { draft.enabled = en.checked; };
        if (tr) tr.onchange = () => { draft.transport = tr.value; render(); };
      };
      bind();
      const cancel = $('mcpCancel'); if (cancel) cancel.onclick = () => { draft = null; render(); };
      const save = $('mcpSave'); if (save) save.onclick = () => saveDraft();
    }

    body.querySelectorAll('.card[data-mcpid]').forEach((card) => {
      const id = card.dataset.mcpid;
      card.querySelectorAll('[data-act]').forEach((btn) => {
        btn.onclick = () => cardAction(id, btn.dataset.act);
      });
      card.querySelectorAll('[data-test-tool]').forEach((btn) => {
        btn.onclick = () => testTool(id, btn.dataset.testTool);
      });
    });
  };

  function render() { Z.fire('settings.rerender'); }

  async function reloadStatuses() {
    try {
      const res = await Z.api('mcp.status', {});
      if (res && Array.isArray(res.statuses)) { Z.mcpStatuses = res.statuses; Z.fire('mcp.updated', Z.mcpStatuses); }
    } catch (e) { /* ignore */ }
  }

  async function cardAction(id, act) {
    const cfg = Z.mcpConfig(id);
    if (!cfg) return;
    if (act === 'edit') { startEdit(cfg); render(); return; }
    if (act === 'delete') {
      const ok = await Z.confirm('Удалить MCP-сервер?', 'Сервер «' + (cfg.name || id) + '» будет остановлен и удалён из настроек.', 'Удалить', true);
      if (!ok) return;
      Z.state.mcpServers = Z.state.mcpServers.filter((x) => x.id !== id);
      try { await Z.saveState(); await Z.sleep(150); await reloadStatuses(); Z.toast('MCP-сервер удалён', 'ok'); } catch (e) { Z.toast(e.message, 'err'); }
      return;
    }
    if (act === 'disconnect') {
      try { await Z.api('mcp.disconnect', { serverId: id }); await reloadStatuses(); Z.toast('Сервер остановлен', 'ok'); } catch (e) { Z.toast(e.message, 'err'); }
      return;
    }
    if (act === 'reconnect') {
      try {
        await Z.api('mcp.reconnect', { serverId: id });
        Z.toast('Подключение к серверу «' + (cfg.name || id) + '»…', 'ok');
        await Z.sleep(400); await reloadStatuses();
      } catch (e) { Z.toast(e.message, 'err'); }
    }
  }

  async function saveDraft() {
    if (!draft) return;
    const d = draft;
    d.name = (d.name || '').trim(); d.command = (d.command || '').trim(); d.url = (d.url || '').trim();
    if (!d.name) d.name = d.transport === 'http' ? 'MCP HTTP' : 'MCP';
    let cfg;
    if (d.transport === 'http') {
      if (!/^https?:\/\//i.test(d.url)) { Z.toast('Укажите URL MCP-сервера (http:// или https://)', 'warn'); return; }
      cfg = { id: d.id || Z.uid('mcp_'), name: d.name, transport: 'http', url: d.url, headers: parseHeaders(d.headersText), enabled: !!d.enabled };
    } else {
      if (!d.command) { Z.toast('Укажите команду запуска (например, node или npx.cmd)', 'warn'); return; }
      cfg = { id: d.id || Z.uid('mcp_'), name: d.name, transport: 'stdio', command: d.command, args: parseArgs(d.argsText), enabled: !!d.enabled };
    }
    if (d.id) {
      const i = Z.state.mcpServers.findIndex((x) => x.id === d.id);
      if (i >= 0) Z.state.mcpServers[i] = cfg; else Z.state.mcpServers.push(cfg);
    } else {
      Z.state.mcpServers.push(cfg);
    }
    d.saving = true; render();
    try {
      await Z.saveState();
      draft = null;
      Z.toast('MCP-сервер сохранён, запускаю подключение…', 'ok');
      await Z.sleep(250);
      await reloadStatuses();
      render();
    } catch (e) {
      d.saving = false; Z.toast(e.message, 'err'); render();
    }
  }

  async function testTool(serverId, tool) {
    const raw = await Z.dialog({
      title: 'Вызов инструмента MCP',
      text: 'Инструмент: ' + tool + '\nАргументы в формате JSON-объекта:',
      input: '{}', okText: 'Вызвать', hideCancel: false
    });
    if (raw === null) return;
    let args = {};
    try { args = raw.trim() ? JSON.parse(raw) : {}; if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('нужен JSON-объект'); }
    catch (e) { Z.toast('Некорректный JSON: ' + e.message, 'err'); return; }
    Z.toast('Выполняется ' + tool + '…');
    try {
      const res = await Z.api('mcp.test', { serverId, tool, args });
      await Z.dialog({ title: 'Результат: ' + tool, text: res.result || '(пусто)', okText: 'Закрыть', hideCancel: true });
    } catch (e) {
      await Z.dialog({ title: 'Ошибка вызова', text: e.message, okText: 'Закрыть', hideCancel: true });
    }
  }

  // Обновление статусов по событиям
  Z.on('mcp.status', () => { Z.fire('settings.rerender'); });
})();
