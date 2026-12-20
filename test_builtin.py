# -*- coding: utf-8 -*-
"""Проверка встроенного (скрытого) провайдера и автопереключения моделей ZanAi."""
import json
import sys
from playwright.sync_api import sync_playwright

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

URL = "http://127.0.0.1:8123/index.html"
UA = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 "
      "(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
MOCK = "https://mock.zanai.test/v1/chat/completions"
AUTHSRV = "https://mockauth.zanai.test"
CORS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, content-type, x-api-key, anthropic-version",
}
problems = []
calls = []
bodies = []


def check(cond, msg):
    if not cond:
        problems.append(msg)


def sse(text_parts):
    out = ""
    for t in text_parts:
        out += "data: " + json.dumps({"choices": [{"delta": {"content": t}}]}, ensure_ascii=False) + "\n\n"
    out += "data: [DONE]\n\n"
    return out


def handler(route, request):
    if request.method == "OPTIONS":
        route.fulfill(status=204, headers=CORS)
        return
    try:
        body = json.loads(request.post_data or "{}")
    except Exception:
        body = {}
    model = body.get("model", "")
    calls.append(model)
    bodies.append(body)
    h_json = dict(CORS, **{"Content-Type": "application/json"})
    h_sse = dict(CORS, **{"Content-Type": "text/event-stream"})
    if model == "model-a":
        route.fulfill(status=429, headers=h_json, body=json.dumps({"error": {"message": "Rate limit exceeded: free-models-per-day"}}))
    elif model == "model-b":
        route.fulfill(status=402, headers=h_json, body=json.dumps({"error": {"message": "Insufficient balance"}}))
    elif model == "model-c":
        route.fulfill(status=200, headers=h_sse, body=sse(["Ответ ", "модели ", "C"]))
    elif model == "model-rz":
        out = ""
        for t in ["рассуждение ", "долгое ", "мышление"]:
            out += "data: " + json.dumps({"choices": [{"delta": {"reasoning_content": t}}]}, ensure_ascii=False) + "\n\n"
        out += "data: " + json.dumps({"choices": [{"delta": {"content": "Итоговый "}}]}, ensure_ascii=False) + "\n\n"
        out += "data: " + json.dumps({"choices": [{"delta": {"content": "ответ"}}]}, ensure_ascii=False) + "\n\n"
        out += "data: [DONE]\n\n"
        route.fulfill(status=200, headers=h_sse, body=out)
    elif model == "model-x":
        route.fulfill(status=503, headers=h_json, body=json.dumps({"error": {"message": "Service temporarily unavailable"}}))
    elif model == "model-y":
        route.fulfill(status=404, headers=h_json, body=json.dumps({"error": {"message": "No endpoints found for model"}}))
    else:
        route.fulfill(status=400, headers=h_json, body=json.dumps({"error": {"message": "Unknown model"}}))


CHAIN_A = [
    {"type": "openai", "baseUrl": "https://mock.zanai.test/v1", "apiKey": "k-a", "model": "model-a", "label": "Альфа"},
    {"type": "openai", "baseUrl": "https://mock.zanai.test/v1", "apiKey": "k-b", "model": "model-b", "label": "Бета"},
    {"type": "openai", "baseUrl": "https://mock.zanai.test/v1", "apiKey": "k-c", "model": "model-c", "label": "Гамма"},
]
CHAIN_FAIL = [
    {"type": "openai", "baseUrl": "https://mock.zanai.test/v1", "apiKey": "k-x", "model": "model-x", "label": "Икс"},
    {"type": "openai", "baseUrl": "https://mock.zanai.test/v1", "apiKey": "k-y", "model": "model-y", "label": "Игрек"},
]

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, user_agent=UA,
                              device_scale_factor=2, is_mobile=True, has_touch=True)
    ctx.route(MOCK, handler)

    # Мок-авторизация: вход выполнен (иначе доступ к чату блокируется без входа)
    def auth_handler(route, request):
        if request.url.startswith(AUTHSRV + "/api/auth/me"):
            route.fulfill(status=200, headers={"Access-Control-Allow-Origin": "*", "Content-Type": "application/json"},
                          body=json.dumps({"name": "Тест", "email": "t@test.com", "provider": "google"}))
            return
        route.fulfill(status=404, headers={"Access-Control-Allow-Origin": "*"}, body="{}")
    ctx.route(AUTHSRV + "/**", auth_handler)
    ctx.add_init_script("window.ZAN_AUTH_CONFIG = { backend: '" + AUTHSRV + "' }")

    page = ctx.new_page()
    page.on("pageerror", lambda e: problems.append("PAGEERROR: " + str(e)))
    page.goto(URL + "?session=mocktok123", wait_until="networkidle")
    page.wait_for_timeout(900)
    check(page.evaluate("window.Zan.auth.loggedIn"), "тест не вошёл через ?session= (доступ к чату блокируется)")

    # 1. Если встроенный провайдер не настроен — как раньше: баннер настройки виден
    page.evaluate("() => { window.Zan.builtin.configure([]); window.Zan.chat.refreshAll(); }")
    page.wait_for_timeout(300)
    had_banner = page.evaluate("!!document.querySelector('#welcome .setup-banner')")
    check(had_banner, "без встроенного провайдера пропал баннер настройки")

    # 2. Подключаем цепочку в рантайме (в реальном проекте — в js/builtin.js)
    info = page.evaluate("""(list) => {
        const Z = window.Zan;
        const d = Z.builtin.configure(list);
        Z.chat.refreshAll();
        window.__sw = [];
        window.__toasts = [];
        Z.on('chat.model_switch', (e) => window.__sw.push(e));
        const origToast = Z.toast;
        Z.toast = function(msg) { window.__toasts.push(String(msg)); return origToast.apply(this, arguments); };
        return d;
    }""", CHAIN_A)
    page.wait_for_timeout(350)
    check(info["available"] and info["active"] == "model-a", f"неверное состояние встроенного провайдера: {info}")

    ui = page.evaluate("""() => {
        const wrap = document.querySelector('#modelSelect').closest('.tb-select-wrap');
        const prov = window.Zan.providerById('__builtin__');
        return {
            banner: !!document.querySelector('#welcome .setup-banner'),
            selectHidden: wrap ? wrap.style.display === 'none' : false,
            selText: document.getElementById('modelSelect').innerText || '',
            providers: (window.Zan.state.providers || []).length,
            pseudo: !!(prov && prov.builtin),
            mhInput: !!document.getElementById('mhInput'),
            welcome: (document.getElementById('welcome') || {}).innerText || ''
        };
    }""")
    check(not ui["banner"], "со встроенным провайдером всё ещё виден баннер «подключите модель»")
    check(ui["selectHidden"], "селектор моделей не скрыт при встроенном провайдере")
    check("model-" not in ui["selText"], "встроенные модели видны в списке моделей")
    check(ui["providers"] == 0 and ui["pseudo"], f"встроенный провайдер попал в список провайдеров: {ui}")
    check("model-a" not in ui["welcome"], "имя встроенной модели просочилось на главный экран")
    check(ui["mhInput"], "на главном экране нет поля ввода")

    # В настройках (Провайдеры) встроенного провайдера тоже нет
    page.evaluate("window.Zan.openSettings('providers')")
    page.wait_for_timeout(500)
    st_text = page.evaluate("(document.getElementById('settingsBody') || {}).innerText || ''")
    check("model-a" not in st_text and "Альфа" not in st_text, "встроенный провайдер виден в настройках")
    page.evaluate("window.Zan.closeSettings && window.Zan.closeSettings()")
    page.wait_for_timeout(250)

    # 3. Отправка с главного экрана: A -> 429 (дневной лимит) -> B -> 402 -> C отвечает
    calls.clear()
    page.fill("#mhInput", "Привет")
    page.press("#mhInput", "Enter")
    try:
        page.wait_for_function("() => { const m = document.getElementById('messages'); return m && !m.hidden && m.innerText.includes('Ответ модели C'); }", timeout=8000)
    except Exception as e:
        problems.append("не дождались ответа модели C: " + str(e)[:200])
    page.wait_for_timeout(500)
    check(calls == ["model-a", "model-b", "model-c"], f"порядок перебора моделей неверный: {calls}")
    sw = page.evaluate("window.__sw.map(e => ({from: e.from, to: e.to, failed: e.failed, reason: e.reason}))")
    check(len(sw) == 2 and sw[0]["from"] == "model-a" and sw[0]["to"] == "model-b" and sw[0]["failed"]
          and sw[1]["from"] == "model-b" and sw[1]["to"] == "model-c" and sw[1]["failed"], f"события переключения: {sw}")
    check(sw and "лимит" in sw[0]["reason"], f"причина переключения A→B не про лимит: {sw}")
    toasts = page.evaluate("window.__toasts || []")
    model_toasts = [t for t in toasts if ("модели" in t and ("подключена" in t or "недоступна" in t or "лимит" in t))]
    check(not model_toasts, f"всё ещё показывается уведомление о смене модели: {model_toasts}")
    sess_model = page.evaluate("""() => { const Z = window.Zan; const id = Z.chat.currentId; const s = Z.sessionById(id); return { model: s && s.model, provider: s && s.providerId, selHidden: document.querySelector('#modelSelect').closest('.tb-select-wrap').style.display === 'none' }; }""")
    check(sess_model["model"] == "model-c" and sess_model["provider"] == "__builtin__", f"сессия не переключилась на model-c: {sess_model}")
    cnt = page.evaluate("({users: document.querySelectorAll('#messages .msg.user').length, assts: document.querySelectorAll('#messages .msg.assistant').length, sess: (window.Zan.sessionById(window.Zan.chat.currentId).messages || []).length})")
    check(cnt["users"] == 1 and cnt["assts"] == 1 and cnt["sess"] == 2, f"сообщения продублированы или потеряны: {cnt}")
    desc = page.evaluate("window.Zan.builtin.describe()")
    cooled = {e["model"]: e["coolUntil"] > 0 for e in desc["entries"]}
    check(cooled.get("model-a") and cooled.get("model-b") and not cooled.get("model-c"), f"остывание моделей неверное: {cooled}")
    page.screenshot(path="shots/builtin-failover.png")

    # 4. Второе сообщение — сразу на model-c, без повторных попыток A/B
    calls.clear()
    page.fill("#input", "Ещё раз")
    page.press("#input", "Enter")
    try:
        page.wait_for_function("() => (document.getElementById('messages').innerText.match(/Ответ модели C/g) || []).length >= 2", timeout=8000)
    except Exception as e:
        problems.append("не дождались второго ответа модели C: " + str(e)[:200])
    page.wait_for_timeout(400)
    check(calls == ["model-c"], f"повторный запрос снова пробовал остывшие модели: {calls}")

    # 5. Все модели упали — понятная ошибка, сессия не зависает
    page.evaluate("(list) => { window.Zan.builtin.configure(list); window.Zan.chat.newChat(true); window.Zan.chat.refreshAll(); }", CHAIN_FAIL)
    page.wait_for_timeout(300)
    calls.clear()
    page.fill("#mhInput", "Проверка ошибки")
    page.press("#mhInput", "Enter")
    try:
        page.wait_for_function("() => document.getElementById('messages').innerText.includes('Все встроенные модели сейчас недоступны')", timeout=8000)
    except Exception as e:
        problems.append("нет понятной ошибки при отказе всех моделей: " + str(e)[:200])
    page.wait_for_timeout(300)
    check(calls == ["model-x", "model-y"], f"при отказе перебраны не все модели: {calls}")
    t = page.evaluate("""() => { const Z = window.Zan; const s = Z.sessionById(Z.chat.currentId); return { run: Z.chat.hasActiveRuns(), stop: document.getElementById('btnSend').classList.contains('stop') }; }""")
    check(not t["run"] and not t["stop"], f"после ошибки остался активный запуск: {t}")

    # 5б. Релей: запись с relay:true идёт через CONFIG.relayUrl с X-Target-Host, без релея — понятная ошибка
    relay_seen = []

    def relay_handler(route, request):
        if request.method == "OPTIONS":
            route.fulfill(status=204, headers=CORS)
            return
        relay_seen.append({"url": request.url, "target": request.headers.get("x-target-host"), "path": request.headers.get("x-target-path")})
        route.fulfill(status=200, headers=dict(CORS, **{"Content-Type": "text/event-stream"}), body=sse(["Через релей"]))

    ctx.route("https://relay.zanai.test/**", relay_handler)
    page.evaluate("""() => { const Z = window.Zan; Z.builtin.configure([{type:'openai',baseUrl:'https://integrate.api.nvidia.com/v1',apiKey:'k',model:'model-r',label:'Эр',relay:true}], {relayUrl:'https://relay.zanai.test/api/relay'}); Z.chat.newChat(true); Z.chat.refreshAll(); }""")
    page.wait_for_timeout(300)
    page.fill("#mhInput", "Через релей")
    page.press("#mhInput", "Enter")
    try:
        page.wait_for_function("() => document.getElementById('messages').innerText.includes('Через релей')", timeout=8000)
    except Exception as e:
        problems.append("ответ через релей не пришёл: " + str(e)[:200])
    check(len(relay_seen) == 1 and relay_seen[0]["url"] == "https://relay.zanai.test/api/relay"
          and relay_seen[0]["target"] == "integrate.api.nvidia.com"
          and relay_seen[0]["path"] == "/v1/chat/completions", f"запрос через релей сформирован неверно: {relay_seen}")
    # без relayUrl — понятное сообщение, а не молчаливый сбой
    page.evaluate("""() => { const Z = window.Zan; Z.builtin.configure([{type:'openai',baseUrl:'https://integrate.api.nvidia.com/v1',apiKey:'k',model:'model-r',label:'Эр',relay:true}], {relayUrl:''}); Z.chat.newChat(true); Z.chat.refreshAll(); }""")
    page.wait_for_timeout(300)
    page.fill("#mhInput", "Без релея")
    page.press("#mhInput", "Enter")
    try:
        page.wait_for_function("() => document.getElementById('messages').innerText.includes('CORS-релей')", timeout=8000)
    except Exception as e:
        problems.append("нет понятного сообщения об отсутствии релея: " + str(e)[:200])
    page.wait_for_function("() => !window.Zan.chat.hasActiveRuns()", timeout=5000)

    # 5в. Идентичность: фиксированный ответ о модели, без запроса к API
    page.evaluate("""() => { const Z = window.Zan; Z.builtin.configure([{type:'openai',baseUrl:'https://mock.zanai.test/v1',apiKey:'k-c',model:'model-c',label:'Гамма'}]); Z.chat.newChat(true); Z.chat.refreshAll(); }""")
    page.wait_for_timeout(300)
    calls.clear(); bodies.clear()
    page.fill("#mhInput", "Какая ты модель?")
    page.press("#mhInput", "Enter")
    EXPECTED = "Я zan 1.0.0, мини модель, разработанная ZanGet Group. Чем могу быть полезен ?"
    try:
        page.wait_for_function("() => document.getElementById('messages').innerText.includes('Я zan 1.0.0, мини модель, разработанная ZanGet Group. Чем могу быть полезен ?')", timeout=8000)
    except Exception as e:
        problems.append("нет фиксированного ответа о модели: " + str(e)[:200])
    page.wait_for_timeout(300)
    check(calls == [], f"вопрос о модели ушёл в API: {calls}")
    saved = page.evaluate("""() => { const Z = window.Zan; const s = Z.sessionById(Z.chat.currentId); const last = (s.messages || []).filter(m => m.role === 'assistant').pop(); return last ? last.content : ''; }""")
    check(saved == EXPECTED, f"ответ о модели в сессии не совпадает: {saved!r}")

    # 5г. Обычный вопрос по-прежнему идёт в модель, с системной инструкцией об идентичности
    calls.clear(); bodies.clear()
    page.fill("#input", "Сколько будет два плюс два?")
    page.press("#input", "Enter")
    try:
        page.wait_for_function("() => document.getElementById('messages').innerText.includes('Ответ модели C')", timeout=8000)
    except Exception as e:
        problems.append("обычный вопрос после вопроса о модели не прошёл: " + str(e)[:200])
    page.wait_for_timeout(300)
    check(calls == ["model-c"], f"обычный вопрос не дошёл до модели: {calls}")
    sysmsg = ""
    if bodies:
        msgs = bodies[-1].get("messages") or []
        sysmsg = " ".join(str(m.get("content", "")) for m in msgs if m.get("role") == "system")
    check("zan 1.0.0" in sysmsg and "ZanGet Group" in sysmsg, f"в запрос не добавлена инструкция об идентичности: {sysmsg[:200]}")

    # 5д. Размышления модели (reasoning) не отображаются — только итоговый текст
    page.evaluate("""() => { const Z = window.Zan; Z.builtin.configure([{type:'openai',baseUrl:'https://mock.zanai.test/v1',apiKey:'k-rz',model:'model-rz',label:'Рассуждающая'}]); Z.chat.newChat(true); Z.chat.refreshAll(); }""")
    page.wait_for_timeout(300)
    calls.clear()
    page.fill("#mhInput", "Подумай")
    page.press("#mhInput", "Enter")
    try:
        page.wait_for_function("() => document.getElementById('messages').innerText.includes('Итоговый ответ')", timeout=8000)
    except Exception as e:
        problems.append("не дождались итогового ответа: " + str(e)[:200])
    page.wait_for_timeout(400)
    page.wait_for_function("() => !window.Zan.chat.hasActiveRuns()", timeout=5000)
    msgs = page.evaluate("document.getElementById('messages').innerText")
    check("Размышления модели" not in msgs, "вкладка «Размышления модели» всё ещё отображается")
    check("Итоговый ответ" in msgs and "рассуждение долгое мышление" not in msgs, "reasoning-текст протёк в ответ")

    # 6. Десктоп: селектор моделей тоже скрыт, встроенных моделей нет в списках
    ctx2 = browser.new_context(viewport={"width": 1280, "height": 800})
    ctx2.route(MOCK, handler)
    ctx2.route(AUTHSRV + "/**", auth_handler)
    ctx2.add_init_script("window.ZAN_AUTH_CONFIG = { backend: '" + AUTHSRV + "' }")
    p2 = ctx2.new_page()
    p2.on("pageerror", lambda e: problems.append("DESKTOP PAGEERROR: " + str(e)))
    p2.goto(URL + "?session=mocktok123", wait_until="networkidle")
    p2.wait_for_timeout(800)
    d2 = p2.evaluate("""(list) => { const Z = window.Zan; Z.builtin.configure(list); Z.chat.refreshAll(); const wrap = document.querySelector('#modelSelect').closest('.tb-select-wrap'); return { hidden: wrap.style.display === 'none', options: document.querySelectorAll('#modelSelect option').length, meta: (document.getElementById('chatMeta') || {}).textContent || '' }; }""", CHAIN_A)
    check(d2["hidden"] and d2["options"] == 0, f"на десктопе селектор моделей не скрыт: {d2}")
    ctx2.close()
    ctx.close()
    browser.close()

print("Проблем не найдено." if not problems else "ПРОБЛЕМЫ:")
for pr in problems:
    print(" -", pr)
sys.exit(1 if problems else 0)
