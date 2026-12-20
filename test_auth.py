# -*- coding: utf-8 -*-
"""Проверка входа через backend (js/auth.js) + профиль (Google web-поток, ?session=)."""
import json
import sys
from playwright.sync_api import sync_playwright

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

URL = "http://127.0.0.1:8123/index.html"
BACKEND = "https://mockauth.zanai.test"
problems = []
seen = []


def check(cond, msg):
    if not cond:
        problems.append(msg)


def handler(route, request):
    u = request.url
    if u.startswith(BACKEND + "/api/auth/google/start"):
        seen.append("googleStart:" + request.method)
        route.fulfill(status=200, headers={"Content-Type": "application/json", "Access-Control-Allow-Origin": "*"},
                      body=json.dumps({"tx": "tx1", "url": BACKEND + "/oauth/google/start?tx=tx1", "expiresIn": 300}))
        return
    if u.startswith(BACKEND + "/api/auth/me"):
        seen.append("me:" + request.method)
        route.fulfill(status=200, headers={"Content-Type": "application/json", "Access-Control-Allow-Origin": "*"},
                      body=json.dumps({"name": "Иван", "email": "ivan@mail.ru", "provider": "google", "avatar": "https://x/av.png"}))
        return
    if u.startswith(BACKEND + "/api/auth/logout"):
        seen.append("logout:" + request.method)
        route.fulfill(status=200, headers={"Access-Control-Allow-Origin": "*"}, body="{}")
        return
    route.fulfill(status=404, headers={"Access-Control-Allow-Origin": "*"}, body="{}")


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)

    def new_ctx():
        ctx = browser.new_context(viewport={"width": 390, "height": 844})
        ctx.route(BACKEND + "/**", handler)
        ctx.add_init_script("window.ZAN_AUTH_CONFIG = { backend: '" + BACKEND + "' }")
        return ctx

    # 1. Возврат с Google: ?session=<token> — должен сохранить токен и профиль, показать «Вы вошли как»
    ctx1 = new_ctx()
    pg1 = ctx1.new_page()
    pg1.on("pageerror", lambda e: problems.append("P1ERROR: " + str(e)))
    pg1.goto(URL + "?session=abc-tok-123", wait_until="networkidle")
    pg1.wait_for_timeout(1000)
    li = pg1.evaluate("""() => { const Z = window.Zan; return { in: Z.auth.loggedIn, user: (Z.auth.session.user && Z.auth.session.user.name), profile: Z.profile ? Z.profile.name : null, url: window.location.search }; }""")
    check(li["in"] and li["user"] == "Иван" and li["profile"] == "Иван", f"вход/профиль не применился: {li}")
    check("me:GET" in seen, f"не вызван /api/auth/me: {seen}")
    check(li["url"] == "", "session не убран из адреса")
    pg1.evaluate("window.Zan.openProfile()")
    pg1.wait_for_timeout(300)
    html1 = pg1.evaluate("(document.getElementById('profileBody')||{}).innerHTML || ''")
    check("Вы вошли как" in html1 and "authLogout" in html1, "в профиле нет «Вы вошли как»/кнопки выхода")

    # 2. Google start: authorizeGoogle возвращает url
    seen.clear()
    ctx2 = new_ctx()
    pg2 = ctx2.new_page()
    pg2.on("pageerror", lambda e: problems.append("P2ERROR: " + str(e)))
    pg2.goto(URL, wait_until="networkidle")
    pg2.wait_for_timeout(500)
    r2 = pg2.evaluate("window.Zan.auth.authorizeGoogle()")
    check(r2 and r2.get("url") and "oauth/google" in r2["url"], f"authorizeGoogle не вернул url: {r2}")
    check("googleStart:POST" in seen, f"не вызван google/start: {seen}")

    # 3. Профиль с backend без входа: кнопка Google есть, Telegram — «скоро»
    ctx3 = new_ctx()
    pg3 = ctx3.new_page()
    pg3.goto(URL, wait_until="networkidle")
    pg3.wait_for_timeout(500)
    pg3.evaluate("window.Zan.openProfile()")
    pg3.wait_for_timeout(300)
    html3 = pg3.evaluate("(document.getElementById('profileBody')||{}).innerHTML || ''")
    check("authGoogle" in html3 and "Telegram" in html3 and "authTelegram" in html3, "в профиле нет кнопок (Google активна, Telegram — скоро)")

    # 4. Пустой backend (переопределён) — заглушка «Скоро»
    ctx4 = browser.new_context(viewport={"width": 390, "height": 844})
    ctx4.add_init_script("window.ZAN_AUTH_CONFIG = { backend: '' }")
    pg4 = ctx4.new_page()
    pg4.goto(URL, wait_until="networkidle")
    pg4.wait_for_timeout(500)
    pg4.evaluate("window.Zan.openProfile()")
    pg4.wait_for_timeout(300)
    html4 = pg4.evaluate("(document.getElementById('profileBody')||{}).innerHTML || ''")
    check("authGoogle" not in html4 and "Скоро" in html4, "с пустым backend профиль ведёт себя неверно")

    for c in (ctx1, ctx2, ctx3, ctx4):
        try: c.close()
        except Exception: pass
    browser.close()

print("Проблем не найдено." if not problems else "ПРОБЛЕМЫ:")
for pr in problems:
    print(" -", pr)
sys.exit(1 if problems else 0)
