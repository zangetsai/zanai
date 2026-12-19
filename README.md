# ZanAi — облачный ИИ-агент для iPhone (PWA)

[![PWA Ready](https://img.shields.io/badge/PWA-ready-5A0FC8?logo=pwa&logoColor=white)](https://web.dev/progressive-web-apps/)
[![iPhone Optimized](https://img.shields.io/badge/iPhone-optimized-000?logo=apple&logoColor=white)](#)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-1.0.0--web-blue)](CHANGELOG.md)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-zangetsai.github.io%2Fzanai-2dd4a7?logo=github&logoColor=white)](https://zangetsai.github.io/zanai/)

**ZanAi** — полнофункциональный веб-сайт в духе вашего приложения **ZanCode**: тот же тёмно-бирюзовый интерфейс с анимированным орбом, потоками ответов, Markdown и шифрованием ключей — но работающий **прямо в браузере**, идеально адаптированный под iPhone.

- 🍎 Оптимизирован под iPhone: иконки, splash-экраны, safe-area, 44pt кнопки, установка на главный экран.
- 🔐 API-ключи шифруются мастер-паролем (AES-GCM) и хранятся **только в вашем браузере**.
- 🌐 Облачный релей (Cloudflare Worker) для OpenAI/Claude из браузера — обход CORS.
- 📱 Работает офлайн после установки как PWA, данные синхронизируются через iCloud.

> 🌐 **Живой сайт:** [zangetsai.github.io/zanai](https://zangetsai.github.io/zanai/) — открйте на iPhone и добавьте на «Домой» (Safari → «Поделиться» → «На экран "Домой"»).

---

## 1. Быстрый старт (проверка на iPhone)

1. Запустите `start.bat` — на компьютере поднимется локальный сервер `http://0.0.0.0:8123`, в консоли появится **QR-код** и LAN-адрес.
2. Подключите iPhone к **той же Wi-Fi сети**, откройте камеру и отсканируйте QR (или введите адрес `http://192.168.x.x:8123`).
3. Добавьте провайдера: **Настройки → Провайдеры** → вставьте API-ключ → сохраните.
4. **OpenRouter и DeepSeek работают сразу** (они разрешают CORS). Для **OpenAI/Claude/Gemini** настройте облачный релей (шаг 3).

> Локальный сервер — только для проверки. Для постоянного использования разместите сайт в интернете (шаг 2).

## 2. Размещение сайта (бесплатно, 3 способа)

[![Deploy to Cloudflare Pages](https://img.shields.io/badge/Deploy%20to-Cloudflare%20Pages-F38020?logo=cloudflare&logoColor=white)](https://dash.cloudflare.com/?to=/:account/pages/create)
[![Deploy to GitHub Pages](https://img.shields.io/badge/Deploy%20to-GitHub%20Pages-24292E?logo=github&logoColor=white)](https://github.com/new)
[![Deploy to Netlify](https://img.shields.io/badge/Deploy%20to-Netlify-00C7B7?logo=netlify&logoColor=white)](https://app.netlify.com/drop)

### Cloudflare Pages (рекомендую)
1. Зарегистрируйтесь на https://dash.cloudflare.com.
2. **Workers & Pages → Create → Pages → Upload assets** → загрузите содержимое папки `public/`.
3. Получите адрес вида `https://zanai.ваш-ник.pages.dev`.

### GitHub Pages
1. Создайте пустой репозиторий (например, `zanai`).
2. Залейте содержимое `public/` в репозиторий.
3. **Settings → Pages → Deploy from branch** → `main` → корень репозитория.
4. Адрес: `https://ваш-ник.github.io/zanai/` (если сайт в подпапке, поправьте `start_url` и пути в `sw.js`/`manifest.json`).

### Netlify (drag & drop)
1. https://app.netlify.com/drop → перетащите папку `public/` → готово.

## 3. Облачный релей для OpenAI / Claude (бесплатно)

OpenAI, Anthropic и Google **блокируют запросы из браузера** (CORS). Решение — бесплатный Cloudflare Worker из папки `worker/`, который пересылает запросы.

**Деплой в 3 клика:**
[![Deploy Worker to Cloudflare](https://img.shields.io/badge/Deploy%20Worker-Cloudflare-F38020?logo=cloudflare&logoColor=white)](https://dash.cloudflare.com/?to=/:account/workers/create)

1. https://dash.cloudflare.com → **Workers & Pages → Create → Add Worker** → название `zanai-relay`.
2. Скопируйте содержимое `worker/relay-worker.js` в редактор → **Save and Deploy**.
   (либо через CLI: `cd ZanAi/worker && npm i -g wrangler && wrangler login && wrangler deploy`)
3. Скопируйте адрес воркера (вида `https://zanai-relay.ваш-ник.workers.dev`).

**Подключение к ZanAi:**
1. Откройте сайт → **Настройки → Провайдеры**.
2. В блоке «Облачный релей» вставьте адрес воркера → **Сохранить релей**.
3. Готово — OpenAI, Claude и Gemini теперь работают с iPhone.

> Безопасность: если хотите, в настройках воркера задайте переменную `RELAY_KEY` (любая строка) и укажите её же в ZanAi как «токен». Ключи API идут только в ваш собственный воркер → в официальное API.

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
