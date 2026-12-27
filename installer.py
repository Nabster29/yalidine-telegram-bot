"""Configuration du bot Yalidine : pose les questions, teste les clés, crée .env et lance le bot."""
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ENV = os.path.join(HERE, ".env")
DEFAULTS = {"TELEGRAM_BOT_TOKEN": "", "OWNER_ID": "", "YALIDINE_API_ID": "", "YALIDINE_API_TOKEN": "",
            "FROM_WILAYA_ID": "", "PARCEL_WEIGHT_KG": "1", "PARCEL_LENGTH_CM": "20",
            "PARCEL_WIDTH_CM": "20", "PARCEL_HEIGHT_CM": "10", "CHECK_MINUTES": "20"}

try:
    import requests
except ImportError:
    print("Installation d'un composant, patientez...")
    subprocess.check_call([sys.executable, "-m", "pip", "install", "-q", "requests"])
    import requests


def read_env():
    cfg = dict(DEFAULTS)
    if os.path.exists(ENV):
        with open(ENV, encoding="utf-8-sig") as f:
            for line in f:
                if "=" in line and not line.lstrip().startswith("#"):
                    k, v = line.split("=", 1)
                    cfg[k.strip()] = v.strip().strip("\"'")
    return cfg


def write_env(cfg):
    with open(ENV, "w", encoding="utf-8") as f:
        f.writelines(f"{k}={v}\n" for k, v in cfg.items())


def ask(text):
    return input(text + "\n> ").strip().strip("\"'")


def tg(token, method, **data):
    # Jamais le texte de l'erreur : l'adresse contient le token
    try:
        return requests.post(f"https://api.telegram.org/bot{token}/{method}", json=data, timeout=40).json()
    except (requests.RequestException, ValueError):
        return {"ok": False, "error_code": 0}


def telegram_step(cfg):
    while True:
        if not cfg["TELEGRAM_BOT_TOKEN"]:
            cfg["TELEGRAM_BOT_TOKEN"] = ask("\n[1/4] Collez le token Telegram (clic droit pour coller), puis Entrée")
        r = tg(cfg["TELEGRAM_BOT_TOKEN"], "getMe")
        if r.get("ok"):
            print("OK : bot @" + r["result"]["username"])
            return r["result"]["username"]
        if r.get("error_code") == 0:
            input("Pas de connexion à Telegram. Vérifiez internet, puis Entrée pour réessayer.")
        else:
            print("Telegram refuse ce token.")
            cfg["TELEGRAM_BOT_TOKEN"] = ""


def yalidine_step(cfg):
    while True:
        if not cfg["YALIDINE_API_ID"]:
            cfg["YALIDINE_API_ID"] = ask("\n[2/4] Collez l'API ID Yalidine, puis Entrée")
        if not cfg["YALIDINE_API_TOKEN"]:
            cfg["YALIDINE_API_TOKEN"] = ask("\n[3/4] Collez l'API TOKEN Yalidine, puis Entrée")
        try:
            r = requests.get("https://api.yalidine.app/v1/wilayas/", params={"page_size": 1000}, timeout=30,
                             headers={"X-API-ID": cfg["YALIDINE_API_ID"], "X-API-TOKEN": cfg["YALIDINE_API_TOKEN"]})
            if r.status_code == 200:
                print("OK : connexion Yalidine réussie")
                return {str(w["id"]): w["name"] for w in r.json()["data"]}
            code = r.status_code
        except (requests.RequestException, ValueError, KeyError) as e:
            code = type(e).__name__
        if code in (400, 401, 403):
            print(f"Yalidine refuse ces clés ({code}). Recommencez avec l'API ID et le token.")
            cfg["YALIDINE_API_ID"] = cfg["YALIDINE_API_TOKEN"] = ""
        else:
            input(f"Yalidine ne répond pas correctement ({code}). Entrée pour réessayer.")


def wilaya_step(cfg, wilayas):
    while True:
        n = ask("\n[4/4] Numéro de la wilaya d'où vous expédiez (ex. 16 pour Alger)")
        n = str(int(n)) if n.isdecimal() else n
        if n in wilayas:
            cfg["FROM_WILAYA_ID"] = n
            print("OK : " + wilayas[n])
            return
        print("Numéro inconnu.")


def owner_step(cfg, username):
    token = cfg["TELEGRAM_BOT_TOKEN"]
    tg(token, "deleteWebhook")  # libère le bot s'il était relié à un ancien programme
    offset = 0
    for u in tg(token, "getUpdates", offset=-1).get("result", []):  # ignore les anciens messages
        offset = u["update_id"] + 1
    print(f"\nDernière étape : sur Telegram, ouvrez @{username} et envoyez-lui : bonjour")
    while True:
        r = tg(token, "getUpdates", offset=offset, timeout=20)
        if r.get("error_code") == 409:
            print("Un ancien programme utilise encore ce bot. Arrêtez-le ; je réessaie...")
        if not r.get("ok"):
            time.sleep(5)
        for u in r.get("result", []):
            offset = u["update_id"] + 1
            m = u.get("message") or {}
            if m.get("chat", {}).get("type") != "private":
                continue
            who = m["from"]
            name = who.get("first_name", "") + (f" (@{who['username']})" if who.get("username") else "")
            if ask(f"Message reçu de {name}. C'est bien vous ? (o/n)").lower().startswith("o"):
                cfg["OWNER_ID"] = str(who["id"])
                tg(token, "getUpdates", offset=offset)
                return


def main():
    print("=== Configuration du bot Yalidine ===")
    cfg = read_env()
    username = telegram_step(cfg)
    wilayas = yalidine_step(cfg)
    wilaya_step(cfg, wilayas)
    write_env(cfg)
    owner_step(cfg, username)
    write_env(cfg)
    os.system("cls" if os.name == "nt" else "clear")  # efface les clés de l'écran
    print("Tout est prêt. Le bot démarre : laissez cette fenêtre ouverte.")
    print("Envoyez /start à votre bot. Pour relancer plus tard : py bot.py\n")
    subprocess.call([sys.executable, os.path.join(HERE, "bot.py")], cwd=HERE)


if __name__ == "__main__":
    try:
        main()
    except (KeyboardInterrupt, EOFError):
        print("\nArrêté.")
