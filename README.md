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
