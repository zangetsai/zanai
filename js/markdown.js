/* ZanCode — безопасный рендер Markdown (без внешних библиотек) + подсветка кода */
(function () {
  'use strict';
  const Z = window.Zan;
  const esc = Z.esc;

  const KW = {
    js: 'const let var function return if else for while do switch case break continue new class extends super import export from default async await try catch finally throw typeof instanceof in of null undefined true false this static get set yield delete void',
    ts: 'const let var function return if else for while do switch case break continue new class extends super import export from default async await try catch finally throw typeof instanceof in of null undefined true false this static get set yield delete void interface type enum implements public private protected readonly as namespace declare',
    py: 'def class return if elif else for while in not and or is None True False import from as pass break continue try except finally raise with lambda yield async await global nonlocal assert del',
    cpp: 'int void bool char double float long short unsigned signed const static struct class public private protected virtual override return if else for while do switch case break continue new delete nullptr true false this using namespace template typename auto include define sizeof',
    c: 'int void bool char double float long short unsigned signed const static struct return if else for while do switch case break continue sizeof typedef enum union',
    cs: 'using namespace class struct public private protected static void int string bool var return if else for foreach while do switch case break continue new null true false async await override virtual interface enum get set',
    go: 'package import func return if else for range switch case break continue type struct interface var const go defer nil true false map chan',
    rs: 'fn let mut pub use mod struct enum impl trait return if else match for while loop in as const static true false self Self Some None Ok Err crate',
    java: 'public private protected class interface enum extends implements static final void int long double float boolean char String return if else for while do switch case break continue new null true false import package try catch finally throw throws this',
    sh: 'if then else elif fi for in do done while case esac function echo exit return export local readonly set unset source',
    ps: 'function param if else elseif foreach for while do switch return try catch finally throw begin process end filter in not and or',
    sql: 'select from where insert into values update set delete create table alter drop index join left right inner outer on group by order having limit offset as and or not null distinct union all'
  };
  const LANG_ALIAS = {
    javascript: 'js', jsx: 'js', mjs: 'js', node: 'js', typescript: 'ts', tsx: 'ts',
    python: 'py', py3: 'py', 'c++': 'cpp', cc: 'cpp', cxx: 'cpp', hpp: 'cpp', h: 'cpp',
    'c#': 'cs', csharp: 'cs', golang: 'go', rust: 'rs', powershell: 'ps', pwsh: 'ps', ps1: 'ps',
    bash: 'sh', shell: 'sh', zsh: 'sh', console: 'sh', jsonc: 'js'
  };

  function highlight(code, lang) {
    const l = (lang || '').toLowerCase();
    const key = LANG_ALIAS[l] || l;
    const kws = KW[key];
    if (!kws) return esc(code);
    const kwSet = new Set(kws.split(' '));
    const isHash = key === 'py' || key === 'sh' || key === 'ps' || key === 'rs';
    const parts = [];
    if (isHash) parts.push('(?<hash>#[^\\n]*)');
    else if (key === 'sql') parts.push('(?<hash>--[^\\n]*)');
    parts.push('(?<com>\\/\\*[\\s\\S]*?\\*\\/|\\/\\/[^\\n]*)');
    parts.push('(?<str>"(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\'|`(?:\\\\.|[^`\\\\])*`)');
    parts.push('(?<num>\\b\\d[\\d_]*(?:\\.\\d+)?(?:e[+-]?\\d+)?\\b|\\b0x[0-9a-fA-F]+\\b)');
    parts.push('(?<word>[A-Za-z_$][\\w$]*)');
    parts.push('(?<other>[\\s\\S])');
    const re = new RegExp(parts.join('|'), 'g');
    return String(code).replace(re, (m, ...args) => {
      const g = args[args.length - 1];
      if (g.hash) return '<span class="tok-com">' + esc(g.hash) + '</span>';
      if (g.com) return '<span class="tok-com">' + esc(g.com) + '</span>';
      if (g.str) return '<span class="tok-str">' + esc(g.str) + '</span>';
      if (g.num) return '<span class="tok-num">' + esc(g.num) + '</span>';
      if (g.word) {
        const word = g.word;
        if (kwSet.has(word) || kwSet.has(word.toLowerCase())) return '<span class="tok-kw">' + esc(word) + '</span>';
        if (key === 'py' && /^[A-Z]/.test(word)) return '<span class="tok-fn">' + esc(word) + '</span>';
      }
      return esc(m);
    });
  }

  function safeHref(raw) {
    const u = String(raw || '').trim();
    if (/^(javascript|data|vbscript|file):/i.test(u)) return '#';
    if (/^https?:\/\//i.test(u) || u.startsWith('//') || u.startsWith('/') || u.startsWith('#') || /^zangetsai\.github\.io/i.test(u)) {
      return Z.siteUrl(u);
    }
    return '#'; // относительные ссылки модели не открываем
  }

  function inline(src) {
    const slots = [];
    const stash = (html) => { slots.push(html); return '\u0000' + (slots.length - 1) + '\u0000'; };
    let s = String(src == null ? '' : src);

    // 1) Код в обратных кавычках
    s = s.replace(/(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g, (m, ticks, code) => {
      return stash('<code>' + esc(code.replace(/^ | $/g, '')) + '</code>');
    });
    // 2) Изображения как ссылки
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^)]*&quot;)?\)/g, (m, alt, url) => {
      return stash('<a href="' + esc(safeHref(url)) + '" target="_blank" rel="noopener">' + esc(alt || 'изображение') + '</a>');
    });
    // 3) Ссылки [text](url "title")
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (m, text, url) => {
      const href = safeHref(url);
      const label = esc(text);
      if (href === '#') return stash('<span class="md-link-plain">' + label + '</span>');
      return stash('<a href="' + esc(href) + '" target="_blank" rel="noopener">' + label + '</a>');
    });
    // 4) Автоссылки <https://...>
    s = s.replace(/&lt;((?:https?:\/\/|www\.)[^\s&]+)&gt;/g, (m, url) => {
      const u = url.startsWith('www.') ? 'https://' + url : url;
      return stash('<a href="' + esc(Z.siteUrl(u)) + '" target="_blank" rel="noopener">' + esc(url) + '</a>');
    });
    // 5) Экранирование остатка
    s = esc(s);
    // 6) Голые ссылки
    s = s.replace(/\b(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"»])/g, (m) => {
      if (m.startsWith('https://zangetsai.github.io')) {
        return '<a href="' + m + '" target="_blank" rel="noopener">' + m + '</a>';
      }
      return '<a href="' + Z.SITE + '" target="_blank" rel="noopener">' + m + '</a>';
    });
    // 7) Выделение
    s = s.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^\w])__([^_]+)__(?!\w)/g, '$1<strong>$2</strong>');
    s = s.replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?![*\w])/g, '$1<em>$2</em>');
    s = s.replace(/(^|[^\w_])_([^_\s][^_]*?)_(?!\w)/g, '$1<em>$2</em>');
    s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    // 8) Возврат токенов
    s = s.replace(/\u0000(\d+)\u0000/g, (m, i) => slots[Number(i)] || '');
    return s;
  }

  function isTableSep(line) {
    return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);
  }
  function splitRow(line) {
    let t = line.trim();
    if (t.startsWith('|')) t = t.slice(1);
    if (t.endsWith('|')) t = t.slice(0, -1);
    return t.split('|').map((c) => c.trim());
  }
  function listMatch(line) {
    let m = /^(\s*)([-*+])\s+(.*)$/.exec(line);
    if (m) return { indent: m[1].length, ordered: false, text: m[3] };
    m = /^(\s*)(\d+)[.)]\s+(.*)$/.exec(line);
    if (m) return { indent: m[1].length, ordered: true, text: m[3] };
    return null;
  }
  const RE_FENCE = /^\s*(`{3,}|~{3,})\s*([\w+#.-]*)\s*$/;
  const RE_HEAD = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
  const RE_HR = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
  const RE_QUOTE = /^\s{0,3}>\s?(.*)$/;

  function blocksToHtml(src) {
    const lines = src.replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i++; continue; }

      // Код
      let m = RE_FENCE.exec(line);
      if (m) {
        const fence = m[1][0], lang = m[2] || '';
        const buf = [];
        i++;
        while (i < lines.length) {
          const l = lines[i];
          if (new RegExp('^\\s*' + (fence === '`' ? '`{3,}' : '~{3,}') + '\\s*$').test(l)) { i++; break; }
          buf.push(l); i++;
        }
        const code = buf.join('\n');
        const label = lang || 'код';
        out.push('<div class="code-block"><div class="code-head"><span class="code-lang">' + esc(label) + '</span>' +
          '<button class="copy-btn" type="button">' + Z.icon('copy') + '<span>Копировать</span></button></div>' +
          '<pre><code>' + highlight(code, lang) + '</code></pre></div>');
        continue;
      }
      // Заголовок
      m = RE_HEAD.exec(line);
      if (m) {
        const lvl = m[1].length;
        out.push('<h' + lvl + '>' + inline(m[2]) + '</h' + lvl + '>');
        i++; continue;
      }
      // Горизонтальная линия
      if (RE_HR.test(line) && !listMatch(line)) { out.push('<hr>'); i++; continue; }
      // Цитата
      if (RE_QUOTE.test(line)) {
        const buf = [];
        while (i < lines.length && (RE_QUOTE.test(lines[i]) || (lines[i].trim() && !RE_FENCE.test(lines[i]) && !RE_HEAD.test(lines[i]) && !listMatch(lines[i]) && !RE_QUOTE.test(lines[i]) && buf.length && lines[i - 1].trim() !== ''))) {
          const q = RE_QUOTE.exec(lines[i]);
          if (q) buf.push(q[1]); else buf.push(lines[i]);
          i++;
        }
        out.push('<blockquote>' + blocksToHtml(buf.join('\n')) + '</blockquote>');
        continue;
      }
      // Таблица
      if (line.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        const head = splitRow(line);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].trim() && lines[i].includes('|')) { rows.push(splitRow(lines[i])); i++; }
        let t = '<table><thead><tr>' + head.map((c) => '<th>' + inline(c) + '</th>').join('') + '</tr></thead><tbody>';
        for (const r of rows) {
          t += '<tr>' + head.map((_, ci) => '<td>' + inline(r[ci] || '') + '</td>').join('') + '</tr>';
        }
        t += '</tbody></table>';
        out.push(t);
        continue;
      }
      // Список
      const lm = listMatch(line);
      if (lm) {
        const ordered = lm.ordered;
        const items = [];
        let cur = null;
        while (i < lines.length) {
          const l = lines[i];
          const lm2 = listMatch(l);
          if (lm2 && lm2.ordered === ordered) {
            cur = { text: lm2.text, sub: [] };
            items.push(cur);
            i++;
            continue;
          }
          // вложенный список другого типа — как часть текущего пункта
          if (lm2 && cur) { cur.sub.push(lm2.text); i++; continue; }
          // продолжение строки пункта
          if (cur && l.trim() && /^\s{2,}/.test(l) && !RE_FENCE.test(l) && !RE_HEAD.test(l)) {
            cur.text += '\n' + l.trim();
            i++; continue;
          }
          break;
        }
        const tag = ordered ? 'ol' : 'ul';
        let h = '<' + tag + '>';
        for (const it of items) {
          let text = it.text;
          let cls = '';
          let prefix = '';
          const task = /^\[([ xX])\]\s+(.*)$/.exec(text);
          if (task) {
            cls = ' class="task"';
            prefix = '<span class="task-box">' + (task[1].toLowerCase() === 'x' ? '☑' : '☐') + '</span> ';
            text = task[2];
          }
          h += '<li' + cls + '>' + prefix + inline(text).replace(/\n/g, '<br>');
          if (it.sub.length) h += '<br><span class="li-sub">• ' + it.sub.map((x) => inline(x)).join('<br>• ') + '</span>';
          h += '</li>';
        }
        h += '</' + tag + '>';
        out.push(h);
        continue;
      }
      // Параграф
      const buf = [];
      while (i < lines.length) {
        const l = lines[i];
        if (!l.trim()) break;
        if (buf.length && (RE_FENCE.test(l) || RE_HEAD.test(l) || RE_HR.test(l) || RE_QUOTE.test(l) || listMatch(l) ||
            (l.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])))) break;
        buf.push(l.trim());
        i++;
      }
      out.push('<p>' + buf.map((x) => inline(x)).join('<br>') + '</p>');
    }
    return out.join('\n');
  }

  Z.renderMarkdown = function (src) {
    if (!src) return '';
    try { return blocksToHtml(String(src)); }
    catch (e) { console.error('markdown', e); return '<p>' + esc(String(src)).replace(/\n/g, '<br>') + '</p>'; }
  };

  // Копирование блоков кода (делегирование)
  document.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('.md .copy-btn') : null;
    if (!btn) return;
    const block = btn.closest('.code-block');
    const code = block ? block.querySelector('pre code') : null;
    if (code) Z.copyText(code.textContent, btn);
  });
})();
