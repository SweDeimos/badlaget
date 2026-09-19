#!/usr/bin/env python3
"""
Badlaget backend — one process, one container:
  - runs the scrape loop (scrape.py) on a background thread, writing
    /data/data.json (served as a static file)
  - serves the static frontend from /site
  - a tiny JSON API for Web Push subscribe + VAPID public key
  - sends a push notification when Hefner/Ehrborg's flag turns green

Only third-party dependency: pywebpush (for VAPID signing + push encryption).
"""
import json
import os
import threading
import time
import sys
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse

import scrape

SITE_DIR = os.environ.get("SITE_DIR", "/site")
DATA_DIR = os.environ.get("DATA_DIR", "/data")
SUBSCRIPTIONS_PATH = os.path.join(DATA_DIR, "subscriptions.json")
VAPID_PRIVATE_KEY_PATH = os.path.join(DATA_DIR, "vapid_private_key.pem")
VAPID_PUBLIC_KEY_PATH = os.path.join(DATA_DIR, "vapid_public_key.txt")
VAPID_CONTACT = os.environ.get("VAPID_CONTACT_EMAIL", "mailto:admin@localhost")
PORT = int(os.environ.get("PORT", "8080"))
WATCH_HOME_IDS = ["hefner", "ehrborg"]

_subs_lock = threading.Lock()
_previous_flag_levels = {}


# --- VAPID keypair: generate once, persist to the data volume -------------
def ensure_vapid_keys():
    os.makedirs(DATA_DIR, exist_ok=True)
    if os.path.exists(VAPID_PRIVATE_KEY_PATH) and os.path.exists(VAPID_PUBLIC_KEY_PATH):
        return
    import base64
    from py_vapid import Vapid02
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat

    vapid = Vapid02()
    # py-vapid 1.9.0 passes the curve class instead of an instance.
    vapid.private_key = ec.generate_private_key(ec.SECP256R1())
    vapid.save_key(VAPID_PRIVATE_KEY_PATH)

    # Browsers want the raw uncompressed EC point (65 bytes), base64url,
    # not the PEM/SPKI format save_public_key() writes.
    raw_point = vapid.public_key.public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)
    public_str = base64.urlsafe_b64encode(raw_point).rstrip(b"=").decode("ascii")
    with open(VAPID_PUBLIC_KEY_PATH, "w") as f:
        f.write(public_str)
    print("[push] generated new VAPID keypair", file=sys.stderr)


def read_public_key():
    with open(VAPID_PUBLIC_KEY_PATH) as f:
        return f.read().strip()


def load_subscriptions():
    if not os.path.exists(SUBSCRIPTIONS_PATH):
        return []
    with open(SUBSCRIPTIONS_PATH) as f:
        return json.load(f)


def save_subscriptions(subs):
    tmp = SUBSCRIPTIONS_PATH + ".tmp"
    with open(tmp, "w") as f:
        json.dump(subs, f)
    os.replace(tmp, SUBSCRIPTIONS_PATH)


def add_subscription(sub):
    with _subs_lock:
        subs = load_subscriptions()
        if not any(s.get("endpoint") == sub.get("endpoint") for s in subs):
            subs.append(sub)
            save_subscriptions(subs)


def remove_subscription(endpoint):
    with _subs_lock:
        subs = load_subscriptions()
        subs = [s for s in subs if s.get("endpoint") != endpoint]
        save_subscriptions(subs)


def send_push_to_all(title, body, url="./"):
    from pywebpush import webpush, WebPushException

    subs = load_subscriptions()
    if not subs:
        return
    payload = json.dumps({"title": title, "body": body, "url": url})
    for sub in subs:
        try:
            webpush(
                subscription_info=sub,
                data=payload,
                vapid_private_key=VAPID_PRIVATE_KEY_PATH,
                vapid_claims={"sub": VAPID_CONTACT},
            )
        except WebPushException as e:
            status = getattr(e.response, "status_code", None)
            print(f"[push] send failed ({status}): {e}", file=sys.stderr)
            if status in (404, 410):
                remove_subscription(sub.get("endpoint"))


def check_flag_transitions(data):
    global _previous_flag_levels
    for home_id in WATCH_HOME_IDS:
        entry = data["beaches"].get(home_id)
        if not entry:
            continue
        level = entry["flag"]["level"]
        prev = _previous_flag_levels.get(home_id)
        if prev is not None and prev != "green" and level == "green":
            send_push_to_all(
                title="Grön flagg! 🟢",
                body=f"{entry['name']}: {entry['flag']['text']}",
            )
        _previous_flag_levels[home_id] = level


# --- Scrape loop (background thread) ---------------------------------------
def scrape_loop():
    scrape.OUT_PATH = os.path.join(DATA_DIR, "data.json")
    while True:
        try:
            scrape.run_once()
            with open(scrape.OUT_PATH) as f:
                data = json.load(f)
            check_flag_transitions(data)
            time.sleep(scrape.INTERVAL_SECONDS)
        except Exception as e:
            print(f"[scrape] cycle failed: {e} — retrying in {scrape.RETRY_SECONDS}s", file=sys.stderr)
            time.sleep(scrape.RETRY_SECONDS)


# --- HTTP server: static site + tiny JSON API -------------------------------
class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=SITE_DIR, **kwargs)

    def log_message(self, fmt, *args):
        pass  # keep container logs to scrape cycles + errors only

    def translate_path(self, path):
        parsed = urlparse(path).path
        if parsed == "/data.json":
            return os.path.join(DATA_DIR, "data.json")
        return super().translate_path(path)

    def _json(self, status, obj=None):
        body = b"" if obj is None else json.dumps(obj).encode("utf-8")
        self.send_response(status)
        if body:
            self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        if body:
            self.wfile.write(body)

    def do_GET(self):
        if urlparse(self.path).path == "/api/push/vapid-public-key":
            return self._json(200, {"publicKey": read_public_key()})
        return super().do_GET()

    def do_POST(self):
        parsed = urlparse(self.path).path
        if parsed == "/api/push/subscribe":
            length = int(self.headers.get("Content-Length", 0))
            try:
                sub = json.loads(self.rfile.read(length))
                add_subscription(sub)
                return self._json(204)
            except (json.JSONDecodeError, ValueError):
                return self._json(400, {"error": "invalid subscription"})
        self.send_error(404)


def main():
    ensure_vapid_keys()
    threading.Thread(target=scrape_loop, daemon=True).start()
    server = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    print(f"[server] listening on :{PORT}, serving {SITE_DIR}, data in {DATA_DIR}")
    server.serve_forever()


if __name__ == "__main__":
    main()
