# -*- coding: utf-8 -*-
"""ZanAi — локальный предпросмотр для iPhone.

Сервит корень проекта (site лежит в корне: index.html, css/, js/ …)
на 0.0.0.0:8123 и печатает QR-код с LAN-адресом, чтобы быстро открыть
сайт с iPhone (в одной Wi-Fi сети).
"""

import http.server
import os
import socket
import sys
import threading
import time

# Windows-консоль часто в cp1251 — переключаем вывод на UTF-8, чтобы
# эмодзи/стрелки/QR-символы не роняли сервер.
try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

PORT = 8123
# Сайт лежит в корне проекта (index.html здесь же), сервим корень.
ROOT = os.path.dirname(os.path.abspath(__file__))


def get_lan_ips():
    ips = set()
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ips.add(s.getsockname()[0])
        s.close()
    except Exception:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if not ip.startswith("127.") and not ip.startswith("169.254."):
                ips.add(ip)
    except Exception:
        pass
    return sorted(ips)


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, fmt, *args):
        try:
            sys.stdout.write("  %s\n" % (fmt % args))
            sys.stdout.flush()
        except Exception:
            pass


def print_qr(url):
    try:
        import qrcode
        qr = qrcode.QRCode(border=1)
        qr.add_data(url)
        qr.make(fit=True)
        qr.print_ascii(tty=False)
        print()
    except Exception as e:
        print("  (QR в консоль не вывелся: %s)" % e)
    try:
        import qrcode.image.pil  # noqa
        img = qrcode.make(url)
        png = os.path.join(os.path.dirname(os.path.abspath(__file__)), "preview-qr.png")
        img.save(png)
        print("  QR также сохранён в файл: %s" % png)
    except Exception:
        pass


def main():
    os.chdir(ROOT)
    srv = http.server.ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    thread = threading.Thread(target=srv.serve_forever, daemon=True)
    thread.start()

    ips = get_lan_ips()
    print("=" * 62)
    print("  ZanAi — локальный предпросмотр (Ctrl+C для остановки)")
    print("  Компьютер : http://127.0.0.1:%d" % PORT)
    if ips:
        for ip in ips:
            print("  iPhone    : http://%s:%d   (та же Wi-Fi сеть)" % (ip, PORT))
        print()
        print("  Откройте с iPhone адрес выше либо отсканируйте QR:")
        print()
        print_qr("http://%s:%d" % (ips[0], PORT) if ips else "http://localhost:%d" % PORT)
        print()
        print('  Совет: в Safari «Поделиться» → «На экран "Домой"» —' )
        print("  ZanAi установится как приложение с офлайн-режимом.")
    print("=" * 62)
    print()

    try:
        while True:
            time.sleep(3600)
    except KeyboardInterrupt:
        srv.shutdown()
        print("\n  Остановлено.")


if __name__ == "__main__":
    main()
