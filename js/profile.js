/* ZanCode — профиль: локальный вход и реальный OAuth (Google, GitHub, Telegram, iCloud) */
(function () {
  'use strict';
  const Z = window.Zan;
  const esc = Z.esc;
  const $ = (id) => document.getElementById(id);

  const PROVIDERS = {
    google: { title: 'Google', note: 'аккаунта Google' },
    github: { title: 'GitHub', note: 'аккаунта GitHub' },
    telegram: { title: 'Telegram', note: 'аккаунта Telegram' },
    icloud: { title: 'iCloud', note: 'аккаунта iCloud' }
  };
  const PROVIDER_ORDER = ['google', 'icloud', 'github', 'telegram'];
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  const BRAND_SVG = {
    google: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.45a5.52 5.52 0 0 1-2.39 3.62v3.01h3.87c2.26-2.08 3.57-5.15 3.57-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.87-3.01c-1.07.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.27 14.27A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.55.37-2.27V6.64H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.36l3.98-3.09z"/><path fill="#EA4335" d="M12 4.77c1.76 0 3.35.61 4.6 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.64l3.98 3.09C6.22 6.88 8.87 4.77 12 4.77z"/></svg>',
    icloud: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M16.36 12.76c-.02-2.32 1.9-3.44 1.98-3.49-1.08-1.58-2.76-1.8-3.36-1.82-1.43-.15-2.79.84-3.51.84-.72 0-1.84-.82-3.03-.8-1.56.02-2.99.91-3.79 2.3-1.62 2.81-.41 6.97 1.16 9.25.77 1.12 1.69 2.37 2.89 2.32 1.16-.05 1.6-.75 3-.75s1.8.75 3.03.73c1.25-.02 2.04-1.14 2.8-2.26.88-1.29 1.25-2.54 1.27-2.6-.03-.01-2.43-.93-2.45-3.72zM14.1 5.94c.64-.78 1.07-1.86.95-2.94-.92.04-2.04.61-2.7 1.39-.59.69-1.11 1.79-.97 2.85 1.03.08 2.08-.52 2.72-1.3z"/></svg>',
    github: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.75.4-1.25.72-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.18-3.09-.12-.29-.51-1.46.11-3.05 0 0 .96-.31 3.15 1.18a10.9 10.9 0 0 1 5.74 0c2.19-1.49 3.15-1.18 3.15-1.18.62 1.59.23 2.76.11 3.05.73.81 1.18 1.83 1.18 3.09 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.14 0 1.54-.01 2.79-.01 3.17 0 .31.21.68.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z"/></svg>',
    telegram: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21.7 3.3c.3-.2.6 0 .5.4l-3.2 15.1c-.1.5-.4.6-.8.4l-4.4-3.2-2.1 2c-.2.2-.4.4-.8.4l.3-4.5 8.2-7.4c.4-.3-.1-.5-.6-.2L8.6 12.8 4.2 11.4c-1-.3-1-1 .2-1.5L21.7 3.3z"/></svg>'
  };

  const OAUTH_FIELDS = {
    google: [
      { key: 'clientId', label: 'Client ID', placeholder: '1234567890-xxxx.apps.googleusercontent.com', required: true },
      { key: 'clientSecret', label: 'Client Secret', placeholder: 'GOCSPX-…', required: true, secret: true, has: 'hasSecret' }
    ],
    github: [
      { key: 'clientId', label: 'Client ID', placeholder: 'Iv1.0123456789abcdef', required: true }
    ],
    telegram: [
      { key: 'clientId', label: 'Client ID (Bot ID)', placeholder: '1234567890', required: true },
      { key: 'clientSecret', label: 'Client Secret', placeholder: 'Секрет из BotFather', required: true, secret: true, has: 'hasSecret' }
    ],
    icloud: [
      { key: 'clientId', label: 'Service ID', placeholder: 'com.example.zancode', required: true },
      { key: 'teamId', label: 'Team ID', placeholder: 'ABCDE12345', required: true },
      { key: 'keyId', label: 'Key ID', placeholder: 'XYZ1234567', required: true },
      { key: 'privateKey', label: 'Приватный ключ .p8', placeholder: '-----BEGIN PRIVATE KEY-----\n…\n-----END PRIVATE KEY-----', required: true, secret: true, has: 'hasPrivateKey', multiline: true },
      { key: 'redirectUri', label: 'HTTPS Redirect URI (relay)', placeholder: 'https://relay.example.com/oauth/callback', required: true }
    ]
  };

  const OAUTH_DESC = {
    google: 'Откроется страница Google в системном браузере. Пароль вводится только на сайте Google; ZanCode получит имя, email и аватар.',
    github: 'GitHub покажет одноразовый код. ZanCode получит имя, аватар и подтверждённый email (нужен включённый Device Flow в OAuth App).',
    telegram: 'Вход через Telegram OIDC в системном браузере. ZanCode получит имя и @username; пароль и код Telegram приложению не передаются.',
    icloud: 'Sign in with Apple в системном браузере. ZanCode получит подтверждённый email (Apple может скрыть его через private relay) и имя при первом входе.'
  };

  let view = 'login';       // login | register | provider | account
  let provider = '';        // google | icloud | github | telegram
  let returnTab = 'login';  // куда вернуться из шага провайдера
  let busy = false;
  let showPw = false;
  let err = '';
  let last = { name: '', email: '' };
  let initialized = false;

  let oauthConfigs = null;  // ответ profile.oauth.config
  let oauthFlow = null;     // { provider, status: starting|waiting|device|error, device, message }
  let showConfig = false;
  let configDraft = null;

  // Подтверждение email-кодом: { flowId, email, purpose, sending, sent, cooldownUntil, expiresAt }
  let authFlow = null;
  let authEvents = {};      // события, пришедшие раньше ответа profile.auth.start
  let mailConfig = null;    // ответ mail.config.get
  let showMail = false;
  let mailDraft = null;
  let mailReturn = 'login'; // куда вернуться из настроек почты

  Z.profile = Z.profile || null;

  // ============================================================
  //  Вспомогательные
  // ============================================================

  function isOAuthProvider(p) {
    return p === 'google' || p === 'icloud' || p === 'github' || p === 'telegram';
  }
  function normProvider(p) {
    return isOAuthProvider(p) ? p : 'local';
  }
  function pvTitle(p) {
    return PROVIDERS[p] ? PROVIDERS[p].title : 'локальный аккаунт';
  }
  function pvShort(p) {
    return p === 'local' ? 'Локально' : pvTitle(p);
  }
  function pvChipClass(p) {
    if (p === 'google' || p === 'telegram') return 'info';
    if (p === 'icloud') return 'purple';
    if (p === 'local') return 'ok';
    return '';
  }
  function initials(name, email) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    const first = parts.length ? (Array.from(parts[0])[0] || '') : '';
    const second = parts.length > 1 ? (Array.from(parts[parts.length - 1])[0] || '') : '';
    let s = (first + second).toUpperCase();
    if (!s) s = (Array.from(String(email || 'Z'))[0] || 'Z').toUpperCase();
    return s || 'Z';
  }
  function fmtDate(ts) {
    const n = Number(ts) || 0;
    if (!n) return '—';
    try {
      const d = new Date(n);
      return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }) + ', ' +
        d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    } catch (e) { return '—'; }
  }

  // ============================================================
  //  Разметка
  // ============================================================

  function brandHead(kickerText, title, sub) {
    return '<div class="pf-head">' +
      '<div class="pf-brand"><img src="img/logo.svg" alt=""></div>' +
      '<div class="pf-head-text"><span class="kicker">' + esc(kickerText) + '</span><h2>' + esc(title) + '</h2>' +
      (sub ? '<p>' + esc(sub) + '</p>' : '') + '</div></div>';
  }

  function errorHtml() {
    return '<div class="pf-error" id="pfError"' + (err ? '' : ' hidden') + '>' +
      (err ? '<span class="ico">' + Z.icon('alert') + '</span><span>' + esc(err) + '</span>' : '') + '</div>';
  }

  function privacyNote(text) {
    return '<div class="pf-privacy"><span class="ico">' + Z.icon('shield') + '</span><span>' +
      esc(text || 'Аккаунт хранится только на этом компьютере: пароль — в виде PBKDF2-хеша, файл accounts.json зашифрован Windows DPAPI.') +
      '</span></div>';
  }

  function textField(name, label, type, value, placeholder, autocomplete, ico) {
    return '<label class="pf-field"><span class="pf-label">' + esc(label) + '</span>' +
      '<span class="pf-input-wrap"><span class="pf-input-ico">' + Z.icon(ico) + '</span>' +
      '<input id="pf_' + name + '" name="' + name + '" type="' + type + '" value="' + esc(value) + '" placeholder="' + esc(placeholder) + '" autocomplete="' + autocomplete + '" spellcheck="false" autocapitalize="off">' +
      '</span></label>';
  }

  function passwordField(name, label, hint, autocomplete) {
    return '<label class="pf-field"><span class="pf-label">' + esc(label) +
      (hint ? '<em>' + esc(hint) + '</em>' : '') + '</span>' +
      '<span class="pf-input-wrap"><span class="pf-input-ico">' + Z.icon('lock') + '</span>' +
      '<input id="pf_' + name + '" name="' + name + '" class="has-eye" type="' + (showPw ? 'text' : 'password') + '" placeholder="••••••••" autocomplete="' + autocomplete + '" spellcheck="false">' +
      '<button type="button" class="pf-eye" data-pf-eye="1" title="' + (showPw ? 'Скрыть пароль' : 'Показать пароль') + '" aria-label="' + (showPw ? 'Скрыть пароль' : 'Показать пароль') + '">' + Z.icon(showPw ? 'eyeOff' : 'eye') + '</button>' +
      '</span></label>';
  }

  function mailStatusHtml() {
    if (!mailConfig) return '';
    if (mailConfig.configured) return '';
    return '<div class="pf-note warn"><span class="ico">' + Z.icon('alert') + '</span><div><b>Почта для кодов ещё не настроена.</b> ' +
      'Укажите SMTP-ящик, с которого ZanCode будет отправлять коды регистрации и входа.</div></div>';
  }

  function mailSettingsLink(label) {
    const on = !!(mailConfig && mailConfig.configured);
    return '<button type="button" class="pf-mail-link' + (on ? '' : ' warn') + '" data-mail-config="1">' +
      Z.icon('sliders') + '<span>' + esc(label || (on ? 'Настройки почты' : 'Настроить почту')) + '</span></button>';
  }

  function authHtml(tab) {
    const reg = tab === 'register';
    let h = brandHead('ZanCode ID', reg ? 'Создайте профиль' : 'Вход в профиль',
      reg ? 'Введите имя, email и пароль — код из письма подтвердит регистрацию.'
          : 'Введите email и пароль — мы отправим код для входа на вашу почту.');
    h += '<div class="pf-tabs" role="tablist" aria-label="Вход или регистрация">' +
      '<button type="button" role="tab" aria-selected="' + (!reg) + '" data-pf-tab="login" class="' + (!reg ? 'active' : '') + '">Вход</button>' +
      '<button type="button" role="tab" aria-selected="' + reg + '" data-pf-tab="register" class="' + (reg ? 'active' : '') + '">Регистрация</button></div>';
    h += mailStatusHtml();
    h += '<form class="pf-form" id="pfForm" novalidate>';
    h += errorHtml();
    if (reg) h += textField('name', 'Имя', 'text', last.name, 'Как к вам обращаться', 'name', 'user');
    h += textField('email', 'Email', 'email', last.email, 'you@example.com', 'email', 'mail');
    if (reg) {
      h += passwordField('password', 'Пароль', 'Не короче 6 символов', 'new-password');
      h += passwordField('password2', 'Повтор пароля', '', 'new-password');
    } else {
      h += passwordField('password', 'Пароль', '', 'current-password');
    }
    h += '<button type="submit" class="btn primary pf-submit" id="pfSubmit">' + Z.icon(reg ? 'userPlus' : 'logIn') +
      '<span>' + (reg ? 'Получить код на email' : 'Получить код для входа') + '</span></button>';
    h += '</form>';
    h += '<div class="pf-mail-row"><span>' + Z.icon('shield') + ' Код из письма действует 10 минут.</span>' + mailSettingsLink() + '</div>';
    h += '<div class="pf-divider"><span>или войти через OAuth</span></div>';
    h += '<div class="pf-social pf-social-4">';
    PROVIDER_ORDER.forEach((p) => {
      h += '<button type="button" class="pf-social-btn pv-' + p + '" data-pf-provider="' + p + '" title="Войти через ' + pvTitle(p) + '">' +
        '<span class="pf-pv-ico">' + BRAND_SVG[p] + '</span><span>' + pvTitle(p) + '</span></button>';
    });
    h += '</div>';
    h += '<div class="pf-switch">' + (reg ? 'Уже есть аккаунт?' : 'Впервые в ZanCode?') +
      '<button type="button" data-pf-tab="' + (reg ? 'login' : 'register') + '">' + (reg ? 'Войти' : 'Создать аккаунт') + '</button></div>';
    h += privacyNote();
    return h;
  }

  function codeHtml() {
    const f = authFlow;
    const reg = f.purpose === 'register';
    let h = brandHead('ZanCode ID · Подтверждение', reg ? 'Подтвердите регистрацию' : 'Подтвердите вход',
      'Одноразовый код защищает аккаунт: вход завершится только после ввода кода из письма.');
    if (f.sending) {
      h += '<div class="pf-oauth-state" id="pfOAuthState">' +
        '<span class="pf-spinner" aria-hidden="true"></span>' +
        '<b>Отправляем код на ' + esc(f.email) + '…</b>' +
        '<span>Письмо отправляется через SMTP. Обычно это занимает несколько секунд. Не закрывайте окно.</span></div>';
      h += '<div class="pf-btn-row"><button type="button" class="btn ghost" data-code-back="1">' +
        Z.icon('arrowLeft') + '<span>Изменить данные</span></button></div>';
    } else {
      h += errorHtml();
      h += '<div class="pf-note ok"><span class="ico">' + Z.icon('mail') + '</span><div><b>Код отправлен на ' + esc(f.email) + '.</b> ' +
        'Проверьте «Входящие» и папку «Спам». Введите 6 цифр из письма.</div></div>';
      h += '<form class="pf-form" id="pfCodeForm" novalidate>' +
        '<label class="pf-field"><span class="pf-label">Код из письма<em>6 цифр</em></span>' +
        '<span class="pf-code-input-wrap"><input id="pf_code" name="code" class="pf-code-input" type="text" inputmode="numeric" ' +
        'autocomplete="one-time-code" maxlength="6" placeholder="000000" spellcheck="false" aria-label="Код из письма" autofocus></span></label>' +
        '<div class="pf-code-meta"><span id="pfCodeExpires"></span></div>' +
        '<button type="submit" class="btn primary pf-submit" id="pfSubmit">' + Z.icon('shield') +
        '<span>' + (reg ? 'Подтвердить и создать аккаунт' : 'Подтвердить и войти') + '</span></button>' +
        '</form>';
      h += '<div class="pf-btn-row pf-code-actions">' +
        '<button type="button" class="btn ghost" id="pfResend">' + Z.icon('refresh') +
        '<span>Отправить код ещё раз</span><em id="pfResendTimer"></em></button>' +
        '<button type="button" class="btn ghost" data-code-back="1">' + Z.icon('arrowLeft') +
        '<span>Изменить данные</span></button></div>';
    }
    h += '<div class="pf-mail-row"><span>' + Z.icon('mail') + ' Письмо не пришло? Проверьте настройки почты.</span>' + mailSettingsLink('Настроить почту') + '</div>';
    h += privacyNote('Пароль проверяется до отправки кода. Настройки почты и отправленные коды не покидают этот компьютер; письмо отправляется только на ваш email.');
    return h;
  }

  function mailFieldHtml(key, label, type, value, placeholder, hint, extra) {
    const ico = key === 'password' ? 'lock' : (key === 'host' || key === 'port' ? 'sliders' : (key === 'fromEmail' || key === 'username' ? 'mail' : 'user'));
    let input = '<span class="pf-input-wrap"><span class="pf-input-ico">' + Z.icon(ico) + '</span>' +
      '<input id="pf_mail_' + key + '" data-mail-field="' + key + '" type="' + (type === 'password' ? (showPw ? 'text' : 'password') : type) + '" value="' + esc(value) + '" placeholder="' + esc(placeholder) + '" autocomplete="off" spellcheck="false" autocapitalize="off"' + (extra || '') + '>';
    if (type === 'password') {
      input += '<button type="button" class="pf-eye" data-pf-eye="1" title="' + (showPw ? 'Скрыть пароль' : 'Показать пароль') + '" aria-label="' + (showPw ? 'Скрыть пароль' : 'Показать пароль') + '">' + Z.icon(showPw ? 'eyeOff' : 'eye') + '</button>';
    }
    input += '</span>';
    return '<label class="pf-field"><span class="pf-label">' + esc(label) + (hint ? '<em>' + esc(hint) + '</em>' : '') + '</span>' + input + '</label>';
  }

  function mailHtml() {
    let h = '<button type="button" class="pf-back" data-mail-back="1">' + Z.icon('arrowLeft') + ' Назад</button>';
    h += brandHead('ZanCode ID · Почта', 'Отправка кодов', 'Укажите SMTP-ящик, с которого ZanCode будет отправлять коды входа и регистрации.');
    if (!mailConfig && !mailDraft) {
      h += '<div class="pf-oauth-state"><span class="pf-spinner" aria-hidden="true"></span><b>Загружаем настройки почты…</b></div>';
      return h;
    }
    const conf = mailConfig || {};
    const d = mailDraft || {};
    const val = (k, def) => (d[k] !== undefined ? d[k] : (conf[k] !== undefined && conf[k] !== null ? conf[k] : def));
    h += '<div class="pf-note"><span class="ico">' + Z.icon('info') + '</span><div><b>Как это работает.</b> ZanCode отправляет письмо через ваш SMTP-сервер. ' +
      'Для Gmail, Yandex и Mail.ru нужен <b>пароль приложения</b> (не обычный пароль от почты). Пароль SMTP хранится в зашифрованном виде (Windows DPAPI).</div></div>';
    h += '<div class="pf-presets" aria-label="Быстрые настройки"><span>Быстро:</span>' +
      '<button type="button" data-mail-preset="gmail">Gmail</button>' +
      '<button type="button" data-mail-preset="yandex">Yandex</button>' +
      '<button type="button" data-mail-preset="mailru">Mail.ru</button>' +
      '<button type="button" data-mail-preset="outlook">Outlook</button></div>';
    h += '<form class="pf-form" id="pfMailForm" novalidate>';
    h += errorHtml();
    h += mailFieldHtml('host', 'SMTP-сервер', 'text', val('host', ''), 'smtp.gmail.com');
    h += '<div class="pf-field-row">' +
      mailFieldHtml('port', 'Порт', 'number', val('port', 587), '587', '', ' min="1" max="65535"') +
      '<label class="pf-field"><span class="pf-label">Шифрование</span><span class="pf-input-wrap"><span class="pf-input-ico">' + Z.icon('shield') + '</span>' +
      '<select id="pf_mail_security" data-mail-field="security" class="pf-select">' +
      '<option value="starttls"' + (val('security', 'starttls') === 'starttls' ? ' selected' : '') + '>STARTTLS (587)</option>' +
      '<option value="ssl"' + (val('security', 'starttls') === 'ssl' ? ' selected' : '') + '>SSL/TLS (465)</option>' +
      '</select></span></label></div>';
    h += mailFieldHtml('username', 'Логин SMTP', 'text', val('username', ''), 'you@gmail.com', 'обычно совпадает с email');
    const pwPlaceholder = conf.hasPassword ? 'Сохранено — оставьте пустым, чтобы не менять' : 'Пароль приложения';
    h += mailFieldHtml('password', 'Пароль SMTP', 'password', val('password', ''), pwPlaceholder, conf.hasPassword ? 'пароль сохранён' : 'не обычный пароль от почты');
    h += mailFieldHtml('fromEmail', 'Email отправителя', 'email', val('fromEmail', ''), 'you@gmail.com', 'From в письме');
    h += mailFieldHtml('fromName', 'Имя отправителя', 'text', val('fromName', 'ZanCode'), 'ZanCode', '');
    h += '<button type="submit" class="btn primary pf-submit" id="pfMailSave">' + Z.icon('check') + '<span>Сохранить настройки почты</span></button>';
    h += '</form>';
    h += privacyNote('Пароль SMTP и настройки почты хранятся только на этом компьютере в файле mail.json, зашифрованном Windows DPAPI, и никогда не возвращаются в интерфейс.');
    return h;
  }

  function callbackRowHtml(callback) {
    if (!callback) return '';
    return '<div class="pf-field"><span class="pf-label">Callback URL для регистрации в сервисе</span>' +
      '<div class="pf-code-row"><code class="pf-code" id="pfCallbackValue">' + esc(callback) + '</code>' +
      '<button type="button" class="pf-copy-btn" data-oauth-copy-text="' + esc(callback) + '" title="Скопировать">' + Z.icon('copy') + '</button></div></div>';
  }

  function setupHtml(p, conf) {
    const callback = (conf && conf.localCallback) || '';
    let steps = '';
    if (p === 'google') {
      steps = 'Создайте OAuth-клиент типа <b>«Приложение для компьютера»</b> в Google Cloud Console → Google Auth Platform → Clients. ' +
        'Redirect URI для desktop-клиента указывать не нужно. Вставьте Client ID и Client Secret.';
    } else if (p === 'github') {
      steps = 'Создайте <b>OAuth App</b>: GitHub → Settings → Developer settings → OAuth Apps → New OAuth App. ' +
        'Включите <b>Enable Device Flow</b> и скопируйте Client ID. Client Secret не используется.';
    } else if (p === 'telegram') {
      steps = 'Создайте бота и откройте <b>@BotFather → Login Widget → Allowed URLs</b>. Добавьте точный адрес ниже, ' +
        'затем скопируйте Client ID и Client Secret из BotFather. В @BotFather также можно включить нужные scope.';
    } else if (p === 'icloud') {
      steps = 'В Apple Developer создайте <b>Service ID</b> и включите Sign in with Apple, привяжите ключ <b>.p8</b>. ' +
        'Apple принимает только HTTPS Return URL: укажите HTTPS-relay, который перенаправляет GET/POST на локальный callback ниже ' +
        '(параметры <code>state</code>, <code>code</code> и <code>user</code> должны дойти до ZanCode без изменений).';
    }
    let h = '<div class="pf-note"><span class="ico">' + Z.icon('info') + '</span><div><b>Как подключить ' + esc(pvTitle(p)) + '.</b> ' + steps + '</div></div>';
    if (p !== 'icloud') {
      h += '<div class="pf-setup-row">' + callbackRowHtml(callback) + '</div>';
    } else {
      h += '<div class="pf-setup-row">' + callbackRowHtml(callback) + '</div>';
    }
    return h;
  }

  function oauthFieldHtml(p, f, conf) {
    const draft = configDraft || {};
    let val = draft[f.key];
    if (val === undefined || val === null) val = conf[f.key] || '';
    const hasSaved = !!(f.secret && conf[f.has]);
    const placeholder = hasSaved ? 'Сохранено — оставьте пустым, чтобы не менять' : f.placeholder;
    const label = '<span class="pf-label">' + esc(f.label) +
      (f.required ? '<em>обязательно</em>' : '') + '</span>';
    if (f.multiline) {
      return '<label class="pf-field">' + label +
        '<span class="pf-input-wrap pf-textarea-wrap"><textarea class="pf-textarea" data-oauth-field="' + esc(f.key) + '" rows="5" placeholder="' + esc(placeholder) + '" spellcheck="false" autocomplete="off">' + esc(val) + '</textarea></span></label>';
    }
    return '<label class="pf-field">' + label +
      '<span class="pf-input-wrap"><span class="pf-input-ico">' + Z.icon(f.secret ? 'lock' : 'key') + '</span>' +
      '<input type="' + (f.secret ? 'password' : 'text') + '" data-oauth-field="' + esc(f.key) + '" value="' + esc(val) + '" placeholder="' + esc(placeholder) + '" spellcheck="false" autocomplete="off" autocapitalize="off">' +
      '</span></label>';
  }

  function configFormHtml(p, conf) {
    const fields = OAUTH_FIELDS[p] || [];
    let h = '<form class="pf-form" id="pfOAuthConfigForm" novalidate>';
    fields.forEach((f) => { h += oauthFieldHtml(p, f, conf); });
    h += '<div class="pf-btn-row">' +
      '<button type="submit" class="btn primary pf-submit" id="pfOAuthSave">' + Z.icon('logIn') + '<span>Сохранить и войти</span></button>';
    if (conf.configured) {
      h += '<button type="button" class="btn ghost" id="pfOAuthCancelConfig">' + Z.icon('x') + '<span>Отмена</span></button>';
    }
    h += '</div></form>';
    return h;
  }

  function flowHtml(p, conf) {
    const f = oauthFlow;
    if (!f || f.provider !== p) return '';
    const meta = PROVIDERS[p];
    let h = '';
    if (f.status === 'starting' || f.status === 'waiting') {
      const waiting = f.status === 'waiting';
      h += '<div class="pf-oauth-state" id="pfOAuthState">' +
        '<span class="pf-spinner" aria-hidden="true"></span>' +
        '<b>' + (waiting ? 'Ожидаем завершения входа…' : 'Подключаем ' + esc(meta.title) + '…') + '</b>' +
        '<span>' + (waiting
          ? 'Открыли системный браузер. Завершите вход на сайте ' + esc(meta.title) + ' — окно обновится автоматически. Эту вкладку можно не закрывать.'
          : 'Готовим защищённый запрос OAuth…') + '</span></div>';
      h += '<div class="pf-btn-row"><button type="button" class="btn ghost" id="pfOAuthCancel">' + Z.icon('x') + '<span>Отменить вход</span></button></div>';
      return h;
    }
    if (f.status === 'device') {
      const dev = f.device || {};
      h += '<div class="pf-oauth-state pf-device" id="pfOAuthState">' +
        '<b>Подтвердите вход в GitHub</b>' +
        '<span>Скопируйте код и введите его на странице GitHub. Если браузер не открылся, нажмите кнопку ниже.</span>' +
        '<div class="pf-device-row"><code class="pf-device-code" id="pfDeviceCode">' + esc(dev.userCode || '') + '</code>' +
        '<button type="button" class="pf-copy-btn" data-oauth-copy-code="1" title="Скопировать код">' + Z.icon('copy') + '</button></div>' +
        '<span class="pf-device-hint">Код действует ограниченное время. ZanCode сам проверит подтверждение.</span></div>';
      h += '<div class="pf-btn-row">' +
        '<button type="button" class="btn primary pf-submit" id="pfOAuthOpen">' + Z.icon('external') + '<span>Открыть GitHub</span></button>' +
        '<button type="button" class="btn ghost" id="pfOAuthCancel">' + Z.icon('x') + '<span>Отменить</span></button></div>';
      return h;
    }
    if (f.status === 'error') {
      h += '<div class="pf-error" id="pfOAuthError"><span class="ico">' + Z.icon('alert') + '</span><span>' +
        esc(f.message || 'Не удалось выполнить вход через ' + meta.title) + '</span></div>';
      h += '<div class="pf-btn-row">';
      if (conf && conf.configured) {
        h += '<button type="button" class="btn primary pf-submit" data-oauth-start="1">' + Z.icon('refresh') + '<span>Повторить</span></button>';
      }
      h += '<button type="button" class="btn ghost" data-oauth-config="1">' + Z.icon('sliders') + '<span>Настройки OAuth</span></button></div>';
      return h;
    }
    return '';
  }

  function providerHtml(p) {
    const meta = PROVIDERS[p];
    if (!meta) return authHtml('login');
    let h = '<button type="button" class="pf-back" data-pf-back="1">' + Z.icon('arrowLeft') + ' Назад</button>';
    h += '<div class="pf-pbanner">' +
      '<div class="pf-brand pv-' + p + '">' + BRAND_SVG[p] + '</div>' +
      '<div class="pf-head-text"><span class="kicker">ZanCode ID · OAuth</span><h2>Вход через ' + esc(meta.title) + '</h2>' +
      '<p>' + esc(OAUTH_DESC[p] || '') + '</p></div></div>';
    h += errorHtml();

    if (!oauthConfigs) {
      h += '<div class="pf-oauth-state"><span class="pf-spinner" aria-hidden="true"></span><b>Загружаем настройки OAuth…</b></div>';
      return h;
    }
    const conf = oauthConfigs[p] || { provider: p, configured: false, localCallback: '' };

    if (oauthFlow && oauthFlow.provider === p) {
      h += flowHtml(p, conf);
      h += privacyNote('OAuth-токены хранятся только на этом компьютере в зашифрованном файле (Windows DPAPI). Пароль от ' + meta.title + ' в ZanCode не попадает.');
      return h;
    }

    if (showConfig || !conf.configured) {
      if (!showConfig && !conf.configured) {
        h += '<div class="pf-note"><span class="ico">' + Z.icon('info') + '</span><div><b>OAuth для ' + esc(meta.title) +
          ' ещё не настроен.</b> Это разовая настройка приложения: укажите данные OAuth-клиента, созданного в ' + esc(meta.title) + '.</div></div>';
      }
      h += setupHtml(p, conf);
      h += configFormHtml(p, conf);
    } else {
      h += '<div class="pf-note ok"><span class="ico">' + Z.icon('check') + '</span><div><b>OAuth настроен.</b> ' +
        'Вход откроется в системном браузере, после подтверждения ZanCode автоматически создаст или откроет ваш профиль.</div></div>';
      h += '<div class="pf-btn-row">' +
        '<button type="button" class="btn primary pf-submit" id="pfOAuthStart" data-oauth-start="1">' + Z.icon('logIn') +
        '<span>Войти через ' + esc(meta.title) + '</span></button>' +
        '<button type="button" class="btn ghost" id="pfOAuthShowConfig" data-oauth-config="1">' + Z.icon('sliders') +
        '<span>Настроить</span></button></div>';
    }
    h += privacyNote('Настройки OAuth и токены шифруются Windows DPAPI. Секреты OAuth-клиента не показываются после сохранения и не попадают в state.json.');
    return h;
  }

  function accountHtml(u) {
    const prov = normProvider(u.provider);
    const ini = initials(u.name, u.email);
    const s = Z.state || {};
    const enabledPlugins = (Z.plugins || []).filter((p) => p && p.enabled && p.valid !== false).length;
    const stats = [
      ['message', (s.sessions || []).length, 'Чаты'],
      ['sparkles', (s.providers || []).length, 'Провайдеры'],
      ['plug', (s.mcpServers || []).length, 'MCP'],
      ['puzzle', enabledPlugins, 'Плагины']
    ];
    const chipIco = BRAND_SVG[prov] ? '<span class="pf-chip-ico">' + BRAND_SVG[prov] + '</span>' : Z.icon('lock');
    const pTitle = u.providerTitle || (prov === 'local' ? 'локальный аккаунт' : pvTitle(prov));

    let h = '<div class="pf-acc-top">' +
      '<div class="pf-acc-avatar pv-' + prov + '"><span>' + esc(ini) + '</span></div>' +
      '<div class="pf-acc-id"><span class="kicker">ZanCode ID</span>' +
      '<h2 title="' + esc(u.name || '') + '">' + esc(u.name || 'Профиль') + '</h2>' +
      '<div class="pf-acc-mail">' + Z.icon('mail') + '<span title="' + esc(u.email || '') + '">' + esc(u.email || '') + '</span></div>' +
      '<div class="pf-badges"><span class="chip ' + pvChipClass(prov) + '">' + chipIco + ' ' + esc(pTitle) + '</span>' +
      '<span class="chip ok"><i></i>вы вошли</span></div></div></div>';

    h += '<div class="pf-stats">' + stats.map((x) =>
      '<div class="pf-stat"><span class="ico">' + Z.icon(x[0]) + '</span><b>' + esc(String(x[1])) + '</b><span>' + esc(x[2]) + '</span></div>').join('') + '</div>';

    h += '<div class="pf-kv">' +
      '<div><span>Способ входа</span><b>' + esc(pTitle) + '</b></div>' +
      '<div><span>ID профиля</span><b class="mono">' + esc(u.id || '—') + '</b></div>' +
      '<div><span>Дата регистрации</span><b>' + esc(fmtDate(u.createdAt)) + '</b></div>' +
      '</div>';

    h += '<div class="pf-actions">' +
      '<button type="button" class="btn ghost" id="pfLogout">' + Z.icon('logOut') + ' Выйти из профиля</button>' +
      '<button type="button" class="btn danger" id="pfDelete">' + Z.icon('trash') + ' Удалить аккаунт</button></div>';

    h += privacyNote(prov === 'local'
      ? 'Аккаунт сохранён в accounts.json и зашифрован Windows DPAPI. Выход не удаляет чаты, провайдеры и настройки.'
      : 'Аккаунт и OAuth-токены сохранены локально и зашифрованы Windows DPAPI. Выход не удаляет чаты, провайдеры и настройки.');
    return h;
  }

  // ============================================================
  //  Отрисовка и привязка
  // ============================================================

  function renderProfile() {
    const body = $('profileBody');
    if (!body) return;
    const u = Z.profile;
    if (u) view = 'account';
    else if (view === 'account') view = 'login';
    let html;
    if (u) html = accountHtml(u);
    else if (showMail) html = mailHtml();
    else if (view === 'code' && authFlow) html = codeHtml();
    else if (view === 'provider' && PROVIDERS[provider]) html = providerHtml(provider);
    else if (view === 'register') html = authHtml('register');
    else { view = 'login'; html = authHtml('login'); }
    body.innerHTML = html;
    bindBody();
    if (!u && !showMail && view !== 'code') {
      setTimeout(() => {
        const modal = $('profileModal');
        if (!modal || modal.hidden || busy) return;
        if (view !== 'login' && view !== 'register') return;
        const nm = $('pf_name'), em = $('pf_email');
        const target = (nm && !nm.value) ? nm : (em && !em.value ? em : (nm || em));
        if (target) target.focus();
      }, 40);
    }
    if (!u && view === 'code' && authFlow && authFlow.sent) {
      setTimeout(() => { const c = $('pf_code'); if (c && !busy) c.focus(); }, 30);
    }
    updateCodeTimers();
  }

  function bindBody() {
    const body = $('profileBody');
    if (!body) return;
    body.querySelectorAll('[data-pf-tab]').forEach((b) => {
      b.onclick = () => switchTab(b.dataset.pfTab);
    });
    body.querySelectorAll('[data-pf-provider]').forEach((b) => {
      b.onclick = () => { if (!busy) openProvider(b.dataset.pfProvider); };
    });
    body.querySelectorAll('[data-pf-back]').forEach((b) => {
      b.onclick = () => { if (!busy) backFromProvider(); };
    });
    const form = $('pfForm');
    if (form) {
      form.onsubmit = (e) => { e.preventDefault(); submitAuth(view === 'register' ? 'register' : 'login'); };
      form.addEventListener('input', hideError);
    }
    const codeForm = $('pfCodeForm');
    if (codeForm) {
      codeForm.onsubmit = (e) => { e.preventDefault(); verifyCode(); };
      codeForm.addEventListener('input', hideError);
    }
    const codeInput = $('pf_code');
    if (codeInput) {
      codeInput.addEventListener('input', () => {
        const clean = codeInput.value.replace(/\D+/g, '').slice(0, 6);
        if (clean !== codeInput.value) codeInput.value = clean;
      });
    }
    const mailForm = $('pfMailForm');
    if (mailForm) {
      mailForm.onsubmit = (e) => { e.preventDefault(); saveMailConfig(); };
      mailForm.addEventListener('input', () => { captureMailDraft(); hideError(); });
      mailForm.addEventListener('change', () => { captureMailDraft(); hideError(); });
    }
    body.querySelectorAll('[data-mail-preset]').forEach((b) => {
      b.onclick = () => applyMailPreset(b.dataset.mailPreset);
    });
    body.querySelectorAll('[data-mail-back]').forEach((b) => { b.onclick = backFromMail; });
    body.querySelectorAll('[data-mail-config]').forEach((b) => { b.onclick = openMailSettings; });
    body.querySelectorAll('[data-code-back]').forEach((b) => { b.onclick = backFromCode; });
    const resend = $('pfResend'); if (resend) resend.onclick = resendCode;
    body.querySelectorAll('[data-pf-eye]').forEach((b) => { b.onclick = togglePw; });
    const lo = $('pfLogout'); if (lo) lo.onclick = logout;
    const del = $('pfDelete'); if (del) del.onclick = removeAccount;

    // OAuth controls
    body.querySelectorAll('[data-oauth-start]').forEach((b) => {
      b.onclick = () => startOAuth(provider);
    });
    body.querySelectorAll('[data-oauth-config]').forEach((b) => {
      b.onclick = () => {
        oauthFlow = null;
        showConfig = true;
        configDraft = null;
        err = '';
        renderProfile();
      };
    });
    const cancelCfg = $('pfOAuthCancelConfig');
    if (cancelCfg) cancelCfg.onclick = () => {
      showConfig = false; configDraft = null; err = '';
      renderProfile();
    };
    const cfgForm = $('pfOAuthConfigForm');
    if (cfgForm) cfgForm.onsubmit = (e) => { e.preventDefault(); saveOAuthConfig(provider); };
    const cancelFlow = $('pfOAuthCancel');
    if (cancelFlow) cancelFlow.onclick = () => cancelOAuth(false);
    const openDevice = $('pfOAuthOpen');
    if (openDevice) openDevice.onclick = openDevicePage;
    body.querySelectorAll('[data-oauth-copy-code]').forEach((b) => {
      b.onclick = () => {
        const el = $('pfDeviceCode');
        if (el) Z.copyText(el.textContent || '', b);
      };
    });
    body.querySelectorAll('[data-oauth-copy-text]').forEach((b) => {
      b.onclick = () => Z.copyText(b.dataset.oauthCopyText || '', b);
    });
  }

  function captureDraft() {
    const n = $('pf_name'), e = $('pf_email');
    if (n) last.name = n.value;
    if (e) last.email = e.value;
  }

  function switchTab(tab) {
    if (busy) return;
    captureDraft();
    resetAuthFlow(true);
    showMail = false; mailDraft = null;
    returnTab = tab === 'register' ? 'register' : 'login';
    view = returnTab;
    err = ''; showPw = false;
    renderProfile();
  }

  function togglePw() {
    showPw = !showPw;
    ['pf_password', 'pf_password2', 'pf_mail_password'].forEach((id) => {
      const el = $(id);
      if (el) el.type = showPw ? 'text' : 'password';
    });
    document.querySelectorAll('#profileBody [data-pf-eye]').forEach((b) => {
      b.innerHTML = Z.icon(showPw ? 'eyeOff' : 'eye');
      b.title = showPw ? 'Скрыть пароль' : 'Показать пароль';
      b.setAttribute('aria-label', showPw ? 'Скрыть пароль' : 'Показать пароль');
    });
  }

  function showError(msg) {
    err = String(msg || 'Что-то пошло не так');
    const el = $('pfError');
    if (el) {
      el.hidden = false;
      el.innerHTML = '<span class="ico">' + Z.icon('alert') + '</span><span>' + esc(err) + '</span>';
    }
  }
  function hideError() {
    if (!err) return;
    err = '';
    const el = $('pfError');
    if (el) { el.hidden = true; el.innerHTML = ''; }
  }

  function setBusy(on, label) {
    busy = !!on;
    const body = $('profileBody');
    if (!body) return;
    const submit = body.querySelector('#pfSubmit');
    body.querySelectorAll('button').forEach((b) => {
      if (b === submit || b.hasAttribute('data-pf-eye')) return;
      b.disabled = !!on;
    });
    if (!submit) return;
    if (on) {
      if (!submit.dataset.idleHtml) submit.dataset.idleHtml = submit.innerHTML;
      submit.disabled = true;
      submit.classList.add('busy');
      submit.innerHTML = '<span>' + esc(label || 'Подождите…') + '</span>';
    } else {
      submit.disabled = false;
      submit.classList.remove('busy');
      if (submit.dataset.idleHtml) submit.innerHTML = submit.dataset.idleHtml;
    }
  }

  function applyUser(user, toastText) {
    busy = false;
    err = ''; showPw = false;
    oauthFlow = null;
    showConfig = false;
    configDraft = null;
    resetAuthFlow(false);
    showMail = false;
    mailDraft = null;
    view = user ? 'account' : 'login';
    Z.setProfile(user || null);
    if (toastText) Z.toast(toastText, 'ok');
    if ($('profileModal') && !$('profileModal').hidden) renderProfile();
  }

  // ============================================================
  //  Действия: локальный вход
  // ============================================================

  async function submitAuth(tab) {
    if (busy) return;
    const reg = tab === 'register';
    const name = $('pf_name') ? $('pf_name').value : '';
    const email = $('pf_email') ? $('pf_email').value.trim() : '';
    const password = $('pf_password') ? $('pf_password').value : '';
    const password2 = $('pf_password2') ? $('pf_password2').value : '';
    last.name = name; last.email = email;
    hideError();
    if (reg) {
      if (!name.trim()) return showError('Укажите имя');
      if (!EMAIL_RE.test(email)) return showError('Введите корректный email, например you@example.com');
      if (password.length < 6) return showError('Пароль должен быть не короче 6 символов');
      if (password !== password2) return showError('Пароли не совпадают');
    } else {
      if (!email) return showError('Введите email');
      if (!EMAIL_RE.test(email)) return showError('Введите корректный email, например you@example.com');
      if (!password) return showError('Введите пароль');
    }
    setBusy(true, 'Проверяем данные…');
    try {
      const res = await Z.api('profile.auth.start', {
        purpose: reg ? 'register' : 'login',
        name: name.trim(), email, password
      });
      busy = false;
      err = '';
      view = 'code';
      authFlow = {
        flowId: res.flowId,
        email: res.email,
        purpose: res.purpose,
        sending: true,
        sent: false,
        cooldownUntil: 0,
        expiresAt: 0
      };
      const early = authEvents[res.flowId];
      if (early) {
        delete authEvents[res.flowId];
        handleAuthEvent(early);
      } else {
        renderProfile();
      }
    } catch (e) {
      setBusy(false);
      showError(e && e.message ? e.message : 'Не удалось отправить код');
    }
  }

  function resetAuthFlow(cancel) {
    const f = authFlow;
    authFlow = null;
    if (f && f.flowId) {
      delete authEvents[f.flowId];
      if (cancel) Z.api('profile.auth.cancel', { flowId: f.flowId }).catch(() => {});
    }
  }

  function backFromCode() {
    if (busy) return;
    const f = authFlow;
    const wasSending = !!(f && f.sending);
    const tab = f && f.purpose === 'register' ? 'register' : 'login';
    resetAuthFlow(true);
    err = ''; showPw = false;
    view = tab;
    returnTab = tab;
    void wasSending;
    renderProfile();
  }

  function handleAuthEvent(ev) {
    if (!ev || !ev.type) return;
    if (!authFlow || authFlow.flowId !== ev.flowId) {
      authEvents[ev.flowId] = ev;
      return;
    }
    const modal = $('profileModal');
    if (ev.type === 'profile.auth.sent') {
      authFlow.sending = false;
      authFlow.sent = true;
      authFlow.cooldownUntil = Date.now() + (Number(ev.cooldownMs) || 60000);
      authFlow.expiresAt = Date.now() + (Number(ev.expiresInMs) || 600000);
      if (modal && !modal.hidden && view === 'code') renderProfile();
      return;
    }
    if (ev.type === 'profile.auth.error') {
      const tab = authFlow.purpose === 'register' ? 'register' : 'login';
      resetAuthFlow(false);
      err = ev.message || 'Не удалось отправить письмо с кодом';
      showPw = false;
      view = tab;
      returnTab = tab;
      if (modal && !modal.hidden) renderProfile();
    }
  }

  async function resendCode() {
    if (!authFlow || authFlow.sending || busy) return;
    hideError();
    authFlow.sending = true;
    authFlow.sent = false;
    authFlow.expiresAt = 0;
    renderProfile();
    try {
      await Z.api('profile.auth.resend', { flowId: authFlow.flowId });
    } catch (e) {
      if (authFlow) {
        authFlow.sending = false;
        authFlow.sent = true;
        err = (e && e.message) || 'Не удалось отправить код повторно';
        renderProfile();
      }
    }
  }

  async function verifyCode() {
    if (busy || !authFlow) return;
    const input = $('pf_code');
    const code = input ? input.value.replace(/\D+/g, '') : '';
    hideError();
    if (code.length !== 6) {
      showError('Введите 6-значный код из письма');
      if (input) input.focus();
      return;
    }
    setBusy(true, 'Проверяем код…');
    try {
      const res = await Z.api('profile.auth.verify', { flowId: authFlow.flowId, code });
      const created = !!(res && res.created);
      applyUser(res && res.user, created ? 'Email подтверждён — аккаунт создан!' : 'Код подтверждён — вы вошли в профиль');
    } catch (e) {
      setBusy(false);
      showError(e && e.message ? e.message : 'Не удалось подтвердить код');
      const el = $('pf_code');
      if (el) { el.focus(); if (el.select) el.select(); }
    }
  }

  function updateCodeTimers() {
    if (!authFlow || view !== 'code') return;
    const now = Date.now();
    const resend = $('pfResend');
    const timer = $('pfResendTimer');
    if (resend) {
      if (authFlow.sending || !authFlow.sent) {
        resend.disabled = true;
        if (timer) timer.textContent = '';
      } else {
        const left = Math.max(0, Math.ceil((authFlow.cooldownUntil - now) / 1000));
        resend.disabled = left > 0;
        if (timer) timer.textContent = left > 0 ? 'через ' + left + ' с' : '';
      }
    }
    const exp = $('pfCodeExpires');
    if (exp) {
      if (!authFlow.sent || !authFlow.expiresAt) {
        exp.textContent = '';
      } else {
        const left = Math.ceil((authFlow.expiresAt - now) / 1000);
        if (left <= 0) exp.textContent = 'Срок действия кода истёк — запросите новый код';
        else exp.textContent = 'Код действует ещё ' + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
      }
    }
  }

  // ============================================================
  //  Настройки SMTP для писем с кодами
  // ============================================================

  const MAIL_PRESETS = {
    gmail: { host: 'smtp.gmail.com', port: 587, security: 'starttls' },
    yandex: { host: 'smtp.yandex.ru', port: 587, security: 'starttls' },
    mailru: { host: 'smtp.mail.ru', port: 587, security: 'starttls' },
    outlook: { host: 'smtp.office365.com', port: 587, security: 'starttls' }
  };

  async function ensureMailConfig(force) {
    if (!force && mailConfig) return mailConfig;
    try {
      mailConfig = await Z.api('mail.config.get', {});
    } catch (e) {
      if (force) throw e;
    }
    return mailConfig;
  }

  async function openMailSettings() {
    if (busy) return;
    captureDraft();
    if (view !== 'mail') mailReturn = view;
    showMail = true;
    mailDraft = null;
    err = ''; showPw = false;
    view = 'mail';
    renderProfile();
    try {
      await ensureMailConfig(true);
    } catch (e) {
      err = (e && e.message) || 'Не удалось загрузить настройки почты';
    }
    if (showMail && $('profileModal') && !$('profileModal').hidden) renderProfile();
  }

  function backFromMail() {
    if (busy) return;
    showMail = false;
    mailDraft = null;
    err = ''; showPw = false;
    view = mailReturn || 'login';
    renderProfile();
  }

  function captureMailDraft() {
    const d = {};
    document.querySelectorAll('#profileBody [data-mail-field]').forEach((el) => {
      const k = el.dataset.mailField;
      d[k] = k === 'port' ? el.value : el.value;
    });
    mailDraft = d;
  }

  function applyMailPreset(name) {
    const p = MAIL_PRESETS[name];
    if (!p) return;
    captureMailDraft();
    mailDraft = Object.assign({}, mailDraft || {}, { host: p.host, port: String(p.port), security: p.security });
    err = '';
    renderProfile();
  }

  async function saveMailConfig() {
    if (busy) return;
    captureMailDraft();
    const d = mailDraft || {};
    const host = String(d.host || '').trim();
    const port = Number(String(d.port || '').trim());
    const security = d.security || 'starttls';
    const username = String(d.username || '').trim();
    const password = String(d.password || '');
    const fromEmail = String(d.fromEmail || '').trim();
    const fromName = String(d.fromName || 'ZanCode').trim();
    hideError();
    if (!host) return showError('Укажите SMTP-сервер, например smtp.gmail.com');
    if (!Number.isFinite(port) || port < 1 || port > 65535) return showError('Порт SMTP должен быть от 1 до 65535');
    if (!EMAIL_RE.test(fromEmail)) return showError('Укажите корректный email отправителя');
    if (username && !password && !(mailConfig && mailConfig.hasPassword)) return showError('Укажите пароль SMTP (пароль приложения)');
    const btn = $('pfMailSave');
    const oldHtml = btn ? btn.innerHTML : '';
    busy = true;
    if (btn) { btn.disabled = true; btn.classList.add('busy'); btn.innerHTML = '<span>Сохраняем…</span>'; }
    try {
      const res = await Z.api('mail.config.save', { host, port, security, username, password, fromEmail, fromName });
      mailConfig = res;
      mailDraft = null;
      showMail = false;
      err = ''; showPw = false;
      busy = false;
      Z.toast('Настройки почты сохранены', 'ok');
      view = mailReturn || 'login';
      if ($('profileModal') && !$('profileModal').hidden) renderProfile();
    } catch (e) {
      busy = false;
      if (btn) { btn.disabled = false; btn.classList.remove('busy'); btn.innerHTML = oldHtml; }
      showError((e && e.message) || 'Не удалось сохранить настройки почты');
    }
  }

  async function logout() {
    const u = Z.profile;
    try {
      await Z.api('profile.logout', {});
      last.name = '';
      last.email = (u && u.email) || '';
      applyUser(null, 'Вы вышли из профиля');
    } catch (e) { Z.toast(e.message || 'Не удалось выйти', 'err'); }
  }

  async function removeAccount() {
    const u = Z.profile;
    if (!u) return;
    const ok = await Z.confirm('Удалить аккаунт?',
      'Профиль «' + (u.name || u.email) + '» будет удалён с этого компьютера. Чаты, провайдеры и настройки останутся, но войти в этот аккаунт будет нельзя.',
      'Удалить аккаунт', true);
    if (!ok) return;
    try {
      await Z.api('profile.delete', {});
      last.name = ''; last.email = '';
      applyUser(null, 'Аккаунт удалён');
    } catch (e) { Z.toast(e.message || 'Не удалось удалить аккаунт', 'err'); }
  }

  // ============================================================
  //  Действия: OAuth
  // ============================================================

  async function openProvider(p) {
    if (!PROVIDERS[p]) return;
    captureDraft();
    returnTab = view === 'register' ? 'register' : 'login';
    provider = p;
    view = 'provider';
    oauthFlow = null;
    showConfig = false;
    configDraft = null;
    err = ''; showPw = false;
    oauthConfigs = null;
    renderProfile();
    try {
      const res = await Z.api('profile.oauth.config', {});
      if (res && res.providers) oauthConfigs = res.providers;
    } catch (e) {
      if (view === 'provider' && provider === p) err = (e && e.message) || 'Не удалось загрузить настройки OAuth';
    }
    if (view === 'provider' && provider === p) renderProfile();
  }

  async function backFromProvider() {
    const active = oauthFlow && oauthFlow.provider === provider &&
      (oauthFlow.status === 'starting' || oauthFlow.status === 'waiting' || oauthFlow.status === 'device');
    if (active) {
      const p = oauthFlow.provider;
      oauthFlow = null;
      try { await Z.api('profile.oauth.cancel', { provider: p }); } catch (e) { /* ignore */ }
    }
    oauthFlow = null;
    showConfig = false;
    configDraft = null;
    err = ''; showPw = false;
    view = returnTab === 'register' ? 'register' : 'login';
    renderProfile();
  }

  async function startOAuth(p) {
    if (!isOAuthProvider(p)) return;
    const meta = PROVIDERS[p];
    err = '';
    showConfig = false;
    configDraft = null;
    oauthFlow = { provider: p, status: 'starting' };
    if (view === 'provider' && provider === p) renderProfile();
    try {
      await Z.api('profile.oauth.start', { provider: p });
      if (oauthFlow && oauthFlow.provider === p && oauthFlow.status === 'starting') {
        oauthFlow.status = 'waiting';
        if (view === 'provider' && provider === p) renderProfile();
      }
    } catch (e) {
      oauthFlow = { provider: p, status: 'error', message: (e && e.message) || ('Не удалось начать вход через ' + meta.title) };
      if (view === 'provider' && provider === p) renderProfile();
    }
  }

  async function cancelOAuth(goBack) {
    const p = (oauthFlow && oauthFlow.provider) || provider;
    oauthFlow = null;
    try { await Z.api('profile.oauth.cancel', { provider: p }); } catch (e) { /* ignore */ }
    if (goBack) {
      view = returnTab === 'register' ? 'register' : 'login';
    }
    if (view === 'provider' && provider === p) renderProfile();
  }

  async function openDevicePage() {
    try { await Z.api('profile.oauth.open', { provider: 'github' }); }
    catch (e) { Z.toast((e && e.message) || 'Не удалось открыть страницу GitHub', 'err'); }
  }

  async function saveOAuthConfig(p) {
    if (!isOAuthProvider(p)) return;
    const form = $('pfOAuthConfigForm');
    if (!form) return;
    const conf = (oauthConfigs && oauthConfigs[p]) || {};
    const fields = OAUTH_FIELDS[p] || [];
    const values = {};
    form.querySelectorAll('[data-oauth-field]').forEach((el) => {
      values[el.dataset.oauthField] = el.value;
    });
    configDraft = values;
    hideError();
    for (const f of fields) {
      if (!f.required) continue;
      const v = String(values[f.key] || '').trim();
      if (f.secret) {
        if (!v && !conf[f.has]) return showError('Заполните поле «' + f.label + '»');
      } else if (!v) {
        return showError('Заполните поле «' + f.label + '»');
      }
    }
    if (p === 'icloud' && !/^https:\/\//i.test(String(values.redirectUri || '').trim())) {
      return showError('Для iCloud нужен HTTPS Redirect URI: Apple не принимает http:// и localhost');
    }
    const submit = $('pfOAuthSave');
    if (submit) { submit.disabled = true; submit.classList.add('busy'); }
    try {
      const res = await Z.api('profile.oauth.save', { provider: p, values });
      if (res && res.providers) oauthConfigs = res.providers;
      showConfig = false;
      configDraft = null;
      err = '';
      await startOAuth(p);
    } catch (e) {
      if (submit) { submit.disabled = false; submit.classList.remove('busy'); }
      err = (e && e.message) || 'Не удалось сохранить настройки OAuth';
      showConfig = true;
      renderProfile();
    }
  }

  function onOAuthDevice(ev) {
    if (!ev || !PROVIDERS[ev.provider]) return;
    const p = ev.provider;
    if (view !== 'provider' || provider !== p) return;
    oauthFlow = {
      provider: p,
      status: 'device',
      device: {
        userCode: ev.userCode || '',
        verificationUri: ev.verificationUri || 'https://github.com/login/device'
      }
    };
    err = '';
    if ($('profileModal') && !$('profileModal').hidden) renderProfile();
  }

  function onOAuthDone(ev) {
    if (!ev || !PROVIDERS[ev.provider]) return;
    const meta = PROVIDERS[ev.provider];
    oauthFlow = null;
    showConfig = false;
    configDraft = null;
    const text = ev.created ? 'Профиль ' + meta.title + ' создан' : 'Вы вошли через ' + meta.title;
    applyUser(ev.user, text);
  }

  function onOAuthError(ev) {
    if (!ev || !PROVIDERS[ev.provider]) return;
    const p = ev.provider;
    const modal = $('profileModal');
    const active = view === 'provider' && provider === p && modal && !modal.hidden;
    const message = ev.message || ('Не удалось войти через ' + pvTitle(p));
    if (active) {
      err = '';
      oauthFlow = { provider: p, status: 'error', message };
      renderProfile();
    } else {
      oauthFlow = null;
      Z.toast(message, 'err');
    }
  }

  // ============================================================
  //  Публичный интерфейс и сайдбар
  // ============================================================

  function updateSidebar() {
    const u = Z.profile;
    const navSub = $('profileNavSub'), nameEl = $('sbUserName'), subEl = $('sbUserSub');
    const av = $('sbAvatar'), btn = $('sbUser'), nav = $('btnProfile');
    if (u) {
      const prov = normProvider(u.provider);
      const label = pvShort(prov);
      if (navSub) navSub.textContent = label;
      if (nameEl) nameEl.textContent = u.name || 'Профиль';
      if (subEl) subEl.textContent = (u.email || '') + (label ? ' · ' + label : '');
      if (av) {
        av.className = 'sb-avatar initials pv-' + prov;
        av.innerHTML = '<span>' + esc(initials(u.name, u.email)) + '</span>';
      }
      if (btn) btn.title = 'Профиль: ' + (u.name || u.email || '');
      if (nav) nav.title = 'Профиль — ' + (u.email || u.name || '') + ' (' + label + ')';
    } else {
      if (navSub) navSub.textContent = 'Войти';
      if (nameEl) nameEl.textContent = 'Локальный профиль';
      if (subEl) subEl.textContent = 'Войти или создать аккаунт';
      if (av) { av.className = 'sb-avatar'; av.innerHTML = '<img src="img/logo.svg" alt="">'; }
      if (btn) btn.title = 'Открыть профиль';
      if (nav) nav.title = 'Профиль: вход и регистрация';
    }
  }

  function renderWebProfile() {
    const body = $('profileBody');
    if (!body) return;
    const profile = Z.profile || {};
    const auth = (Z.auth && (Z.auth.loggedIn || (Z.auth.config && Z.auth.config.backend))) || false;
    const hasBackend = !!(Z.auth && Z.auth.config && Z.auth.config.backend);
    body.innerHTML =
      '<div class="profile-view">' +
      '<div class="pf-head"><div class="pf-brand">' + (profile.avatar ? '<img class="pf-avatar" src="' + esc(profile.avatar) + '" alt="">' : Z.icon('shield')) + '</div>' +
      '<div class="pf-head-text"><h2>' + esc(profile.name || 'ZanAi') + '</h2>' +
      '<p>' + esc(profile.email || 'Локальное хранилище · браузер') + '</p></div></div>' +

      // ---- Вход через Google / Telegram ----
      (hasBackend ? (
        '<h4 class="sec-sub">Вход и регистрация</h4>' +
        '<div class="card" style="padding:1rem">' +
        (Z.auth && Z.auth.loggedIn ? (
          '<div class="card-head"><div class="card-main"><div class="card-title">Вы вошли как ' + esc((Z.auth.session.user.name) || 'пользователь') + '</div>' +
          '<p class="card-desc">Аккаунт привязан к ' + esc((Z.auth.session.user.provider || 'сервис')) + '.</p>' +
          '</div><div class="card-actions"><button class="btn sm" id="authLogout">' + Z.icon('x') + ' Выйти</button></div></div>'
        ) : (
          '<p class="card-desc">Войдите через Google, чтобы привязать профиль к аккаунту.</p>' +
          '<div class="row-actions" style="flex-wrap:wrap">' +
          '<button class="btn" id="authGoogle">' + (BRAND_SVG.google || '') + ' <span>Войти через Google</span></button>' +
          '<button class="btn ghost" id="authTelegram" disabled style="opacity:.55">' + (BRAND_SVG.telegram || '') + ' <span>Telegram — скоро</span></button>' +
          '</div>'
        )) + '</div>'
      ) : (
        '<div class="card" style="padding:1rem"><div class="card-main">' +
        '<div class="card-title">Вход через Google / Telegram</div>' +
        '<p class="card-desc">Скоро: подключите адрес вашего backend в js/auth.js → CONFIG.backend, чтобы включить вход.</p>' +
        '</div></div>'
      )) +

      '<div class="card" style="padding:1rem"><div class="card-head"><div class="card-ico">' + Z.icon('shield') + '</div><div class="card-main">' +
      '<div class="card-title">Приватность ' + (Z.profile ? '<span class="chip ok"><i></i>локально</span>' : '') + '</div>' +
      '<p class="card-desc">ZanAi не создаёт аккаунты: чаты, настройки и провайдеры хранятся в localStorage браузера. ' +
      'API-ключи зашифрованы мастер-паролем (AES-GCM) и не покидают ваше устройство. На iPhone данные синхронизируются между устройствами через iCloud (Safari).</p>' +
      '</div></div></div>' +

      '<h4 class="sec-sub">Доступ к ключам</h4>' +
      '<div class="card" style="padding:1rem"><div class="card-head"><div class="card-ico">' + Z.icon('lock') + '</div><div class="card-main">' +
      '<div class="card-title">Заблокировать ключи</div>' +
      '<p class="card-desc">Очищает мастер-пароль из памяти. При следующем обращении к модели ZanAi попросит ввести пароль заново.</p>' +
      '</div><div class="card-actions"><button class="btn sm" id="pfLock">' + Z.icon('lock') + ' Заблокировать</button></div></div></div>' +

      '<h4 class="sec-sub">Данные</h4>' +
      '<div class="row-actions" style="flex-wrap:wrap">' +
      '<button class="btn" id="pfExport">' + Z.icon('download') + ' Экспорт</button>' +
      '<button class="btn ghost" id="pfDesktop">' + Z.icon('terminal') + ' Полный ZanCode</button></div>' +

      '<p class="sec-desc" style="margin-top:14px">Файловая система, агентские инструменты, MCP и плагины работают в настольном приложении <b>ZanCode</b> для Windows.</p>' +
      '</div>';

    const exportBtn = body.querySelector('#pfExport');
    if (exportBtn) exportBtn.onclick = () => {
      try {
        const blob = new Blob([JSON.stringify(Z.state, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'zanai-backup-' + new Date().toISOString().slice(0, 10) + '.json';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        Z.toast('Данные экспортированы', 'ok');
      } catch (e) { Z.toast('Ошибка экспорта: ' + e.message, 'err'); }
    };
    const lockBtn = body.querySelector('#pfLock');
    if (lockBtn) lockBtn.onclick = () => {
      Z.api('profile.logout', {}).then(() => Z.toast('Мастер-пароль очищен. Ключи недоступны до следующего ввода пароля', 'ok', 6000)).catch(() => {});
    };
    const desktopBtn = body.querySelector('#pfDesktop');
    if (desktopBtn) desktopBtn.onclick = () => Z.openSite(Z.SITE);
    const g = body.querySelector('#authGoogle');
    if (g && Z.auth && Z.auth.authorizeGoogle) g.onclick = () => Z.auth.authorizeGoogle();
    const tg = body.querySelector('#authTelegram');
    if (tg && Z.auth && Z.auth.authorizeTelegram) tg.onclick = () => Z.auth.authorizeTelegram();
    const lo = body.querySelector('#authLogout');
    if (lo && Z.auth) lo.onclick = () => Z.auth.logout().then(() => renderWebProfile()).catch(() => {});
  }

  Z.setProfile = function (user) {
    Z.profile = user && typeof user === 'object' ? user : null;
    updateSidebar();
  };

  Z.openProfile = function (tab, prov) {
    const modal = $('profileModal');
    if (!modal) return;
    const isWeb = !!(Z.info && Z.info.platform === 'web');
    if (isWeb) {
      // Сохраняем профиль вошедшего пользователя (Google/Telegram), иначе — локальный
      if (!Z.profile || Z.profile.provider === 'local') {
        Z.setProfile({ name: 'ZanAi', email: 'Локальное хранилище · браузер · шифрование AES-GCM', provider: 'local' });
      }
      modal.hidden = false;
      renderWebProfile();
      return;
    }
    err = ''; showPw = false; busy = false;
    oauthFlow = null;
    showConfig = false;
    configDraft = null;
    oauthConfigs = null;
    resetAuthFlow(true);
    showMail = false;
    mailDraft = null;
    if (Z.profile) {
      view = 'account';
    } else if (prov && PROVIDERS[prov]) {
      modal.hidden = false;
      openProvider(prov);
      return;
    } else {
      view = tab === 'register' ? 'register' : 'login';
      returnTab = view;
    }
    modal.hidden = false;
    renderProfile();
    ensureMailConfig(false).catch(() => {});
  };

  Z.closeProfile = function () {
    const modal = $('profileModal');
    if (modal) modal.hidden = true;
    if (authFlow) resetAuthFlow(true);
  };

  Z.profileInit = function () {
    if (initialized) return;
    initialized = true;
    document.querySelectorAll('#profileModal [data-close-profile]').forEach((el) => {
      el.addEventListener('click', () => Z.closeProfile());
    });
    const nav = $('btnProfile');
    if (nav) nav.addEventListener('click', () => Z.openProfile());
    const user = $('sbUser');
    if (user) user.addEventListener('click', () => Z.openProfile());
    Z.on('profile.oauth.device', onOAuthDevice);
    Z.on('profile.oauth.done', onOAuthDone);
    Z.on('profile.oauth.error', onOAuthError);
    Z.on('profile.auth.sent', handleAuthEvent);
    Z.on('profile.auth.error', handleAuthEvent);
    window.setInterval(() => updateCodeTimers(), 500);
    ensureMailConfig(false).catch(() => {});
    updateSidebar();
  };
})();
