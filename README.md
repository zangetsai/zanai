# ZanAi — облачный ИИ-агент для iPhone (PWA)

[![PWA Ready](https://img.shields.io/badge/PWA-ready-5A0FC8?logo=pwa&logoColor=white)](https://web.dev/progressive-web-apps/)
[![iPhone Optimized](https://img.shields.io/badge/iPhone-optimized-000?logo=apple&logoColor=white)](#)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-1.0.0--web-blue)](CHANGELOG.md)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-zangetsai.github.io%2Fzanai-2dd4a7?logo=github&logoColor=white)](https://zangetsai.github.io/zanai/)

**ZanAi** — полнофункциональный веб-сайт в духе вашего приложения **ZanCode**: тот же тёмно-бирюзовый интерфейс с анимированным орбом, потоками ответов, Markdown и шифрованием ключей — но работающий **прямо в браузере**, идеально адаптированный под iPhone.

- 🍎 Оптимизирован под iPhone: иконки, splash-экраны, safe-area (челка/Dynamic Island), 44pt кнопки, установка на главный экран.
- 🏠 **Новый мобильный интерфейс**: главный экран с поиском, карточками действий, последними чатами и нижней навигацией (Главная · История · Избранное · Профиль).
- 🧭 **Логотип с гироскопом**: наклоняется при движении телефона. Нажмите на логотип и разрешите доступ к движению (iOS спрашивает один раз); без гироскопа логотип можно наклонять пальцем.
- 🔐 API-ключи шифруются мастер-паролем (AES-GCM) и хранятся **только в вашем браузере**.
- 🔑 **Вход через Google / Telegram** — через ваш backend (например, сервер на Render). Frontend на GitHub Pages не может сам выполнить OAuth, поэтому `js/auth.js` обращается к вашему API: получает URL авторизации, обменивает код на токен и показывает профиль (имя, email, аватар).
- 🧩 **Встроенный (скрытый) провайдер** — необязательно: можно зашить свои ключи и цепочку моделей в `js/builtin.js`, тогда приложение работает «из коробки» без настройки. Провайдер и его модели не показываются в списках; когда у одной модели заканчивается лимит, запрос автоматически повторяется на следующей. Встроенный провайдер представляется как **«zan 1.0.0» от ZanGet Group** — независимо от реальной модели за ним; на вопрос «какая ты модель?» отвечает этой фразой не обращаясь к API.
- 🇷🇺 **DeepSeek, OpenRouter, Mistral работают сразу** — доступны из России, релей не нужен.
- 🌐 Необязательный облачный релей — только для OpenAI/Claude/Gemini (обход CORS).
- 📱 Работает офлайн после установки как PWA, данные синхронизируются через iCloud.

> 🌐 **Живой сайт:** [zangetsai.github.io/zanai](https://zangetsai.github.io/zanai/) — откройте на iPhone и добавьте на «Домой» (Safari → «Поделиться» → «На экран "Домой"»).

---

## 1. Быстрый старт (iPhone)

1. Откройте на iPhone **https://zangetsai.github.io/zanai/** в Safari.
2. Нажмите «Поделиться» → **«На экран "Домой"»** — иконка ZanAi появится на рабочем столе.
3. **Настройки → Провайдеры** → выберите шаблон и вставьте API-ключ.

**Работает без всякого релея и доступно из России:**

| Провайдер | Почему подходит | Где взять ключ |
|---|---|---|
| **DeepSeek** | дёшево, мощно (deepseek-chat / reasoner), CORS есть | platform.deepseek.com |
| **OpenRouter** | один ключ → десятки моделей (GPT, Claude, Gemini, DeepSeek…) | openrouter.ai |
| **Mistral** | европейский, есть бесплатные модели | console.mistral.ai |

Эти три провайдера отдают CORS-заголовки, поэтому ZanAi обращается к ним **напрямую из браузера** — релей не нужен.

> **OpenAI / Claude / Gemini** блокируют запросы из браузера (CORS) и требуют релей (раздел 3). Учтите: Cloudflare в России недоступен.

### Встроенный (скрытый) провайдер и автопереключение моделей

Если не хочется, чтобы пользователь вводил ключ, его можно зашить в `js/builtin.js` (объект `CONFIG.entries`). Провайдер не появляется ни в «Настройках → Провайдеры», ни в выпадающем списке моделей: он подключается автоматически, когда у пользователя нет своего рабочего провайдера.

```js
// js/builtin.js → CONFIG.entries (порядок = приоритет)
entries: [
  { type: 'openai', baseUrl: 'https://openrouter.ai/api/v1', apiKey: 'sk-or-v1-…', model: 'deepseek/deepseek-chat-v3.1:free', label: 'DeepSeek' },
  { type: 'openai', baseUrl: 'https://api.deepseek.com/v1', apiKey: 'sk-…', model: 'deepseek-chat', label: 'DeepSeek Chat' },
  { type: 'openai', baseUrl: 'https://api.mistral.ai/v1', apiKey: '…', model: 'mistral-small-latest', label: 'Mistral Small' },
]
```

- Запрос идёт к первой модели; если пришёл лимит/баланс (`429`, `402`, `quota`, `insufficient balance`), ключ отклонён, модель недоступна или упала сеть — запрос **автоматически повторяется на следующей** модели (пока ответ ещё не начал печататься). В чате появляется уведомление «…: лимит исчерпан — подключена …».
- «Остывшая» модель временно исключается из перебора (до следующей полуночи для суточных лимитов, на 90 секунд для rate-limit, на сутки для неверного ключа) — состояние хранится в `localStorage` (`zanai:builtin_state`), так что после перезагрузки страницы выбор сохраняется.
- Можно указать несколько ключей одного провайдера: `keys: ['sk-…', 'sk-…']` — каждый ключ станет отдельной попыткой.
- **CORS и релей:** OpenRouter, DeepSeek, Mistral отдают CORS-заголовки и работают из браузера напрямую. А вот NVIDIA (`integrate.api.nvidia.com`) CORS не отдаёт, поэтому для её моделей в записи стоит `relay: true`, а в `CONFIG.relayUrl` (или в «Настройки → Провайдеры → Облачный релей») нужно указать адрес своего CORS-релея. Варианты:
  - **Vercel (рекомендуется для России):** функция `api/relay/[...path].js` уже в репозитории. vercel.com → Continue with GitHub → Add New → Project → Import `zanai` → Deploy → релей по адресу `https://<проект>.vercel.app/api/relay` (его и впишите в `CONFIG.relayUrl`). Файл `vercel.json` задаёт лимит 60 с на функцию.
  - **Свой VPS / российский хостинг с Node.js 18+:** `node worker/relay-node.mjs` (порт и токен через `PORT` / `RELAY_KEY`), при необходимости HTTPS через nginx/caddy.
  - **Cloudflare Worker:** `worker/relay-worker.js` (если Cloudflare доступен; в России workers.dev часто не открывается).
  - Deno Deploy: `worker/relay-deno.js` (сервис может быть недоступен).
  Без релея встроенные модели NVIDIA из браузера не работают (появится понятное сообщение).
- **Идентичность:** встроенный провайдер всегда представляется как **«zan 1.0.0», ZanGet Group** — настоящие модели «не засвечиваются». На вопрос «какая ты модель?», «кто ты?», «кто тебя разработал?» (в т.ч. «ты GPT?») отвечает фиксированной фразой прямо в приложении, не обращаясь к API; в системный промпт добавляется инструкция не называть реальную модель и компанию.
- ⚠️ **Безопасность:** сайт на GitHub Pages публичный, поэтому ключи в `js/builtin.js` видны любому, кто откроет исходники (F12 → Sources). Это подходит для личного пользования или ключей с небольшим лимитом. Если ключи нужно реально спрятать — разместите их на своём прокси-сервере, а в `builtin.js` укажите только его `baseUrl` (без ключа).

### Вход через Google / Telegram (`js/auth.js`)

Так как сайт статический, вход выполняется через **ваш backend** (например, тот же сервер на Render, где уже настроен Google OAuth). Модуль `js/auth.js` хранит токен/профиль в localStorage (`zanai:auth`) и показывает блок входа в профиле.

Настройка (в `js/auth.js` → `CONFIG`):
```js
backend: 'https://ваш-сервер.onrender.com',   // базовый адрес API
endpoints: {
  authorize: '/auth/google',   // POST → { url } или GET → редирект на Google/Telegram
  exchange: '/auth/callback',  // POST { code } → { token, user }
  me: '/auth/me',              // GET → { user }
  logout: '/auth/logout'       // POST (необязательно)
},
codeField: 'code',             // поле кода в query после возврата OAuth
tokenPath: 'token',            // путь к токену в ответе exchange
userPath: 'user',              // где профиль в ответе exchange
meUserPath: 'user'             // где профиль в ответе /auth/me
```
Ваш backend должен:
- `POST /auth/google` (и `/auth/telegram`) — начинать OAuth и вернуть `{ url }` (страница Google/Telegram), либо просто редиректить при GET;
- после перехода пользователь возвращается на сайт с `?code=…&provider=…`;
- `POST /auth/callback` — принять `{ code, provider }`, обменять на токен, вернуть `{ token, user:{ name, email, avatar, provider } }`;
- `GET /auth/me` — по `Authorization: Bearer <token>` вернуть профиль;
- отвечать с заголовком `Access-Control-Allow-Origin` (CORS), т.к. запросы идут из браузера на GitHub Pages.
Токен и профиль хранятся в браузере; «Выйти» очищает их и зовёт `/auth/logout`.

### Локальный предпросмотр (без интернета)

Запустите `start.bat` — поднимется сервер `http://0.0.0.0:8123`, в консоли будет **QR-код** и LAN-адрес. Откройте его с iPhone в той же Wi-Fi сети.

## 2. Размещение сайта

### GitHub Pages (используется сейчас, доступно из России) ✅
Сайт уже развёрнут: **https://zangetsai.github.io/zanai/** (репозиторий [zangetsai/zanai](https://github.com/zangetsai/zanai), ветка `main`, корень = сайт).

Чтобы обновить сайт — просто запушьте изменения в `main`, GitHub Pages пересоберёт его автоматически.

### Cloudflare Pages
> ⚠️ В России Cloudflare недоступен — используйте GitHub Pages или Netlify.

1. Зарегистрируйтесь на https://dash.cloudflare.com.
2. **Workers & Pages → Create → Pages → Upload assets** → загрузите содержимое корня проекта.
3. Получите адрес вида `https://zanai.ваш-ник.pages.dev`.

### Netlify (drag & drop)
1. https://app.netlify.com/drop → перетащите корень проекта → готово.

## 3. Облачный релей (только для OpenAI / Claude / Gemini)

**Большинству пользователей релей не нужен.** DeepSeek, OpenRouter и Mistral (см. раздел 1) работают из браузера напрямую и доступны из России.

Релей понадобится только если вы хотите именно **OpenAI, Claude или Gemini** — они не отдают CORS-заголовки, и браузер блокирует прямые запросы.

> ⚠️ **В России Cloudflare недоступен**, поэтому вариант с Cloudflare Worker ниже подойдёт только при наличии VPN или другого хостинга. Альтернативы: разверните `worker/relay-worker.js` (или любой CORS-прокси) на хостинге, доступном в РФ, — например, Yandex Cloud Functions, Timeweb, Selectel или свой VPS.

### Cloudflare Worker (если Cloudflare доступен)

1. https://dash.cloudflare.com → **Workers & Pages → Create → Add Worker** → название `zanai-relay`.
2. Скопируйте содержимое `worker/relay-worker.js` в редактор → **Save and Deploy**.
3. Скопируйте адрес воркера (вида `https://zanai-relay.ваш-ник.workers.dev`).

### Подключение к ZanAi

1. Откройте сайт → **Настройки → Провайдеры**.
2. В блоке «Облачный релей» вставьте адрес → **Сохранить релей**.
3. Готово — OpenAI, Claude и Gemini работают с iPhone.

> Безопасность: в настройках воркера можно задать переменную `RELAY_KEY` и указать её же в ZanAi как «токен». Ключи API идут только в ваш воркер → в официальное API.

## 4. Что где хранится

| Данные | Где |
|---|---|
| Чаты, настройки, провайдеры | localStorage браузера (iPhone — синк через iCloud при добавлении на главный экран) |
| API-ключи | Зашифрованы AES-GCM мастер-паролем, в вашем браузере |
| Модели, запросы | Напрямую к API провайдеров (или через ваш Worker-релей) |

**Экспорт/резервная копия:** Настройки → Общие → «Экспорт данных (JSON)». Импорт там же.

## 5. Чем ZanAi отличается от ZanCode (десктоп)

ZanAi — это веб-PWA: чат с моделями, провайдеры, сессии, шифрование — полностью работает. Компьютерные функции (файловая система, агентские инструменты, MCP, плагины, передачи файлов) вынужденно остались в настольном **ZanCode** для Windows — браузеру нельзя давать доступ к вашему ПК. Соответствующие вкладки в настройках объясняют это.

## Структура

```
ZanAi/
├─ public/           # сам сайт (PWA)
│  ├─ js/            # bridge-zanai.js — веб-бэкенд, провайдеры, чат
│  ├─ css/           # мобильная адаптация (iPhone safe-area и т.д.)
│  └─ manifest.json  # PWA-манифест
├─ worker/           # Cloudflare Worker (CORS-релей для OpenAI/Claude)
├─ serve.py          # локальный предпросмотр + QR для iPhone
├─ start.bat         # запуск
└─ README.md
```

## Благодарности

Интерфейс, шрифты и анимация орба — от [zangetsai.github.io](https://zangetsai.github.io) и приложения ZanCode. ZanAi делает то же самое в браузере вашего iPhone.
