"""Nabster Delivery : application PC pour le bot Telegram Yalidine.

L'interface (ui.html) s'ouvre dans une fenêtre Edge ou Chrome sans barre d'adresse.
Elle parle à ce programme par un petit serveur limité à ce PC (127.0.0.1), protégé par un code
aléatoire différent à chaque lancement. Les clés ne sont jamais renvoyées à l'interface.
"""
import hmac
import json
import os
import re
import secrets
import shutil
import sqlite3
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import requests

import bot

NAME, PORT = "Nabster Delivery", 47615
RES = getattr(sys, "_MEIPASS", bot.HERE)
KEYS = ("TELEGRAM_BOT_TOKEN", "YALIDINE_API_ID", "YALIDINE_API_TOKEN", "GEMINI_API_KEY")
NUMBERS = {"OWNER_ID": ("", "Numéro Telegram"), "FROM_WILAYA_ID": ("16", "Wilaya d'expédition"),
           "PARCEL_WEIGHT_KG": ("1", "Poids"), "PARCEL_LENGTH_CM": ("20", "Longueur"),
           "PARCEL_WIDTH_CM": ("20", "Largeur"), "PARCEL_HEIGHT_CM": ("10", "Hauteur"),
           "CHECK_MINUTES": ("20", "Fréquence de vérification")}
GEMINI_FR = {"key": "Gemini refuse cette clé.", "quota": "Limite gratuite de Gemini atteinte. Réessayez plus tard.",
             "network": "Gemini ne répond pas. Réessayez.", "bad": "Gemini n'a pas compris le message."}
FRENCH = [("تعذر الاتصال", "Connexion à Yalidine impossible. Vérifiez internet."),
          ("تجاوزت حد", "Limite de requêtes Yalidine atteinte. Réessayez plus tard."),
          ("المفتاح", "Yalidine refuse les clés. Vérifiez-les dans Réglages."),
          ("خطأ في خادم", "Le serveur Yalidine a un problème. Réessayez plus tard."),
          ("FROM_WILAYA_ID", "Le numéro de wilaya d'expédition est incorrect (Réglages).")]


class UserError(Exception):
    """Message à montrer tel quel."""


def french(msg):
    msg = str(msg)
    for key, text in FRENCH:
        if key in msg:
            return text
    detail = msg.split(":", 1)[1].strip() if ":" in msg else ""
    return "Yalidine a refusé la demande." + (f" {detail}" if detail else "")


def tg_call(token, method, **data):
    # Jamais le texte de l'erreur : l'adresse contient le token
    try:
        return requests.post(f"https://api.telegram.org/bot{token}/{method}", json=data, timeout=40).json()
    except (requests.RequestException, ValueError):
        return {"ok": False, "error_code": 0}


def slim(rows, *keys):
    return [{k: r[k] for k in keys} for r in rows]


class Core:
    """Tout ce que l'interface peut demander : chaque méthode api_xxx est une action."""

    def __init__(self):
        self.lock = threading.RLock()  # une seule action Yalidine à la fois
        self.svc = None
        self.stop = self.thread = None
        self.state, self.message, self.last_log, self.rev = "stopped", "Le bot est arrêté.", "", 0
        bot.LISTENERS.append(self.on_event)

    # ---------- bot ----------
    def configured(self):
        return all((bot.TG_TOKEN, bot.OWNER_ID, bot.Y_ID, bot.Y_TOKEN))

    def set(self, state, message):
        self.state, self.message = state, message

    def on_event(self, kind, text):
        if kind == "parcels":
            self.rev += 1
        if threading.current_thread() is not self.thread or self.stop.is_set():
            return
        if kind == "log":
            self.last_log = text
        elif kind == "online":
            self.last_log = ""
            self.set("online", "Il reçoit vos commandes tant que cette fenêtre reste ouverte ou réduite.")
        elif kind == "offline":
            if " 409 " in self.last_log:
                self.set("blocked", "Ce bot tourne déjà ailleurs. Fermez l'autre programme.")
            elif " 401 " in self.last_log or " 404 " in self.last_log:
                self.set("blocked", "Telegram refuse le token. Remplacez-le dans Réglages.")
            else:
                self.set("offline", "Pas de connexion à Telegram. Nouvel essai en cours.")

    def api_startBot(self):
        if self.thread and not self.stop.is_set():
            return self.api_getBotState()
        if not self.configured():
            raise UserError("Remplissez d'abord les réglages.")
        self.stop = stop = threading.Event()
        self.set("connecting", "Connexion à Telegram...")

        def go():
            try:
                bot.Bot().run(stop)
            except Exception as e:
                if not stop.is_set():
                    stop.set()
                    self.set("stopped", f"Le bot s'est arrêté ({type(e).__name__}).")
        self.thread = threading.Thread(target=go, daemon=True)
        self.thread.start()
        return self.api_getBotState()

    def api_stopBot(self):
        if self.stop:
            self.stop.set()
        self.set("stopped", "Le bot est arrêté.")
        return self.api_getBotState()

    def api_getBotState(self):
        return {"state": self.state, "message": self.message, "rev": self.rev,
                "configured": self.configured(), "gemini": bool(bot.GEMINI_KEY)}

    # ---------- colis ----------
    def service(self):
        if self.svc is None:
            if not (bot.Y_ID and bot.Y_TOKEN):
                raise UserError("Ajoutez d'abord vos clés Yalidine dans Réglages.")
            self.svc = bot.Bot()
        return self.svc

    def api_listParcels(self):
        if not os.path.exists(bot.DB_PATH):
            return []
        db = sqlite3.connect(bot.DB_PATH)
        try:
            rows = db.execute("SELECT tracking,name,product,price,status,created FROM parcels ORDER BY created DESC").fetchall()
        except sqlite3.OperationalError:
            return []
        finally:
            db.close()
        return [dict(zip(("tracking", "name", "product", "price", "status", "created"), r)) for r in rows]

    def api_refreshStatuses(self):
        with self.lock:
            self.service().check()
        return self.api_listParcels()

    def api_openLabel(self, tracking):
        with self.lock:
            rows = self.service().y.parcels(tracking=str(tracking))
        url = str(rows[0].get("label") or "") if rows else ""
        if not url.startswith("https://"):
            raise UserError("Yalidine ne donne pas d'étiquette pour ce colis.")
        webbrowser.open(url)

    def api_removeParcel(self, tracking):
        """Retire le colis de la liste de ce PC seulement : rien n'est supprimé chez Yalidine."""
        db = sqlite3.connect(bot.DB_PATH)
        try:
            with db:
                db.execute("DELETE FROM parcels WHERE tracking=?", (str(tracking),))
        finally:
            db.close()
        self.rev += 1
        return self.api_listParcels()

    # ---------- commande ----------
    def api_getWilayas(self):
        with self.lock:
            return slim(self.service().y.wilayas(), "id", "name")

    def api_getCommunes(self, wilaya):
        with self.lock:
            return slim(self.service().y.communes(int(wilaya)), "id", "name")

    def api_getCenters(self, wilaya):
        with self.lock:
            return slim(self.service().y.centers(int(wilaya)), "id", "name", "commune_id", "commune_name")

    def api_getFee(self, wilaya, commune, desk):
        with self.lock:
            return self.service().y.fee(int(wilaya), int(commune), bool(desk))

    def api_parseMessage(self, text):
        if not bot.GEMINI_KEY:
            raise UserError("Ajoutez d'abord votre clé Gemini dans Réglages.")
        o, missing = bot.ai_order(str(text))
        if not o:
            raise UserError("Aucun numéro de téléphone algérien dans ce message.")
        w = c = None
        with self.lock:
            y = self.service().y
            w = bot.find_wilaya(o["wilaya_q"], y.wilayas()) if o["wilaya_q"] else None
            if w and o["commune_q"]:
                c = next((c for c in y.communes(w["id"]) if bot.norm(c["name"]) == bot.norm(o["commune_q"])), None)
        return {"name": o["name"], "phone": o["phone"], "wilaya": w and w["id"], "commune": c and c["id"],
                "commune_text": o["commune_q"], "address": o["address"], "product": o["product"],
                "price": o["price"], "desk": o["desk"], "missing": missing, "price_check": o["price_check"]}

    def api_createParcel(self, order):
        def text(k):
            return " ".join(str(order.get(k) or "").split())[:200]
        name, product, phone = text("name"), text("product"), bot.clean_phone(str(order.get("phone") or ""))
        price, desk = order.get("price"), bool(order.get("desk"))
        if not name or not product:
            raise UserError("Le nom et le produit sont obligatoires.")
        if not phone:
            raise UserError("Téléphone incorrect.")
        if type(price) is not int or not 0 <= price <= 150000:
            raise UserError("Le prix doit être entre 0 et 150000 DA.")
        with self.lock:
            b = self.service()
            w = next((w for w in b.y.wilayas() if w["id"] == order.get("wilaya")), None)
            if not w:
                raise UserError("Choisissez la wilaya.")
            o = {"name": name, "phone": phone, "wilaya": {"id": w["id"], "name": w["name"]}, "product": product,
                 "price": price, "desk": desk, "free": bool(order.get("free")), "address": "" if desk else text("address")}
            if desk:
                c = next((c for c in b.y.centers(w["id"]) if c["id"] == order.get("center")), None)
                if not c:
                    raise UserError("Choisissez le bureau.")
                o["center"] = {"id": c["id"], "name": c["name"]}
                o["commune"] = {"id": c["commune_id"], "name": c["commune_name"]}
            else:
                c = next((c for c in b.y.communes(w["id"]) if c["id"] == order.get("commune")), None)
                if not c:
                    raise UserError("Choisissez la commune.")
                o["commune"] = {"id": c["id"], "name": c["name"]}
            state, res = b.submit(b.new_draft(o), o)
        if state == "done":
            return {"state": "done", "tracking": res["tracking"]}
        if state == "unknown":
            return {"state": "unknown", "message": res}
        return {"state": "error", "message": french(res)}

    # ---------- réglages ----------
    def api_getSettings(self):
        f = bot.read_env_file()
        return {"keys": {k: bool(f.get(k)) for k in KEYS},
                "values": {k: f.get(k) or d for k, (d, _) in NUMBERS.items()}}

    def api_detectOwner(self, token=""):
        token = str(token or "").strip() or bot.TG_TOKEN
        if not token:
            raise UserError("Mettez d'abord le token Telegram.")
        self.api_stopBot()
        if not tg_call(token, "getMe").get("ok"):
            raise UserError("Telegram refuse ce token, ou internet est coupé.")
        tg_call(token, "deleteWebhook")
        offset, end = 0, time.time() + 60
        for u in tg_call(token, "getUpdates", offset=-1).get("result", []):
            offset = u["update_id"] + 1
        while time.time() < end:
            r = tg_call(token, "getUpdates", offset=offset, timeout=10)
            if not r.get("ok"):
                time.sleep(3)
            for u in r.get("result", []):
                offset = u["update_id"] + 1
                m = u.get("message") or {}
                if m.get("chat", {}).get("type") == "private":
                    tg_call(token, "getUpdates", offset=offset)
                    who = m["from"]
                    return {"id": str(who["id"]), "name": who.get("first_name", "") +
                            (f" (@{who['username']})" if who.get("username") else "")}
        raise UserError("Aucun message reçu. Cliquez sur Détecter pour réessayer.")

    def api_saveSettings(self, keys, values, remove_gemini=False):
        old = bot.read_env_file()
        new = {k: str(keys.get(k) or "").strip() or old.get(k, "") for k in KEYS}
        if remove_gemini:
            new["GEMINI_API_KEY"] = ""
        if any(re.search(r"\s", v) for v in new.values()):
            raise UserError("Une clé contient un espace ou un retour à la ligne. Recopiez-la.")
        for k in KEYS[:3]:
            if not new[k]:
                raise UserError("Il manque une clé Telegram ou Yalidine.")
        for k, (_, label) in NUMBERS.items():
            new[k] = str(values.get(k) or "").strip()
            if not re.fullmatch(r"[1-9][0-9]{0,18}", new[k]):
                raise UserError(f"{label} : écrivez un nombre.")
        r = tg_call(new["TELEGRAM_BOT_TOKEN"], "getMe")
        if not r.get("ok"):
            raise UserError("Telegram refuse ce token." if r.get("error_code") else "Pas de connexion à Telegram.")
        try:
            r = requests.get("https://api.yalidine.app/v1/wilayas/", params={"page_size": 1000}, timeout=30, headers={
                "X-API-ID": new["YALIDINE_API_ID"], "X-API-TOKEN": new["YALIDINE_API_TOKEN"]})
            ids = [str(w["id"]) for w in r.json()["data"]] if r.status_code == 200 else None
        except (requests.RequestException, ValueError, KeyError):
            raise UserError("Yalidine ne répond pas. Réessayez.")
        if ids is None:
            raise UserError("Yalidine refuse ces clés." if r.status_code in (400, 401, 403)
                            else f"Yalidine ne répond pas correctement ({r.status_code}).")
        if new["FROM_WILAYA_ID"] not in ids:
            raise UserError("Wilaya d'expédition inconnue.")
        if new["GEMINI_API_KEY"] and new["GEMINI_API_KEY"] != old.get("GEMINI_API_KEY"):
            bot.gemini("Test: Ali, Oran, sac, 1000", new["GEMINI_API_KEY"])
        self.api_stopBot()
        with self.lock:
            tmp = bot.ENV_PATH + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                f.writelines(f"{k}={v}\n" for k, v in {**old, **new}.items())
            os.replace(tmp, bot.ENV_PATH)
            bot.configure()
            self.svc = None  # recréé avec les nouvelles clés
        return self.api_startBot()

    def call(self, name, args):
        fn = getattr(self, "api_" + name, None)
        if fn is None:
            raise UserError("Action inconnue.")
        try:
            return fn(*args)
        except UserError:
            raise
        except bot.GeminiError as e:
            raise UserError(GEMINI_FR[str(e)])
        except bot.YalidineError as e:
            raise UserError(french(e))
        except Exception as e:
            bot.emit("log", f"Erreur {name}: {type(e).__name__}")
            raise UserError(f"Erreur inattendue ({type(e).__name__}).")


class Window:
    """Ouvre la fenêtre et sait quand elle est fermée."""

    def __init__(self, url):
        self.url, self.procs, self.clients = url, [], 0
        self.left, self.bye = time.time(), False

    @staticmethod
    def browser():
        if os.name != "nt":
            return os.environ.get("NABSTER_BROWSER") or shutil.which("chromium") or shutil.which("google-chrome")
        roots = [os.environ.get(v) for v in ("ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA")]
        for rel in (r"Microsoft\Edge\Application\msedge.exe", r"Google\Chrome\Application\chrome.exe"):
            for root in filter(None, roots):
                if os.path.exists(os.path.join(root, rel)):
                    return os.path.join(root, rel)

    def open(self):
        exe = self.browser()
        if not exe:
            return webbrowser.open(self.url)
        profile = os.path.join(os.environ.get("LOCALAPPDATA") or os.path.expanduser("~/.cache"), NAME, "fenetre")
        self.procs.append(subprocess.Popen([
            exe, f"--app={self.url}", f"--user-data-dir={profile}", "--window-size=1180,780", "--no-first-run",
            "--no-default-browser-check", "--disable-sync", "--disable-background-mode", "--disable-extensions",
            "--disable-features=msSleepingTabs,Translate", *os.environ.get("NABSTER_FLAGS", "").split()]))

    def closed(self):
        if self.clients:
            return False
        gone = bool(self.procs) and all(p.poll() is not None for p in self.procs)
        # Sans signe clair de fermeture, on garde le bot en marche
        return time.time() - self.left > (6 if self.bye else 20) and (self.bye or gone)


def handler(core, window, token, page):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, *_):
            pass

        def reply(self, code, body=b"", kind="application/json"):
            self.send_response(code)
            self.send_header("Content-Type", kind + "; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("X-Frame-Options", "DENY")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; "
                             "style-src 'unsafe-inline'; img-src data:; connect-src 'self'; frame-ancestors 'none'")
            self.end_headers()
            self.wfile.write(body)

        def local(self):
            return self.headers.get("Host") == f"127.0.0.1:{PORT}"

        def allowed(self):
            return self.local() and hmac.compare_digest((self.headers.get("X-Token") or "").encode(), token.encode())

        def do_GET(self):
            if self.path == "/" and self.local():
                return self.reply(200, page, "text/html")
            if self.path == "/live" and self.allowed():
                return self.live()
            self.reply(404)

        def live(self):
            """Connexion tenue ouverte : envoie l'état du bot et montre que la fenêtre existe."""
            window.clients += 1
            window.bye = False
            self.close_connection = True
            try:
                self.send_response(200)
                self.send_header("Content-Type", "application/x-ndjson")
                self.send_header("Cache-Control", "no-store")
                self.send_header("Connection", "close")
                self.end_headers()
                last, sent = None, 0
                while True:
                    now = json.dumps(core.api_getBotState())
                    if now != last or time.time() - sent > 3:
                        self.wfile.write(now.encode() + b"\n")
                        self.wfile.flush()
                        last, sent = now, time.time()
                    time.sleep(.4)
            except OSError:
                pass
            finally:
                window.clients -= 1
                window.left = time.time()

        def do_POST(self):
            size = int(self.headers.get("Content-Length") or 0)
            raw = self.rfile.read(size) if 0 <= size <= 100_000 else b""
            if self.path == "/focus" and self.local() and self.headers.get("X-Nabster") == "1":
                window.open()
                return self.reply(200, b'{"app":"nabster"}')
            if self.path == "/bye" and self.local() and hmac.compare_digest(raw, token.encode()):
                window.bye = True
                return self.reply(204)
            if not (self.path.startswith("/api/") and self.allowed()):
                return self.reply(403)
            try:
                args = json.loads(raw or b"[]")
                if not isinstance(args, list):
                    raise UserError("Demande incorrecte.")
                code, out = 200, {"result": core.call(self.path[5:], args)}
            except (UserError, ValueError) as e:
                code, out = 400, {"error": str(e) if isinstance(e, UserError) else "Demande incorrecte."}
            self.reply(code, json.dumps(out, ensure_ascii=False).encode())
    return Handler


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = os.name != "nt"  # sous Windows, cela permettrait deux programmes sur le même port

    def handle_error(self, *_):
        pass


def alert(text):
    if os.name == "nt":
        import ctypes
        ctypes.windll.user32.MessageBoxW(None, text, NAME, 0x40)
    else:
        print(text)


def main():
    token = secrets.token_urlsafe(24)
    core, window = Core(), Window(f"http://127.0.0.1:{PORT}/#{token}")
    with open(os.path.join(RES, "ui.html"), "rb") as f:
        page = f.read()
    try:
        server = Server(("127.0.0.1", PORT), handler(core, window, token, page))
    except OSError:
        try:  # déjà lancée : on demande à l'autre d'ouvrir sa fenêtre
            opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
            opener.open(urllib.request.Request(f"http://127.0.0.1:{PORT}/focus", b"", {"X-Nabster": "1"}), timeout=5)
        except (OSError, ValueError):
            alert("L'application est déjà ouverte. Fermez l'ancienne version, puis recommencez.")
        return
    threading.Thread(target=server.serve_forever, daemon=True).start()
    if core.configured():
        core.api_startBot()
    window.open()
    while not window.closed():
        time.sleep(1)
    core.api_stopBot()


if __name__ == "__main__":
    main()
