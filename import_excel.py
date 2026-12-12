"""One-time import of the Excel tracker ("Statistik Zwoide.xlsx") into Zwoide's data files.

- Seasons without match reports (2024/25, 2025/26) -> data/history/<season>.json (complete games).
- Games of the current season -> data/manual/<gID>.json (only the manual values; everything else
  comes from the match report). Spieltag N is matched to our N-th game with a report.

Usage:  python import_excel.py PATH_TO_XLSX [--hs PATH] [--force]
"""
from __future__ import annotations

import argparse
import difflib
import json
import sys
from collections import defaultdict
from datetime import datetime
from pathlib import Path

import openpyxl

import build

POS_MAP = {"Linksaußen": "LA", "Rückraum links": "RL", "Rückraum Mitte": "RM", "Rückraum rechts": "RR",
           "Rechtsaußen": "RA", "Kreisläufer": "KM", "Gegenstoß": "GS", "7m": "7m"}


def n(v) -> int:
    try:
        return int(v or 0)
    except (TypeError, ValueError):
        return 0


def rows(ws, header_row: int) -> list[dict]:
    it = ws.iter_rows(min_row=header_row, values_only=True)
    head = [str(h).strip() if h is not None else "" for h in next(it)]
    return [dict(zip(head, r)) for r in it if r and r[1]]


def find_header(ws, first: str) -> int:
    for i, r in enumerate(ws.iter_rows(min_row=1, max_row=10, values_only=True), start=1):
        if r and r[0] == first:
            return i
    raise ValueError(f"header '{first}' not found in {ws.title}")


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("xlsx", type=Path)
    ap.add_argument("--hs", type=Path)
    ap.add_argument("--force", action="store_true", help="overwrite existing manual files")
    args = ap.parse_args()
    cfg = build.load_config()
    wb = openpyxl.load_workbook(args.xlsx, read_only=True, data_only=True)

    spiele = {r["Spiel-ID"]: r for r in rows(wb["Daten Spiele"], find_header(wb["Daten Spiele"], "Spiel-ID"))}
    team_rows = rows(wb["Eingabe Team"], find_header(wb["Eingabe Team"], "Datensatz-ID"))
    player_rows = rows(wb["Eingabe Spieler"], find_header(wb["Eingabe Spieler"], "Datensatz-ID"))
    roster = [r["Spieler"] for r in rows(wb["Daten Spieler"], find_header(wb["Daten Spieler"], "Spieler-ID"))]

    # Keeper short names -> full names (config first, then unique first-name match in the roster)
    keepers = dict(cfg.get("keepers", {}))
    for short in sorted({r["Akteur"] for r in team_rows if r["Bereich"] == "Torhüter" and r["Akteur"]}):
        if short in keepers:
            continue
        hits = [p for p in roster if p.split()[0].lower().startswith(short.lower())]
        if len(hits) == 1:
            keepers[short] = hits[0]
    unmapped = sorted({r["Akteur"] for r in team_rows if r["Bereich"] == "Torhüter" and r["Akteur"]} - set(keepers))

    # Current season: match Spieltag -> API game with report, and Excel names -> report names
    league = build.fetch_league(cfg["league"]["og"], cfg["league"]["lid"])
    played = [g for g in build.our_games(league, cfg["team"]) if build.has_report(g)]
    reports = {str(g["gID"]): build.get_report(g, args.hs) for g in played}
    report_names = set()
    for g in played:
        rep = reports[str(g["gID"])]
        if rep:
            side = "home" if build.is_ours(g["gHomeTeam"], cfg["team"]) else "guest"
            report_names |= {e["name"] for e in rep[side]["entries"] if not e["official"]}
    aliases = dict(cfg.get("name_aliases", {}))
    for name in sorted(set(roster) | {r["Spieler"] for r in player_rows}):
        if name in report_names or name in aliases:
            continue
        m = difflib.get_close_matches(name, list(report_names), n=1, cutoff=0.85)
        if m:
            aliases[name] = m[0]
    canon = lambda name: aliases.get(name, name)
    for short, full in list(keepers.items()):
        keepers[short] = canon(full)

    by_game_team = defaultdict(list)
    for r in team_rows:
        by_game_team[r["Spiel-ID"]].append(r)
    by_game_players = defaultdict(list)
    for r in player_rows:
        by_game_players[r["Spiel-ID"]].append(r)

    def manual_part(gid: str) -> dict | None:
        tr = by_game_team.get(gid, [])
        positions = {p: [0, 0, 0] for p in build.POSITIONS}
        team = {"tf": None, "bg": None}
        gk = {}
        any_team = False
        for r in tr:
            if r["Bereich"] == "Angriff" and r["Akteur"] in POS_MAP:
                vals = [n(r["Tore_Gegentore"]), n(r["Gehalten"]), n(r["Fehlwurf"])]
                positions[POS_MAP[r["Akteur"]]] = vals
                any_team |= any(vals)
            elif r["Bereich"] == "Spielwert":
                key = "tf" if r["Akteur"].startswith("Technische") else "bg"
                team[key] = n(r["Wert"]) if r["Wert"] is not None else None
                any_team |= r["Wert"] is not None
            elif r["Bereich"] == "Torhüter" and r["Akteur"]:
                slot = r["Datensatz-ID"].split("-")[3]  # TW1 / TW2
                k = gk.setdefault(slot, {"name": keepers.get(r["Akteur"], r["Akteur"]), "short": r["Akteur"],
                                         "cats": {c: [0, 0] for c in build.GK_CATS}})
                if r["Kategorie"] in k["cats"]:
                    k["cats"][r["Kategorie"]] = [n(r["Tore_Gegentore"]), n(r["Gehalten"])]
                    any_team |= bool(n(r["Tore_Gegentore"]) or n(r["Gehalten"]))
        players = {}
        any_players = False
        for r in by_game_players.get(gid, []):
            vals = {"saved": n(r["Gehalten_Gegner"]), "miss": n(r["Fehlwurf"]), "tf": n(r["Technische_Fehler"]),
                    "bg": n(r["Ballgewinn_Abwehr"])}
            if any(vals.values()):
                any_players = True
            if str(r.get("Aktiv") or "").strip().upper() == "X" or any(vals.values()) or n(r["Tore"]):
                players[canon(r["Spieler"])] = vals
        if not any_team and not any_players:
            return None
        return {"positions": positions if any_team else None, "team": team,
                "keepers": [gk[s] for s in sorted(gk)], "players": players,
                "complete": {"team": spiele.get(gid, {}).get("Teamstatus") == "Erfasst",
                             "players": spiele.get(gid, {}).get("Spielerstatus") == "Erfasst"}}

    current = cfg["season"]
    seasons = defaultdict(list)
    written = skipped = 0
    for gid, sp in spiele.items():
        season = str(sp["Saison"])
        man = manual_part(gid)
        if season == current:
            idx = n(sp["Spieltag"]) - 1
            if man is None or idx >= len(played):
                continue
            g = played[idx]
            home = build.is_ours(g["gHomeTeam"], cfg["team"])
            if home != (sp["Ort"] == "Heim"):
                print(f"  ! {gid}: Heim/Auswärts passt nicht zu Spiel {g['gID']} ({g['gHomeTeam']} - {g['gGuestTeam']})")
            path = build.MANUAL / f"{g['gID']}.json"
            if path.exists() and not args.force:
                skipped += 1
                continue
            man.update({"key": str(g["gID"]), "source": f"Excel {gid}", "updated": datetime.now(build.TZ).isoformat(timespec="seconds")})
            path.write_text(json.dumps(man, ensure_ascii=False, indent=1), encoding="utf-8")
            written += 1
            continue
        # History season: complete game from Excel
        prow = by_game_players.get(gid, [])
        players = []
        for r in prow:
            active = str(r.get("Aktiv") or "").strip().upper() == "X"
            vals = [n(r[k]) for k in ("Tore", "Gehalten_Gegner", "Fehlwurf", "Technische_Fehler", "Ballgewinn_Abwehr",
                                      "7m_getroffen", "7m_geworfen", "Gelbe_Karten", "2min_Strafen", "Disqualifikation")]
            if not active and not any(vals):
                continue
            entered = man is not None and (man["complete"]["players"] or any(vals[1:5]))
            players.append({"name": canon(r["Spieler"]), "no": "", "goals": vals[0], "m7g": vals[5], "m7a": vals[6],
                            "yel": vals[7], "two": vals[8], "dis": vals[9],
                            "saved": vals[1] if entered else None, "miss": vals[2] if entered else None,
                            "tf": vals[3] if entered else None, "bg": vals[4] if entered else None})
        goals = n(sp.get("Tore")) or sum(p["goals"] for p in players)
        against = n(sp.get("Gegentore"))
        if not players and not man:
            continue
        hg = {"key": gid, "season": season, "round": n(sp["Spieltag"]), "date": None, "time": None,
              "home": sp["Ort"] == "Heim", "opp": sp["Gegner"], "goals": goals if goals else None,
              "against": against if against else None, "half": None, "sgid": None, "venue": None, "source": "excel",
              "players": players, "opp7m": None, "events": [], "warnings": [],
              "manual": bool(man and man["positions"]), "positions": man["positions"] if man else None,
              "team": man["team"] if man else None, "keepers": man["keepers"] if man else [], "updated": None}
        seasons[season].append(hg)

    build.HISTORY.mkdir(parents=True, exist_ok=True)
    for season, games in seasons.items():
        f = build.HISTORY / f"{season.replace('/', '-')}.json"
        f.write_text(json.dumps({"season": season, "source": args.xlsx.name, "games": sorted(games, key=lambda g: g["round"])},
                                ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"History {season}: {len(games)} games -> {f.name}")
    print(f"Current season {current}: {written} manual files written, {skipped} kept (use --force to overwrite)")
    print("Keepers:", keepers)
    if unmapped:
        print("  ! Keeper short names without full name:", unmapped)
    if aliases:
        print("Name aliases (Excel -> report):", aliases)
    cfg["keepers"], cfg["name_aliases"] = keepers, aliases
    (build.ROOT / "config.json").write_text(json.dumps(cfg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
