# -*- coding: utf-8 -*-
"""Проверка вьюпорта и мобильного главного экрана ZanAi на iPhone 11+ (симуляция чёлки/Dynamic Island)."""
import sys, os
from playwright.sync_api import sync_playwright

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

URL = "http://127.0.0.1:8123/index.html"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "shots")
os.makedirs(OUT, exist_ok=True)

UA = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 "
      "(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")

# (имя, ширина, высота, safe-top, safe-bottom, safe-left, safe-right, landscape)
DEVICES = [
    ("iphone11",          414, 896, 48, 34, 0, 0, False),
    ("iphone12-13",       390, 844, 47, 34, 0, 0, False),
    ("iphone14pro",       393, 852, 59, 34, 0, 0, False),
    ("iphone16promax",    440, 956, 62, 34, 0, 0, False),
    ("iphone11-landscape",896, 414, 0, 21, 48, 48, True),
    ("iphone16pm-landscape", 956, 440, 0, 21, 48, 48, True),
]

SAFE_CSS = """
:root {
  --safe-top: __ST__px !important;
  --safe-bottom: __SB__px !important;
  --safe-left: __SL__px !important;
  --safe-right: __SR__px !important;
}
"""

# Демо-сессии, чтобы «Последние чаты» выглядели как на референсе
SEED_JS = """
async () => {
  const Z = window.Zan;
  Z.state.sessions = [
    { id: 'sess_demo1', title: 'Идеи для проекта', messages: [
        { role: 'user', content: 'Давай подумаем над концепцией нового приложения' },
        { role: 'assistant', content: 'Давай подумаем над концепцией: начнём с аудитории и главной ценности.' }
      ], createdAt: Date.now() - 3600e3, updatedAt: Date.now() - 1200e3, mode: 'agent' },
    { id: 'sess_demo2', title: 'Создание изображения', messages: [
        { role: 'assistant', content: 'Вот что я сгенерировал для вас: неоновый город в стиле киберпанк.' }
      ], createdAt: Date.now() - 7200e3, updatedAt: Date.now() - 3000e3, mode: 'chat' }
  ];
  await Z.saveState();
  location.reload();
  return true;
}
"""

problems = []


def check(cond, msg):
    if not cond:
        problems.append(msg)


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    for name, w, h, st, sb, sl, sr, land in DEVICES:
        ctx = browser.new_context(viewport={"width": w, "height": h}, user_agent=UA,
                                  device_scale_factor=3, is_mobile=True, has_touch=True)
        try:
            ctx.grant_permissions(["gyroscope", "accelerometer"])
        except Exception:
            pass
        page = ctx.new_page()
        page.on("pageerror", lambda e, n=name: problems.append(f"{n}: PAGEERROR {e}"))
        page.goto(URL, wait_until="networkidle")
        page.wait_for_timeout(700)
        # Симулируем вырез
        safe = SAFE_CSS.replace("__ST__", str(st)).replace("__SB__", str(sb)).replace("__SL__", str(sl)).replace("__SR__", str(sr))
        page.add_style_tag(content=safe)
        page.wait_for_timeout(250)

        # Горизонтальное переполнение
        overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        check(overflow <= 1, f"{name}: горизонтальное переполнение {overflow}px")

        # Новый мобильный главный экран
        info = page.evaluate("""() => {
            const vis = (el) => !!(el && el.getClientRects().length);
            const mhome = document.getElementById('mhome');
            const desk = document.querySelector('.welcome-desk');
            const tabs = document.getElementById('mtabbar');
            const cards = document.querySelectorAll('.mh-card');
            const logo = document.getElementById('mhLogo');
            const rect = logo ? logo.getBoundingClientRect() : null;
            return {
              mhome: vis(mhome), desk: vis(desk), tabs: vis(tabs),
              cards: cards.length,
              logoTop: rect ? Math.round(rect.top) : -1,
              tabRect: tabs ? Math.round(tabs.getBoundingClientRect().bottom) : -1,
              vh: window.innerHeight
            };
        }""")
        if not land:
            check(info["mhome"], f"{name}: мобильный главный экран не виден")
            check(not info["desk"], f"{name}: десктопное приветствие видно на мобильном")
            check(info["tabs"], f"{name}: нижняя таб-панель не видна")
            check(info["cards"] == 4, f"{name}: карточек действий {info['cards']}, ожидалось 4")
            check(info["logoTop"] >= st - 2, f"{name}: логотип под вырезом (top={info['logoTop']}, safe-top={st})")
            check(info["tabRect"] <= info["vh"] + 1, f"{name}: таб-бар выходит за экран")

        page.screenshot(path=os.path.join(OUT, f"{name}-welcome.png"))

        # Демо-чаты в «Последних чатах» (только для портрета)
        if not land:
            page.evaluate(SEED_JS)
            page.wait_for_timeout(1200)
            page.add_style_tag(content=safe)
            page.wait_for_timeout(200)
            seeded = page.evaluate("""() => ({
                chats: document.querySelectorAll('.mh-chat').length,
                titles: Array.from(document.querySelectorAll('.mh-chat-top b')).map(e => e.textContent),
                previews: Array.from(document.querySelectorAll('.mh-chat-prev')).map(e => e.textContent)
            })""")
            check(seeded["chats"] == 2, f"{name}: последних чатов {seeded['chats']}, ожидалось 2")
            page.screenshot(path=os.path.join(OUT, f"{name}-welcome-seeded.png"))
            # прокрутка главного экрана вниз — карточки и последние чаты
            page.evaluate("document.getElementById('chatView').scrollTop = 99999")
            page.wait_for_timeout(350)
            page.screenshot(path=os.path.join(OUT, f"{name}-home-scrolled.png"))
            page.evaluate("document.getElementById('chatView').scrollTop = 0")

            # --- Гироскоп: наклон логотипа ---
            gy = page.evaluate("""async () => {
                const img = document.getElementById('mhLogoImg');
                const before = img.style.transform;
                if (window.Zan.enableGyro) await window.Zan.enableGyro();
                const fire = (beta, gamma) => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { beta, gamma }));
                fire(60, 0);            // нулевое положение
                await new Promise(r => setTimeout(r, 60));
                fire(45, 25);           // наклон вперёд-вправо
                await new Promise(r => setTimeout(r, 500));
                return { before, after: img.style.transform };
            }""")
            check(gy["after"] != gy["before"] and "rotate" in gy["after"],
                  f"{name}: гироскоп не наклоняет логотип ({gy})")
            page.screenshot(path=os.path.join(OUT, f"{name}-gyro.png"))
            gyro_cls = page.evaluate("document.getElementById('mhome').classList.contains('gyro-on')")
            check(gyro_cls, f"{name}: класс gyro-on не выставлен")

            # --- Табы: История открывает drawer ---
            page.click('#mtabbar [data-mtab="history"]')
            page.wait_for_timeout(350)
            sb_open = page.evaluate("({open: document.getElementById('sidebar').classList.contains('open'), bd: document.getElementById('sbBackdrop').classList.contains('show'), items: document.querySelectorAll('#sessionList .session-item').length})")
            check(sb_open["open"] and sb_open["bd"], f"{name}: История не открывает меню")
            check(sb_open["items"] == 2, f"{name}: в истории {sb_open['items']} чатов, ожидалось 2")
            page.screenshot(path=os.path.join(OUT, f"{name}-drawer.png"))

            # Избранное: фильтр пуст, затем звёздочка добавляет чат
            page.click('#sbShowAll') if page.query_selector('#sbShowAll') else None
            page.wait_for_timeout(200)
            page.click('#mtabbar [data-mtab="fav"]') if False else None
            page.evaluate("document.getElementById('sbBackdrop').click()")
            page.wait_for_timeout(250)
            page.click('#mtabbar [data-mtab="fav"]')
            page.wait_for_timeout(300)
            fav_txt = page.evaluate("(document.querySelector('#sessionList')||{}).textContent || ''")
            check("Избранных чатов пока нет" in fav_txt, f"{name}: пустое избранное без подсказки")
            page.screenshot(path=os.path.join(OUT, f"{name}-fav-empty.png"))
            # показать все и добавить в избранное
            page.click('#sbShowAll')
            page.wait_for_timeout(250)
            page.click('#sessionList .session-item [data-sact="favorite"]')
            page.wait_for_timeout(350)
            page.evaluate("document.getElementById('sbBackdrop').click()")
            page.wait_for_timeout(250)
            page.click('#mtabbar [data-mtab="fav"]')
            page.wait_for_timeout(300)
            fav_items = page.evaluate("document.querySelectorAll('#sessionList .session-item').length")
            check(fav_items == 1, f"{name}: в избранном {fav_items} чатов, ожидалось 1")
            page.screenshot(path=os.path.join(OUT, f"{name}-fav.png"))
            page.evaluate("document.getElementById('sbBackdrop').click()")
            page.wait_for_timeout(250)

            # --- Профиль ---
            page.click('#mtabbar [data-mtab="profile"]')
            page.wait_for_timeout(400)
            pf = page.evaluate("!document.getElementById('profileModal').hidden")
            check(pf, f"{name}: таб Профиль не открывает профиль")
            page.evaluate("window.Zan.closeProfile()")
            page.wait_for_timeout(200)

            # --- Открытие чата из «Последних чатов» ---
            page.click('.mh-chat')
            page.wait_for_timeout(400)
            chat_state = page.evaluate("""() => ({
                home: document.getElementById('app').classList.contains('is-home'),
                welcomeHidden: document.getElementById('welcome').hidden,
                msgVisible: !document.getElementById('messages').hidden,
                msgs: document.querySelectorAll('#messages .msg').length,
                tabs: !!document.getElementById('mtabbar').getClientRects().length,
                composer: !!document.getElementById('composer').getClientRects().length,
                topbar: !!document.getElementById('topbar').getClientRects().length
            })""")
            check(not chat_state["home"] and chat_state["welcomeHidden"] and chat_state["msgVisible"] and chat_state["msgs"] == 2,
                  f"{name}: чат не открылся из последних чатов: {chat_state}")
            check(not chat_state["tabs"] and chat_state["composer"] and chat_state["topbar"],
                  f"{name}: раскладка чата неверна: {chat_state}")
            page.screenshot(path=os.path.join(OUT, f"{name}-chat.png"))
            # Гамбургер в топбаре открывает меню
            page.click('#btnMenuTop')
            page.wait_for_timeout(300)
            check(page.evaluate("document.getElementById('sidebar').classList.contains('open')"),
                  f"{name}: гамбургер в топбаре не открывает меню")
            # выбираем второй чат → drawer закрывается
            page.click('#sessionList .session-item:nth-child(2)')
            page.wait_for_timeout(350)
            check(not page.evaluate("document.getElementById('sidebar').classList.contains('open')"),
                  f"{name}: выбор чата не закрывает меню")
            # возврат на главную по табу
            page.click('#mtabbar [data-mtab="home"]') if page.query_selector('#mtabbar [data-mtab="home"]') and page.evaluate("!!document.getElementById('mtabbar').getClientRects().length") else page.evaluate("window.Zan.chatNew(true)")
            page.wait_for_timeout(400)
            check(page.evaluate("document.getElementById('app').classList.contains('is-home')"),
                  f"{name}: возврат на главную не сработал")

        # Настройки: заголовок не под вырезом (в портрете)
        if not land:
            page.evaluate("window.Zan.openSettings('providers')")
            page.wait_for_timeout(500)
            head_top = page.evaluate("""() => {
                const h = document.querySelector('.settings-head');
                return h ? Math.round(h.getBoundingClientRect().top) : -1;
            }""")
            check(head_top >= st - 2, f"{name}: settings-head на {head_top}px, выше safe-top ({st}px)")
            page.screenshot(path=os.path.join(OUT, f"{name}-settings.png"))
            page.evaluate("window.Zan.closeSettings && window.Zan.closeSettings()")

        print(f"{name}: {w}x{h} safe(t{st} b{sb} l{sl} r{sr}) | overflow={overflow} | home={info['mhome']} tabs={info['tabs']} cards={info['cards']} logoTop={info['logoTop']}")
        ctx.close()
    browser.close()

print()
if problems:
    print("ПРОБЛЕМЫ:")
    for pr in problems:
        print(" -", pr)
else:
    print("Проблем не найдено.")
sys.exit(1 if problems else 0)
