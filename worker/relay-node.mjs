/**
 * ZanAi — CORS-релей на Node.js 18+ (для любого VPS / российского хостинга / домашнего ПК)
 *
 * Запуск:   node worker/relay-node.mjs
 * Порт:     PORT (по умолчанию 8787)
 * Защита:   RELAY_KEY=<секрет> (необязательно; клиент шлёт его в X-Relay-Token)
 *
 * Примеры:
 *   node worker/relay-node.mjs                          → http://<ip>:8787
 *   PORT=8080 RELAY_KEY=mysecret node worker/relay-node.mjs
 *
 * За HTTPS-терминацией (nginx/caddy) укажите адрес https://ваш-домен в js/builtin.js → relayUrl.
 * Прокси работает с любым провайдером по заголовку X-Target-Host (по умолчанию — NVIDIA).
 */

import http from "node:http";
import { Readable } from "node:stream";

const PORT = Number(process.env.PORT || 8787);
const RELAY_KEY = process.env.RELAY_KEY || "";
const DEFAULT_TARGET = "integrate.api.nvidia.com";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, x-api-key, anthropic-version, x-target-host, x-target-path, x-relay-token",
  "Access-Control-Max-Age": "86400",
};

function json(res, obj, status = 200) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Content-Length": Buffer.byteLength(body), ...CORS });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") { res.writeHead(204, CORS); res.end(); return; }

  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/" || url.pathname === "/health") { json(res, { ok: true, service: "zanai-relay" }); return; }

  let target = String(req.headers["x-target-host"] || url.searchParams.get("target") || DEFAULT_TARGET)
    .replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  if (!target || !/^[a-z0-9.-]+$/i.test(target)) { json(res, { ok: false, error: "Неверный X-Target-Host" }, 400); return; }
  const targetPath = String(req.headers["x-target-path"] || (url.pathname + url.search));
  if (RELAY_KEY && String(req.headers["x-relay-token"] || "") !== RELAY_KEY) { json(res, { ok: false, error: "Неверный X-Relay-Token" }, 403); return; }

  const headers = {};
  for (const [k, v] of Object.entries(req.headers)) {
    const key = k.toLowerCase();
    if (["host", "origin", "referer", "x-target-host", "x-target-path", "x-relay-token", "connection",
         "content-length", "accept-encoding", "transfer-encoding"].includes(key)) continue;
    if (v !== undefined) headers[k] = Array.isArray(v) ? v.join(", ") : v;
  }

  let body;
  if (req.method === "POST" || req.method === "PUT" || req.method === "PATCH") {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    body = Buffer.concat(chunks);
  }

  let upstream;
  try {
    upstream = await fetch("https://" + target + targetPath, { method: req.method, headers, body, redirect: "follow" });
  } catch (e) {
    json(res, { ok: false, error: "upstream error: " + String(e && e.message || e) }, 502);
    return;
  }

  const out = {};
  for (const [k, v] of upstream.headers.entries()) {
    const key = k.toLowerCase();
    if (["content-encoding", "content-length", "transfer-encoding", "connection"].includes(key)) continue;
    out[k] = v;
  }
  res.writeHead(upstream.status, { ...out, ...CORS });
  if (!upstream.body) { res.end(); return; }
  const stream = Readable.fromWeb(upstream.body);
  stream.on("error", () => { try { res.end(); } catch (e) {} });
  stream.pipe(res);
  req.on("close", () => { try { stream.destroy(); } catch (e) {} });
});

server.listen(PORT, () => console.log("ZanAi relay listening on http://0.0.0.0:" + PORT));
