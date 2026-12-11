"""
Mock for every outbound fetch the cron jobs make (used by scripts/smoke.py; NEVER hits the real
services):
  - friend-link targets:   /site/ok (200), /site/head405 (405 on HEAD, 200 on GET), /site/down (503),
                           /site/toggle (200 or 503 depending on POST /__state {"toggle": "ok"|"down"})
  - GitHub REST API:       GET /repos/<owner>/<name>  (ETag + If-None-Match → 304, rate-limit headers)
                           POST /__state {"stars": n} changes the repo payload (new ETag)
  - Resend:                POST /emails, POST /emails/batch (records payloads; GET /__log returns them)
  python3 scripts/mock_outbound.py <port>
"""
import json
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

STATE = {"toggle": "ok", "stars": 42, "etag_n": 1}
LOG = {"github": [], "links": [], "emails": [], "batches": []}
LOCK = threading.Lock()


def repo_payload(owner, name):
    return {
        "full_name": f"{owner}/{name}",
        "html_url": f"https://github.com/{owner}/{name}",
        "description": "INKFRAME 測試用 repo：Cloudflare Workers 上的靜態 CMS",
        "stargazers_count": STATE["stars"],
        "forks_count": 7,
        "language": "TypeScript",
        "topics": ["cms", "cloudflare-workers", "nextjs"],
        "pushed_at": "2026-12-01T08:00:00Z",
        "archived": False,
        "homepage": "https://example.com",
    }


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _send(self, code, body=b"", headers=None, ctype="application/json"):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _body(self):
        n = int(self.headers.get("content-length") or 0)
        return json.loads(self.rfile.read(n) or b"{}") if n else {}

    def do_HEAD(self):
        self.route()

    def do_GET(self):
        self.route()

    def do_POST(self):
        self.route()

    def route(self):
        p = self.path.split("?")[0]
        with LOCK:
            if p == "/__state" and self.command == "POST":
                STATE.update(self._body())
                if "stars" in STATE:
                    STATE["etag_n"] += 1
                return self._send(200, json.dumps(STATE).encode())
            if p == "/__log":
                return self._send(200, json.dumps(LOG, ensure_ascii=False).encode())
            if p == "/__reset":
                for k in LOG:
                    LOG[k].clear()
                return self._send(200, b"{}")
            if p.startswith("/site/"):
                LOG["links"].append([self.command, p])
                kind = p.split("/")[2]
                if kind == "ok":
                    return self._send(200, b"<html>ok</html>", ctype="text/html")
                if kind == "head405":
                    return self._send(405 if self.command == "HEAD" else 200, b"<html>get ok</html>", ctype="text/html")
                if kind == "down":
                    return self._send(503, b"down", ctype="text/plain")
                if kind == "toggle":
                    return self._send(200 if STATE["toggle"] == "ok" else 503, b"t", ctype="text/plain")
                return self._send(404, b"nf", ctype="text/plain")
            if p.startswith("/repos/"):
                parts = p.split("/")
                owner, name = parts[2], parts[3]
                etag = f'W/"repo-{STATE["etag_n"]}"'
                LOG["github"].append({"path": p, "inm": self.headers.get("If-None-Match"), "auth": bool(self.headers.get("Authorization")), "ua": self.headers.get("User-Agent")})
                rl = {"x-ratelimit-limit": "60", "x-ratelimit-remaining": "55", "x-ratelimit-reset": "9999999999", "ETag": etag}
                if name == "missing":
                    return self._send(404, b'{"message":"Not Found"}', rl)
                if self.headers.get("If-None-Match") == etag:
                    return self._send(304, b"", rl)
                return self._send(200, json.dumps(repo_payload(owner, name)).encode(), rl)
            if p == "/emails" and self.command == "POST":
                body = self._body()
                LOG["emails"].append({"headers": {k: v for k, v in self.headers.items() if k.lower() in ("authorization", "idempotency-key")}, "body": body})
                return self._send(200, json.dumps({"id": f"em_{len(LOG['emails'])}"}).encode())
            if p == "/emails/batch" and self.command == "POST":
                body = self._body()
                LOG["batches"].append({"headers": {k: v for k, v in self.headers.items() if k.lower() in ("authorization", "idempotency-key")}, "body": body})
                return self._send(200, json.dumps({"data": [{"id": f"b_{i}"} for i in range(len(body))]}).encode())
        return self._send(404, b'{"error":"mock: no route"}')


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 9911
    ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()
