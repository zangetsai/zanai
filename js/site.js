/* ZanCode — «Сайт и файлы»: скачивание с zangetsai.github.io, загрузка на endpoint, история передач */
(function () {
  'use strict';
  const Z = window.Zan;
  const esc = Z.esc;
  const SITE = 'https://zangetsai.github.io/';

  const CATALOG = [
    { path: 'index.html', label: 'index.html', desc: 'Главная страница сайта', ico: 'fileText' },
    { path: 'about.html', label: 'about.html', desc: 'О проекте', ico: 'fileText' },
    { path: 'contacts.html', label: 'contacts.html', desc: 'Контакты', ico: 'fileText' },
    { path: 'faq.html', label: 'faq.html', desc: 'Вопросы и ответы', ico: 'fileText' },
    { path: 'README.md', label: 'README.md', desc: 'Описание репозитория', ico: 'fileText' },
    { path: 'assets/css/styles.css', label: 'styles.css', desc: 'Стили сайта (токены, orb-анимация)', ico: 'code' },
    { path: 'assets/js/app.js', label: 'app.js', desc: 'Скрипты сайта (анимации, 3D-логотип)', ico: 'code' },
    { path: 'assets/js/config.js', label: 'config.js', desc: 'Конфигурация сайта', ico: 'code' },
    { path: 'assets/img/logo.svg', label: 'logo.svg', desc: 'Логотип проекта', ico: 'layers' }
  ];

  let sd = null; // черновик формы загрузки
  let uploadPath = '';

  function ensureDraft() {
    const s = Z.settings();
    if (!sd) sd = { endpoint: s.siteUploadUrl || '', mode: s.siteUploadMode || 'multipart', field: s.siteUploadField || 'file', token: s.siteUploadToken || '', customUrl: '' };
  }

  function isSiteHost(u) {
    try { return new URL(u).hostname.toLowerCase() === 'zangetsai.github.io'; } catch (e) { return false; }
  }

  Z.renderSite = function (body) {
    const isWeb = Z.info.platform === 'web';
    if (isWeb) {
      const site = 'https://zangetsai.github.io/';
      body.innerHTML =
        '<h3 class="sec-title">Сайт и файлы</h3>' +
        '<p class="sec-desc">ZanAi привязан к сайту <a href="' + site + '" data-site="' + site + '">zangetsai.github.io</a>. Скачивание файлов в папку и загрузка своих файлов доступны в настольном приложении ZanCode.</p>' +
        '<div class="form-card"><h4>' + Z.icon('globe') + ' Открыть сайт в браузере</h4>' +
        '<p class="sec-desc" style="margin-top:4px">Из веб-версии файлы сайта можно просто открыть в Safari / браузере — сохранение на устройство сделает сам браузер.</p>' +
        '<div class="row-actions"><button class="btn primary" id="webOpenSite">' + Z.icon('external') + ' Открыть zangetsai.github.io</button></div></div>' +
        '<div class="card"><div class="card-head"><div class="card-ico green">' + Z.icon('download') + '</div><div class="card-main">' +
        '<div class="card-title">Загрузка и передачи</div>' +
        '<p class="card-desc">История передач и приёмники для загрузки файлов работают в десктопном ZanCode на Windows.</p>' +
        '</div><div class="card-actions"><span class="chip muted">веб-версия</span></div></div>';
      const el = body.querySelector('#webOpenSite');
      if (el) el.onclick = () => { window.open(site, '_blank'); };
      return;
    }
    ensureDraft();
    const s = Z.settings();
    const transfers = Z.state.transfers || [];
    const downloadDir = s.downloadDir || (Z.info && Z.info.downloadDir) || '';
    let html = '';
    html += '<h3 class="sec-title">Сайт и файлы</h3>';
    html += '<p class="sec-desc">ZanCode привязан к сайту <a href="' + SITE + '" data-site="' + SITE + '">zangetsai.github.io</a>: все внешние ссылки приложения ведут на него. ' +
      'Здесь можно скачивать файлы сайта в локальную папку и отправлять свои файлы на настроенный приёмник.</p>';

    // --- Скачивание ---
    html += '<h4 class="sec-sub">Скачать с zangetsai.github.io</h4>';
    html += '<div class="site-files">' + CATALOG.map((f) =>
      '<div class="site-file"><div class="sf-ico">' + Z.icon(f.ico) + '</div><div class="sf-main"><b>' + esc(f.label) + '</b><em>' + esc(f.path) + ' · ' + esc(f.desc) + '</em></div>' +
      '<button class="btn sm" data-dl="' + esc(f.path) + '" title="Скачать ' + esc(f.path) + '">' + Z.icon('download') + '</button>' +
      '<button class="btn sm ghost" data-open-site="' + esc(f.path) + '" title="Открыть на сайте">' + Z.icon('external') + '</button></div>').join('') + '</div>';
    html += '<div class="form-grid" style="margin-bottom:10px"><div class="field full"><label>Своя ссылка <em>только zangetsai.github.io</em></label>' +
      '<div style="display:flex;gap:8px"><input type="text" id="siteCustomUrl" class="mono" value="' + esc(sd.customUrl) + '" placeholder="https://zangetsai.github.io/README.md" spellcheck="false" style="flex:1">' +
      '<button class="btn primary" id="siteCustomDl">' + Z.icon('download') + ' Скачать</button></div></div></div>';
    html += '<div class="kv" style="margin-bottom:6px"><div class="kv-row"><span class="k">Папка</span><span class="v">' + esc(downloadDir || 'не выбрана') + '</span>' +
      '<button class="btn xs ghost" id="sitePickDir">Выбрать</button>' +
      '<button class="btn xs ghost" id="siteOpenDir" title="Открыть папку загрузок">' + Z.icon('folder') + '</button></div></div>';
    html += '<div class="help-box info"><span class="ico">' + Z.icon('info') + '</span><div>Скачивание разрешено <b>только с домена zangetsai.github.io</b>. Файлы сохраняются в папку загрузок (по умолчанию <code>Документы\\Downloads\\ZanCode</code>); при совпадении имён добавляется номер.</div></div>';

    // --- Загрузка ---
    html += '<h4 class="sec-sub">Загрузить файл на сайт</h4>';
    html += '<div class="help-box"><span class="ico">' + Z.icon('alert') + '</span><div><b>zangetsai.github.io — статический сайт (GitHub Pages) и не принимает файлы.</b> ' +
      'Поэтому загрузка идёт на указанный вами HTTP-endpoint: Supabase Storage, собственный сервер, S3-совместимый шлюз или webhook. ' +
      'Укажите адрес и токен ниже. Для Supabase укажите publishable/anon-ключ в поле токена — будет добавлен заголовок <code>apikey</code>.</div></div>';
    html += '<div class="form-card"><h4>' + Z.icon('upload') + ' Приёмник файлов</h4><div class="form-grid">';
    html += '<div class="field full"><label>URL загрузки (endpoint)</label><input type="text" id="upEndpoint" class="mono" value="' + esc(sd.endpoint) + '" placeholder="https://<project>.supabase.co/storage/v1/object/uploads или https://ваш-сервер/upload" spellcheck="false"></div>';
    html += '<div class="field"><label>Режим</label><select id="upMode"><option value="multipart"' + (sd.mode === 'multipart' ? ' selected' : '') + '>multipart/form-data (поле с файлом)</option><option value="put"' + (sd.mode === 'put' ? ' selected' : '') + '>PUT — тело запроса = файл</option></select></div>';
    html += '<div class="field"><label>Имя поля <em>для multipart</em></label><input type="text" id="upField" class="mono" value="' + esc(sd.field) + '" placeholder="file" spellcheck="false"></div>';
    html += '<div class="field full"><label>Токен <em>необязательно; для multipart попадёт как поле token, для PUT — Bearer</em></label><input type="password" id="upToken" class="mono" value="' + esc(sd.token) + '" placeholder="Bearer-токен или apikey" autocomplete="off" spellcheck="false"></div>';
    html += '</div><div class="row-actions" style="margin:12px 0 0"><button class="btn sm ghost" id="upSave">' + Z.icon('check') + ' Сохранить настройки</button>' +
      '<span class="chip ' + (sd.endpoint ? 'ok' : 'warn') + '"><i></i>' + (sd.endpoint ? 'endpoint задан' : 'endpoint не задан') + '</span></div>';
    html += '<div class="form-actions" style="justify-content:space-between;border-top:1px solid var(--line);margin-top:12px;padding-top:12px">' +
      '<span class="card-sub" style="font-family:var(--font-sans)">' + (uploadPath ? (Z.icon('file') + ' ' + esc(uploadPath)) : 'Файл не выбран') + '</span>' +
      '<div style="display:flex;gap:8px"><button class="btn ghost" id="upPick">' + Z.icon('paperclip') + ' Выбрать файл</button><button class="btn primary" id="upGo">' + Z.icon('upload') + ' Загрузить</button></div></div>';
    html += '</div>';

    // --- История передач ---
    const active = transfers.filter((t) => t.status === 'running').length;
    html += '<h4 class="sec-sub">История передач ' + (active ? '<span class="chip ok">' + Z.icon('clock') + ' выполняется: ' + active + '</span>' : '') + '</h4>';
    if (!transfers.length) {
      html += '<div class="empty-state">Передач пока не было. Скачайте файл сайта или загрузите свой — записи появятся здесь (хранятся последние 100).</div>';
    } else {
      html += '<div class="row-actions" style="margin-bottom:8px"><button class="btn xs ghost" id="trClear">' + Z.icon('trash') + ' Очистить завершённые</button></div>';
      for (const t of transfers) html += transferHtml(t);
    }
    if (!sd._exampleShown) sd._exampleShown = true;

    body.innerHTML = html;

    const $ = (id) => body.querySelector('#' + id);
    // делегирование ссылок на сайт
    body.querySelectorAll('[data-site]').forEach((a) => {
      a.onclick = (e) => { e.preventDefault(); Z.openSite(a.dataset.site); };
    });

    // --- скачивание ---
    const startDownload = async (url, btn) => {
      try {
        if (btn) { btn.disabled = true; btn.classList.add('busy'); }
        const res = await Z.api('transfer.download', { url });
        Z.toast('Скачивание начато: ' + (res.name || url), 'ok');
        refreshTransfers();
      } catch (e) { Z.toast(e.message || 'Не удалось начать скачивание', 'err'); }
      if (btn) { btn.disabled = false; btn.classList.remove('busy'); }
    };
    body.querySelectorAll('[data-dl]').forEach((btn) => { btn.onclick = () => startDownload(btn.dataset.dl, btn); });
    body.querySelectorAll('[data-open-site]').forEach((btn) => { btn.onclick = () => Z.openSite(btn.dataset.openSite); });
    const customDl = $('siteCustomDl');
    if (customDl) customDl.onclick = () => {
      let raw = (sd.customUrl || '').trim();
      if (!raw) { Z.toast('Введите ссылку на файл zangetsai.github.io', 'warn'); return; }
      if (/^https?:\/\//i.test(raw)) {
        if (!isSiteHost(raw)) { Z.toast('Скачивание доступно только с zangetsai.github.io', 'err'); return; }
        raw = 'https://zangetsai.github.io' + new URL(raw).pathname + new URL(raw).search;
      }
      startDownload(raw, customDl);
    };
    const pickDir = $('sitePickDir');
    if (pickDir) pickDir.onclick = async () => {
      try {
        const res = await Z.api('fs.pickFolder', { title: 'Куда сохранять скачанные файлы' });
        if (res && res.path) { await Z.saveSettings({ downloadDir: res.path }); Z.toast('Папка загрузок изменена', 'ok'); }
      } catch (e) { Z.toast(e.message, 'err'); }
    };
    const openDir = $('siteOpenDir');
    if (openDir) openDir.onclick = () => {
      const dir = Z.settings().downloadDir || (Z.info && Z.info.downloadDir) || '';
      if (dir) Z.api('app.openPath', { path: dir }).catch((e) => Z.toast(e.message, 'err'));
    };

    // --- загрузка ---
    const bindUp = () => {
      const ep = $('upEndpoint'), md = $('upMode'), fd = $('upField'), tk = $('upToken');
      if (ep) ep.oninput = () => { sd.endpoint = ep.value; };
      if (md) md.onchange = () => { sd.mode = md.value; };
      if (fd) fd.oninput = () => { sd.field = fd.value; };
      if (tk) tk.oninput = () => { sd.token = tk.value; };
    };
    bindUp();
    const saveUpSettings = async () => {
      await Z.saveSettings({ siteUploadUrl: (sd.endpoint || '').trim(), siteUploadMode: sd.mode || 'multipart', siteUploadField: (sd.field || 'file').trim() || 'file', siteUploadToken: (sd.token || '').trim() });
    };
    const upSave = $('upSave');
    if (upSave) upSave.onclick = async () => {
      try { await saveUpSettings(); Z.toast('Настройки приёмника сохранены', 'ok'); } catch (e) { Z.toast(e.message, 'err'); }
    };
    const upPick = $('upPick');
    if (upPick) upPick.onclick = async () => {
      try {
        const res = await Z.api('fs.pickFile', { title: 'Выберите файл для загрузки' });
        if (res && res.path) { uploadPath = res.path; render(); }
      } catch (e) { Z.toast(e.message, 'err'); }
    };
    const upGo = $('upGo');
    if (upGo) upGo.onclick = async () => {
      sd.endpoint = (sd.endpoint || '').trim();
      if (!/^https?:\/\//i.test(sd.endpoint)) { Z.toast('Сначала укажите URL загрузки (endpoint) — статический сайт не принимает файлы', 'warn'); const ep = $('upEndpoint'); if (ep) ep.focus(); return; }
      if (!uploadPath) { Z.toast('Выберите файл для загрузки', 'warn'); return; }
      upGo.disabled = true;
      try {
        await saveUpSettings();
        const res = await Z.api('transfer.upload', { filePath: uploadPath });
        Z.toast('Загрузка начата: ' + (res.name || uploadPath), 'ok');
        refreshTransfers();
      } catch (e) { Z.toast(e.message || 'Не удалось начать загрузку', 'err'); }
      upGo.disabled = false;
    };

    // --- история ---
    const clear = $('trClear');
    if (clear) clear.onclick = async () => {
      try { await Z.api('transfer.clear', {}); Z.toast('Завершённые передачи очищены', 'ok'); } catch (e) { Z.toast(e.message, 'err'); }
    };
    body.querySelectorAll('[data-tr-cancel]').forEach((b) => { b.onclick = () => Z.api('transfer.cancel', { id: b.dataset.trCancel }).catch((e) => Z.toast(e.message, 'err')); });
    body.querySelectorAll('[data-tr-remove]').forEach((b) => { b.onclick = () => Z.api('transfer.remove', { id: b.dataset.trRemove }).catch((e) => Z.toast(e.message, 'err')); });
    body.querySelectorAll('[data-tr-open]').forEach((b) => { b.onclick = () => Z.api('app.openPath', { path: b.dataset.trOpen }).catch((e) => Z.toast(e.message, 'err')); });
    body.querySelectorAll('[data-tr-copy]').forEach((b) => { b.onclick = () => Z.copyText(b.dataset.trCopy, b); });
    body.querySelectorAll('[data-tr-open-url]').forEach((b) => { b.onclick = () => Z.openSite(b.dataset.trOpenUrl); });
    applyProgressToDom();
  };

  function statusChip(t) {
    switch (t.status) {
      case 'running': return '<span class="chip info"><i></i>' + (t.kind === 'upload' ? 'загрузка…' : 'скачивание…') + '</span>';
      case 'done': return '<span class="chip ok"><i></i>готово</span>';
      case 'cancelled': return '<span class="chip warn"><i></i>отменено</span>';
      default: return '<span class="chip err"><i></i>ошибка</span>';
    }
  }

  function transferHtml(t) {
    const pct = t.total > 0 ? Math.min(100, Math.round((Number(t.bytes) || 0) * 100 / t.total)) : (t.status === 'done' ? 100 : 0);
    let sub = '';
    let subTitle = '';
    if (t.status === 'error') sub = '<div class="tr-sub err">' + esc(t.error || 'Неизвестная ошибка') + '</div>';
    else if (t.kind === 'download') sub = '<div class="tr-sub' + (t.status === 'done' ? ' ok' : '') + '" data-tr-sub>' + (t.status === 'done' ? 'Сохранено: ' + esc(t.path || t.name || '') : esc(t.url || '')) + '</div>';
    else {
      const resp = t.response ? String(t.response) : '';
      subTitle = t.status === 'done' ? ('Ответ сервера: ' + (resp || '(пусто)') + (t.url ? '\nСсылка: ' + t.url : '')) : '';
      sub = '<div class="tr-sub' + (t.status === 'done' ? ' ok' : '') + '" data-tr-sub' + (subTitle ? ' title="' + esc(subTitle) + '"' : '') + '>' +
        esc(t.status === 'done' ? ('Отправлено на ' + (t.host || t.url || 'endpoint') + (resp ? ' · ответ: ' + resp.replace(/\s+/g, ' ').slice(0, 60) : '')) : ('Endpoint: ' + (t.url || 'не задан'))) + '</div>';
    }
    let bar = '';
    if (t.status === 'running') {
      bar = '<div class="tr-bar"><i data-tr-bar="' + esc(t.id) + '" style="width:' + pct + '%"></i></div>';
    }
    let actions = '';
    if (t.status === 'running') actions += '<button class="btn xs ghost" data-tr-cancel="' + esc(t.id) + '" title="Отменить">' + Z.icon('stop') + '</button>';
    if (t.status === 'done' && t.kind === 'download' && t.path) actions += '<button class="btn xs ghost" data-tr-open="' + esc(t.path) + '" title="Показать в проводнике">' + Z.icon('folder') + '</button>';
    if (t.status === 'done' && t.kind === 'upload' && t.url) {
      const urlStr = typeof t.url === 'string' ? t.url : '';
      if (/^https?:\/\//i.test(urlStr)) {
        if (isSiteHost(urlStr)) actions += '<button class="btn xs ghost" data-tr-open-url="' + esc(urlStr) + '" title="Открыть на сайте">' + Z.icon('external') + '</button>';
        actions += '<button class="btn xs ghost" data-tr-copy="' + esc(urlStr) + '" title="Копировать ссылку">' + Z.icon('link') + '</button>';
      }
    }
    actions += '<button class="btn xs ghost" data-tr-remove="' + esc(t.id) + '" title="Убрать из истории">' + Z.icon('x') + '</button>';
    let info = '';
    if (t.status === 'done') info = t.kind === 'download' ? (Z.icon('download') + ' ' + Z.fmtBytes(t.size || t.bytes || 0)) : (Z.icon('upload') + ' ' + Z.fmtBytes(t.size || t.bytes || 0));
    else if (t.status === 'running') info = '<span data-tr-bytes="' + esc(t.id) + '">' + Z.fmtBytes(t.bytes || 0) + (t.total > 0 ? ' из ' + Z.fmtBytes(t.total) : '') + '</span>';
    else info = Z.fmtTime(t.ts);
    return '<div class="transfer ' + esc(t.kind || 'download') + ' ' + esc(t.status || '') + '" data-tr-id="' + esc(t.id) + '">' +
      '<div class="tr-ico">' + Z.icon(t.kind === 'upload' ? 'upload' : 'download') + '</div>' +
      '<div class="tr-main"><div class="tr-name"><b>' + esc(t.name || (t.kind === 'upload' ? 'файл' : 'файл')) + '</b>' + statusChip(t) +
      '<span class="chip muted" style="margin-left:auto">' + info + '</span></div>' + sub + bar + '</div>' +
      '<div class="tr-actions">' + actions + '</div></div>';
  }

  function applyProgressToDom(ev) {
    const list = ev ? [ev] : (Z.state.transfers || []);
    for (const t of list) {
      if (!t || !t.id) continue;
      const bar = document.querySelector('[data-tr-bar="' + cssEsc(t.id) + '"]');
      const bytesEl = document.querySelector('[data-tr-bytes="' + cssEsc(t.id) + '"]');
      const pct = t.total > 0 ? Math.min(100, Math.round((Number(t.bytes) || 0) * 100 / t.total)) : 0;
      if (bar) bar.style.width = pct + '%';
      if (bytesEl) bytesEl.textContent = Z.fmtBytes(t.bytes || 0) + (t.total > 0 ? ' из ' + Z.fmtBytes(t.total) : '');
    }
  }
  function cssEsc(s) { return (window.CSS && CSS.escape) ? CSS.escape(s) : String(s).replace(/["\\]/g, '\\$&'); }

  Z.on('transfer.progress', (ev) => applyProgressToDom(ev));

  let refreshTimer = 0;
  Z.on('transfers.updated', () => {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => {
      if (Z.settingsTab === 'site' && Z.renderSettingsBody) Z.renderSettingsBody();
    }, 80);
  });

  function render() { Z.fire('settings.rerender'); }
  function refreshTransfers() {
    // история обновится по событию transfer.update от бэкенда; на всякий случай обновим через мгновение
    setTimeout(() => { if (Z.settingsTab === 'site' && Z.renderSettingsBody) Z.renderSettingsBody(); }, 250);
  }
})();
