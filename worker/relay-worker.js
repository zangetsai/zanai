/**
 * ZanAi — Cloudflare Worker (CORS-релей)
 *
 * Что делает:
 *   Браузер (iPhone/Safari) не может напрямую обращаться к api.openai.com,
 *   api.anthropic.com и generativelanguage.googleapis.com из-за CORS.
 *   Этот Worker навсегда бесплатного тарифа Cloudflare пересылает запросы
 *   на нужный API и добавляет разрешающие CORS-заголовки.
 *
 * Как работает:
 *   Клиент шлёт запрос на адрес воркера с заголовком X-Target-Host.
 *   Пример:
 *     POST https://zanai-relay.ВАШ_АККАУНТ.workers.dev/v1/chat/completions
 *     X-Target-Host: api.openai.com
 *     Authorization: Bearer sk-...
 *     Content-Type: application/json
 *   => Worker пересылает на https://api.openai.com/v1/chat/completions
 *
 * Деплой (2 минуты):
 *   Вариант A (wrangler):
 *     npm i -g wrangler
 *     wrangler login
 *     wrangler deploy   (в папке worker/)
 *   Вариант B (панель Cloudflare):
 *     https://dash.cloudflare.com → Workers & Pages → Create → Add Worker
 *     Вставьте этот файл целиком → Save & Deploy.
 *   Затем укажите адрес воркера в ZanAi → Настройки → Провайдеры → Облачный релей.
 *
 * Необязательная защита: задайте переменную RELAY_KEY в настройках воркера —
 * тогда клиент должен будет слать то же значение в заголовке X-Relay-Token.
 */

const DEFAULT_TARGET = "openrouter.ai/api"; // если X-Target-Host не указан

const RELAY_KEY = (typeof RELAY_KEY !== "undefined" && RELAY_KEY) ? RELAY_KEY : "";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, x-api-key, anthropic-version, x-goog-api-key, x-target-host, x-relay-token",
  "Access-Control-Max-Age": "86400",
  "Access-Control-Expose-Headers": "Content-Type, X-Ratelimit-*",
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // --- Preflight (CORS) ---
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    // --- Определяем целевой хост ---
    let target = request.headers.get("X-Target-Host") || url.searchParams.get("target") || DEFAULT_TARGET;
    target = String(target).replace(/^https?:\/\//i, "").replace(/\/+$/, "");
    if (!target || !/^[a-z0-9.-]+$/i.test(target)) {
      return json({ ok: false, error: "Неверный X-Target-Host" }, 400);
    }

    // --- Необязательная защита токеном ---
    const wantKey = env.RELAY_KEY || RELAY_KEY;
    if (wantKey) {
      const got = request.headers.get("X-Relay-Token") || "";
      if (got !== wantKey) {
        return json({ ok: false, error: "Неверный X-Relay-Token" }, 403);
      }
    }

    // --- Собираем исходящий URL: https://<host><path><query> ---
    const upstream = "https://" + target + url.pathname + url.search;

    // --- Копируем заголовки (убираем служебные и угрожающие) ---
    const headers = new Headers();
    for (const [k, v] of request.headers.entries()) {
      const key = k.toLowerCase();
      if (key === "host" || key === "origin" || key === "referer" ||
          key === "x-target-host" || key === "x-relay-token" ||
          key.startsWith("cf-") || key === "connection" || key === "accept-encoding" ||
          key === "content-length" || key === "transfer-encoding") continue;
      headers.set(k, v);
    }

    // --- Тело: читаем полностью (запросы маленькие) ---
    let bodyInit;
    const hasBody = request.method === "POST" || request.method === "PUT" || request.method === "PATCH";
    if (hasBody) {
      try {
        bodyInit = await request.text();
      } catch (e) {
        bodyInit = undefined;
      }
    }

    // --- Пересылаем upstream и возвращаем поток с CORS ---
    const upstreamRes = await fetch(upstream, {
      method: request.method,
      headers,
      body: bodyInit,
      redirect: "follow",
    });

    const resHeaders = new Headers(upstreamRes.headers);
    for (const [k, v] of Object.entries(CORS_HEADERS)) resHeaders.set(k, v);

    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      statusText: upstreamRes.statusText,
      headers: resHeaders,
    });
  },
};

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS },
  });
}
