#!/usr/bin/env python3
"""The local web server for Bookworms.

This is the same thing as `python3 -m http.server`, with two differences.

It tells the browser never to keep a copy of anything. Plain http.server sends no
caching instructions at all, so browsers make their own guess - and they often hold on
to an old copy of a .js or .css file. You edit a file, reload, and see no change, which
is maddening and easy to mistake for a bug in your code.

It answers the game at /api/judge, where the sentence judge (tools/judge.py) gives a
second opinion on finished sentences. The judge needs an API key, which has to stay
here on the server - it must never be sent to a browser. Without a key the game still
works and checks sentences with its own rules.

And it keeps the score for class races at /api/class (tools/classroom.py), and runs word
parties at /api/party (tools/party.py): the teacher's page and every student's game talk
to it, so the whole class has to reach this one server.
It only listens to this computer. Students' computers come in through a public link that
opens when the teacher opens a class (see PublicLink below) - school Wi-Fi often will not
let one computer reach another directly, but it lets everyone reach the internet. Anyone
with the link can reach this server while it is open, so it only hands out what a browser
needs to play: the pages, css/, js/ and data/. The rest of the folder - the .git history,
tools/, Docs/ - stays on this computer.

Hosted on the internet (Render, see render.yaml) it works a little differently. The host
sets RENDER_EXTERNAL_URL (or set BOOKWORMS_PUBLIC_URL yourself on another host): the server
then listens to everyone, since that is how the host's own front door reaches it, and there
is no cloudflared link - the server's own address is the class link, and the teacher's page
shows it.

Usage:  python3 tools/serve.py [port]       (or set PORT; the default is 8000)
Normally you do not run this directly - ./serve.sh does it for you.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs

from classroom import Classroom
from party import WordParty, load_vocab

try:
    from judge import Judge
except Exception as err:          # a broken judge must never stop the game being served
    print("  judge: could not load tools/judge.py (%s)" % err, file=sys.stderr)
    Judge = None

JUDGE = None
CLASSROOM = Classroom()
PARTY = WordParty()
PUBLIC_DIRS = ("css", "js", "data")    # with the .html pages at the top: everything the game loads
LINK = None          # the public link (PublicLink), set up in main()
# Cloudflare adds these to everything that comes in through the public link
LINK_HEADERS = ("Cf-Connecting-Ip", "Cf-Ray", "X-Forwarded-For")
# This server's own address on the internet, when it is hosted (see the top of this file)
HOSTED_URL = (os.environ.get("BOOKWORMS_PUBLIC_URL") or os.environ.get("RENDER_EXTERNAL_URL") or "").strip().rstrip("/")


class Server(ThreadingHTTPServer):
    """A whole class opens the game at once. Python's server holds only 5 connections waiting
    to be picked up, and a burst of more is turned away - online, Render then shows those
    students an error (502). This holds plenty, and a stuck connection does not keep the
    server from stopping."""
    request_queue_size = 128
    daemon_threads = True


class NoCacheHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def log_message(self, fmt, *args):
        # Quieter: skip the favicon noise, keep everything else.
        # args are not always strings - log_error passes the status code as an
        # int - so coerce before searching, or this raises and kills the
        # connection thread mid-response.
        line = " ".join(str(a) for a in args)
        if "favicon.ico" in line:
            return
        # every game in a class race asks for the board every couple of seconds - thirty
        # children would bury everything else, and the address carries their seats
        if " /api/class" in line or " /api/party" in line or " /api/link" in line:
            return
        super().log_message(fmt, *args)

    def through_link(self):
        """Did this request come in through the public link? cloudflared runs on this computer,
        so its visitors arrive from 127.0.0.1 like the teacher does - but Cloudflare always adds
        these headers, and nobody can take them off on the way.
        A hosted server has no link: everyone comes in through the host's front door, which
        adds the same headers, and is just a visitor to the site."""
        if HOSTED_URL:
            return False
        return any(self.headers.get(h) for h in LINK_HEADERS)

    def send_head(self):
        """Serve a file (for GET and HEAD) - but only one the game itself loads. Anyone with the
        public link can reach this server, and the folder it runs in also holds the git history
        and the tools. The check is on the file that would really be sent, after the address
        has been decoded and any ../ worked out, so no spelling of a path gets round it."""
        rel = os.path.relpath(self.translate_path(self.path), self.directory)
        if rel == "." and self.through_link():
            # the link is for joining a class, so on its own it opens the join page - and the
            # teacher only has to give out the link itself
            self.send_response(302)
            self.send_header("Location", "join.html")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return None
        parts = rel.split(os.sep)
        public = rel == "." or (                    # "/" - the home page
            not any(p.startswith(".") for p in parts) and
            not os.path.isdir(os.path.join(self.directory, rel)) and
            ((len(parts) == 1 and rel.endswith(".html")) or parts[0] in PUBLIC_DIRS))
        if not public:
            self.send_error(404, "File not found")
            return None
        return super().send_head()

    def do_GET(self):
        path, _, query = self.path.partition("?")
        if path == "/api/judge":
            status = JUDGE.status() if JUDGE else {"available": False, "model": None,
                                                    "why": "tools/judge.py did not load"}
            return self.send_json(200, status)
        if path == "/api/link":
            if HOSTED_URL:
                # always on: students join at this server's own address
                return self.send_json(200, {"state": "on", "url": HOSTED_URL + "/join.html",
                                            "why": None, "canControl": False})
            return self.send_json(200, dict(LINK.status(), canControl=not self.through_link()))
        if path.startswith("/api/class/"):
            params = {k: v[0] for k, v in parse_qs(query).items()}
            return self.send_json(*CLASSROOM.handle_get(path[len("/api/class/"):], params))
        if path.startswith("/api/party/"):
            params = {k: v[0] for k, v in parse_qs(query).items()}
            return self.send_json(*PARTY.handle_get(path[len("/api/party/"):], params))
        return super().do_GET()

    def do_POST(self):
        path = self.path.split("?", 1)[0]
        if path == "/api/judge":
            if JUDGE is None:
                return self.send_json(503, {"error": "no judge"})
            ok, body = self.read_json()
            if not ok:
                return
            try:
                code, reply = JUDGE.handle(body)
            except Exception as err:       # the game falls back on its rules; say what broke
                print("  judge: unexpected error: %r" % err, file=sys.stderr)
                code, reply = 500, {"error": "the judge broke"}
            return self.send_json(code, reply)
        if path == "/api/link":
            # opening the server to the internet is for the teacher at this computer only -
            # not for anyone who came in through the link. A hosted server is already open.
            if HOSTED_URL or self.through_link():
                return self.send_json(403, {"error": "Only the computer running Bookworms can do that."})
            ok, body = self.read_json()
            if not ok:
                return
            if not isinstance(body, dict) or not isinstance(body.get("open"), bool):
                return self.send_json(400, {"error": "send {\"open\": true} or false"})
            if body["open"]:
                LINK.open()
            else:
                LINK.close()
            return self.send_json(200, dict(LINK.status(), canControl=True))
        for base, keeper, what in (("/api/class", CLASSROOM, "the class race"), ("/api/party", PARTY, "the word party")):
            if path == base or path.startswith(base + "/"):
                return self.class_post(path[len(base):], keeper, what)
        return self.send_json(404, {"error": "nothing here"})

    def class_post(self, rest, keeper, what):
        """/api/class makes a class race and /api/class/<code>/<action> does something in one;
        /api/party is the same for a word party."""
        rest = rest.strip("/")
        parts = rest.split("/") if rest else [None, None]
        if len(parts) != 2:
            return self.send_json(404, {"error": "nothing here"})
        ok, body = self.read_json()
        if not ok:
            return
        try:
            code, reply = keeper.handle_post(parts[0], parts[1], body)
        except Exception as err:       # say what broke rather than drop the connection
            print("  %s: unexpected error: %r" % (what, err), file=sys.stderr)
            code, reply = 500, {"error": what + " broke"}
        return self.send_json(code, reply)

    def read_json(self):
        """(True, the JSON a page sent) - or (False, None) once an error has been sent back.
        A page on another site cannot send JSON here without the browser asking first,
        and nothing here says yes - so only Bookworms' own pages can use the API."""
        if not self.headers.get("Content-Type", "").startswith("application/json"):
            self.send_json(415, {"error": "send JSON"})
            return False, None
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = -1
        if not 0 < length <= 4096:
            self.send_json(413, {"error": "too big"})
            return False, None
        try:
            return True, json.loads(self.rfile.read(length))
        except ValueError:
            self.send_json(400, {"error": "that was not JSON"})
            return False, None

    def send_json(self, code, payload):
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


TUNNEL_URL = re.compile(r"https://(?!api\.)[a-z0-9-]+\.trycloudflare\.com")


def tunnel_url(line):
    """The public link in a line of cloudflared's output, or None. cloudflared also mentions
    api.trycloudflare.com - where it asks for a link - which is not one."""
    found = TUNNEL_URL.search(line)
    return found.group(0) if found else None


class PublicLink:
    """The link students use to reach this server, from whatever network they are on. Cloudflare's
    free cloudflared program (brew install cloudflared) makes it: a new, random address every
    time, like https://some-random-words.trycloudflare.com. The teacher's page opens it when the
    teacher opens a class, and closes it when they close the class; it also stops working the
    moment this server stops. So it is only ever the link the teacher hands out, while the class
    is on.

    state: "unavailable" (cloudflared is not installed), "off", "starting", or "on"."""

    def __init__(self, port, program="cloudflared"):
        self.port = port
        self.program = program       # looked for each time, so installing it needs no restart
        self.proc = None
        self.url = None
        self.why = None              # why the last try did not work
        self.lock = threading.Lock()

    def status(self):
        with self.lock:
            state = ("starting" if self.proc and not self.url else "on" if self.proc
                     else "off" if shutil.which(self.program) else "unavailable")
            return {"state": state, "url": self.url, "why": self.why}

    def open(self):
        with self.lock:
            exe = shutil.which(self.program)
            if exe is None or self.proc is not None:
                return
            self.why = None
            # 127.0.0.1, not localhost: this server does not listen on IPv6
            self.proc = subprocess.Popen(
                [exe, "tunnel", "--no-autoupdate", "--url", "http://127.0.0.1:%d" % self.port],
                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
            threading.Thread(target=self.watch, args=(self.proc,), daemon=True).start()

    def watch(self, proc):
        """Read cloudflared's chatter until it says the link, and notice when it stops."""
        for line in proc.stderr:
            url = tunnel_url(line)
            with self.lock:
                if url and self.proc is proc and not self.url:
                    self.url = url
                    print("\n  Class link open - students join at:  %s\n" % url, flush=True)
        proc.wait()
        with self.lock:
            if self.proc is proc:    # it stopped by itself, not because it was closed
                if not self.url:
                    self.why = "The link could not be made. Is this computer online?"
                self.proc, self.url = None, None

    def close(self):
        with self.lock:
            proc, self.proc, self.url = self.proc, None, None
        if proc:
            proc.terminate()
            print("  Class link closed.", flush=True)


def topic_ids():
    """The topics a class race can be set to - the same ones the home page offers."""
    try:
        with open(os.path.join("data", "topics.json"), encoding="utf-8") as f:
            return [t["id"] for t in json.load(f)["topics"]]
    except (OSError, ValueError, KeyError, TypeError) as err:
        print("  classroom: could not read data/topics.json (%s)" % err, file=sys.stderr)
        return None


def main():
    global JUDGE, CLASSROOM, PARTY, LINK
    port = int(sys.argv[1]) if len(sys.argv) > 1 else int(os.environ.get("PORT", "8000"))
    # serve the project folder, whichever directory this was started from
    os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    try:
        vocab = load_vocab()
    except (OSError, ValueError, KeyError, TypeError) as err:
        print("  word party: could not read the topics (%s)" % err, file=sys.stderr)
        vocab = None
    # a race and a party never share a code, so the join page can find either from the code
    CLASSROOM = Classroom(topic_ids(), taken=lambda code: code in PARTY.parties)
    PARTY = WordParty(vocab, taken=lambda code: code in CLASSROOM.classes)
    # BOOKWORMS_CLOUDFLARED is for the tests, which use a stand-in that opens nothing
    LINK = PublicLink(port, os.environ.get("BOOKWORMS_CLOUDFLARED", "cloudflared"))
    if HOSTED_URL:
        print("  Hosted at %s - students join at %s/join.html" % (HOSTED_URL, HOSTED_URL), flush=True)
    elif not shutil.which(LINK.program):
        print("  class races: students join through a link, made by cloudflared - install it", file=sys.stderr)
        print("  class races: with  brew install cloudflared  (no restart needed).", file=sys.stderr)
    if Judge is not None:
        JUDGE = Judge()          # checks the API key in the background and says how it went
        if JUDGE.client is None:
            print("  judge: off - %s." % JUDGE.why, file=sys.stderr)
            print("  judge: the game will check sentences with its own rules.", file=sys.stderr)
    # this computer only: everyone else comes in through the link. A hosted server listens to
    # everyone - the host's front door is the only way in
    server = Server(("0.0.0.0" if HOSTED_URL else "127.0.0.1", port), NoCacheHandler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nBookworms server stopped.")
    finally:
        LINK.close()                 # the link goes when the server does


if __name__ == "__main__":
    main()
