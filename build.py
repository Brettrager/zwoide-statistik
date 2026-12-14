"""Build the Zwoide site: handball4all match reports + manual stats + Excel history -> _site/.

Usage:
    python build.py [--hs PATH] [--out _site]

--hs points to a checkout of the handballstatistik repo; its parse_report.py is used to parse
new match reports and its data/parsed cache is reused when a report is already there.
Parsed reports of our games are cached in data/reports/{sGID}.json (reports never change).
"""
from __future__ import annotations

import argparse
import difflib
import json
import re
import shutil
import sys
import time
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import requests

ROOT = Path(__file__).parent
DATA = ROOT / "data"
REPORTS = DATA / "reports"
MANUAL = DATA / "manual"
HISTORY = DATA / "history"
SHOTS = DATA / "shots"  # opponent shot sheets read from photos: data/shots/<game key>.json
WEB = ROOT / "web"
API = "https://spo.handball4all.de/service/if_g_json.php"
REPORT_URL = "https://spo.handball4all.de/misc/sboPublicReports.php?sGID={}"
HEADERS = {"User-Agent": "zwoide-statistik/1.0 (private, non-commercial)"}
TZ = ZoneInfo("Europe/Berlin")
POSITIONS = ["LA", "RL", "RM", "RR", "RA", "KM", "GS", "7m"]
GK_CATS = ["Außen", "Rückraum", "Frei", "7m"]


def load_config() -> dict:
    return json.loads((ROOT / "config.json").read_text(encoding="utf-8"))


def fetch_league(og: int, lid: int) -> dict:
    r = requests.get(API, params={"ca": 1, "cl": lid, "cmd": "ps", "og": og}, headers=HEADERS, timeout=30)
    r.raise_for_status()
    return r.json()[0]


def to_int(v):
    try:
        return int(str(v).strip())
    except (TypeError, ValueError):
        return None


def is_ours(name: str, team: str) -> bool:
    return name.strip() == team


def kickoff(g: dict) -> datetime | None:
    try:
        return datetime.strptime(f"{g['gDate'].strip()} {g['gTime'].strip()}", "%d.%m.%y %H:%M").replace(tzinfo=TZ)
    except ValueError:
        return None


def our_games(league: dict, team: str) -> list[dict]:
    games = [g for g in league["content"]["futureGames"]["games"]
             if is_ours(g["gHomeTeam"], team) or is_ours(g["gGuestTeam"], team)]
    return sorted(games, key=lambda g: kickoff(g) or datetime.max.replace(tzinfo=TZ))


def has_report(g: dict) -> bool:
    return str(g.get("sGID") or "").strip() not in ("", "0")


def get_report(g: dict, hs_dir: Path | None) -> dict | None:
    """Parsed report for a game: own cache -> handballstatistik cache -> download + parse."""
    sgid = str(g["sGID"])
    cache = REPORTS / f"{sgid}.json"
    if cache.exists():
        return json.loads(cache.read_text(encoding="utf-8"))
    rep = None
    if hs_dir and (hs_dir / "data" / "parsed" / f"{sgid}.json").exists():
        rep = json.loads((hs_dir / "data" / "parsed" / f"{sgid}.json").read_text(encoding="utf-8"))
    elif hs_dir:
        sys.path.insert(0, str(hs_dir))
        from parse_report import parse_report  # type: ignore
        r = requests.get(REPORT_URL.format(sgid), headers=HEADERS, timeout=60)
        if r.status_code != 200 or not r.content.startswith(b"%PDF"):
            print(f"  ! report {sgid} not available yet ({r.status_code})")
            return None
        tmp = REPORTS / f"{sgid}.pdf"
        tmp.write_bytes(r.content)
        try:
            rep = parse_report(str(tmp), g["gHomeTeam"], g["gGuestTeam"])
        finally:
            tmp.unlink(missing_ok=True)
        time.sleep(0.5)
    if rep is None:
        print(f"  ! report {sgid}: no parser available (use --hs)")
        return None
    REPORTS.mkdir(parents=True, exist_ok=True)
    cache.write_text(json.dumps(rep, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"  + report {sgid} cached")
    return rep


def season_of(dt: datetime) -> str:
    y = dt.year if dt.month >= 7 else dt.year - 1
    return f"{y}/{str(y + 1)[2:]}"


def club_of(name: str) -> str:
    """Key for the same opponent *team* across seasons: drops founding years ('SG Schorndorf 1846 2'
    = 'SG Schorndorf 2'), 'Handball' and punctuation, but keeps the team number (2nd team != 1st team)."""
    n = re.sub(r"\b(18|19|20)\d\d\b", " ", name)
    n = re.sub(r"\bhandball\b", " ", n, flags=re.I)
    m = re.search(r"\s(\d{1,2})\s*$", n.strip())
    num = m.group(1) if m else "1"
    base = re.sub(r"\s+\d{1,2}\s*$", "", n.strip())
    return re.sub(r"[^a-z0-9äöüß]", "", base.lower()) + "-" + num


def player_row(e: dict) -> dict:
    return {"name": e["name"], "no": e["code"], "goals": e["goals"], "m7g": e["sevenm_goals"],
            "m7a": e["sevenm_attempts"], "yel": 1 if e["warning"] else 0, "two": len(e["penalties"]),
            "dis": 1 if e["disq"] else 0}


def apply_manual(game: dict, man: dict | None, aliases: dict) -> None:
    game["manual"] = bool(man)
    game["positions"] = man.get("positions") if man else None
    game["team"] = man.get("team") if man else None
    game["keepers"] = man.get("keepers", []) if man else []
    game["updated"] = man.get("updated") if man else None
    stats = {aliases.get(k, k): v for k, v in (man or {}).get("players", {}).items()}
    for p in game["players"]:
        s = stats.pop(p["name"], None)
        for k in ("saved", "miss", "tf", "bg"):
            p[k] = (s or {}).get(k, 0) if man else None
    if stats:
        game.setdefault("warnings", []).append("Manuelle Werte für Spieler ohne Einsatz laut Bericht: " + ", ".join(stats))


def apply_overrides(rep: dict, ov: dict | None) -> tuple[dict, dict]:
    """Correct wrong names in a match report: {"home"|"guest": {"<shirt number>": "Correct Name"}}.
    Returns the corrected report and {old name: new name} (also used for values saved under the old name)."""
    if not ov:
        return rep, {}
    rep = json.loads(json.dumps(rep))
    renamed = {}
    for side, nums in ov.items():
        for e in rep[side]["entries"]:
            if not e["official"] and str(e["code"]) in nums:
                renamed[e["name"]] = nums[str(e["code"])]
                e["name"] = nums[str(e["code"])]
        for ev in rep["events"]:
            if ev["side"] == side and str(ev.get("number") or "") in nums:
                ev["player"] = nums[str(ev["number"])]
    return rep, renamed


def build_report_game(g: dict, rep: dict, team: str, rnd: int, aliases: dict, overrides: dict | None = None) -> dict:
    rep, renamed = apply_overrides(rep, (overrides or {}).get(str(g["sGID"])))
    aliases = {**aliases, **renamed}
    side = "home" if is_ours(g["gHomeTeam"], team) else "guest"
    other = "guest" if side == "home" else "home"
    ko = kickoff(g)
    info = rep["info"]
    us, them = (0, 1) if side == "home" else (1, 0)
    players = [player_row(e) for e in rep[side]["entries"] if not e["official"]]
    opp_entries = [e for e in rep[other]["entries"] if not e["official"]]
    events = []
    for ev in rep["events"]:
        mine = 1 if ev["side"] == side else 0 if ev["side"] == other else -1
        sc = (ev["score_home"], ev["score_guest"])
        events.append([ev["minute"], ev["game_time"], sc[us], sc[them], ev["type"], mine, ev.get("player") or ""])
    game = {
        "key": str(g["gID"]), "season": season_of(ko), "round": rnd, "date": ko.strftime("%Y-%m-%d"),
        "time": ko.strftime("%H:%M"), "home": side == "home", "opp": rep[other]["team"] or (g["gGuestTeam"] if side == "home" else g["gHomeTeam"]),
        "goals": info["final"][us], "against": info["final"][them],
        "half": [info["half"][us], info["half"][them]] if info.get("half") else None,
        "sgid": str(g["sGID"]), "venue": info.get("venue") or g.get("gGymnasiumName"), "source": "report",
        "players": players, "opp7m": [sum(e["sevenm_goals"] for e in opp_entries), sum(e["sevenm_attempts"] for e in opp_entries)],
        "opp2min": sum(len(e["penalties"]) for e in opp_entries),
        "opp_players": [player_row(e) for e in opp_entries],
        "events": events, "warnings": list(rep.get("warnings", [])),
    }
    game["opp_club"] = club_of(game["opp"])
    man_path = MANUAL / f"{game['key']}.json"
    man = json.loads(man_path.read_text(encoding="utf-8")) if man_path.exists() else None
    for k in (man or {}).get("keepers", []):
        k["name"] = renamed.get(k.get("name"), k.get("name"))
    apply_manual(game, man, aliases)
    if renamed:
        game.setdefault("notes", []).append("Aufstellung korrigiert: " + ", ".join(f"{a} → {b}" for a, b in renamed.items()))
    return game


def load_any_report(sgid: str, hs_dir: Path | None) -> dict | None:
    """Parsed report from our cache or the handballstatistik cache (no download for other teams' games)."""
    for p in (REPORTS / f"{sgid}.json", hs_dir / "data" / "parsed" / f"{sgid}.json" if hs_dir else None):
        if p and p.exists():
            return json.loads(p.read_text(encoding="utf-8"))
    return None


def scouting(league: dict, team: str, hs_dir: Path | None) -> dict:
    """Per opponent team of the current league: form, scorers, 7m, penalties, goals by game phase.
    Built from all league games whose report is in a cache."""
    games = [g for g in league["content"]["futureGames"]["games"] if has_report(g)]
    teams: dict[str, dict] = {}
    short_full: dict[str, str] = {}
    reps = {}
    for g in games:
        rep = load_any_report(str(g["sGID"]), hs_dir)
        if rep:
            reps[g["gID"]] = rep
            short_full[g["gHomeTeam"]] = rep["home"]["team"]
            short_full[g["gGuestTeam"]] = rep["guest"]["team"]

    def entry(full: str) -> dict:
        k = club_of(full)
        if k not in teams:
            teams[k] = {"name": full, "games": [], "players": {}, "phase_for": [0] * 6, "phase_against": [0] * 6,
                        "m7": [0, 0], "m7_against": [0, 0], "two": 0, "two_against": 0, "half": [0, 0, 0, 0], "n_rep": 0}
        return teams[k]

    for g in sorted(games, key=lambda x: kickoff(x) or datetime.max.replace(tzinfo=TZ)):
        ko = kickoff(g)
        hg, gg = to_int(g["gHomeGoals"]), to_int(g["gGuestGoals"])
        if hg is None or gg is None:
            continue
        for side, other, gf, ga in (("home", "guest", hg, gg), ("guest", "home", gg, hg)):
            short = g["gHomeTeam"] if side == "home" else g["gGuestTeam"]
            oshort = g["gGuestTeam"] if side == "home" else g["gHomeTeam"]
            full = short_full.get(short, short)
            if full == team:
                continue
            t = entry(full)
            t["games"].append({"date": ko.strftime("%Y-%m-%d") if ko else None, "home": side == "home",
                               "opp": short_full.get(oshort, oshort), "gf": gf, "ga": ga, "us": short_full.get(oshort, oshort) == team})
            rep = reps.get(g["gID"])
            if not rep:
                continue
            t["n_rep"] += 1
            info = rep["info"]
            if info.get("half"):
                hi = 0 if side == "home" else 1
                t["half"][0] += info["half"][hi]; t["half"][1] += info["half"][1 - hi]
                t["half"][2] += gf - info["half"][hi]; t["half"][3] += ga - info["half"][1 - hi]
            for e in rep[side]["entries"]:
                if e["official"]:
                    continue
                p = t["players"].setdefault(e["name"], {"name": e["name"], "no": e["code"], "gp": 0, "goals": 0, "m7g": 0,
                                                         "m7a": 0, "two": 0, "yel": 0, "dis": 0, "vs_us": 0, "gp_us": 0})
                p["no"] = e["code"] or p["no"]
                p["gp"] += 1; p["goals"] += e["goals"]; p["m7g"] += e["sevenm_goals"]; p["m7a"] += e["sevenm_attempts"]
                p["two"] += len(e["penalties"]); p["yel"] += 1 if e["warning"] else 0; p["dis"] += 1 if e["disq"] else 0
                if short_full.get(oshort) == team:
                    p["vs_us"] += e["goals"]; p["gp_us"] += 1
                t["m7"][0] += e["sevenm_goals"]; t["m7"][1] += e["sevenm_attempts"]; t["two"] += len(e["penalties"])
            for e in rep[other]["entries"]:
                if not e["official"]:
                    t["m7_against"][0] += e["sevenm_goals"]; t["m7_against"][1] += e["sevenm_attempts"]
                    t["two_against"] += len(e["penalties"])
            for ev in rep["events"]:
                if ev["type"] in ("goal", "7m_goal") and ev["side"] in ("home", "guest"):
                    b = min(5, max(0, ev["minute"]) * 6 // max(60, ev["minute"] + 1))
                    (t["phase_for"] if ev["side"] == side else t["phase_against"])[b] += 1
    for t in teams.values():
        t["players"] = sorted(t["players"].values(), key=lambda p: (-p["goals"], p["name"]))
    return teams


def write_schedule(games: list[dict], team: str) -> None:
    out = [{"gid": str(g["gID"]), "kickoff": kickoff(g).isoformat() if kickoff(g) else None,
            "sgid": str(g["sGID"]) if has_report(g) else None,
            "home": g["gHomeTeam"], "guest": g["gGuestTeam"]} for g in games]
    (DATA / "schedule.json").write_text(json.dumps({"team": team, "games": out}, ensure_ascii=False, indent=1),
                                        encoding="utf-8")


def standings(league: dict, team: str) -> list[dict]:
    teams = {t["teamID"]: t["teamName"] for t in league["content"]["teamsList"]}
    rows, last = [], None
    for s in league["content"]["score"]:
        last = int(s["tabScore"]) if str(s["tabScore"]).strip().isdigit() else last
        rows.append({"pos": last, "team": s.get("tabTeamname") or teams.get(s["tabTeamID"], ""),
                     "played": int(s["numPlayedGames"]), "w": int(s["numWonGames"]), "d": int(s["numEqualGames"]),
                     "l": int(s["numLostGames"]), "gf": int(s["numGoalsShot"]), "ga": int(s["numGoalsGot"]),
                     "pts": f"{s['pointsPlus']}:{s['pointsMinus']}", "ours": teams.get(s["tabTeamID"]) == team})
    return rows


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--hs", type=Path, help="checkout of the handballstatistik repo (parser + cache)")
    ap.add_argument("--out", type=Path, default=ROOT / "_site")
    args = ap.parse_args()
    cfg = load_config()
    team = cfg["team"]
    aliases = cfg.get("name_aliases", {})

    league = fetch_league(cfg["league"]["og"], cfg["league"]["lid"])
    games_api = our_games(league, team)
    write_schedule(games_api, team)
    print(f"{league['head']['sname']}: {len(games_api)} games of {team}")

    games, future = [], []
    for i, g in enumerate(games_api, start=1):
        ko = kickoff(g)
        rep = get_report(g, args.hs) if has_report(g) else None
        if rep:
            games.append(build_report_game(g, rep, team, i, aliases, cfg.get("report_overrides")))
        elif ko:
            home = is_ours(g["gHomeTeam"], team)
            future.append({"key": str(g["gID"]), "round": i, "date": ko.strftime("%Y-%m-%d"), "time": ko.strftime("%H:%M"),
                           "home": home, "opp": g["gGuestTeam"] if home else g["gHomeTeam"],
                           "venue": g.get("gGymnasiumName"), "played": ko < datetime.now(TZ)})

    # Earlier seasons that had match reports (config past_leagues): their games stay in the site
    for past in cfg.get("past_leagues", []):
        try:
            pl = fetch_league(past["og"], past["lid"])
        except Exception as exc:  # keep the current season building
            print(f"  ! past league {past}: {exc}")
            continue
        for i, g in enumerate(our_games(pl, team), start=1):
            if has_report(g) and (rep := get_report(g, args.hs)):
                games.append(build_report_game(g, rep, team, i, aliases, cfg.get("report_overrides")))

    for f in sorted(HISTORY.glob("*.json")):
        for hg in json.loads(f.read_text(encoding="utf-8"))["games"]:
            hg["opp_club"] = club_of(hg["opp"])
            games.append(hg)

    # Opponent shots from the paper shot sheets (photos, digitised by Claude)
    for g in games:
        f = SHOTS / f"{g['key']}.json"
        if f.exists():
            sd = json.loads(f.read_text(encoding="utf-8"))
            g["opp_shots"] = sd["shots"]
            g["opp_shots_note"] = sd.get("note") or ""
            g["opp_shots_date"] = sd.get("date")

    # Short opponent names from the API (for the table and upcoming games) -> full report names
    short_to_full: dict[str, str] = {}
    full_names = [t["teamName"] for t in league["content"]["teamsList"]]
    for g in games_api:
        rep_g = next((x for x in games if x["key"] == str(g["gID"])), None)
        if rep_g:  # a played game tells us the exact short -> full mapping
            short_to_full[g["gGuestTeam"] if rep_g["home"] else g["gHomeTeam"]] = rep_g["opp"]
    for f in future:
        m = difflib.get_close_matches(f["opp"], full_names, n=1, cutoff=0.3)
        f["opp_full"] = short_to_full.get(f["opp"]) or (m[0] if m else f["opp"])
        f["opp_club"] = club_of(f["opp_full"])

    data = {
        "title": cfg["title"], "team": team, "season": cfg["season"], "built": datetime.now(TZ).isoformat(timespec="seconds"),
        "league": league["head"]["name"], "actualized": league["head"].get("actualized", ""),
        "repo": cfg["repo"], "scans_repo": cfg.get("scans_repo"), "keepers": cfg.get("keepers", {}), "player_positions": cfg.get("player_positions", {}), "positions": POSITIONS, "gk_cats": GK_CATS,
        "games": sorted(games, key=lambda g: (g["season"], g.get("date") or "", g["round"])),
        "future": future, "standings": standings(league, team), "scout": scouting(league, team, args.hs),
    }
    out = args.out
    out.mkdir(parents=True, exist_ok=True)
    for old in out.iterdir():  # empty instead of deleting the folder (sync tools may lock the folder)
        shutil.rmtree(old) if old.is_dir() else old.unlink()
    shutil.copytree(WEB, out, dirs_exist_ok=True)
    stamp = data["built"].replace(":", "").replace("-", "")
    (out / "data.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    idx = out / "index.html"
    idx.write_text(idx.read_text(encoding="utf-8").replace("__BUILD__", stamp), encoding="utf-8")
    (out / ".nojekyll").write_text("")
    n_rep = sum(1 for g in games if g.get("source") == "report")
    n_man = sum(1 for g in games if g.get("source") == "report" and g["manual"])
    print(f"Built {out}: {len(games)} games ({n_rep} with report, {n_man} of them with manual stats), {len(future)} upcoming")


if __name__ == "__main__":
    main()
