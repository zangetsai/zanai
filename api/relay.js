/**
 * ZanAi — CORS-релей для Vercel (бесплатно, домен *.vercel.app, в России доступен)
 *
 * Зачем: браузер (iPhone/Safari) не может ходить на integrate.api.nvidia.com
 * напрямую — NVIDIA не отдаёт CORS-заголовки. Эта функция пересылает запрос
 * на NVIDIA и добавляет CORS. Потоковый ответ (SSE) проходит насквозь.
 *
 * Развёртывание (файл уже в репозитории):
 *   1. vercel.com → Continue with GitHub → Add New… → Project → Import `zanai` → Deploy.
 *   2. Релей будет по адресу https://<проект>.vercel.app/api/relay
 *      Его нужно вписать в js/builtin.js → CONFIG.relayUrl.
 *
 * Запрос:  POST /api/relay
 *          X-Target-Host: integrate.api.nvidia.com        (по умолчанию — он же)
 *          X-Target-Path: /v1/chat/completions?query=…    (путь и query на целевом хосте)
 * Защита:  необязательная переменная окружения RELAY_KEY (заголовок X-Relay-Token).
 */

const DEFAULT_TARGET = "integrate.api.nvidia.com";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, x-api-key, anthropic-version, x-target-host, x-target-path, x-relay-token",
  "Access-Control-Max-Age": "86400",
};

// тело запроса читаем сами (не даём Vercel парсить JSON)
export const config = { api: { bodyParser: false }, maxDuration: 60 };

function skipHeader(key) {
  return ["host", "origin", "referer", "x-target-host", "x-target-path", "x-relay-token",
          "connection", "content-length", "accept-encoding", "transfer-encoding",
          "x-forwarded-for", "x-forwarded-host", "x-forwarded-proto", "x-real-ip"].includes(key) ||
         key.startsWith("x-vercel-");
}

export default async function handler(req, res) {
  for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v);

  try {
    if (req.method === "OPTIONS") {
      res.statusCode = 204;
      return res.end();
    }

    let target = req.headers["x-target-host"] || DEFAULT_TARGET;
    target = String(target).replace(/^https?:\/\//i, "").replace(/\/+$/, "");
    if (!target || !/^[a-z0-9.-]+$/i.test(target)) {
      res.statusCode = 400;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      return res.end(JSON.stringify({ ok: false, error: "Неверный X-Target-Host" }));
    }

    let path = req.headers["x-target-path"] || "";
    if (!path) {
      path = String(req.url || "/").replace(/^\/api\/relay/i, "");
      if (!path.startsWith("/")) path = "/" + path;
    }
    if (path === "/" || path === "/health" || path === "") {
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      return res.end(JSON.stringify({ ok: true, service: "zanai-relay" }));
    }

    const wantKey = process.env.RELAY_KEY || "";
    if (wantKey && String(req.headers["x-relay-token"] || "") !== wantKey) {
      res.statusCode = 403;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      return res.end(JSON.stringify({ ok: false, error: "Неверный X-Relay-Token" }));
    }

    const headers = {};
    for (const [k, v] of Object.entries(req.headers)) {
      const key = k.toLowerCase();
      if (skipHeader(key) || v === undefined) continue;
      headers[key] = Array.isArray(v) ? v.join(", ") : v;
    }

    let body;
    if (req.method === "POST" || req.method === "PUT" || req.method === "PATCH") {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      body = Buffer.concat(chunks);
    }

    const upstream = await fetch("https://" + target + path, {
      method: req.method,
      headers,
      body,
      redirect: "follow",
    });

    res.statusCode = upstream.status;
    for (const [k, v] of upstream.headers.entries()) {
      const key = k.toLowerCase();
      if (["content-encoding", "content-length", "transfer-encoding", "connection"].includes(key)) continue;
      try { res.setHeader(k, v); } catch (e) {}
    }
    for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v);

    if (!upstream.body) return res.end();
    if (typeof res.flushHeaders === "function") res.flushHeaders();

    const reader = upstream.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(Buffer.from(value));
    }
    res.end();
  } catch (e) {
    if (!res.headersSent) {
      res.statusCode = 502;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
    }
    try { res.end(JSON.stringify({ ok: false, error: "relay error: " + String((e && e.message) || e) })); } catch (e2) {}
  }
}
