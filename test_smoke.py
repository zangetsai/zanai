# -*- coding: utf-8 -*-
"""ZanAi — smoke-тест в браузере (Playwright)."""
import json
import sys

from playwright.sync_api import sync_playwright

URL = "http://127.0.0.1:8123/index.html"

problems = []

def run():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 390, "height": 844},
                                      user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
        page = context.new_page()
        console_msgs = []
        page.on("console", lambda m: console_msgs.append(m))
        page.on("pageerror", lambda e: problems.append("PAGEERROR: " + str(e)))

        page.goto(URL, wait_until="networkidle")
        page.wait_for_timeout(1500)

        # 1. Ядро
        name = page.evaluate("window.Zan && window.Zan.NAME")
        plat = page.evaluate("window.Zan && window.Zan.info && window.Zan.info.platform")
        title = page.evaluate("document.getElementById('chatTitle').textContent")
        welcome_len = page.evaluate("(document.getElementById('welcome')||{}).innerHTML ? document.getElementById('welcome').innerHTML.length : -1")
        print("NAME:", name, "| PLATFORM:", plat, "| TITLE:", title, "| WELCOME_LEN:", welcome_len)

        # 2. Создание сессии
        sess = page.evaluate("""async () => { const r = await window.Zan.api('sessions.create', {title:'Тест'}); const ok = await window.Zan.api('state.save', {}); return {sessionId: r.session && r.session.id, providers: (window.Zan.state.providers||[]).length}; }""")
        print("SESSION_CREATE:", sess)

        # 3. Провайдеры: релей-карточка и форма
        has_relay_card = page.evaluate("""() => { window.Zan.openSettings('providers'); return true; }""")
        page.wait_for_timeout(600)
        relay_input = page.evaluate("!!document.getElementById('rlUrl')")
        add_btn = page.evaluate("!!document.getElementById('pvAdd')")
        print("SETTINGS_RELAY_CARD:", relay_input, "| ADD_PROVIDER_BTN:", add_btn)

        # 4. Модальный prompt (мастер-пароль) — проверим, что окно появляется и работает
        prompt_res = page.evaluate("""async () => {
            const pr = window.Zan.prompt('Тест', 'Проверка модального окна', '', 'Пароль', true);
            await new Promise(r => setTimeout(r, 300));
            const modal = document.getElementById('zanai-modal');
            const open = modal && !modal.hidden;
            const titleText = modal ? modal.querySelector('[data-zanai="title"]').textContent : '';
            // закрыть через отмену
            const cancel = modal && modal.querySelector('[data-zanai="cancel"]');
            if (cancel) cancel.click();
            const res = await pr;
            return { open, titleText, result: res };
        }""")
        print("PROMPT_MODAL:", prompt_res)

        # 5. Приветствие/баннер установки: на iPhone-UA показывается install hint
        install_hint = page.evaluate("!!document.getElementById('installHint')")
        print("INSTALL_HINT:", install_hint)

        # 6. Профиль (веб-заглушка)
        page.evaluate("window.Zan.openProfile()")
        page.wait_for_timeout(400)
        pf = page.evaluate("const b=document.getElementById('profileBody'); b ? {len: b.innerHTML.length, hasLock: !!b.querySelector('#pfLock')} : null")
        page.evaluate("window.Zan.closeProfile()")
        print("PROFILE_WEB:", pf)

        # 7. Общие (веб): экспорт/импорт кнопки
        page.evaluate("window.Zan.openSettings('general')")
        page.wait_for_timeout(400)
        gen = page.evaluate("({exp: !!document.getElementById('genExport'), wipe: !!document.getElementById('genWipe'), prompt: !!document.getElementById('genPrompt')})")
        print("GENERAL_WEB:", gen)

        # 8. Ошибки консоли (исключая фоновые)
        errs = [m.text for m in console_msgs if m.type == "error"]
        print("CONSOLE_ERRORS:", errs if errs else "нет")

        browser.close()

    print("PAGE_ERRORS:", problems if problems else "нет")
    return problems, errs

if __name__ == "__main__":
    p, e = run()
    sys.exit(1 if (p or any("TypeError" in x or "ReferenceError" in x for x in e) or any("uncaught" in x.lower() for x in e)) else 0)
