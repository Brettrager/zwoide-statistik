# Zwoide

Team statistics for HC Winnenden 2 (men, M-BL-2-SRM). Replaces the Excel tracker. Live at
`https://brettrager.github.io/zwoide-statistik/`. This site is shared only with the team and is not
linked from Handballstatistik.

## Where the data comes from

| Data | Source |
|---|---|
| Schedule, result, roster, goals, 7m, cards, 2-min, play-by-play | handball4all match report (automatic) |
| Positions (Tor/Gehalten/Fehlwurf), team TF/Ballgewinn, goalkeepers, per player Gehalten/Fehlwurf/TF/BG | Entered in the app (`#/erfassen`) from the paper Spielbogen → `data/manual/<gID>.json` |
| 2024/25, 2025/26 | One-time import from the Excel tracker → `data/history/*.json` |
| Opponent shot sheets (photos) | Uploaded in the app (`#/bogen`, linked from Erfassen) to the **private** repo `Brettrager/zwoide-bogen` under `inbox/<timestamp>/`, resized to max. 2800 px JPEG. Read by Claude in a session; the photos never go into this public repo |
| Opponent shots (digitised sheets) | `data/shots/<game key>.json`: per shot jersey no., situation (`A`/`R`/`F`, `m7`), result (`goal`/`save`/`miss`), position `x`,`y` (0–1 inside the goal as drawn on the sheet; outside = miss), optional `type` (Heber/Dreher) and `unsure`. Shown on the opponent page (3×3 zones) |

The team's report totals are authoritative for goals; the team totals for TF and Ballgewinn are
authoritative, and player values can add up to less ("nicht zugeordnet").

## How it updates

- **Saving in the app** commits `data/manual/<gID>.json` through the GitHub API, using a fine-grained
  token stored only in that browser (Contents: read and write, this repo and `zwoide-bogen` only). The push starts the
  workflow, so the site is updated after about 2 minutes.
- **After every game**, the workflow checks every 5 minutes from kickoff + 75 min (`due_check.py`) and
  rebuilds as soon as the report is there. If there's still no report at kickoff + 2.5 h, the run fails
  (e-mail) and it checks hourly until midnight.
- **Every Monday at 05:30 UTC** there's a full rebuild as the fallback.
- The build (`build.py`) checks out the public `handballstatistik` repo and uses its `parse_report.py`
  (and its parse cache), so there's no copied parser code. Parsed reports of our games are cached in
  `data/reports/`.

## Local use

```
pip install -r requirements.txt openpyxl
python build.py --hs ../handballstatistik     # path to a handballstatistik checkout
python -m http.server 8765 --directory _site
python import_excel.py "<Statistik Zwoide.xlsx>" --hs ../handballstatistik   # one-time import (already done)
```

## New season

In `config.json`, add the old `league` to `past_leagues` (so its games, reports and manual stats stay
in the site), then put the new `season` and the new `league.lid` (in the handball4all portal URL:
`lId=`) under `league`. If HC Winnenden 2 changes league, `short` changes too.

Goalkeeper nicknames from the Excel data are mapped to full names under `keepers` in `config.json`.

## Wrong names in a match report

If the report lists the wrong player, add a correction to `config.json` under `report_overrides`:
`{"<sGID>": {"home"|"guest": {"<shirt number>": "Correct Name"}}}` (the same format as in
handballstatistik). Goals, penalties and events stay with the shirt number; values already saved
under the old name move to the new one. The game view shows a note about the correction.
