"""
Mock for every outbound fetch the cron jobs make (used by scripts/smoke.py; NEVER hits the real
services):
  - friend-link targets:   /site/ok (200), /site/head405 (405 on HEAD, 200 on GET), /site/down (503),
                           /site/toggle (200 or 503 depending on POST /__state {"toggle": "ok"|"down"})
  - GitHub REST API:       GET /repos/<owner>/<name>  (ETag + If-None-Match → 304, rate-limit headers)
                           POST /__state {"stars": n} changes the repo payload (new ETag)
  - Resend:                POST /emails, POST /emails/batch (records payloads; GET /__log returns them)
  - GitHub Git Data API:   /repos/<o>/<r>/git/{blobs,trees,commits,ref(s)} for the Phase 4 backup push
                           (each repo starts with one commit holding README.md, like auto_init).
                           GET /__backup?repo=o/r returns the head commit's files with contents;
                           POST /__state {"gh_fail": true} makes every git call return 500.
  python3 scripts/mock_outbound.py <port>
"""
import hashlib
import json
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

STATE = {"toggle": "ok", "stars": 42, "etag_n": 1, "gh_fail": False}
LOG = {"github": [], "links": [], "emails": [], "batches": [], "git": []}
GIT = {}


def sha1(b):
    return hashlib.sha1(b if isinstance(b, bytes) else b.encode()).hexdigest()


def repo(name):
    if name not in GIT:
        r = {"blobs": {}, "trees": {}, "commits": {}, "refs": {}}
        readme = "# backup\n"
        bsha = sha1("blob:" + readme)
        r["blobs"][bsha] = readme
        tsha = sha1("tree:README.md:" + bsha)
        r["trees"][tsha] = {"README.md": bsha}
        csha = sha1("commit:init:" + tsha)
        r["commits"][csha] = {"tree": tsha, "parents": [], "message": "Initial commit"}
        r["refs"]["heads/main"] = csha
        GIT[name] = r
    return GIT[name]


def git_route(h, name, rest, q):
    r = repo(name)
    LOG["git"].append({"method": h.command, "path": rest, "auth": bool(h.headers.get("Authorization"))})
    if not h.headers.get("Authorization"):
        return h._send(401, b'{"message":"Requires authentication"}')
    if STATE.get("gh_fail"):
        return h._send(500, b'{"message":"mock failure"}')
    m = h.command
    if m == "POST" and rest == "blobs":
        b = h._body()
        content = b.get("content", "")
        sha = sha1("blob:" + content)
        r["blobs"][sha] = content
        return h._send(201, json.dumps({"sha": sha}).encode())
    if m == "GET" and rest.startswith("ref/heads/"):
        br = rest[len("ref/"):]
        if br not in r["refs"]:
            return h._send(404, b'{"message":"Not Found"}')
        return h._send(200, json.dumps({"ref": "refs/" + br, "object": {"sha": r["refs"][br], "type": "commit"}}).encode())
    if m == "GET" and rest.startswith("commits/"):
        c = r["commits"].get(rest.split("/")[1])
        if not c:
            return h._send(404, b'{"message":"Not Found"}')
        return h._send(200, json.dumps({"sha": rest.split("/")[1], "tree": {"sha": c["tree"]}, "parents": [{"sha": x} for x in c["parents"]]}).encode())
    if m == "GET" and rest.startswith("trees/"):
        t = r["trees"].get(rest.split("/")[1])
        if t is None:
            return h._send(404, b'{"message":"Not Found"}')
        return h._send(200, json.dumps({"tree": [{"path": p_, "type": "blob", "sha": s_, "mode": "100644"} for p_, s_ in sorted(t.items())]}).encode())
    if m == "POST" and rest == "trees":
        b = h._body()
        files = dict(r["trees"].get(b.get("base_tree") or "", {}))
        for e in b.get("tree", []):
            if "content" in e:
                bsha = sha1("blob:" + e["content"])
                r["blobs"][bsha] = e["content"]
                files[e["path"]] = bsha
            elif e.get("sha") is None:
                if e["path"] not in files:
                    return h._send(422, b'{"message":"path does not exist"}')
                files.pop(e["path"], None)
            else:
                if e["sha"] not in r["blobs"]:
                    return h._send(422, b'{"message":"blob not found"}')
                files[e["path"]] = e["sha"]
        tsha = sha1("tree:" + json.dumps(files, sort_keys=True))
        r["trees"][tsha] = files
        return h._send(201, json.dumps({"sha": tsha}).encode())
    if m == "POST" and rest == "commits":
        b = h._body()
        csha = sha1("commit:" + json.dumps(b, sort_keys=True) + str(len(r["commits"])))
        r["commits"][csha] = {"tree": b["tree"], "parents": b.get("parents", []), "message": b.get("message", "")}
        return h._send(201, json.dumps({"sha": csha}).encode())
    if m == "PATCH" and rest.startswith("refs/heads/"):
        br = rest[len("refs/"):]
        b = h._body()
        if b.get("sha") not in r["commits"]:
            return h._send(422, b'{"message":"bad sha"}')
        r["refs"][br] = b["sha"]
        return h._send(200, json.dumps({"ref": "refs/" + br, "object": {"sha": b["sha"]}}).encode())
    if m == "POST" and rest == "refs":
        b = h._body()
        r["refs"][b["ref"][len("refs/"):]] = b["sha"]
        return h._send(201, b"{}")
    return h._send(404, b'{"message":"mock git: no route"}')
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

    def do_PATCH(self):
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
            if p == "/__backup":
                qs = dict(x.split("=", 1) for x in self.path.split("?", 1)[1].split("&")) if "?" in self.path else {}
                name = qs.get("repo", "transfermer/inkframe-backup").replace("%2F", "/")
                r = repo(name)
                head = r["refs"].get("heads/main")
                c = r["commits"][head]
                files = {p_: r["blobs"][s_] for p_, s_ in r["trees"][c["tree"]].items()}
                return self._send(200, json.dumps({"commit": head, "message": c["message"], "commits": len(r["commits"]), "files": files}, ensure_ascii=False).encode())
            if p.startswith("/repos/") and len(p.split("/")) > 5 and p.split("/")[4] == "git":
                parts = p.split("/")
                return git_route(self, parts[2] + "/" + parts[3], "/".join(parts[5:]), self.path)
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
