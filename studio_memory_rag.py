"""MetaNova Local Hybrid Semantic RAG & 3-Tier Memory Engine (Phase 2).

Zero external server required:
- 3 memory scopes: 'user' (global), 'project' (per-project), 'agent' (per-agent isolated session)
- Hybrid Turkish-aware BM25 + character trigram cosine similarity retrieval
- Indexes saved memories, Projects/memory/*.md, Projects/checkpoints/*.json, and key workspace docs
"""
import collections
import json
import math
import os
import re
import threading
import time

from paths import BASE_DIR

PROJECTS_DIR = os.path.join(BASE_DIR, "Projects")
MEMORY_DIR = os.path.join(PROJECTS_DIR, "memory")
CHECKPOINTS_DIR = os.path.join(PROJECTS_DIR, "checkpoints")
USER_MEMORY_PATH = os.path.join(PROJECTS_DIR, "studio_user_memory.json")

_RAG_LOCK = threading.RLock()
_INDEX_CACHE = {"builtAt": 0.0, "chunks": [], "idf": {}, "avgLen": 1.0}
_INDEX_TTL_SEC = 18.0

_TR_MAP = str.maketrans({
    "İ": "i", "I": "i", "ı": "i", "Ğ": "g", "ğ": "g",
    "Ü": "u", "ü": "u", "Ş": "s", "ş": "s", "Ö": "o", "ö": "o",
    "Ç": "c", "ç": "c",
})

_STOPWORDS = {
    "ve", "veya", "ile", "icin", "gibi", "daha", "cok", "bir", "bu", "su", "o",
    "da", "de", "ki", "mi", "mu", "ne", "ya", "ama", "fakat", "ise", "olarak",
    "the", "and", "for", "with", "that", "this", "from", "are", "was", "not",
}


def _norm(text):
    return str(text or "").translate(_TR_MAP).lower()


def _tokenize(text):
    toks = re.findall(r"[a-z0-9_]{2,}", _norm(text))
    return [t for t in toks if t not in _STOPWORDS]


def _trigrams(text):
    s = re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", " ", _norm(text))).strip()
    if len(s) < 3:
        return collections.Counter([s] if s else [])
    return collections.Counter(s[i : i + 3] for i in range(len(s) - 2))


def _cosine_counter(a, b):
    if not a or not b:
        return 0.0
    if len(a) > len(b):
        a, b = b, a
    dot = sum(v * b.get(k, 0) for k, v in a.items())
    if dot <= 0:
        return 0.0
    na = math.sqrt(sum(v * v for v in a.values()))
    nb = math.sqrt(sum(v * v for v in b.values()))
    return dot / (na * nb) if (na > 0 and nb > 0) else 0.0


def _split_chunks(text, max_len=520):
    text = str(text or "").strip()
    if not text:
        return []
    paras = [p.strip() for p in re.split(r"\n{2,}", text) if p.strip()]
    out = []
    buf = ""
    for p in paras:
        if len(buf) + len(p) + 2 <= max_len:
            buf = (buf + "\n\n" + p).strip() if buf else p
        else:
            if buf:
                out.append(buf)
            if len(p) <= max_len:
                buf = p
            else:
                for i in range(0, len(p), max_len):
                    out.append(p[i : i + max_len])
                buf = ""
    if buf:
        out.append(buf)
    return out


def _read_json_safe(path, default):
    if not os.path.isfile(path):
        return default
    try:
        with open(path, "r", encoding="utf-8-sig") as f:
            return json.load(f)
    except Exception:
        return default


def rebuild_rag_index():
    """Scan local 3-tier memory, project memory docs, checkpoints, and key docs."""
    chunks = []

    def add_chunk(scope, scope_id, source, title, text):
        toks = _tokenize(title + " " + text)
        if not toks:
            return
        chunks.append({
            "scope": scope,
            "scopeId": str(scope_id or "").strip(),
            "source": source,
            "title": str(title or "")[:120],
            "text": str(text or "")[:700],
            "tf": collections.Counter(toks),
            "len": len(toks),
            "tri": _trigrams(title + " " + text[:420]),
        })

    # 1. Saved 3-tier memories (studio_user_memory.json)
    mem_store = _read_json_safe(USER_MEMORY_PATH, {"items": []})
    for it in (mem_store.get("items") or []):
        if not isinstance(it, dict):
            continue
        scope = str(it.get("scope") or "user").strip().lower()
        if scope not in ("user", "project", "agent"):
            scope = "user"
        add_chunk(
            scope=scope,
            scope_id=it.get("scopeId", ""),
            source=f"memory:{it.get('category', 'preference')}",
            title=it.get("key", "Bellek"),
            text=it.get("value", ""),
        )

    # 2. Project memory markdown files (Projects/memory/*.md)
    if os.path.isdir(MEMORY_DIR):
        for fn in sorted(os.listdir(MEMORY_DIR)):
            if not fn.endswith(".md"):
                continue
            fp = os.path.join(MEMORY_DIR, fn)
            try:
                with open(fp, "r", encoding="utf-8", errors="ignore") as f:
                    raw = f.read(24000)
                proj_name = os.path.splitext(fn)[0]
                for idx, ch in enumerate(_split_chunks(raw, 520)[:24]):
                    add_chunk("project", proj_name, f"Projects/memory/{fn}", f"{proj_name} #{idx + 1}", ch)
            except Exception:
                pass

    # 3. Completed orchestration checkpoints (Projects/checkpoints/*.json)
    if os.path.isdir(CHECKPOINTS_DIR):
        cp_files = sorted(
            [fn for fn in os.listdir(CHECKPOINTS_DIR) if fn.endswith(".json")],
            reverse=True,
        )[:15]
        for fn in cp_files:
            run = _read_json_safe(os.path.join(CHECKPOINTS_DIR, fn), None)
            if not isinstance(run, dict):
                continue
            proj = run.get("project") or ""
            for ph in run.get("phases", []):
                for t in ph.get("tasks", []):
                    out = str(t.get("output") or "").strip()
                    if out:
                        add_chunk(
                            "agent",
                            t.get("agent", ""),
                            f"checkpoint:{run.get('runId', fn)}",
                            f"{t.get('agent', 'Ajan')} · {t.get('title', '')}",
                            out[:650],
                        )
                        if proj:
                            add_chunk("project", proj, f"checkpoint:{run.get('runId', fn)}", t.get("title", ""), out[:500])

    # 4. Key workspace docs (DESIGN.md, README.md, handoff.md)
    for doc_name in ("DESIGN.md", "README.md", "handoff.md"):
        dp = os.path.join(BASE_DIR, doc_name)
        if not os.path.isfile(dp):
            continue
        try:
            with open(dp, "r", encoding="utf-8", errors="ignore") as f:
                raw = f.read(16000)
            for idx, ch in enumerate(_split_chunks(raw, 520)[:16]):
                add_chunk("project", "MetaNova", doc_name, f"{doc_name} #{idx + 1}", ch)
        except Exception:
            pass

    # Compute IDF
    n_docs = max(1, len(chunks))
    df = collections.Counter()
    total_len = 0
    for ch in chunks:
        total_len += ch["len"]
        for tok in ch["tf"].keys():
            df[tok] += 1
    idf = {tok: math.log(1.0 + (n_docs - freq + 0.5) / (freq + 0.5)) for tok, freq in df.items()}
    avg_len = max(1.0, total_len / n_docs)

    with _RAG_LOCK:
        _INDEX_CACHE["builtAt"] = time.time()
        _INDEX_CACHE["chunks"] = chunks
        _INDEX_CACHE["idf"] = idf
        _INDEX_CACHE["avgLen"] = avg_len
    return get_rag_stats()


def _ensure_index():
    with _RAG_LOCK:
        if (time.time() - _INDEX_CACHE["builtAt"]) > _INDEX_TTL_SEC or not _INDEX_CACHE["chunks"]:
            rebuild_rag_index()
        return _INDEX_CACHE["chunks"], _INDEX_CACHE["idf"], _INDEX_CACHE["avgLen"]


def get_rag_stats():
    with _RAG_LOCK:
        chunks = _INDEX_CACHE["chunks"]
        by_scope = collections.Counter(c["scope"] for c in chunks)
        return {
            "ok": True,
            "totalChunks": len(chunks),
            "byScope": dict(by_scope),
            "builtAt": _INDEX_CACHE["builtAt"],
        }


def search_memory_rag(query, scope="all", project="", agent_id="", top_k=6, min_score=0.14):
    q = str(query or "").strip()
    if not q:
        return {"ok": True, "query": "", "hits": [], **get_rag_stats()}

    chunks, idf, avg_len = _ensure_index()
    q_toks = _tokenize(q)
    q_tri = _trigrams(q)
    sc = str(scope or "all").strip().lower()
    proj_l = str(project or "").strip().lower()
    ag_l = str(agent_id or "").strip().lower()

    k1, b = 1.4, 0.72
    scored = []
    for ch in chunks:
        if sc in ("user", "project", "agent") and ch["scope"] != sc:
            continue
        if ch["scope"] == "project" and proj_l and ch["scopeId"] and ch["scopeId"].lower() != proj_l and ch["scopeId"].lower() != "metanova":
            continue
        if ch["scope"] == "agent" and ag_l and ch["scopeId"] and ch["scopeId"].lower() != ag_l:
            continue

        bm25 = 0.0
        for tok in q_toks:
            tf = ch["tf"].get(tok, 0)
            if tf <= 0:
                continue
            denom = tf + k1 * (1.0 - b + b * (ch["len"] / avg_len))
            bm25 += idf.get(tok, 0.5) * ((tf * (k1 + 1.0)) / max(0.01, denom))

        # Normalize BM25 roughly to [0, 1] and blend with character 3-gram semantic similarity
        bm25_norm = 1.0 - math.exp(-bm25 / 3.2) if bm25 > 0 else 0.0
        tri_sim = _cosine_counter(q_tri, ch["tri"])
        score = (0.62 * bm25_norm) + (0.38 * tri_sim)
        if score >= min_score:
            scored.append((score, ch))

    scored.sort(key=lambda x: x[0], reverse=True)
    hits = []
    seen = set()
    for score, ch in scored:
        sig = (ch["title"], ch["text"][:80])
        if sig in seen:
            continue
        seen.add(sig)
        hits.append({
            "score": round(score, 3),
            "scope": ch["scope"],
            "scopeId": ch["scopeId"],
            "source": ch["source"],
            "title": ch["title"],
            "snippet": ch["text"][:340],
        })
        if len(hits) >= max(1, int(top_k or 6)):
            break

    return {"ok": True, "query": q, "hits": hits, "totalChunks": len(chunks)}


def build_rag_context(query, project="", agent_id="", max_chars=1600):
    res = search_memory_rag(query, scope="all", project=project, agent_id=agent_id, top_k=5, min_score=0.22)
    hits = res.get("hits") or []
    if not hits:
        return ""
    lines = ["<metanova_local_rag>"]
    total = len(lines[0])
    for h in hits:
        ln = f"- [{h['scope']}|{h['source']}] {h['title']}: {h['snippet']}"
        if total + len(ln) + 28 > max_chars:
            break
        lines.append(ln)
        total += len(ln) + 1
    lines.append("</metanova_local_rag>")
    return "\n".join(lines) if len(lines) > 2 else ""
