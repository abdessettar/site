#!/usr/bin/env python3
"""Preview server for site/dist with the same routing the production web server will have:
/feed/ -> feed/index.xml (Atom), /feed/?type=rss -> feed/rss.xml, unknown paths -> 404.html with status 404.
Usage: tools/serve_dist.py [--bind ADDR] [--port N]   (preview only; production is Caddy)"""
import argparse, http.server, os, urllib.parse

DIST = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "site", "dist")

class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      ".xml": "application/xml", ".webp": "image/webp", ".avif": "image/avif",
                      ".svg": "image/svg+xml", ".woff2": "font/woff2", ".pagefind": "application/octet-stream"}
    def __init__(self, *a, **k): super().__init__(*a, directory=DIST, **k)
    def send_head(self):
        u = urllib.parse.urlsplit(self.path)
        if u.path == "/feed/":
            rss = urllib.parse.parse_qs(u.query).get("type") == ["rss"]
            f = "feed/rss.xml" if rss else "feed/index.xml"
            ctype = "application/rss+xml" if rss else "application/atom+xml"
            return self._file(f, ctype, 200)
        fs = self.translate_path(u.path)
        if os.path.isdir(fs) and not u.path.endswith("/"):
            return super().send_head()  # redirect to the slash URL
        if not (os.path.isfile(fs) or os.path.isfile(os.path.join(fs, "index.html"))):
            return self._file("404.html", "text/html; charset=utf-8", 404)
        return super().send_head()
    def _file(self, rel, ctype, code):
        f = open(os.path.join(DIST, rel), "rb"); size = os.fstat(f.fileno()).st_size
        self.send_response(code); self.send_header("Content-Type", ctype); self.send_header("Content-Length", str(size)); self.end_headers()
        return f
    def log_message(self, *a): pass

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--bind", default="127.0.0.1"); ap.add_argument("--port", type=int, default=4321)
    a = ap.parse_args()
    http.server.ThreadingHTTPServer((a.bind, a.port), H).serve_forever()
