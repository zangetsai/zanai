# -*- coding: utf-8 -*-
"""Проверка живого сайта ZanAi на GitHub Pages."""
import sys
from playwright.sync_api import sync_playwright

URL = "https://zangetsai.github.io/zanai/"
problems = []

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    ctx = browser.new_context(viewport={"width": 390, "height": 844},
                              user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
    page = ctx.new_page()
    errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.goto(URL, wait_until="networkidle")
    page.wait_for_timeout(2000)

    print("NAME:", page.evaluate("window.Zan && window.Zan.NAME"))
    print("PLATFORM:", page.evaluate("window.Zan && window.Zan.info && window.Zan.info.platform"))
    print("TITLE:", page.evaluate("document.title"))
    print("INSTALL_HINT:", page.evaluate("!!document.getElementById('installHint')"))

    # Проверка регистрации service worker и манифеста
    sw = page.evaluate("""async () => {
        const regs = await navigator.serviceWorker.getRegistrations();
        return regs.map(r => r.scope);
    }""")
    print("SW registrations:", sw)
    manifest = page.evaluate("""async () => {
        const r = await fetch('manifest.json'); const m = await r.json();
        return { start_url: m.start_url, scope: m.scope, name: m.name };
    }""")
    print("manifest:", manifest)

    print("PAGE_ERRORS:", errs if errs else "нет")
    browser.close()

sys.exit(1 if errs else 0)
