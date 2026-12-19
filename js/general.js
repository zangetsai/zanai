/* ZanAi — настройки: общие (системный промпт, генерация, оформление, данные) */
(function () {
  'use strict';
  const Z = window.Zan;
  const esc = Z.esc;

  Z.renderGeneral = function (body) {
    const s = Z.settings();
    const info = Z.info || {};
    const temp = (s.temperature === null || s.temperature === undefined) ? '' : s.temperature;
    const blur = Number.isFinite(Number(s.glassBlur)) ? Number(s.glassBlur) : 22;

    let html = '';
    html += '<h3 class="sec-title">Общие</h3>';
    html += '<p class="sec-desc">Системный промпт, параметры генерации, оформление и управление данными. Настройки применяются сразу и хранятся в вашем браузере.</p>';

    // Системный промпт
    html += '<h4 class="sec-sub">Системный промпт</h4>';
    html += '<div class="field"><label>Дополнительные инструкции для модели <em>добавляются к запросу в каждом диалоге</em></label>' +
      '<textarea id="genPrompt" rows="4" placeholder="Например: отвечай кратко, используй TypeScript и функциональный стиль, комментируй код на русском…">' + esc(s.systemPrompt || '') + '</textarea></div>';
    html += '<div class="row-actions" style="margin:10px 0 0"><button class="btn sm primary" id="genSavePrompt">' + Z.icon('check') + ' Сохранить промпт</button><span class="card-sub">Длина: ' + (s.systemPrompt || '').length + ' симв.</span></div>';

    // Генерация
    html += '<h4 class="sec-sub">Параметры генерации</h4>';
    html += '<div class="form-grid">';
    html += '<div class="field"><label>Temperature <em>0–2; пусто — по умолчанию</em></label><input type="number" id="genTemp" min="0" max="2" step="0.05" value="' + esc(temp) + '" placeholder="по умолчанию"></div>';
    html += '<div class="field"><label>Максимум токенов ответа</label><input type="number" id="genMaxTok" min="256" max="200000" step="256" value="' + esc(s.maxTokens == null ? 8192 : s.maxTokens) + '" placeholder="8192"></div>';
    html += '</div><div class="row-actions" style="margin:10px 0 0"><button class="btn sm primary" id="genSaveGen">' + Z.icon('check') + ' Применить параметры</button></div>';

    // Оформление
    html += '<h4 class="sec-sub">Оформление</h4>';
    html += '<div class="card"><div class="card-head"><div class="card-ico">' + Z.icon('sparkles') + '</div><div class="card-main">' +
      '<div class="card-title">Фоновая сцена zangetsai.github.io <span class="chip ' + (s.showOrb !== false ? 'ok' : 'muted') + '"><i></i>' + (s.showOrb !== false ? 'показана' : 'скрыта') + '</span></div>' +
      '<p class="card-desc">Орб с логотипом, кольцами, чипами и код-карточкой за матовым стеклом интерфейса.</p>' +
      '</div><div class="card-actions"><label class="switch"><input type="checkbox" id="genOrb"' + (s.showOrb !== false ? ' checked' : '') + '><span class="track"></span></label></div></div>' +
      '<div class="card-foot"><span class="card-sub" style="font-family:var(--font-sans)">Размытие стекла: <b id="genBlurVal">' + blur + ' px</b></span>' +
      '<input type="range" id="genBlur" min="4" max="40" step="1" value="' + blur + '" style="flex:1;accent-color:var(--green);max-width:260px">' +
      '<span class="card-sub">Сильнее размытие — меньше виден фон</span></div></div>';

    // Данные
    html += '<h4 class="sec-sub">Данные и приватность</h4>';
    html += '<div class="help-box info"><span class="ico">' + Z.icon('shield') + '</span><div>' +
      '<b>Где хранится всё:</b> чаты, настройки и провайдеры — в localStorage вашего браузера (на iPhone после добавления на главный экран они синхронизируются через iCloud). ' +
      'API-ключи зашифрованы мастер-паролем (AES-GCM) и никуда не отправляются.</div></div>';
    html += '<div class="row-actions" style="flex-wrap:wrap">' +
      '<button class="btn" id="genExport">' + Z.icon('download') + ' Экспорт данных (JSON)</button>' +
      '<button class="btn ghost" id="genImport">' + Z.icon('upload') + ' Импорт</button>' +
      '<button class="btn danger" id="genWipe">' + Z.icon('trash') + ' Сбросить всё</button></div>';
    html += '<input type="file" id="genImportInput" accept="application/json" hidden>';

    // О приложении
    html += '<h4 class="sec-sub">О приложении</h4>';
    html += '<div class="card"><div class="card-head"><div class="card-ico"><img src="img/logo.svg" alt="" style="width:22px;height:22px"></div><div class="card-main">' +
      '<div class="card-title">ZanAi <span class="chip ok">v' + esc(info.version || '1.0.0') + '</span><span class="chip muted">веб-PWA · iPhone · браузер</span></div>' +
      '<p class="card-desc">Облачный ИИ-агент в браузере: чат с OpenAI, Claude, Gemini, OpenRouter, DeepSeek и любыми OpenAI-совместимыми API. ' +
      'Дизайн вдохновлён <a href="' + Z.SITE + '" data-site="' + Z.SITE + '">zangetsai.github.io</a> и приложением ZanCode.</p>' +
      '</div></div><div class="card-foot"><button class="btn sm" id="genOpenSite">' + Z.icon('globe') + ' Открыть zangetsai.github.io</button>' +
      '<button class="btn sm ghost" id="genRelay">' + Z.icon('wifi') + ' Настроить облачный релей</button></div>';

    body.innerHTML = html;
    const $ = (id) => body.querySelector('#' + id);
    body.querySelectorAll('[data-site]').forEach((a) => { a.onclick = (e) => { e.preventDefault(); Z.openSite(a.dataset.site); }; });

    // промпт
    if ($('genSavePrompt')) $('genSavePrompt').onclick = async () => {
      const val = $('genPrompt').value;
      try { await Z.saveSettings({ systemPrompt: val }); Z.toast('Системный промпт сохранён', 'ok'); } catch (e) { Z.toast(e.message, 'err'); }
    };

    // генерация
    if ($('genSaveGen')) $('genSaveGen').onclick = async () => {
      const tRaw = $('genTemp').value.trim();
      const mRaw = $('genMaxTok').value.trim();
      let temperature = null;
      if (tRaw !== '') {
        const t = Number(tRaw);
        if (!Number.isFinite(t) || t < 0 || t > 2) { Z.toast('Temperature должна быть числом от 0 до 2', 'warn'); return; }
        temperature = Math.round(t * 100) / 100;
      }
      let maxTokens = 8192;
      if (mRaw !== '') {
        const m = Math.round(Number(mRaw));
        if (!Number.isFinite(m) || m < 256 || m > 200000) { Z.toast('Максимум токенов — от 256 до 200000', 'warn'); return; }
        maxTokens = m;
      }
      try { await Z.saveSettings({ temperature, maxTokens }); Z.toast('Параметры генерации сохранены', 'ok'); } catch (e) { Z.toast(e.message, 'err'); }
    };

    // оформление
    if ($('genOrb')) $('genOrb').onchange = async (e) => {
      try { await Z.saveSettings({ showOrb: e.target.checked }); } catch (err) { Z.toast(err.message, 'err'); }
    };
    if ($('genBlur')) {
      let saveTimer = 0;
      $('genBlur').oninput = (e) => {
        const v = Number(e.target.value);
        document.documentElement.style.setProperty('--glass-blur', v + 'px');
        if ($('genBlurVal')) $('genBlurVal').textContent = v + ' px';
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => { Z.saveSettings({ glassBlur: v }).catch(() => {}); }, 350);
      };
    }

    // экспорт/импорт/сброс
    if ($('genExport')) $('genExport').onclick = () => {
      try {
        const blob = new Blob([JSON.stringify(Z.state, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'zanai-backup-' + new Date().toISOString().slice(0, 10) + '.json';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        Z.toast('Данные экспортированы. Ключи остаются в этом браузере', 'ok', 6000);
      } catch (e) { Z.toast('Ошибка экспорта: ' + e.message, 'err'); }
    };
    if ($('genImport')) $('genImport').onclick = () => { const inp = $('genImportInput'); if (inp) inp.click(); };
    if ($('genImportInput')) $('genImportInput').onchange = async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const data = JSON.parse(text);
        if (!data || typeof data !== 'object') throw new Error('Неверный формат файла');
        const ok = await Z.confirm('Импортировать данные?', 'Чаты, настройки и провайдеры будут заменены данными из файла. Текущие данные будут перезаписаны.', 'Импортировать', true);
        if (!ok) { e.target.value = ''; return; }
        if (!Array.isArray(data.providers)) data.providers = [];
        if (!Array.isArray(data.sessions)) data.sessions = [];
        if (!Array.isArray(data.mcpServers)) data.mcpServers = [];
        if (!Array.isArray(data.transfers)) data.transfers = [];
        if (!data.settings) data.settings = {};
        // ключи нельзя импортировать (они шифрованы мастер-паролем) — помечаем
        const importedKeys = (data.providers || []).filter(p => p && p.hasKey).map(p => p.name || p.id);
        data.providers.forEach(p => { if (p) p.hasKey = false; });
        Z.state = data;
        if (Z.applySettings) Z.applySettings();
        await Z.saveState();
        Z.fire('state.changed', Z.state);
        if (window.location.hash === '#settings') window.dispatchEvent(new CustomEvent('zanai.settings.rerender'));
        Z.toast(importedKeys.length ? ('Данные импортированы. Для провайдеров ' + importedKeys.join(', ') + ' нужно ввести ключ заново (он импортируется только вместе с мастер-паролем).') : 'Данные импортированы', 'ok', 8000);
      } catch (err) { Z.toast('Ошибка импорта: ' + err.message, 'err'); }
      e.target.value = '';
    };
    if ($('genWipe')) $('genWipe').onclick = async () => {
      const ok = await Z.confirm('Сбросить всё?', 'Все чаты, настройки и данные будут удалены из этого браузера. Это действие необратимо.', 'Сбросить всё', true);
      if (!ok) return;
      const ok2 = await Z.confirm('Точно уверены?', 'Удалятся все сессии и настройки. API-ключи тоже. Продолжить?', 'Да, удалить', true);
      if (!ok2) return;
      try { localStorage.clear(); location.reload(); } catch (e) { Z.toast(e.message, 'err'); }
    };

    // о приложении
    if ($('genOpenSite')) $('genOpenSite').onclick = () => Z.openSite(Z.SITE);
    if ($('genRelay')) $('genRelay').onclick = () => {
      try { Z.openSettings('providers'); } catch (e) {
        const el = document.getElementById('rlUrl'); if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    };
  };
})();
