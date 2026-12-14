"""Local causal LM training. No network fetch, pickle imports or remote model code."""
import json
import importlib.metadata
import os
import random
import sys
from pathlib import Path
from importlib.util import find_spec

os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
os.environ["WANDB_DISABLED"] = "true"
sys.stdout.reconfigure(encoding="utf-8")
sys.stderr.reconfigure(encoding="utf-8")


def emit(**fields):
    print(json.dumps(fields, ensure_ascii=False), flush=True)


if __name__ == "__main__" and sys.argv[1] == "env":
    libs = {x: find_spec(x) is not None for x in ["torch", "peft", "transformers", "numpy", "bitsandbytes", "accelerate"]}
    gpu = "CPU"
    if libs["torch"]:
        import torch
        if torch.cuda.is_available():
            gpu = torch.cuda.get_device_name(0)
            torch.ones(4, device="cuda").sum().item()
        libs["version"] = torch.__version__
    emit(python=sys.executable, gpu=gpu, cuda=torch.version.cuda if libs["torch"] else None, versions={x: importlib.metadata.version(x) for x in libs if x!="version" and libs[x]}, **libs)
    sys.exit()

if __name__ == "__main__" and sys.argv[1] == "train":
    config = json.loads(sys.stdin.buffer.readline().decode())
    if config["engine"] == "numpy":
        import numpy as np
        f = Path(config["dataset"])
        ids = np.frombuffer(f.read_bytes(), dtype=np.uint8)
        if len(ids) < 2 or f.suffix.lower() != ".txt":
            raise ValueError("NumPy 训练需要非空 TXT 数据")
        counts = np.ones((256,256), dtype=np.float64)
        np.add.at(counts, (ids[:-1], ids[1:]), 1)
        probs = counts/counts.sum(axis=1,keepdims=True)
        np.save(Path(config["output"])/"bigram.npy",probs)
        loss = float(-np.log(probs[ids[:-1],ids[1:]]).mean())
        emit(event="step",step=1,loss=loss,tokens=len(ids)-1)
        emit(event="done",loss=loss,tokens=len(ids)-1)
        sys.exit()

import torch
from torch import nn
from torch.nn import functional as F

torch.set_num_threads(min(4, os.cpu_count() or 1))


class LowRank(nn.Module):
    def __init__(self, layer, rank):
        super().__init__()
        self.base = layer
        self.down = nn.Linear(layer.in_features, rank, bias=False)
        self.up = nn.Linear(rank, layer.out_features, bias=False)
        nn.init.zeros_(self.up.weight)

    def forward(self, x):
        return self.base(x) + self.up(self.down(x)) * 2

    @torch.no_grad()
    def merge(self):
        self.base.weight.add_(self.up.weight @ self.down.weight, alpha=2)
        return self.base


class Block(nn.Module):
    def __init__(self, width=64):
        super().__init__()
        self.norm = nn.LayerNorm(width)
        self.qkv = nn.Linear(width, width * 3)
        self.proj = nn.Linear(width, width)
        self.mlp = nn.Sequential(nn.LayerNorm(width), nn.Linear(width, width*3), nn.GELU(), nn.Linear(width*3, width))

    def forward(self, x):
        b, n, w = x.shape
        q, k, v = [t.reshape(b, n, 4, w//4).transpose(1, 2) for t in self.qkv(self.norm(x)).chunk(3, dim=-1)]
        attn = F.scaled_dot_product_attention(q, k, v, is_causal=True)
        x = x + self.proj(attn.transpose(1, 2).reshape(b, n, w))
        return x + self.mlp(x)


class Tiny(nn.Module):
    """Byte-level decoder. 256 = EOS, 257 = BOS."""
    def __init__(self):
        super().__init__()
        self.emb = nn.Embedding(258, 64)
        self.pos = nn.Embedding(512, 64)
        self.blocks = nn.Sequential(Block(), Block())
        self.output = nn.Sequential(nn.LayerNorm(64), nn.Linear(64, 258))

    def forward(self, ids):
        x = self.emb(ids) + self.pos(torch.arange(ids.shape[1], device=ids.device))
        return self.output(self.blocks(x))


def load_model(folder):
    model = Tiny()
    weights = torch.load(Path(folder)/"tiny.pt", weights_only=True, map_location="cpu")
    model.load_state_dict(weights)
    return model


@torch.no_grad()
def predict(model, text, limit):
    ids = [257] + list(text.encode()[-511:])
    out = []
    model.eval()
    for _ in range(min(512, limit)):
        pred = model(torch.tensor([(ids + out)[-512:]]))[0, -1].argmax().item()
        if pred >= 256:
            break
        out.append(pred)
    return {"text": bytes(out).decode(errors="replace"), "usage": {"prompt_tokens": len(ids), "completion_tokens": len(out) + int(len(out) < min(limit, 512))}}


def read_dataset(file):
    with open(file, encoding="utf-8-sig") as f:
        for number, line in enumerate(f, 1):
            if not line.strip():
                continue
            if file.lower().endswith(".jsonl"):
                row = json.loads(line)
                if row.get("messages"):
                    line = "\n".join(x["role"] + ": " + x["content"] for x in row["messages"])
                elif "text" in row:
                    line = row["text"]
                elif "prompt" in row and "completion" in row:
                    line = row["prompt"] + row["completion"]
                elif "instruction" in row and "output" in row:
                    line = row["instruction"] + "\n" + row.get("input", "") + "\n" + row["output"]
                else:
                    raise ValueError(f"第 {number} 行缺少 text、messages、prompt/completion 或 instruction/output")
            if line.strip():
                yield line.rstrip("\r\n")


def train(c):
    torch.manual_seed(17)
    random.seed(17)
    engine = c["engine"]
    tiny = engine in ["tiny", "lora"]
    device = "cuda" if torch.cuda.is_available() and c.get("gpu", True) else "cpu"
    if c.get("device")=="cuda" and device!="cuda":
        raise RuntimeError("所选环境没有 CUDA 支持")
    output = Path(c["output"])
    rank, steps, batch, maxlen = (int(c[k]) for k in ["rank", "steps", "batch", "length"])
    if tiny:
        maxlen = min(512, maxlen)
        if engine == "tiny":
            model = Tiny()
        else:
            model = load_model(c["base"])
            model.requires_grad_(False)
            for block in model.blocks:
                block.qkv = LowRank(block.qkv, rank)
                block.proj = LowRank(block.proj, rank)
        encode = lambda text: [257] + list(text.encode()) + [256]
        model.to(device)
    else:
        if not list(Path(c["base"]).glob("*.safetensors")):
            raise ValueError("请选择本地 safetensors 模型根目录，GGUF 不支持训练")
        from transformers import AutoTokenizer, AutoModelForCausalLM, BitsAndBytesConfig
        from peft import LoraConfig, get_peft_model, prepare_model_for_kbit_training
        tok = AutoTokenizer.from_pretrained(c["base"], local_files_only=True, trust_remote_code=False)
        kwargs = dict(use_safetensors=True, trust_remote_code=False, local_files_only=True,
                      torch_dtype=torch.float32 if device == "cpu" else torch.bfloat16)
        if engine == "qlora":
            if device != "cuda":
                raise RuntimeError("4-bit QLoRA 需要支持 CUDA 的 PyTorch")
            kwargs.update(device_map={"": 0}, quantization_config=BitsAndBytesConfig(load_in_4bit=True,
                bnb_4bit_quant_type="nf4", bnb_4bit_compute_dtype=torch.bfloat16, bnb_4bit_use_double_quant=True))
        model = AutoModelForCausalLM.from_pretrained(c["base"], **kwargs)
        if engine == "qlora":
            model = prepare_model_for_kbit_training(model)
        else:
            model.to(device)
        model = get_peft_model(model, LoraConfig(r=rank, lora_alpha=2*rank, target_modules="all-linear", task_type="CAUSAL_LM"))
        model.config.use_cache = False
        encode = lambda text: tok.encode(text) + ([tok.eos_token_id] if tok.eos_token_id is not None else [])
    samples = []
    for text in read_dataset(c["dataset"]):
        ids = encode(text)
        for i in range(0, len(ids)-1, maxlen):
            samples.append(torch.tensor(ids[i:i+maxlen+1], dtype=torch.long))
    if not samples:
        raise ValueError("数据集没有可训练内容")
    params = [p for p in model.parameters() if p.requires_grad]
    emit(event="ready", device=device, samples=len(samples), params=sum(p.numel() for p in params))
    opt = torch.optim.AdamW(params, lr=float(c["lr"]))
    tokens = 0
    model.train()
    with open(output/"metrics.jsonl", "w", encoding="utf-8") as log:
        for step in range(1, steps+1):
            chosen = random.choices(samples, k=batch)
            data = nn.utils.rnn.pad_sequence(chosen, batch_first=True, padding_value=-100).to(device)
            x, y = data[:, :-1].clamp_min(0), data[:, 1:]
            logits = model(x) if tiny else model(input_ids=x).logits
            loss = F.cross_entropy(logits.reshape(-1, logits.size(-1)), y.reshape(-1))
            if not torch.isfinite(loss):
                raise ValueError("损失异常，请降低学习率")
            opt.zero_grad()
            loss.backward()
            torch.nn.utils.clip_grad_norm_(params, 1.)
            opt.step()
            tokens += int((y != -100).sum())
            metrics = dict(event="step", step=step, loss=round(loss.item(), 6), tokens=tokens)
            log.write(json.dumps(metrics)+"\n")
            if step == 1 or step == steps or step % max(1, steps//100) == 0:
                log.flush()
                emit(**metrics)
            if tiny and step % 100 == 0:
                torch.save(model.state_dict(), output/"checkpoint.pt")
    if tiny:
        if engine == "lora":
            torch.save({n: p.detach().cpu() for n,p in model.named_parameters() if p.requires_grad}, output/"adapter.pt")
            for block in model.blocks:
                block.qkv = block.qkv.merge()
                block.proj = block.proj.merge()
        torch.save(model.state_dict(), output/"tiny.pt")
    else:
        model.save_pretrained(output, safe_serialization=True)
        tok.save_pretrained(output)
    emit(event="done", tokens=tokens, loss=metrics["loss"])


if __name__ == "__main__":
    if sys.argv[1] == "train":
        train(config)
    else:
        q = json.loads(sys.stdin.buffer.readline().decode())
        emit(**predict(load_model(q["folder"]), q["text"], q["max"]))

