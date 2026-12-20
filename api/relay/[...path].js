/**
 * ZanAi — CORS-релей для Vercel (бесплатно, домен *.vercel.app, в России доступен)
 *
 * Зачем: браузер (iPhone/Safari) не может ходить на integrate.api.nvidia.com
 * напрямую — NVIDIA не отдаёт CORS-заголовки. Эта функция пересылает запрос
 * на NVIDIA и добавляет CORS. Потоковый ответ (SSE) проходит насквозь.
 *
 * Развёртывание (репозиторий уже содержит этот файл):
 *   1. Откройте https://vercel.com → Sign Up / Log In → Continue with GitHub.
 *   2. Add New… → Project → Import Git Repository → выберите zanai → Deploy.
 *   3. Получите адрес вида https://zanai-xxx.vercel.app — релей доступен по
 *      https://zanai-xxx.vercel.app/api/relay
 *      Вставьте этот адрес в js/builtin.js → CONFIG.relayUrl.
 *
 * Запрос:   POST /api/relay/<path>   с заголовком X-Target-Host: <хост>
 *           (если X-Target-Host нет — идёт на integrate.api.nvidia.com).
 * Защита:   необязательная переменная окружения RELAY_KEY (заголовок X-Relay-Token).
 */

const DEFAULT_TARGET = "integrate.api.nvidia.com";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, x-api-key, anthropic-version, x-target-host, x-relay-token",
  "Access-Control-Max-Age": "86400",
};

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS },
  });
}

async function handle(request) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

  const url = new URL(request.url);
  // отрезаем префикс функции: /api/relay
  let path = url.pathname.replace(/^\/api\/relay/i, "");
  if (!path.startsWith("/")) path = "/" + path;
  if (path === "/" || path === "/health") return json({ ok: true, service: "zanai-relay" });

  let target = request.headers.get("x-target-host") || url.searchParams.get("target") || DEFAULT_TARGET;
  target = String(target).replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  if (!target || !/^[a-z0-9.-]+$/i.test(target)) return json({ ok: false, error: "Неверный X-Target-Host" }, 400);

  const wantKey = (typeof process !== "undefined" && process.env && process.env.RELAY_KEY) || "";
  if (wantKey) {
    const got = request.headers.get("x-relay-token") || "";
    if (got !== wantKey) return json({ ok: false, error: "Неверный X-Relay-Token" }, 403);
  }

  const headers = new Headers();
  for (const [k, v] of request.headers.entries()) {
    const key = k.toLowerCase();
    if (["host", "origin", "referer", "x-target-host", "x-relay-token", "connection",
         "content-length", "accept-encoding", "transfer-encoding",
         "x-forwarded-for", "x-forwarded-host", "x-forwarded-proto", "x-real-ip",
         "x-vercel-forwarded-for", "x-vercel-id", "x-vercel-proxy-signature",
         "x-vercel-proxied-for"].includes(key)) continue;
    if (key.startsWith("x-vercel-")) continue;
    headers.set(k, v);
  }

  let body;
  if (request.method === "POST" || request.method === "PUT" || request.method === "PATCH") {
    body = await request.arrayBuffer(); // запросы небольшие; так надёжнее
  }

  let upstream;
  try {
    upstream = await fetch("https://" + target + path + url.search, {
      method: request.method,
      headers,
      body,
      redirect: "follow",
    });
  } catch (e) {
    return json({ ok: false, error: "upstream error: " + String((e && e.message) || e) }, 502);
  }

  const out = new Headers(upstream.headers);
  for (const [k, v] of Object.entries(CORS)) out.set(k, v);
  out.delete("content-encoding");
  out.delete("content-length");

  // тело (включая SSE-поток) отдаём как есть
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: out,
  });
}

export const GET = handle;
export const POST = handle;
export const OPTIONS = handle;
export const PUT = handle;
export const DELETE = handle;
export default handle;
