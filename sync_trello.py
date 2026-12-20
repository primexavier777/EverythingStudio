import json
from paths import BASE_DIR, DASHBOARD_DIR, HOME
import os
import time
import urllib.request
import urllib.parse

AUTH_PATH = os.path.join(BASE_DIR, r"Projects\trello_auth.json")
BOARDS_PATH = os.path.join(BASE_DIR, r"Projects\trello_boards.json")


def trello_get(path, key, token, params=None):
    q = {"key": key, "token": token}
    if params:
        q.update(params)
    url = f"https://api.trello.com/1/{path}?{urllib.parse.urlencode(q)}"
    last_err = None
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={
                "Accept": "application/json",
                "Connection": "close",
                "User-Agent": "DurumPanosu/1.0"
            })
            with urllib.request.urlopen(req, timeout=20) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception as e:
            last_err = e
            time.sleep(0.8)
    raise last_err


def slug_id(name):
    n = name.lower()
    if "mechforge" in n:
        return "mechforge", "MechForge", "#22d3ee"
    if "another" in n:
        return "anotherone", "Another One", "#a78bfa"
    if "brainz" in n:
        return "brainz", "BrainZ", "#34d399"
    clean = "".join(c for c in n if c.isalnum())[:16] or "board"
    return clean, name.split(" ")[0], "#38bdf8"


def main():
    if not os.path.exists(AUTH_PATH):
        raise RuntimeError("Trello API Key/Token kayitli degil.")
    auth = json.load(open(AUTH_PATH, "r", encoding="utf-8-sig"))
    key = (auth.get("apiKey") or "").strip()
    token = (auth.get("token") or "").strip()
    if not key or not token:
        raise RuntimeError("API Key veya Token bos.")

    existing = {}
    if os.path.exists(BOARDS_PATH):
        try:
            for b in json.load(open(BOARDS_PATH, "r", encoding="utf-8")).get("boards", []):
                existing[b["id"]] = b
        except Exception:
            pass

    raw_boards = trello_get("members/me/boards", key, token, {
        "filter": "open",
        "fields": "id,name,url,dateLastActivity,shortLink"
    })

    boards_out = []
    for rb in raw_boards:
        bid, short_name, accent = slug_id(rb.get("name", ""))
        lists = trello_get(f"boards/{rb['id']}/lists", key, token, {"filter": "open", "fields": "id,name,pos"})
        cards = trello_get(f"boards/{rb['id']}/cards", key, token, {
            "filter": "open",
            "fields": "id,name,desc,url,dueComplete,idList,pos",
            "checklists": "all"
        })

        cards_by_list = {l["id"]: [] for l in lists}
        total_done_cards = 0
        total_chk_items = 0
        done_chk_items = 0
        for c in cards:
            chk_items = []
            for ch in c.get("checklists", []):
                chk_items.extend(ch.get("checkItems", []))
            chk_done = sum(1 for it in chk_items if it.get("state") == "complete")
            total_chk_items += len(chk_items)
            done_chk_items += chk_done
            is_done = bool(c.get("dueComplete")) or (len(chk_items) > 0 and chk_done == len(chk_items)) or ("[TAMAMLANDI]" in c.get("name", "").upper())
            if is_done:
                total_done_cards += 1
            desc = (c.get("desc") or "").strip()
            cards_by_list.setdefault(c.get("idList"), []).append({
                "name": c.get("name", ""),
                "url": c.get("url", ""),
                "desc": desc[:260] + ("..." if len(desc) > 260 else ""),
                "dueComplete": is_done,
                "chkDone": chk_done,
                "chkTotal": len(chk_items)
            })

        lists_out = []
        done_lists = 0
        prog_lists = 0
        for l in sorted(lists, key=lambda x: x.get("pos", 0)):
            lc = cards_by_list.get(l["id"], [])
            ldone = sum(1 for x in lc if x["dueComplete"])
            l_chk_t = sum(x["chkTotal"] for x in lc)
            l_chk_d = sum(x["chkDone"] for x in lc)
            if lc and ldone > 0:
                lpct = round((ldone / len(lc)) * 100)
            elif l_chk_t > 0 and l_chk_d > 0:
                lpct = round((l_chk_d / l_chk_t) * 100)
            else:
                lpct = 0
            if lpct == 100:
                done_lists += 1
            elif lpct > 0:
                prog_lists += 1
            lists_out.append({
                "name": l.get("name", ""),
                "cardCount": len(lc),
                "completedCards": ldone,
                "pct": lpct,
                "cards": lc
            })

        prev = existing.get(bid, {})
        card_pct = round((total_done_cards / len(cards)) * 100) if cards else 0
        chk_pct = round((done_chk_items / total_chk_items) * 100) if total_chk_items else 0
        phase_pct = round((done_lists / len(lists_out)) * 100) if lists_out else 0
        overall = card_pct if total_done_cards > 0 else chk_pct

        ast = prev.get("assets", {"fbx": 0, "blend": 0, "glb": 0, "refs": 0})
        if bid == "mechforge":
            ast["targetModels"] = 52
            ast["doneModels"] = ast.get("fbx", 0)
        elif bid == "anotherone":
            ast["targetModels"] = 287
            ast["doneModels"] = 221
        else:
            ast["targetModels"] = ast.get("targetModels", 0)
            ast["doneModels"] = ast.get("fbx", 0)

        breakdown = [
            {"name": f"Tamamlanan Fazlar ({done_lists} / {len(lists_out)})", "pct": phase_pct},
            {"name": f"Trello Kartları ({total_done_cards} / {len(cards)})", "pct": card_pct},
            {"name": f"Checklist Maddeleri ({done_chk_items} / {total_chk_items})", "pct": chk_pct}
        ]

        boards_out.append({
            "id": bid,
            "shortName": short_name,
            "name": rb.get("name", ""),
            "url": rb.get("url", ""),
            "lastActivity": (rb.get("dateLastActivity") or "")[:10],
            "accent": accent,
            "listCount": len(lists_out),
            "cardCount": len(cards),
            "completedCards": total_done_cards,
            "checkItemsDone": done_chk_items,
            "checkItemsTotal": total_chk_items,
            "overall": overall,
            "done": done_lists,
            "inProgress": prog_lists,
            "pending": max(0, len(lists_out) - done_lists - prog_lists),
            "blockerCount": len(prev.get("blockers", [])),
            "assets": ast,
            "breakdown": breakdown,
            "blockers": prev.get("blockers", []),
            "nextSteps": prev.get("nextSteps", []),
            "lists": lists_out
        })

    # Keep consistent order: MechForge, Another One, BrainZ
    order = {"mechforge": 0, "anotherone": 1, "brainz": 2}
    boards_out.sort(key=lambda b: order.get(b["id"], 99))

    from datetime import datetime
    out = {"updatedAt": datetime.now().isoformat(timespec="seconds"), "boards": boards_out}
    with open(BOARDS_PATH, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    print(json.dumps({"ok": True, "boards": len(boards_out), "cards": sum(b["cardCount"] for b in boards_out)}))


if __name__ == "__main__":
    main()
