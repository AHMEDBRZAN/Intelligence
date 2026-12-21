"""صندوق معزول لتشغيل بايثون: بلا إنترنت، بلا صلاحيات، بحدود وقت وذاكرة. لا تشغّله خارج Docker."""
import json, os, resource, shutil, signal, subprocess, sys, tempfile, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

LIMIT, SECONDS, LOCK = 20000, 25, threading.Lock()

def limits():
    resource.setrlimit(resource.RLIMIT_CPU, (SECONDS, SECONDS))
    resource.setrlimit(resource.RLIMIT_FSIZE, (20 * 2**20,) * 2)
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))

def sweep():
    """أنهِ أي عملية تركها الكود خلفه"""
    if os.environ.get("SANDBOX") != "1":
        return
    for p in filter(str.isdigit, os.listdir("/proc")):
        if int(p) not in (1, os.getpid()):
            try: os.kill(int(p), signal.SIGKILL)
            except OSError: pass

def execute(code):
    d = tempfile.mkdtemp()
    try:
        with open(d + "/main.py", "w", encoding="utf-8") as f: f.write(code)
        with open(d + "/.o", "wb") as o, open(d + "/.e", "wb") as e:
            p = subprocess.Popen([sys.executable, "-I", "main.py"], cwd=d, stdin=subprocess.DEVNULL, stdout=o, stderr=e, start_new_session=True, preexec_fn=limits,
                                 env={"PATH": os.environ.get("PATH", ""), "HOME": d, "PYTHONIOENCODING": "utf-8", "OPENBLAS_NUM_THREADS": "1", "MPLCONFIGDIR": d})
            late = False
            try: p.wait(SECONDS)
            except subprocess.TimeoutExpired: late = True
            try: os.killpg(p.pid, signal.SIGKILL)
            except OSError: pass
            p.wait(); sweep()
        def tail(n):
            with open(d + n, "rb") as f: return f.read(LIMIT).decode("utf-8", "replace")
        return {"code": p.returncode, "timeout": late, "out": tail("/.o"), "err": tail("/.e")[-4000:]}
    finally:
        shutil.rmtree(d, ignore_errors=True)

class H(BaseHTTPRequestHandler):
    def do_POST(self):
        n = int(self.headers.get("content-length") or 0)
        if self.path != "/run" or not 0 < n < 2_000_000:
            return self.send_error(400)
        try: code = str(json.loads(self.rfile.read(n))["code"])
        except Exception: return self.send_error(400)
        with LOCK: r = execute(code)
        b = json.dumps(r).encode()
        self.send_response(200); self.send_header("content-type", "application/json"); self.send_header("content-length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def log_message(self, *a): pass

ThreadingHTTPServer((os.environ.get("RUN_HOST", "0.0.0.0"), int(os.environ.get("RUN_PORT", "8000"))), H).serve_forever()
