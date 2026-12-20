# -*- coding: utf-8 -*-
"""Проверка входа Google/Telegram через backend (js/auth.js) + профиль."""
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
    if request.url.startswith(BACKEND + "/auth/google"):
        seen.append("google:" + request.method)
        route.fulfill(status=200, headers={"Content-Type": "application/json", "Access-Control-Allow-Origin": "*"},
                      body=json.dumps({"url": "https://accounts.google.com/o/oauth2/v2/auth?redirect=callback"}))
        return
    if request.url.startswith(BACKEND + "/auth/callback"):
        seen.append("exchange:" + request.method)
        b = json.loads(request.post_data or "{}")
        seen.append("code=" + str(b.get("code")) + " prov=" + str(b.get("provider")))
        route.fulfill(status=200, headers={"Content-Type": "application/json", "Access-Control-Allow-Origin": "*"},
                      body=json.dumps({"token": "tok_123", "user": {"name": "Иван", "email": "ivan@mail.ru", "provider": "google", "avatar": "https://x/av.png"}}))
        return
    route.fulfill(status=404, headers={"Access-Control-Allow-Origin": "*"}, body="{}")


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    ctx = browser.new_context(viewport={"width": 390, "height": 844})
    ctx.route(BACKEND + "/**", handler)
    ctx.add_init_script("window.ZAN_AUTH_CONFIG = { backend: '" + BACKEND + "' }")
    page = ctx.new_page()
    page.on("pageerror", lambda e: problems.append("PAGEERROR: " + str(e)))

    # 1. Авторизация google: authorize() определяет URL (переход к Google)
    ctxA = browser.new_context(viewport={"width": 390, "height": 844})
    ctxA.route(BACKEND + "/**", handler)
    ctxA.add_init_script("window.ZAN_AUTH_CONFIG = { backend: '" + BACKEND + "' }")
    pageA = ctxA.new_page()
    pageA.on("pageerror", lambda e: problems.append("PAGEAERROR: " + str(e)))
    pageA.goto(URL, wait_until="networkidle")
    pageA.wait_for_timeout(500)
    r = pageA.evaluate("window.Zan.auth.authorize('google')")
    check(r and (r.get("url") or r.get("opening")), f"authorize() не вернул url: {r}")
    check("google:POST" in seen, f"не вызван authorize эндпоинт: {seen}")

    # 2. Возврат с кодом: обмен на токен, профиль в сайдбаре, вход в профиле
    ctx2 = browser.new_context(viewport={"width": 390, "height": 844})
    ctx2.route(BACKEND + "/**", handler)
    ctx2.add_init_script("window.ZAN_AUTH_CONFIG = { backend: '" + BACKEND + "' }")
    page2 = ctx2.new_page()
    page2.on("pageerror", lambda e: problems.append("PAGE2ERROR: " + str(e)))
    page2.goto(URL + "?code=abc123&provider=google", wait_until="networkidle")
    page2.wait_for_timeout(900)
    li = page2.evaluate("""() => { const Z = window.Zan; return { in: Z.auth.loggedIn, user: (Z.auth.session.user && Z.auth.session.user.name), profile: Z.profile ? Z.profile.name : null }; }""")
    check(li["in"] and li["user"] == "Иван" and li["profile"] == "Иван", f"вход/профиль не применился: {li}")
    check("code=abc123 prov=google" in seen, f"обмен кода не вызван: {seen}")
    check(page2.evaluate("window.location.search.replace('?','')") == "provider=google", "код не убран из адреса")
    page2.evaluate("window.Zan.openProfile()")
    page2.wait_for_timeout(300)
    html = page2.evaluate("(document.getElementById('profileBody')||{}).innerHTML || ''")
    check("Вы вошли как" in html and "authLogout" in html, "в профиле нет «Вы вошли как»/кнопки выхода")
    ctxA.close()

    # 3. Без backend — заглушка «Скоро», кнопок входа нет
    ctx3 = browser.new_context(viewport={"width": 390, "height": 844})
    page3 = ctx3.new_page()
    page3.goto(URL, wait_until="networkidle")
    page3.wait_for_timeout(500)
    page3.evaluate("window.Zan.openProfile()")
    page3.wait_for_timeout(300)
    html3 = page3.evaluate("(document.getElementById('profileBody')||{}).innerHTML || ''")
    check("authGoogle" not in html3 and "Скоро" in html3, "без backend профиль ведёт себя неверно")

    # 4. С backend, но без входа — кнопки Google/Telegram видны
    ctx4 = browser.new_context(viewport={"width": 390, "height": 844})
    ctx4.route(BACKEND + "/**", handler)
    ctx4.add_init_script("window.ZAN_AUTH_CONFIG = { backend: '" + BACKEND + "' }")
    page4 = ctx4.new_page()
    page4.goto(URL, wait_until="networkidle")
    page4.wait_for_timeout(500)
    page4.evaluate("window.Zan.openProfile()")
    page4.wait_for_timeout(300)
    html4 = page4.evaluate("(document.getElementById('profileBody')||{}).innerHTML || ''")
    check("authGoogle" in html4 and "authTelegram" in html4, "с backend нет кнопок входа")

    ctx3.close(); ctx4.close(); ctx2.close(); browser.close()

print("Проблем не найдено." if not problems else "ПРОБЛЕМЫ:")
for pr in problems:
    print(" -", pr)
sys.exit(1 if problems else 0)
