"""Optional private training node and OpenAI-compatible inference for ACC tiny checkpoints.
Keep on loopback. Use an authenticated HTTPS gateway for access from other computers.
"""
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from email.parser import BytesParser
from email.policy import default
from pathlib import Path
from threading import Thread, Lock
from uuid import uuid4
import os
import sys
import json
import secrets
import subprocess
import re

ROOT = Path(os.getenv("ACC_WORKER_DIR", "./acc-training-data")).resolve()
ROOT.mkdir(exist_ok=True, parents=True)
KEY = os.environ.pop("ACC_WORKER_KEY")
if len(KEY) < 24:
    raise ValueError("ACC_WORKER_KEY must contain at least 24 characters")
jobs = {}
guard = Lock()
models = json.loads(os.getenv("ACC_BASE_MODELS","{}"))
completed = {}
for f in ROOT.glob("*/tiny.pt"):
    completed[f.parent.name] = f.parent
if os.getenv("ACC_TINY_MODEL"):
    completed["acc-tiny"] = Path(os.environ["ACC_TINY_MODEL"])


def train(job, cfg):
    try:
        script = Path(__file__).with_name("train.py")
        proc = subprocess.Popen([sys.executable,"-I","-X","utf8","-u",str(script),"train"],
            stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding="utf8")
        with guard:
            job["proc"] = proc
            if job["status"] == "cancelled":
                proc.terminate()
                return
            job["status"] = "running"
        stdout, stderr = proc.communicate(json.dumps(cfg))
        with guard:
            if job["status"] == "cancelled":
                return
            if proc.returncode:
                job.update(status="failed",error={"message":"Training process failed, inspect worker logs"})
                print(stderr[-1500:], file=sys.stderr)
                return
            summary = json.loads(stdout.strip().splitlines()[-1])
            if summary["event"] != "done":
                raise ValueError()
            job.update(status="succeeded",trained_tokens=summary["tokens"],fine_tuned_model=job["id"])
            if (Path(cfg["output"])/"tiny.pt").exists():
                completed[job["id"]] = Path(cfg["output"])
    except Exception:
        job.update(status="failed",error={"message":"Worker execution failed"})


class Handler(BaseHTTPRequestHandler):
    def send(self, status, body):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type","application/json")
        self.send_header("Content-Length",str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def dispatch(self):
        if not secrets.compare_digest(self.headers.get("Authorization",""),"Bearer "+KEY):
            return self.send(401,{"error":{"message":"Invalid access key"}})
        size = int(self.headers.get("Content-Length","0"))
        if not 0 <= size <= 34*1024**2:
            return self.send(413,{})
        raw = self.rfile.read(size)
        route = self.path
        if route == "/v1/models" and self.command == "GET":
            return self.send(200,{"data":[{"id":x} for x in list(completed)]})
        if route == "/v1/files" and self.command == "POST":
            data = BytesParser(policy=default).parsebytes(
                ("Content-Type: "+self.headers["Content-Type"]+"\r\n\r\n").encode()+raw)
            part = next(p for p in data.iter_parts() if p.get_param("name",header="content-disposition")=="file")
            suffix = Path(part.get_filename()).suffix.lower()
            if suffix not in (".txt",".jsonl"):
                raise ValueError()
            ident = uuid4().hex + suffix
            (ROOT/ident).write_bytes(part.get_payload(decode=True))
            return self.send(200,{"id":ident})
        body = json.loads(raw or b"{}")
        if route == "/v1/chat/completions" and self.command=="POST":
            from train import load_model, predict
            model = completed[body["model"]]
            result = predict(load_model(model),body["messages"][-1]["content"],min(512,int(body.get("max_tokens",128))))
            return self.send(200,{"id":uuid4().hex,"choices":[{"message":{"role":"assistant","content":result["text"]}}],"usage":result["usage"]})
        if route=="/v1/fine_tuning/jobs" and self.command=="POST":
            file = body["training_file"]
            if not re.fullmatch(r"[0-9a-f]{32}\.(txt|jsonl)",file) or not (ROOT/file).is_file():
                raise ValueError()
            name = body["model"]
            engine = "tiny" if name=="tiny" else "lora" if name in completed else "peft" if name in models else None
            if not engine:
                raise ValueError()
            ident = uuid4().hex
            cfg = dict(engine=engine,base=str(completed.get(name,models.get(name,""))),
                dataset=str(ROOT/file),output=str(ROOT/ident),device="auto")
            for key,limit in dict(steps=100000,rank=128,batch=64,length=4096,lr=1).items():
                v = float(body[key]) if key=="lr" else int(body[key])
                if not 0 < v <= limit:
                    raise ValueError()
                cfg[key]=v
            with guard:
                if any(x["status"] in ["queued","running"] for x in jobs.values()):
                    return self.send(409,{"error":{"message":"Training node busy"}})
                (ROOT/ident).mkdir()
                jobs[ident] = {"id":ident,"status":"queued"}
            Thread(target=train,args=(jobs[ident],cfg),daemon=True).start()
            return self.send(200,{"id":ident,"status":"queued"})
        match = re.fullmatch("/v1/fine_tuning/jobs/([a-f0-9]{32})(/cancel)?",route)
        if match:
            with guard:
                job=jobs[match[1]]
                if match[2] and self.command=="POST" and job["status"] in ["queued","running"]:
                    job["status"]="cancelled"
                    if "proc" in job:
                        job["proc"].terminate()
                return self.send(200,{k:v for k,v in job.items() if k!="proc"})
        return self.send(404,{})

    def do_GET(self):
        try:
            self.dispatch()
        except Exception:
            self.send(400,{"error":{"message":"Invalid request, model, or job"}})
    do_POST = do_GET


if __name__=="__main__":
    server=ThreadingHTTPServer(("127.0.0.1",int(os.getenv("ACC_WORKER_PORT", "18751"))), Handler)
    print(server.server_port,flush=True)
    server.serve_forever()

