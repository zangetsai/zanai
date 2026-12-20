/**
 * ZanAi — CORS-релей для Deno Deploy (бесплатно, работает в России, домен *.deno.dev)
 *
 * Зачем: браузер (iPhone/Safari) не может ходить на integrate.api.nvidia.com
 * напрямую — NVIDIA не отдаёт CORS-заголовки. Этот файл пересылает запрос
 * на NVIDIA и добавляет CORS. Потоковый ответ (SSE) проходит насквозь.
 *
 * Как развернуть (2 минуты, с телефона или компьютера):
 *   1. Откройте https://dash.deno.com  →  Sign in with GitHub (ваш аккаунт GitHub).
 *   2. New Project → Playground (или Deploy from GitHub → репозиторий zanai,
 *      entrypoint: worker/relay-deno.js).
 *   3. Вставьте этот файл целиком → Save & Deploy.
 *   4. Получите адрес вида https://имя.deno.dev — вставьте его в
 *      js/builtin.js → CONFIG.relayUrl (или в приложении: Настройки → Провайдеры → Облачный релей).
 *
 * Необязательная защита: задайте переменную окружения RELAY_KEY в настройках
 * проекта Deno — тогда клиент должен присылать её в заголовке X-Relay-Token.
 */

const DEFAULT_TARGET = "integrate.api.nvidia.com";
const RELAY_KEY = (typeof Deno !== "undefined" && Deno.env && Deno.env.get("RELAY_KEY")) || "";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, x-api-key, anthropic-version, x-target-host, x-target-path, x-relay-token",
  "Access-Control-Max-Age": "86400",
};

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

  const url = new URL(req.url);
  if (url.pathname === "/" || url.pathname === "/health") {
    return json({ ok: true, service: "zanai-relay" });
  }

  let target = req.headers.get("x-target-host") || url.searchParams.get("target") || DEFAULT_TARGET;
  target = String(target).replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  if (!target || !/^[a-z0-9.-]+$/i.test(target)) return json({ ok: false, error: "Неверный X-Target-Host" }, 400);

  // путь на целевом хосте: заголовок X-Target-Path (наш клиент) или путь самого запроса
  const targetPath = req.headers.get("x-target-path") || (url.pathname + url.search);

  if (RELAY_KEY) {
    const got = req.headers.get("x-relay-token") || "";
    if (got !== RELAY_KEY) return json({ ok: false, error: "Неверный X-Relay-Token" }, 403);
  }

  const headers = new Headers();
  for (const [k, v] of req.headers.entries()) {
    const key = k.toLowerCase();
    if (["host", "origin", "referer", "x-target-host", "x-target-path", "x-relay-token", "connection",
         "content-length", "accept-encoding", "transfer-encoding"].includes(key)) continue;
    headers.set(k, v);
  }

  let body;
  if (req.method === "POST" || req.method === "PUT" || req.method === "PATCH") {
    body = await req.arrayBuffer(); // запросы небольшие; так надёжнее во всех версиях Deno
  }

  let upstream;
  try {
    upstream = await fetch("https://" + target + targetPath, {
      method: req.method,
      headers,
      body,
      redirect: "follow",
    });
  } catch (e) {
    return json({ ok: false, error: "upstream error: " + String(e && e.message || e) }, 502);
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
});
