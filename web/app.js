/* Zwoide – Teamstatistik HC Winnenden 2. Vanilla JS, no dependencies. */
(() => {
'use strict';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sum = (a, f = x => x) => a.reduce((s, x) => s + (f(x) || 0), 0);
const app = $('#app');

let D = null;
const S = { season: localStorage.zw_season || '', sort: {}, mode: {}, wb: { ha: 'all', game: '' } };
const POS_NAME = { LA: 'Linksaußen', RL: 'Rückraum links', RM: 'Rückraum Mitte', RR: 'Rückraum rechts', RA: 'Rechtsaußen', KM: 'Kreis', GS: 'Gegenstoß', '7m': '7m' };
const GROUPS = [['Rückraum', ['RL', 'RM', 'RR']], ['Außen', ['LA', 'RA']], ['Kreis', ['KM']], ['Gegenstoß', ['GS']], ['7m', ['7m']]];
const ZONE_GROUP = { LA: 'Außen', RA: 'Außen', RL: 'Rückraum', RM: 'Rückraum', RR: 'Rückraum', KM: 'Kreis', '7m': '7m', GS: '' };
const PLAYER_GROUP = { LA: 'Außen', RA: 'Außen', RL: 'Rückraum', RM: 'Rückraum', RR: 'Rückraum', KM: 'Kreis', TW: 'Torhüter' };
const playerPos = name => { const v = (D.player_positions || {})[name]; return v ? (Array.isArray(v) ? v : [v]) : []; };
const playerGroup = name => PLAYER_GROUP[playerPos(name)[0]] || null;
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

/* ---------- formatting ---------- */
const pctN = (a, b) => b ? 100 * a / b : null;
const pct = (a, b) => b ? Math.round(100 * a / b) + ' %' : '–';
const dec = (v, d = 1) => v == null || isNaN(v) ? '–' : v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const per = (a, n) => n ? dec(a / n) : '–';
function fmtDate(g, long) {
  if (!g.date) return `Spieltag ${g.round}`;
  const d = new Date(g.date + 'T12:00:00');
  const s = `${WD[d.getDay()]} ${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.`;
  return long ? `${s}${d.getFullYear()}${g.time ? ', ' + g.time + ' Uhr' : ''}` : s;
}
const result = g => g.goals == null || g.against == null ? null : g.goals > g.against ? 'W' : g.goals < g.against ? 'L' : 'D';
const RES_TXT = { W: 'S', D: 'U', L: 'N' };
const badge = g => { const r = result(g); return r ? `<span class="badge res-${r}">${RES_TXT[r]}</span>` : ''; };
const score = g => `${g.goals ?? '?'}:${g.against ?? '?'}`;
const vs = g => (g.home ? 'vs ' : '@ ') + g.opp;
const shortOpp = n => n.replace(/^(HSG|SG|TSV|TSF|SV|SC|TV|HC|VfL|MTV|TSB|SF|HSV|Hbi)\s+/, '').replace(/\s+1846|\s+1897|\s+1902/, '');
const keeperLabel = k => k.short || (k.name || '').split(' ')[0];
const isAll = () => S.season === 'all';
const seasonGames = (season = S.season) => D.games.filter(g => season === 'all' || g.season === season);
const enc = encodeURIComponent;

/* ---------- aggregation ---------- */
function teamAgg(games) {
  const a = { n: games.length, W: 0, D: 0, L: 0, goals: 0, against: 0, scored: 0, pos: {}, mg: 0, tf: 0, tfN: 0, bg: 0, bgN: 0,
    m7g: 0, m7a: 0, gkS: 0, gkG: 0, gkN: 0, two: 0 };
  D.positions.forEach(p => a.pos[p] = [0, 0, 0]);
  for (const g of games) {
    const r = result(g); if (r) { a[r]++; a.goals += g.goals; a.against += g.against; a.scored++; }
    a.m7g += sum(g.players, p => p.m7g); a.m7a += sum(g.players, p => p.m7a); a.two += sum(g.players, p => p.two);
    if (g.positions) { a.mg++; for (const p of D.positions) (g.positions[p] || [0, 0, 0]).forEach((v, i) => a.pos[p][i] += v); }
    if (g.team && g.team.tf != null) { a.tf += g.team.tf; a.tfN++; }
    if (g.team && g.team.bg != null) { a.bg += g.team.bg; a.bgN++; }
    if (g.keepers && g.keepers.length) { a.gkN++; for (const k of g.keepers) for (const c of D.gk_cats) { a.gkG += k.cats[c][0]; a.gkS += k.cats[c][1]; } }
  }
  const t = Object.values(a.pos).reduce((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]);
  a.shots = t; a.shotRate = pctN(t[0], t[0] + t[1] + t[2]); a.gkRate = pctN(a.gkS, a.gkS + a.gkG);
  a.pts = 2 * a.W + a.D;
  return a;
}
function gameShotRate(g) { if (!g.positions) return null; const t = D.positions.reduce((s, p) => s.map((v, i) => v + g.positions[p][i]), [0, 0, 0]); return pctN(t[0], t[0] + t[1] + t[2]); }
function gameGkRate(g) { if (!g.keepers || !g.keepers.length) return null; let s = 0, c = 0; for (const k of g.keepers) for (const cat of D.gk_cats) { c += k.cats[cat][0]; s += k.cats[cat][1]; } return pctN(s, s + c); }

function playerAgg(games) {
  const m = new Map();
  for (const g of games) for (const p of g.players) {
    let a = m.get(p.name);
    if (!a) m.set(p.name, a = { name: p.name, gp: 0, goals: 0, m7g: 0, m7a: 0, yel: 0, two: 0, dis: 0, saved: 0, miss: 0, tf: 0, bg: 0, gq: 0, mGames: 0, last: '' });
    a.gp++; a.goals += p.goals; a.m7g += p.m7g; a.m7a += p.m7a; a.yel += p.yel; a.two += p.two; a.dis += p.dis;
    if (p.saved != null) { a.mGames++; a.saved += p.saved; a.miss += p.miss; a.tf += p.tf; a.bg += p.bg; a.gq += p.goals; }
    if (p.no) a.last = p.no;
  }
  for (const a of m.values()) a.rate = pctN(a.gq, a.gq + a.saved + a.miss);
  return [...m.values()];
}
function keeperAgg(games) {
  const m = new Map();
  for (const g of games) for (const k of g.keepers || []) {
    const id = k.name || k.short; let a = m.get(id);
    if (!a) { a = { id, name: k.name, short: keeperLabel(k), gp: 0, cats: {}, G: 0, S: 0, games: [] }; D.gk_cats.forEach(c => a.cats[c] = [0, 0]); m.set(id, a); }
    let gG = 0, gS = 0;
    for (const c of D.gk_cats) { a.cats[c][0] += k.cats[c][0]; a.cats[c][1] += k.cats[c][1]; gG += k.cats[c][0]; gS += k.cats[c][1]; }
    if (gG + gS === 0) continue;
    a.gp++; a.G += gG; a.S += gS; a.games.push({ g, G: gG, S: gS });
  }
  const list = [...m.values()].filter(a => a.gp);
  list.forEach(a => a.rate = pctN(a.S, a.S + a.G));
  return list.sort((x, y) => (y.S + y.G) - (x.S + x.G));
}
// Stable colour per keeper (colour follows the entity): order of first appearance over all data
let KEEPER_ORDER = [];
const keeperColor = id => { const i = KEEPER_ORDER.indexOf(id); return ['var(--s1)', 'var(--s2)', 'var(--s3)'][i] || 'var(--text-3)'; };

/* ---------- checks (shared by game view and entry form) ---------- */
function checks(g, m) {
  const out = [];
  if (!m) return out;
  const P = m.positions;
  const pg = sum(D.positions, p => P[p][0]), ps = sum(D.positions, p => P[p][1]), pm = sum(D.positions, p => P[p][2]);
  const own7g = sum(g.players, p => p.m7g), own7a = sum(g.players, p => p.m7a);
  if (g.goals != null && pg !== g.goals) out.push(['warn', `Tore nach Positionen: ${pg}, Endstand laut Bericht: ${g.goals}`]);
  if (g.source === 'report') {
    if (P['7m'][0] !== own7g) out.push(['warn', `7m-Tore: ${P['7m'][0]} erfasst, laut Bericht ${own7g}`]);
    if (P['7m'][1] + P['7m'][2] !== own7a - own7g) out.push(['warn', `7m ohne Tor (Gehalten + Fehlwurf): ${P['7m'][1] + P['7m'][2]} erfasst, laut Bericht ${own7a - own7g}`]);
  }
  const pls = Object.values(m.players);
  const sS = sum(pls, p => p.saved), sM = sum(pls, p => p.miss), sT = sum(pls, p => p.tf), sB = sum(pls, p => p.bg);
  if (pls.some(p => p.saved || p.miss) || ps || pm) {
    if (sS !== ps) out.push(['warn', `Gehalten: Spieler ${sS}, Positionen ${ps}`]);
    if (sM !== pm) out.push(['warn', `Fehlwürfe: Spieler ${sM}, Positionen ${pm}`]);
  }
  const ks = (m.keepers || []).filter(k => k && k.name);
  if (ks.length) {
    const kg = sum(ks, k => sum(D.gk_cats, c => k.cats[c][0])), k7g = sum(ks, k => k.cats['7m'][0]), k7s = sum(ks, k => k.cats['7m'][1]);
    if (g.against != null && kg !== g.against) out.push(['warn', `Gegentore der Torhüter: ${kg}, Endstand laut Bericht: ${g.against}`]);
    if (g.opp7m) {
      if (k7g !== g.opp7m[0]) out.push(['warn', `7m-Gegentore: ${k7g} erfasst, laut Bericht ${g.opp7m[0]}`]);
      if (k7s > g.opp7m[1] - g.opp7m[0]) out.push(['warn', `7m gehalten: ${k7s} erfasst, laut Bericht hat der Gegner nur ${g.opp7m[1] - g.opp7m[0]} 7m nicht verwandelt`]);
    }
  } else out.push(['info', 'Keine Torhüter-Werte erfasst']);
  const tf = m.team.tf, bg = m.team.bg;
  if (tf == null || bg == null) out.push(['info', 'Team-Werte (TF / Ballgewinne) fehlen']);
  if (tf != null && sT > tf) out.push(['warn', `Technische Fehler: Spieler ${sT} > Team ${tf}`]);
  if (bg != null && sB > bg) out.push(['warn', `Ballgewinne: Spieler ${sB} > Team ${bg}`]);
  if (tf != null && sT < tf) out.push(['info', `${tf - sT} Technische Fehler keinem Spieler zugeordnet`]);
  if (bg != null && sB < bg) out.push(['info', `${bg - sB} Ballgewinne keinem Spieler zugeordnet`]);
  return out;
}
function modelFromGame(g) {
  if (!g.manual) return null;
  const players = {}; g.players.forEach(p => players[p.name] = { saved: p.saved || 0, miss: p.miss || 0, tf: p.tf || 0, bg: p.bg || 0 });
  return { positions: g.positions, team: g.team || { tf: null, bg: null }, keepers: g.keepers || [], players };
}
function notesHtml(list) {
  if (!list.length) return '<div class="notes"><div class="note ok"><span class="i">✓</span><span>Alle Kontrollen stimmen</span></div></div>';
  return `<div class="notes">${list.map(([lv, t]) => `<div class="note ${lv}"><span class="i">${lv === 'warn' ? '!' : 'i'}</span><span>${esc(t)}</span></div>`).join('')}</div>`;
}

/* ---------- charts (SVG) ---------- */
function chartWidth(kind = 'full') {
  const w = app.clientWidth - 34;
  if (kind === 'half') return window.innerWidth > 760 ? (w - 16) / 2 - 2 : w;
  return w;
}
const tipAttr = html => `data-tip="${esc(html)}"`;
function niceMax(v) { if (v <= 5) return 5; const p = Math.pow(10, Math.floor(Math.log10(v))); for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p; return v; }
function yAxis(x0, x1, y, max, H, top, steps = 4, fmt = v => v) {
  if (!Number.isInteger(max / steps)) steps = [5, 4, 2, 1].find(n => Number.isInteger(max / n)) || steps;
  let s = '';
  for (let i = 0; i <= steps; i++) {
    const v = max * i / steps, yy = top + H - H * i / steps;
    s += `<line class="gridline" x1="${x0}" x2="${x1}" y1="${yy}" y2="${yy}"/><text x="${x0 - 6}" y="${yy + 4}" text-anchor="end">${fmt(v)}</text>`;
  }
  return s;
}
// Grouped bars: Tore vs Gegentore per game
function chartGoals(games, width) {
  games = games.filter(g => g.goals != null);
  if (!games.length) return '<div class="empty">Keine Spiele</div>';
  const W = Math.max(300, width), H = 200, L = 30, R = 6, T = 10, B = 34, iw = W - L - R;
  const max = niceMax(Math.max(...games.map(g => Math.max(g.goals, g.against || 0))));
  const bw = iw / games.length, bar = Math.max(3, Math.min(16, bw / 2 - 3));
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H + T + B}" width="100%" role="img" aria-label="Tore und Gegentore je Spiel">`;
  s += yAxis(L, W - R, 0, max, H, T);
  games.forEach((g, i) => {
    const cx = L + bw * i + bw / 2;
    const h1 = H * g.goals / max, h2 = H * (g.against || 0) / max;
    s += `<path d="${roundTop(cx - bar - 1, T + H - h1, bar, h1)}" fill="var(--s1)"/>`;
    s += `<path d="${roundTop(cx + 1, T + H - h2, bar, h2)}" fill="var(--s2)"/>`;
    const lab = games.length > 14 ? (i % 2 ? '' : g.round) : (g.date ? fmtDate(g).slice(3, 9) : g.round);
    s += `<text x="${cx}" y="${T + H + 14}" text-anchor="middle">${esc(lab)}</text>`;
    if (games.length <= 14) s += `<text x="${cx}" y="${T + H + 27}" text-anchor="middle">${badgeTxt(g)}</text>`;
    s += `<a href="#/spiel/${enc(g.key)}"><rect class="hit" x="${cx - bw / 2}" y="${T}" width="${bw}" height="${H + B}" ${tipAttr(`<b>${fmtDate(g)} ${esc(vs(g))}</b><br>${score(g)} · Tore ${g.goals}, Gegentore ${g.against ?? '?'}`)}/></a>`;
  });
  return s + '</svg>';
}
const badgeTxt = g => ({ W: 'S', D: 'U', L: 'N' }[result(g)] || '');
function roundTop(x, y, w, h) {
  if (h <= 0) return '';
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
// Line chart of percentages over games, one axis (0-100 %)
function chartLines(games, series, width, opts = {}) {
  const W = Math.max(300, width), H = opts.h || 170, L = 34, R = 10, T = 10, B = 22, iw = W - L - R;
  if (!games.length) return '<div class="empty">Keine Spiele</div>';
  const n = games.length, x = i => L + (n === 1 ? iw / 2 : iw * i / (n - 1));
  const vals = series.flatMap(sr => games.map(sr.get)).filter(v => v != null);
  if (!vals.length) return '<div class="empty">Noch keine erfassten Werte</div>';
  const max = opts.max || 100, y = v => T + H - H * v / max;
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H + T + B}" width="100%" role="img" aria-label="${esc(opts.label || 'Verlauf')}">`;
  s += yAxis(L, W - R, 0, max, H, T, 4, v => opts.fmt ? opts.fmt(v) : Math.round(v) + '%');
  for (const sr of series) {
    let d = '', pen = false;
    games.forEach((g, i) => { const v = sr.get(g); if (v == null) { pen = false; return; } d += (pen ? 'L' : 'M') + x(i) + ',' + y(v); pen = true; });
    s += `<path d="${d}" fill="none" stroke="${sr.color}" stroke-width="2" stroke-linejoin="round"/>`;
    games.forEach((g, i) => { const v = sr.get(g); if (v != null) s += `<circle cx="${x(i)}" cy="${y(v)}" r="4" fill="${sr.color}" stroke="var(--surface)" stroke-width="2"/>`; });
  }
  games.forEach((g, i) => {
    if (n <= 14 || i % 2 === 0) s += `<text x="${x(i)}" y="${T + H + 16}" text-anchor="middle">${esc(g.date ? fmtDate(g).slice(3, 9) : g.round)}</text>`;
    const tip = `<b>${fmtDate(g)} ${esc(vs(g))}</b> ${score(g)}<br>` + series.map(sr => { const v = sr.get(g); return `${esc(sr.name)}: ${v == null ? '–' : (opts.fmt ? opts.fmt(v) : Math.round(v) + ' %')}`; }).join('<br>');
    const bw = n === 1 ? iw : iw / (n - 1);
    s += `<a href="#/spiel/${enc(g.key)}"><rect class="hit" x="${x(i) - bw / 2}" y="${T}" width="${bw}" height="${H}" ${tipAttr(tip)}/></a>`;
  });
  return s + '</svg>';
}
const legend = items => `<div class="legend">${items.map(([c, t]) => `<span class="pill"><span class="dot" style="background:${c}"></span>${esc(t)}</span>`).join('')}</div>`;

// Score over time from the match report
function chartTimeline(g, width) {
  const ev = g.events || [];
  if (!ev.length) return '<div class="empty">Kein Spielverlauf im Bericht</div>';
  const W = Math.max(300, width), H = 190, L = 30, R = 10, T = 10, B = 40, iw = W - L - R;
  const end = Math.max(60, ...ev.map(e => e[0] + 1));
  const max = niceMax(Math.max(g.goals || 0, g.against || 0, 1));
  const x = m => L + iw * m / end, y = v => T + H - H * v / max;
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H + T + B}" width="100%" role="img" aria-label="Spielverlauf">`;
  s += yAxis(L, W - R, 0, max, H, T, 4, v => Math.round(v));
  for (let m = 0; m <= end; m += 10) s += `<text x="${x(m)}" y="${T + H + 14}" text-anchor="middle">${m}'</text>`;
  s += `<line class="zero" x1="${x(end / 2)}" x2="${x(end / 2)}" y1="${T}" y2="${T + H}" stroke-dasharray="3 3"/>`;
  const goals = ev.filter(e => e[4] === 'goal' || e[4] === '7m_goal');
  const step = (us) => {
    let d = `M${x(0)},${y(0)}`, cur = 0;
    for (const e of goals) { const v = us ? e[2] : e[3]; if (v !== cur) { const t = timeMin(e[1]); d += `H${x(t)}V${y(v)}`; cur = v; } }
    return d + `H${x(end)}`;
  };
  s += `<path d="${step(false)}" fill="none" stroke="var(--s2)" stroke-width="2"/><path d="${step(true)}" fill="none" stroke="var(--s1)" stroke-width="2"/>`;
  // lead / deficit strip (goal difference over time)
  const dTop = T + H + 44, dH = 46, dMax = Math.max(3, ...goals.map(e => Math.abs(e[2] - e[3]))), dy = v => dTop + dH / 2 - (dH / 2) * v / dMax;
  let dPath = `M${x(0)},${dy(0)}`, cur = 0;
  for (const e of goals) { const v = e[2] - e[3]; if (v !== cur) { dPath += `H${x(timeMin(e[1]))}V${dy(v)}`; cur = v; } }
  dPath += `H${x(end)}V${dy(0)}Z`;
  s = s.replace(`viewBox="0 0 ${W} ${H + T + B}"`, `viewBox="0 0 ${W} ${dTop + dH + 4}"`);
  s += `<clipPath id="cpu"><rect x="${L}" y="${dTop - 2}" width="${iw}" height="${dH / 2 + 2}"/></clipPath><clipPath id="cpd"><rect x="${L}" y="${dTop + dH / 2}" width="${iw}" height="${dH / 2 + 2}"/></clipPath>`;
  s += `<path d="${dPath}" fill="var(--s1)" clip-path="url(#cpu)" opacity=".85"/><path d="${dPath}" fill="var(--s2)" clip-path="url(#cpd)" opacity=".85"/>`;
  s += `<line class="zero" x1="${L}" x2="${W - R}" y1="${dy(0)}" y2="${dy(0)}"/><text x="${L - 6}" y="${dy(dMax) + 8}" text-anchor="end">+${dMax}</text><text x="${L - 6}" y="${dy(-dMax)}" text-anchor="end">−${dMax}</text>`;
  s += `<text x="${L + 4}" y="${dTop - 4}">Führung / Rückstand</text>`;
  // 2-min penalties and timeouts as marks under the axis
  for (const e of ev) {
    const t = timeMin(e[1]);
    if (e[4] === '2min') s += `<rect x="${x(t) - 3}" y="${T + H + (e[5] === 1 ? 20 : 29)}" width="${Math.max(3, x(t + 2) - x(t))}" height="6" rx="2" fill="${e[5] === 1 ? 'var(--s1)' : 'var(--s2)'}" ${tipAttr(`${esc(e[1])} · 2 Minuten ${e[5] === 1 ? esc(e[6]) : 'Gegner'}`)}/>`;
    if (e[4] === 'timeout') s += `<line x1="${x(t)}" x2="${x(t)}" y1="${T}" y2="${T + H}" stroke="${e[5] === 1 ? 'var(--s1)' : 'var(--s2)'}" stroke-dasharray="2 4" opacity=".7"/>`;
  }
  // hover per minute
  for (let m = 0; m < end; m++) {
    const at = goals.filter(e => timeMin(e[1]) <= m + 1).pop();
    const inMin = ev.filter(e => e[0] === m && e[4] !== 'number_change');
    const tip = `<b>${m + 1}. Minute · ${at ? at[2] + ':' + at[3] : '0:0'}</b>` + inMin.map(e => `<br>${esc(e[1])} ${evText(e)}`).join('');
    s += `<rect class="hit" x="${x(m)}" y="${T}" width="${x(m + 1) - x(m)}" height="${H}" ${tipAttr(tip)}/><rect class="hit" x="${x(m)}" y="${dTop}" width="${x(m + 1) - x(m)}" height="${dH}" ${tipAttr(tip)}/>`;
  }
  return s + '</svg>';
}
const timeMin = gt => { const [m, s] = String(gt).split(':').map(Number); return m + (s || 0) / 60; };
function evText(e) {
  const who = e[5] === 1 ? esc(e[6]) : 'Gegner' + (e[6] ? ' (' + esc(e[6]) + ')' : '');
  return { goal: 'Tor ' + who, '7m_goal': '7m-Tor ' + who, '7m_miss': '7m ohne Tor ' + who, '2min': '2 Min. ' + who, warning: 'Gelb ' + who, disq: 'Rot ' + who, timeout: 'Auszeit ' + (e[5] === 1 ? D.team : 'Gegner') }[e[4]] || esc(e[4]);
}

// Court: shot outcome by position, colour = success rate (sequential blue)
function court(pos, opts = {}) {
  const tot = D.positions.reduce((s, p) => s + pos[p][0] + pos[p][1] + pos[p][2], 0);
  const Z = { LA: [8, 22, 76, 118], RA: [316, 22, 76, 118], KM: [136, 100, 128, 56], RL: [44, 172, 100, 84], RM: [150, 192, 100, 72], RR: [256, 172, 100, 84], '7m': [96, 288, 96, 48], GS: [208, 288, 96, 48] };
  let s = `<svg class="chart court${opts.click ? ' click' : ''}" viewBox="0 0 400 344" width="100%" role="img" aria-label="Wurfbild nach Positionen">`;
  s += `<rect class="floor" x="0" y="0" width="400" height="274" rx="10"/>`;
  s += `<g class="lines"><line x1="0" y1="12" x2="400" y2="12"/><rect x="170" y="4" width="60" height="8" fill="var(--text-3)" stroke="none"/>`;
  s += `<path d="M40,12 Q40,150 200,150 Q360,150 360,12"/><path d="M0,70 Q4,214 200,214 Q396,214 400,70" stroke-dasharray="6 6"/><line x1="188" y1="170" x2="212" y2="170"/></g>`;
  for (const p of D.positions) {
    const [t, g, f] = pos[p], n = t + g + f, r = n ? t / n : null;
    const step = r == null ? 0 : Math.min(6, 1 + Math.floor(r * 6));
    const [x, y, w, h] = Z[p];
    const dark = step >= 4;
    const zg = ZONE_GROUP[p], dim = opts.sel != null && opts.sel !== '' && zg !== opts.sel;
    const hint = opts.click ? `<br><i>${zg ? (opts.sel === zg ? 'Tippen: Filter aufheben' : 'Tippen: Spieler ' + (zg === '7m' ? 'mit 7m' : zg) + ' zeigen') : 'Tippen: alle Spieler'}</i>` : '';
    s += `<g ${tipAttr(`<b>${POS_NAME[p]}</b><br>Tore ${t} · Gehalten ${g} · Fehlwurf ${f}<br>Quote ${pct(t, n)} · Anteil Würfe ${pct(n, tot)}${hint}`)}${opts.click ? ` data-zgrp="${zg}" class="zclick"` : ''}${dim ? ' opacity=".3"' : ''}>`;
    s += `<rect class="zone" x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="var(--seq-${step})"/>`;
    s += `<text class="zt" x="${x + w / 2}" y="${y + h / 2 - 6}" text-anchor="middle" style="fill:${dark ? 'var(--ink-hi)' : 'var(--ink-lo)'}">${p}</text>`;
    s += `<text class="zs" x="${x + w / 2}" y="${y + h / 2 + 10}" text-anchor="middle" style="fill:${dark ? 'var(--ink-hi)' : 'var(--ink-lo)'};opacity:.85">${n ? `${t}/${n} · ${Math.round(100 * r)}%` : '–'}</text></g>`;
  }
  s += `<text x="200" y="284" text-anchor="middle" class="small">Standardsituationen</text>`;
  return s + '</svg>';
}
const mbar = (vals, cols = ['var(--s1)', 'var(--s2)', 'var(--s3)']) => {
  const t = sum(vals); if (!t) return '<div class="mbar"></div>';
  return `<div class="mbar">${vals.map((v, i) => v ? `<span style="width:${100 * v / t}%;background:${cols[i]}"></span>` : '').join('')}</div>`;
};
const rateBar = (v, max = 100) => v == null ? '–' : `<span class="rate"><i style="width:${Math.max(2, 46 * v / max)}px"></i>${Math.round(v)} %</span>`;
function positionsTable(pos, sel) {
  const rows = D.positions.map(p => { const [t, g, f] = pos[p]; return `<tr${sel && ZONE_GROUP[p] === sel ? ' class="ours"' : ''}><td class="l">${POS_NAME[p]}</td><td>${t}</td><td>${g}</td><td>${f}</td><td>${pct(t, t + g + f)}</td><td style="width:35%">${mbar([t, g, f])}</td></tr>`; });
  const T = D.positions.reduce((s, p) => s.map((v, i) => v + pos[p][i]), [0, 0, 0]);
  return `<div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Position</th><th>Tor</th><th>Gehalten</th><th>Fehlwurf</th><th>Quote</th><th></th></tr></thead><tbody>${rows.join('')}
  <tr class="sum"><td class="l">Summe</td><td>${T[0]}</td><td>${T[1]}</td><td>${T[2]}</td><td>${pct(T[0], T[0] + T[1] + T[2])}</td><td></td></tr></tbody></table></div>
  ${legend([['var(--s1)', 'Tor'], ['var(--s2)', 'Gehalten'], ['var(--s3)', 'Fehlwurf']])}`;
}

function groupTable(pos) {
  const tot = D.positions.reduce((t, p) => t + pos[p][0], 0), shots = D.positions.reduce((t, p) => t + sum(pos[p]), 0);
  return `<div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Gruppe</th><th>Würfe</th><th>Anteil Würfe</th><th>Tore</th><th>Anteil Tore</th><th>Quote</th></tr></thead><tbody>
  ${GROUPS.map(([n, ps]) => { const v = ps.reduce((a, p) => a.map((x, i) => x + pos[p][i]), [0, 0, 0]); const s = sum(v);
    return `<tr><td class="l">${n} <span class="dim small">${ps.join(' · ')}</span></td><td>${s}</td><td>${pct(s, shots)}</td><td>${v[0]}</td><td>${pct(v[0], tot)}</td><td>${rateBar(pctN(v[0], s))}</td></tr>`; }).join('')}
  </tbody></table></div>`;
}
function groupSeasonTable() {
  const seasons = Object.keys(seasonsInfo()).sort().reverse().map(s => ({ s, a: teamAgg(seasonGames(s)) })).filter(x => x.a.mg);
  return `<div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Saison</th><th>Spiele</th>${GROUPS.map(([n]) => `<th>${n}</th>`).join('')}</tr></thead><tbody>
  ${seasons.map(({ s, a }) => `<tr><td class="l"><b>${s}</b></td><td>${a.mg}</td>${GROUPS.map(([, ps]) => { const v = ps.reduce((x, p) => x.map((y, i) => y + a.pos[p][i]), [0, 0, 0]); return `<td ${tipAttr(`${v[0]} Tore aus ${sum(v)} Würfen · ${dec(v[0] / a.mg)} Tore pro Spiel`)}>${rateBar(pctN(v[0], sum(v)))}</td>`; }).join('')}</tr>`).join('')}
  </tbody></table></div><div class="small muted">Quote je Positionsgruppe; Spiele = Spiele mit erfassten Positionen</div>`;
}

/* ---------- sortable table ---------- */
function table(id, cols, rows, opts = {}) {
  const st = S.sort[id] || opts.sort || { k: cols[1].k, asc: false };
  const col = cols.find(c => c.k === st.k) || cols[0];
  const val = r => col.v ? col.v(r) : r[col.k];
  rows = [...rows].sort((a, b) => { const x = val(a), y = val(b); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return (typeof x === 'string' ? x.localeCompare(y, 'de') : x - y) * (st.asc ? 1 : -1); });
  const head = cols.map(c => `<th class="${c.l ? 'l ' : ''}${c.nosort ? '' : 'sortable'}${c.k === st.k ? ' sorted' + (st.asc ? ' asc' : '') : ''}" data-tbl="${id}" data-k="${c.k}" ${c.title ? `title="${esc(c.title)}"` : ''}>${c.h}</th>`).join('');
  const body = rows.map(r => `<tr${opts.rowClass ? ` class="${opts.rowClass(r)}"` : ''}>${cols.map(c => `<td class="${c.l ? 'l ' : ''}${c.cls || ''}">${c.f ? c.f(r) : (r[c.k] ?? '–')}</td>`).join('')}</tr>`).join('');
  return `<div class="tbl-wrap"><table class="t"><thead><tr>${head}</tr></thead><tbody>${body}${opts.foot || ''}</tbody></table></div>`;
}
document.addEventListener('click', e => {
  const th = e.target.closest('th.sortable'); if (!th) return;
  const id = th.dataset.tbl, k = th.dataset.k, cur = S.sort[id];
  S.sort[id] = { k, asc: cur && cur.k === k ? !cur.asc : false };
  render();
});

/* ---------- views ---------- */
function viewSaison() {
  const season = isAll() ? D.season : S.season;
  const games = seasonGames(season);
  const a = teamAgg(games);
  const prev = Object.keys(seasonsInfo()).filter(s => s < season).sort().pop();
  const pa = prev ? teamAgg(seasonGames(prev)) : null;
  const delta = (v, pv, inv, pp) => v == null || pv == null ? '' : `<span class="${(v - pv) * (inv ? -1 : 1) >= 0 ? 'ok' : 'warn'}">${v - pv >= 0 ? '+' : '−'}${dec(Math.abs(v - pv))}${pp ? ' Pp.' : ''}</span> vs. ${prev}`;
  const next = season === D.season ? D.future.find(f => !f.played) : null;
  const top = playerAgg(games).sort((x, y) => y.goals - x.goals).slice(0, 5);
  const best = playerAgg(games).filter(p => p.gq + p.saved + p.miss >= 15).sort((x, y) => y.rate - x.rate).slice(0, 5);
  const w = chartWidth('full'), h = chartWidth('half');
  return `
  <div class="page-head"><div><h1>Saison ${esc(season)}</h1><div class="muted small">${esc(D.team)}${season === D.season ? ' · ' + esc(D.league) : ''}</div></div>
  ${next ? `<a class="card" style="padding:.6rem .9rem" href="#/gegner/${enc(next.opp_club)}"><div class="small muted">Nächstes Spiel</div><b>${fmtDate(next)} ${next.time} · ${next.home ? 'vs' : '@'} ${esc(next.opp_full || next.opp)}</b></a>` : ''}</div>
  <div class="kpis k8">
    ${kpi('Bilanz', `${a.W}-${a.D}-${a.L}`, `${a.pts}:${2 * a.scored - a.pts} Punkte`)}
    ${kpi('Tore / Spiel', per(a.goals, a.scored), pa ? delta(a.goals / a.scored, pa.goals / pa.scored) : `${a.goals} gesamt`)}
    ${kpi('Gegentore / Spiel', per(a.against, a.scored), pa ? delta(a.against / a.scored, pa.against / pa.scored, true) : `${a.against} gesamt`)}
    ${kpi('Wurfquote', a.shotRate == null ? '–' : Math.round(a.shotRate) + ' %', pa && pa.shotRate != null && a.shotRate != null ? delta(a.shotRate, pa.shotRate, false, true) : `${a.mg} Spiele erfasst`)}
    ${kpi('7m-Quote', pct(a.m7g, a.m7a), `${a.m7g} / ${a.m7a}`)}
    ${kpi('TW-Quote', a.gkRate == null ? '–' : Math.round(a.gkRate) + ' %', pa && pa.gkRate != null && a.gkRate != null ? delta(a.gkRate, pa.gkRate, false, true) : `${a.gkS} Paraden`)}
    ${kpi('Techn. Fehler / Spiel', per(a.tf, a.tfN), pa && pa.tfN ? delta(a.tf / a.tfN, pa.tf / pa.tfN, true) : `${a.tf} gesamt`)}
    ${kpi('Ballgewinne / Spiel', per(a.bg, a.bgN), pa && pa.bgN ? delta(a.bg / a.bgN, pa.bg / pa.bgN) : `${a.bg} gesamt`)}
  </div>
  <div class="grid g2" style="margin-top:1rem">
    <section class="card"><div class="card-head"><h2>Tore je Spiel</h2>${legend([['var(--s1)', 'Tore'], ['var(--s2)', 'Gegentore']])}</div>${chartGoals(games, h)}</section>
    <section class="card"><div class="card-head"><h2>Quoten je Spiel</h2>${legend([['var(--s1)', 'Wurfquote'], ['var(--s2)', 'TW-Quote']])}</div>
      ${chartLines(games, [{ name: 'Wurfquote', color: 'var(--s1)', get: gameShotRate }, { name: 'TW-Quote', color: 'var(--s2)', get: gameGkRate }], h, { label: 'Wurf- und Torhüterquote je Spiel' })}</section>
  </div>
  <div class="grid g3" style="margin-top:1rem">
    <section class="card"><div class="card-head"><h2>Torschützen</h2><a href="#/spieler" class="small">Alle</a></div>
      ${top.map((p, i) => `<div class="game-row" style="grid-template-columns:1.4rem 1fr auto;padding:.4rem .6rem;margin-bottom:.35rem"><span class="muted">${i + 1}</span><a class="o" href="#/spieler/${enc(p.name)}">${esc(p.name)}</a><b class="num">${p.goals}</b></div>`).join('') || '<div class="empty">–</div>'}</section>
    <section class="card"><div class="card-head"><h2>Beste Wurfquote</h2><span class="small muted">ab 15 Würfen</span></div>
      ${best.map((p, i) => `<div class="game-row" style="grid-template-columns:1.4rem 1fr auto;padding:.4rem .6rem;margin-bottom:.35rem"><span class="muted">${i + 1}</span><a class="o" href="#/spieler/${enc(p.name)}">${esc(p.name)}</a><b class="num">${Math.round(p.rate)} %</b></div>`).join('') || '<div class="empty">Noch zu wenige Würfe erfasst</div>'}</section>
    <section class="card"><div class="card-head"><h2>Wurfbild</h2><a href="#/wurfbild" class="small">Details</a></div>${a.mg ? court(a.pos) : '<div class="empty">Noch nichts erfasst</div>'}</section>
  </div>
  ${season === D.season && D.standings.length ? `<section class="card" style="margin-top:1rem"><div class="card-head"><h2>Tabelle</h2><span class="small muted">${esc(D.actualized)}</span></div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>#</th><th class="l">Mannschaft</th><th>Sp</th><th>S</th><th>U</th><th>N</th><th>Tore</th><th>Diff</th><th>Punkte</th></tr></thead><tbody>
    ${D.standings.map(r => `<tr class="${r.ours ? 'ours' : ''}"><td>${r.pos ?? ''}</td><td class="l name">${esc(r.team)}</td><td>${r.played}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td>${r.gf}:${r.ga}</td><td>${r.gf - r.ga > 0 ? '+' : ''}${r.gf - r.ga}</td><td><b>${r.pts}</b></td></tr>`).join('')}</tbody></table></div></section>` : ''}
  <section class="card" style="margin-top:1rem"><h2>Saisonvergleich</h2>${seasonCompare()}</section>`;
}
const kpi = (l, v, s) => `<div class="kpi"><div class="l">${l}</div><div class="v">${v}</div><div class="s">${s || '&nbsp;'}</div></div>`;
function seasonsInfo() { const m = {}; D.games.forEach(g => m[g.season] = (m[g.season] || 0) + 1); return m; }
function seasonCompare() {
  const rows = Object.keys(seasonsInfo()).sort().reverse().map(s => ({ s, a: teamAgg(seasonGames(s)) }));
  return `<div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Saison</th><th>Spiele</th><th>S-U-N</th><th>Tore/Sp</th><th>Gegentore/Sp</th><th>Wurfquote</th><th>7m-Quote</th><th>TW-Quote</th><th>TF/Sp</th><th>BG/Sp</th></tr></thead><tbody>
  ${rows.map(({ s, a }) => `<tr><td class="l"><b>${s}</b></td><td>${a.n}</td><td>${a.W}-${a.D}-${a.L}</td><td>${per(a.goals, a.scored)}</td><td>${per(a.against, a.scored)}</td><td>${rateBar(a.shotRate)}</td><td>${rateBar(pctN(a.m7g, a.m7a))}</td><td>${rateBar(a.gkRate)}</td><td>${per(a.tf, a.tfN)}</td><td>${per(a.bg, a.bgN)}</td></tr>`).join('')}
  </tbody></table></div>`;
}

function gameRow(g) {
  const st = g.source === 'report' ? (g.manual ? '<span class="st ok">✓ erfasst</span>' : '<span class="st warn">offen</span>') : '<span class="st dim">Excel</span>';
  return `<a class="game-row" href="#/spiel/${enc(g.key)}"><div class="d">${fmtDate(g)}<br>${g.date ? 'Spieltag ' + g.round : g.season}</div><div class="o">${g.home ? 'vs' : '@'} ${esc(g.opp)}</div><div class="sc">${score(g)} ${badge(g)}</div>${st}</a>`;
}
function viewSpiele() {
  const games = seasonGames().slice().reverse();
  const fut = (isAll() || S.season === D.season) ? D.future.filter(f => !f.played) : [];
  const bySeason = {};
  games.forEach(g => (bySeason[g.season] = bySeason[g.season] || []).push(g));
  return `<div class="page-head"><h1>Spiele</h1><span class="muted small">${games.length} Spiele</span></div>
  ${fut.length ? `<section class="card" style="margin-bottom:1rem"><h2>Nächste Spiele</h2><div class="games">${fut.slice(0, 4).map(f => `<a class="game-row" href="#/gegner/${enc(f.opp_club)}"><div class="d">${fmtDate(f)}<br>${f.time} Uhr</div><div class="o">${f.home ? 'vs' : '@'} ${esc(f.opp_full || f.opp)}</div><div class="sc dim">–:–</div><span class="st dim">${esc(f.venue || '')}</span></a>`).join('')}</div></section>` : ''}
  ${Object.entries(bySeason).map(([s, gs]) => `<section class="card" style="margin-bottom:1rem"><h2>${s}</h2><div class="games">${gs.map(gameRow).join('')}</div></section>`).join('') || '<div class="empty">Keine Spiele</div>'}`;
}

function viewSpiel(key) {
  const g = D.games.find(x => x.key === key);
  if (!g) return '<div class="empty">Spiel nicht gefunden</div>';
  const seasonList = D.games.filter(x => x.season === g.season);
  const i = seasonList.indexOf(g), prev = seasonList[i - 1], next = seasonList[i + 1];
  const left = g.home ? D.team : g.opp, right = g.home ? g.opp : D.team;
  const sc = g.home ? [g.goals, g.against] : [g.against, g.goals];
  const ht = g.half ? (g.home ? g.half : [g.half[1], g.half[0]]) : null;
  const m = modelFromGame(g);
  const plAll = g.players.slice().sort((a, b) => b.goals - a.goals || a.name.localeCompare(b.name));
  const hasPos = Object.keys(D.player_positions || {}).length > 0;
  const grp = S.gameGrp || '';
  const inGrp = p => grp === '7m' ? p.m7a > 0 : playerGroup(p.name) === grp;
  const pl = grp ? plAll.filter(inGrp) : plAll;
  const hasMan = plAll.some(p => p.saved != null);
  const T = k => sum(pl, p => p[k]);
  const unTf = !grp && g.team && g.team.tf != null && hasMan ? g.team.tf - T('tf') : null, unBg = !grp && g.team && g.team.bg != null && hasMan ? g.team.bg - T('bg') : null;
  const teamTF = !grp && g.team && g.team.tf != null ? g.team.tf : hasMan ? T('tf') : '–', teamBG = !grp && g.team && g.team.bg != null ? g.team.bg : hasMan ? T('bg') : '–';
  const grpSeg = hasPos ? `<div class="seg" data-gamegrp>${[['', 'Alle'], ['Rückraum', 'Rückraum'], ['Außen', 'Außen'], ['Kreis', 'Kreis'], ['Torhüter', 'TW'], ['7m', '7m']].map(([v, l]) => `<button data-v="${v}" class="${grp === v ? 'on' : ''}">${l}</button>`).join('')}</div>` : '';
  const courtHtml = g.positions ? `<div class="grid g2" style="margin-top:1rem"><section class="card"><div class="card-head"><h2>Wurfbild</h2>${hasPos ? '<span class="small muted">Position antippen = Spieler filtern</span>' : ''}</div>${court(g.positions, { click: hasPos, sel: grp })}</section><section class="card"><h2>Positionen</h2>${positionsTable(g.positions, grp)}</section></div>` : '';
  const prate = p => p.saved == null ? '–' : pct(p.goals, p.goals + p.saved + p.miss);
  const w = chartWidth('full'), h = chartWidth('half');
  const TA = k => sum(plAll, p => p[k]);
  const own2 = TA('two');
  return `
  <div class="page-head"><div class="small"><a href="#/spiele">← Spiele</a></div><div class="small">${prev ? `<a href="#/spiel/${enc(prev.key)}">‹ ${esc(shortOpp(prev.opp))}</a>` : ''} ${next ? ` · <a href="#/spiel/${enc(next.key)}">${esc(shortOpp(next.opp))} ›</a>` : ''}</div></div>
  <section class="card">
    <div class="score-head"><div class="team">${esc(left)}</div><div><div class="big">${sc[0] ?? '?'}:${sc[1] ?? '?'}</div>${ht ? `<div class="ht">Halbzeit ${ht[0]}:${ht[1]}</div>` : ''}</div><div class="team">${esc(right)}</div></div>
    <div class="muted small" style="text-align:center;margin-top:.5rem">${fmtDate(g, true)} · Spieltag ${g.round} · ${g.season}${g.venue ? ' · ' + esc(g.venue) : ''}</div>
    <div class="chips" style="justify-content:center;margin-top:.75rem">
      ${g.source === 'report' ? `<a class="chip" href="#/erfassen/${enc(g.key)}">${g.manual ? 'Statistik bearbeiten' : 'Statistik erfassen'}</a>` : '<span class="chip dim">Daten aus Excel</span>'}
      ${g.sgid ? `<a class="chip" target="_blank" rel="noopener" href="https://spo.handball4all.de/misc/sboPublicReports.php?sGID=${g.sgid}">Spielbericht (PDF)</a>` : ''}
      <a class="chip" href="#/gegner/${enc(g.opp_club)}">Alle Spiele gegen ${esc(shortOpp(g.opp))}</a>
    </div>
  </section>
  ${(g.notes || []).length ? `<div class="notes" style="margin-top:1rem">${g.notes.map(t => `<div class="note info"><span class="i">i</span><span>${esc(t)}</span></div>`).join('')}</div>` : ''}
  ${m ? `<div style="margin-top:1rem">${notesHtml(checks(g, m))}</div>` : g.source === 'report' ? `<div class="notes" style="margin-top:1rem"><div class="note info"><span class="i">i</span><span>Für dieses Spiel sind noch keine eigenen Werte erfasst. Tore, 7m und Strafen stammen aus dem Spielbericht.</span></div></div>` : ''}
  <div class="kpis" style="margin-top:1rem">
    ${kpi('Wurfquote', gameShotRate(g) == null ? '–' : Math.round(gameShotRate(g)) + ' %')}
    ${kpi('7m', `${TA('m7g')}/${TA('m7a')}`, g.opp7m ? `Gegner ${g.opp7m[0]}/${g.opp7m[1]}` : '')}
    ${kpi('TW-Quote', gameGkRate(g) == null ? '–' : Math.round(gameGkRate(g)) + ' %')}
    ${kpi('Techn. Fehler', g.team && g.team.tf != null ? g.team.tf : '–')}
    ${kpi('Ballgewinne', g.team && g.team.bg != null ? g.team.bg : '–')}
    ${kpi('2-Minuten', own2, g.opp2min != null ? `Gegner ${g.opp2min}` : '')}
  </div>
  ${courtHtml}
  <section class="card" style="margin-top:1rem" id="pl-card"><div class="card-head"><h2>Spieler${grp ? ` <span class="muted" style="font-weight:500">· ${grp === '7m' ? 'mit 7m' : esc(grp)}</span>` : ''}</h2>${grpSeg}</div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Nr</th><th class="l">Spieler</th><th>Tore</th><th>7m</th><th>Gehalten</th><th>Fehlwurf</th><th>Quote</th><th>TF</th><th>BG</th><th>Gelb</th><th>2′</th><th>Rot</th></tr></thead><tbody>
    ${pl.map(p => `<tr><td class="dim">${esc(p.no)}</td><td class="l name"><a href="#/spieler/${enc(p.name)}">${esc(p.name)}</a>${hasPos && playerPos(p.name).length ? ` <span class="dim small">${playerPos(p.name).join('/')}</span>` : ''}</td><td><b>${p.goals}</b></td><td>${p.m7a ? p.m7g + '/' + p.m7a : ''}</td><td>${p.saved ?? '–'}</td><td>${p.miss ?? '–'}</td><td>${prate(p)}</td><td>${p.tf ?? '–'}</td><td>${p.bg ?? '–'}</td><td>${p.yel || ''}</td><td>${p.two || ''}</td><td>${p.dis || ''}</td></tr>`).join('')}
    ${unTf || unBg ? `<tr><td></td><td class="l dim">nicht zugeordnet</td><td></td><td></td><td></td><td></td><td></td><td class="dim">${unTf || ''}</td><td class="dim">${unBg || ''}</td><td></td><td></td><td></td></tr>` : ''}
    ${!pl.length ? '<tr><td></td><td class="l dim" colspan="11">Keine Spieler dieser Gruppe im Spiel</td></tr>' : ''}
    <tr class="sum"><td></td><td class="l">${grp ? 'Summe ' + (grp === '7m' ? '7m-Schützen' : esc(grp)) : 'Summe'}</td><td>${T('goals')}</td><td>${T('m7g')}/${T('m7a')}</td><td>${hasMan ? T('saved') : '–'}</td><td>${hasMan ? T('miss') : '–'}</td><td>${hasMan ? pct(T('goals'), T('goals') + T('saved') + T('miss')) : '–'}</td><td>${teamTF}</td><td>${teamBG}</td><td>${T('yel')}</td><td>${T('two')}</td><td>${T('dis')}</td></tr>
    </tbody></table></div></section>
  ${g.keepers && g.keepers.length ? `<section class="card" style="margin-top:1rem"><h2>Torhüter</h2>${keeperGameTable(g)}</section>` : ''}
  ${g.events && g.events.length ? `<section class="card" style="margin-top:1rem"><div class="card-head"><h2>Spielverlauf</h2>${legend([['var(--s1)', D.team], ['var(--s2)', shortOpp(g.opp)]])}</div>${chartTimeline(g, w)}
    <div class="small muted">Balken unten: 2-Minuten-Strafen · gestrichelt: Auszeiten</div>
    <details style="margin-top:.75rem"><summary>Alle Ereignisse</summary><div class="tbl-wrap"><table class="t"><tbody>${g.events.filter(e => e[4] !== 'number_change').map(e => `<tr><td class="dim">${esc(e[1])}</td><td>${e[2]}:${e[3]}</td><td class="l">${evText(e)}</td></tr>`).join('')}</tbody></table></div></details></section>` : ''}`;
}
function keeperGameTable(g) {
  const rows = g.keepers.filter(k => k.name || k.short).map(k => {
    const G = sum(D.gk_cats, c => k.cats[c][0]), Sv = sum(D.gk_cats, c => k.cats[c][1]);
    return `<tr><td class="l"><a href="#/torhueter">${esc(k.name || k.short)}</a></td>${D.gk_cats.map(c => `<td>${k.cats[c][1]}/${k.cats[c][0] + k.cats[c][1]}</td>`).join('')}<td><b>${Sv}/${G + Sv}</b></td><td>${pct(Sv, G + Sv)}</td></tr>`;
  });
  return `<div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Torhüter</th>${D.gk_cats.map(c => `<th>${c}</th>`).join('')}<th>Gesamt</th><th>Quote</th></tr></thead><tbody>${rows.join('')}</tbody></table></div><div class="small muted">Werte: gehalten / Würfe aufs Tor</div>`;
}

function viewSpieler() {
  const games = seasonGames();
  const all = playerAgg(games);
  const mode = S.mode.spieler || 'total';
  const grp = S.mode.spgrp || '';
  const hasPos = Object.keys(D.player_positions || {}).length > 0;
  const list = grp ? all.filter(r => playerGroup(r.name) === grp) : all;
  const pg = (r, k) => mode === 'pg' ? dec(r[k] / r.gp) : r[k];
  const pgM = (r, k) => r.mGames ? (mode === 'pg' ? dec(r[k] / r.mGames) : r[k]) : '–';
  const cols = [
    { k: 'name', h: 'Spieler', l: true, cls: 'name', f: r => `<a href="#/spieler/${enc(r.name)}">${esc(r.name)}</a>${hasPos && playerPos(r.name).length ? ` <span class="dim small">${playerPos(r.name).join('/')}</span>` : ''}` },
    { k: 'gp', h: 'Sp' }, { k: 'goals', h: 'Tore', f: r => `<b>${pg(r, 'goals')}</b>`, v: r => r.goals / (mode === 'pg' ? r.gp : 1) },
    { k: 'm7g', h: '7m', f: r => r.m7a ? `${r.m7g}/${r.m7a}` : '' }, { k: 'm7r', h: '7m %', v: r => pctN(r.m7g, r.m7a), f: r => pct(r.m7g, r.m7a) },
    { k: 'saved', h: 'Gehalten', title: 'vom gegnerischen Torhüter gehalten', f: r => pgM(r, 'saved') }, { k: 'miss', h: 'Fehlwurf', f: r => pgM(r, 'miss') },
    { k: 'rate', h: 'Wurfquote', f: r => rateBar(r.rate) }, { k: 'tf', h: 'TF', title: 'Technische Fehler', f: r => pgM(r, 'tf') }, { k: 'bg', h: 'BG', title: 'Ballgewinne Abwehr', f: r => pgM(r, 'bg') },
    { k: 'yel', h: 'Gelb' }, { k: 'two', h: '2′' }, { k: 'dis', h: 'Rot' },
  ];
  let groupHtml = '';
  if (hasPos) {
    const names = ['Rückraum', 'Außen', 'Kreis', 'Torhüter'];
    const tg = sum(all, r => r.goals);
    const rows = names.map(n => { const ps = all.filter(r => playerGroup(r.name) === n); const gq = sum(ps, r => r.gq), sv = sum(ps, r => r.saved), ms = sum(ps, r => r.miss), mG = sum(ps, r => r.mGames);
      return { n, k: ps.length, goals: sum(ps, r => r.goals), rate: pctN(gq, gq + sv + ms), tf: sum(ps, r => r.tf), bg: sum(ps, r => r.bg), two: sum(ps, r => r.two), m7: [sum(ps, r => r.m7g), sum(ps, r => r.m7a)], mG }; });
    const none = all.filter(r => !playerGroup(r.name));
    groupHtml = `<section class="card" style="margin-bottom:1rem"><h2>Nach Positionsgruppe</h2><div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Gruppe</th><th>Spieler</th><th>Tore</th><th>Anteil</th><th>Wurfquote</th><th>7m</th><th>TF</th><th>BG</th><th>2′</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td class="l"><b>${r.n}</b></td><td>${r.k}</td><td>${r.goals}</td><td>${pct(r.goals, tg)}</td><td>${rateBar(r.rate)}</td><td>${r.m7[1] ? r.m7[0] + '/' + r.m7[1] : ''}</td><td>${r.tf}</td><td>${r.bg}</td><td>${r.two}</td></tr>`).join('')}
      </tbody></table></div>${none.length ? `<div class="small muted">Ohne Position: ${none.map(r => esc(r.name)).join(', ')}</div>` : ''}
      <div class="small muted">Gruppe = erste hinterlegte Position. Die Würfe nach Spielfeld-Position (vom Spielbogen) stehen unter <a href="#/wurfbild">Wurfbild</a>.</div></section>`;
  }
  return `<div class="page-head"><div><h1>Spieler</h1><div class="muted small">${isAll() ? 'Alle Saisons' : 'Saison ' + esc(S.season)} · Wurfquote = Tore / (Tore + Gehalten + Fehlwurf), nur Spiele mit erfassten Werten</div></div>
  <div class="chips">${hasPos ? `<div class="seg" data-mode="spgrp">${[['', 'Alle'], ['Rückraum', 'Rückraum'], ['Außen', 'Außen'], ['Kreis', 'Kreis'], ['Torhüter', 'TW']].map(([v, l]) => `<button data-v="${v}" class="${grp === v ? 'on' : ''}">${l}</button>`).join('')}</div>` : ''}
  <div class="seg" data-mode="spieler"><button data-v="total" class="${mode === 'total' ? 'on' : ''}">Gesamt</button><button data-v="pg" class="${mode === 'pg' ? 'on' : ''}">Pro Spiel</button></div></div></div>
  ${groupHtml}
  <section class="card">${table('spieler', cols, list, { sort: { k: 'goals', asc: false } })}</section>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('.seg[data-mode] button'); if (!b) return;
  S.mode[b.parentElement.dataset.mode] = b.dataset.v; render();
});

function viewPlayer(name) {
  const all = D.games.filter(g => g.players.some(p => p.name === name));
  if (!all.length) return '<div class="empty">Spieler nicht gefunden</div>';
  const games = isAll() ? all : all.filter(g => g.season === S.season);
  const rows = games.map(g => ({ g, p: g.players.find(p => p.name === name) }));
  const a = playerAgg(games).find(p => p.name === name) || { gp: 0, goals: 0, m7g: 0, m7a: 0, saved: 0, miss: 0, tf: 0, bg: 0, two: 0, rate: null, mGames: 0 };
  const seasons = Object.keys(seasonsInfo()).sort().reverse().map(s => ({ s, a: playerAgg(all.filter(g => g.season === s)).find(p => p.name === name) })).filter(x => x.a);
  const w = chartWidth('half');
  const gp = games.map(g => ({ ...g, goals: g.players.find(p => p.name === name).goals, against: null }));
  return `<div class="page-head"><div><div class="small"><a href="#/spieler">← Spieler</a></div><h1>${esc(name)}</h1><div class="muted small">${isAll() ? 'Alle Saisons' : 'Saison ' + esc(S.season)}${a.mGames < a.gp ? ` · eigene Werte für ${a.mGames} von ${a.gp} Spielen` : ''}</div></div></div>
  <div class="kpis">${kpi('Spiele', a.gp)}${kpi('Tore', a.goals, per(a.goals, a.gp) + ' pro Spiel')}${kpi('Wurfquote', a.rate == null ? '–' : Math.round(a.rate) + ' %', `${a.gq || 0} Tore aus ${(a.gq || 0) + a.saved + a.miss} Würfen`)}${kpi('7m', `${a.m7g}/${a.m7a}`, pct(a.m7g, a.m7a))}${kpi('Techn. Fehler', a.mGames ? a.tf : '–', a.mGames ? per(a.tf, a.mGames) + ' pro Spiel' : '')}${kpi('Ballgewinne', a.mGames ? a.bg : '–', a.mGames ? per(a.bg, a.mGames) + ' pro Spiel' : '')}${kpi('2-Minuten', a.two)}</div>
  <div class="grid g2" style="margin-top:1rem">
    <section class="card"><h2>Tore je Spiel</h2>${chartGoalsSingle(gp, w)}</section>
    <section class="card"><h2>Wurfquote je Spiel</h2>${chartLines(rows.map(r => r.g), [{ name: 'Wurfquote', color: 'var(--s1)', get: g => { const p = g.players.find(x => x.name === name); return p.saved == null ? null : pctN(p.goals, p.goals + p.saved + p.miss); } }], w, { label: 'Wurfquote je Spiel' })}</section>
  </div>
  ${seasons.length > 1 ? `<section class="card" style="margin-top:1rem"><h2>Saisons</h2><div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Saison</th><th>Sp</th><th>Tore</th><th>Tore/Sp</th><th>7m</th><th>Wurfquote</th><th>TF/Sp</th><th>BG/Sp</th><th>2′</th></tr></thead><tbody>
    ${seasons.map(({ s, a }) => `<tr><td class="l"><b>${s}</b></td><td>${a.gp}</td><td>${a.goals}</td><td>${per(a.goals, a.gp)}</td><td>${a.m7g}/${a.m7a}</td><td>${rateBar(a.rate)}</td><td>${per(a.tf, a.mGames)}</td><td>${per(a.bg, a.mGames)}</td><td>${a.two}</td></tr>`).join('')}</tbody></table></div></section>` : ''}
  <section class="card" style="margin-top:1rem"><h2>Spiele</h2><div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Datum</th><th class="l">Gegner</th><th>Ergebnis</th><th>Tore</th><th>7m</th><th>Gehalten</th><th>Fehlwurf</th><th>Quote</th><th>TF</th><th>BG</th><th>2′</th></tr></thead><tbody>
  ${rows.slice().reverse().map(({ g, p }) => `<tr><td class="l dim">${fmtDate(g)}${isAll() ? ' ' + g.season.slice(2) : ''}</td><td class="l name"><a href="#/spiel/${enc(g.key)}">${esc(vs(g))}</a></td><td>${score(g)} ${badge(g)}</td><td><b>${p.goals}</b></td><td>${p.m7a ? p.m7g + '/' + p.m7a : ''}</td><td>${p.saved ?? '–'}</td><td>${p.miss ?? '–'}</td><td>${p.saved == null ? '–' : pct(p.goals, p.goals + p.saved + p.miss)}</td><td>${p.tf ?? '–'}</td><td>${p.bg ?? '–'}</td><td>${p.two || ''}</td></tr>`).join('')}</tbody></table></div></section>`;
}
function chartGoalsSingle(games, width) {
  if (!games.length) return '<div class="empty">–</div>';
  const W = Math.max(300, width), H = 160, L = 26, R = 6, T = 10, B = 22, iw = W - L - R;
  const max = niceMax(Math.max(...games.map(g => g.goals), 1)), bw = iw / games.length, bar = Math.max(3, Math.min(22, bw - 6));
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H + T + B}" width="100%" role="img" aria-label="Tore je Spiel">` + yAxis(L, W - R, 0, max, H, T, 4, v => Math.round(v));
  games.forEach((g, i) => {
    const cx = L + bw * i + bw / 2, h = H * g.goals / max;
    s += `<path d="${roundTop(cx - bar / 2, T + H - h, bar, h)}" fill="var(--s1)"/>`;
    if (games.length <= 14 || i % 2 === 0) s += `<text x="${cx}" y="${T + H + 15}" text-anchor="middle">${esc(g.date ? fmtDate(g).slice(3, 9) : g.round)}</text>`;
    s += `<a href="#/spiel/${enc(g.key)}"><rect class="hit" x="${cx - bw / 2}" y="${T}" width="${bw}" height="${H}" ${tipAttr(`<b>${fmtDate(g)} ${esc(vs(g))}</b><br>${g.goals} Tore`)}/></a>`;
  });
  return s + '</svg>';
}

function viewTorhueter() {
  const games = seasonGames();
  const ks = keeperAgg(games);
  const w = chartWidth('full');
  const withGk = games.filter(g => g.keepers && g.keepers.length);
  const top3 = ks.slice(0, 3);
  return `<div class="page-head"><div><h1>Torhüter</h1><div class="muted small">${isAll() ? 'Alle Saisons' : 'Saison ' + esc(S.season)} · Quote = Paraden / Würfe aufs Tor</div></div></div>
  ${ks.length ? `<div class="kpis">${ks.map(k => kpi(`<span class="dot" style="background:${keeperColor(k.id)}"></span> ${esc(k.name || k.short)}`, Math.round(k.rate) + ' %', `${k.S} Paraden · ${k.gp} Spiele`)).join('')}</div>` : '<div class="empty">Keine Torhüter-Werte</div>'}
  ${ks.length ? `<section class="card" style="margin-top:1rem"><h2>Nach Wurfart</h2><div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Torhüter</th><th>Sp</th>${D.gk_cats.map(c => `<th>${c}</th>`).join('')}<th>Gesamt</th></tr></thead><tbody>
    ${ks.map(k => `<tr><td class="l name"><span class="dot" style="background:${keeperColor(k.id)}"></span> ${esc(k.name || k.short)}</td><td>${k.gp}</td>${D.gk_cats.map(c => `<td ${tipAttr(`${k.cats[c][1]} gehalten, ${k.cats[c][0]} Gegentore`)}>${rateBar(pctN(k.cats[c][1], k.cats[c][0] + k.cats[c][1]))}</td>`).join('')}<td><b>${rateBar(k.rate)}</b></td></tr>`).join('')}
    <tr class="sum"><td class="l">Team</td><td></td>${D.gk_cats.map(c => { const g = sum(ks, k => k.cats[c][0]), s = sum(ks, k => k.cats[c][1]); return `<td>${rateBar(pctN(s, s + g))}</td>`; }).join('')}<td>${rateBar(pctN(sum(ks, k => k.S), sum(ks, k => k.S + k.G)))}</td></tr>
    </tbody></table></div></section>
  <section class="card" style="margin-top:1rem"><div class="card-head"><h2>Quote je Spiel</h2>${legend(top3.map(k => [keeperColor(k.id), k.short]))}</div>
    ${chartLines(withGk, top3.map(k => ({ name: k.short, color: keeperColor(k.id), get: g => { const e = k.games.find(x => x.g === g); return e ? pctN(e.S, e.S + e.G) : null; } })), w, { label: 'Torhüterquote je Spiel' })}
    <div class="small muted">Nur Spiele mit Einsatz; Punkte ohne Linie = einzelnes Spiel.</div></section>
  <section class="card" style="margin-top:1rem"><h2>Spiele</h2><div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Datum</th><th class="l">Gegner</th><th>Ergebnis</th>${ks.map(k => `<th>${esc(k.short)}</th>`).join('')}<th>Team</th></tr></thead><tbody>
    ${withGk.slice().reverse().map(g => `<tr><td class="l dim">${fmtDate(g)}${isAll() ? ' ' + g.season.slice(2) : ''}</td><td class="l name"><a href="#/spiel/${enc(g.key)}">${esc(vs(g))}</a></td><td>${score(g)} ${badge(g)}</td>${ks.map(k => { const e = k.games.find(x => x.g === g); return `<td>${e ? `${e.S}/${e.S + e.G} <span class="dim">${pct(e.S, e.S + e.G)}</span>` : ''}</td>`; }).join('')}<td>${gameGkRate(g) == null ? '–' : Math.round(gameGkRate(g)) + ' %'}</td></tr>`).join('')}
    </tbody></table></div></section>` : ''}`;
}

function viewWurfbild() {
  let games = seasonGames().filter(g => g.positions);
  const f = S.wb;
  if (f.ha !== 'all') games = games.filter(g => g.home === (f.ha === 'home'));
  if (f.res) games = games.filter(g => result(g) === f.res);
  const one = f.game && games.find(g => g.key === f.game);
  if (one) games = [one];
  const a = teamAgg(games);
  const w = chartWidth('full');
  const opts = seasonGames().filter(g => g.positions).slice().reverse();
  const share = D.positions.map(p => ({ p, n: sum(a.pos[p]) }));
  return `<div class="page-head"><div><h1>Wurfbild</h1><div class="muted small">${games.length} Spiele · Positionen sind Teamwerte vom Spielbogen</div></div></div>
  <div class="card" style="margin-bottom:1rem"><div class="row2" style="display:flex;gap:.75rem;flex-wrap:wrap;align-items:center">
    <div class="seg" data-wb="ha"><button data-v="all" class="${f.ha === 'all' ? 'on' : ''}">Alle</button><button data-v="home" class="${f.ha === 'home' ? 'on' : ''}">Heim</button><button data-v="away" class="${f.ha === 'away' ? 'on' : ''}">Auswärts</button></div>
    <div class="seg" data-wb="res"><button data-v="" class="${!f.res ? 'on' : ''}">Alle</button><button data-v="W" class="${f.res === 'W' ? 'on' : ''}">Siege</button><button data-v="D" class="${f.res === 'D' ? 'on' : ''}">Unent.</button><button data-v="L" class="${f.res === 'L' ? 'on' : ''}">Niederl.</button></div>
    <select id="wb-game" class="chip"><option value="">Alle Spiele</option>${opts.map(g => `<option value="${esc(g.key)}" ${f.game === g.key ? 'selected' : ''}>${fmtDate(g)} ${esc(vs(g))}</option>`).join('')}</select>
  </div></div>
  ${games.length ? `<div class="grid g2"><section class="card"><h2>Erfolg nach Position</h2><div class="court-wrap">${court(a.pos)}</div>
    <div class="legend" style="justify-content:center;margin-top:.4rem">Quote: ${[1, 2, 3, 4, 5, 6].map(i => `<span class="pill"><span class="dot" style="background:var(--seq-${i})"></span>${Math.round((i - 1) * 100 / 6)}%+</span>`).join('')}</div></section>
  <section class="card"><h2>Würfe nach Position</h2>${positionsTable(a.pos)}</section></div>
  <div class="grid g2" style="margin-top:1rem"><section class="card"><h2>Positionsgruppen</h2>${groupTable(a.pos)}</section>
  <section class="card"><h2>Gruppen im Saisonvergleich</h2>${groupSeasonTable()}</section></div>
  <section class="card" style="margin-top:1rem"><div class="card-head"><h2>Quote je Position und Spiel</h2>${legend([['var(--s1)', 'Rückraum (RL/RM/RR)'], ['var(--s2)', 'Außen (LA/RA)'], ['var(--s3)', 'Kreis + Gegenstoß']])}</div>
    ${chartLines(games, [
      { name: 'Rückraum', color: 'var(--s1)', get: g => grpRate(g, ['RL', 'RM', 'RR']) },
      { name: 'Außen', color: 'var(--s2)', get: g => grpRate(g, ['LA', 'RA']) },
      { name: 'Kreis + Gegenstoß', color: 'var(--s3)', get: g => grpRate(g, ['KM', 'GS']) }], w, { label: 'Quote je Positionsgruppe und Spiel' })}</section>` : '<div class="empty">Keine erfassten Spiele für diese Auswahl</div>'}`;
}
const grpRate = (g, ps) => { let t = 0, n = 0; ps.forEach(p => { t += g.positions[p][0]; n += sum(g.positions[p]); }); return n ? 100 * t / n : null; };
document.addEventListener('click', e => {
  const b = e.target.closest('.seg[data-wb] button'); if (!b) return;
  S.wb[b.parentElement.dataset.wb] = b.dataset.v; render();
});
document.addEventListener('change', e => { if (e.target.id === 'wb-game') { S.wb.game = e.target.value; render(); } });

function clubs() {
  const m = new Map();
  for (const g of D.games) { let c = m.get(g.opp_club); if (!c) m.set(g.opp_club, c = { club: g.opp_club, name: g.opp, games: [] }); c.games.push(g); c.name = g.opp; }
  for (const [k, t] of Object.entries(D.scout || {})) if (!m.has(k)) m.set(k, { club: k, name: t.name, games: [] });
  return [...m.values()];
}
const tableRow = name => D.standings.find(r => r.team === name);
function viewGegner() {
  const list = clubs().map(c => { const a = teamAgg(c.games); const tr = D.scout && D.scout[c.club] ? tableRow(D.scout[c.club].name) : null;
    return { ...c, n: c.games.length, W: a.W, D: a.D, L: a.L, diff: a.goals - a.against, last: c.games[c.games.length - 1], pos: tr ? tr.pos : null }; });
  const nextClubs = new Set(D.future.filter(f => !f.played).slice(0, 3).map(f => f.opp_club));
  const cols = [
    { k: 'name', h: 'Gegner', l: true, cls: 'name', f: r => `<a href="#/gegner/${enc(r.club)}">${esc(r.name)}</a>${nextClubs.has(r.club) ? ' <span class="badge res-D">bald</span>' : ''}` },
    { k: 'pos', h: 'Platz', title: 'Tabellenplatz aktuelle Saison', f: r => r.pos ?? '' },
    { k: 'n', h: 'Spiele' }, { k: 'W', h: 'S' }, { k: 'D', h: 'U' }, { k: 'L', h: 'N' },
    { k: 'diff', h: 'Diff', f: r => r.n ? (r.diff > 0 ? '+' : '') + r.diff : '' },
    { k: 'lastk', h: 'Zuletzt', v: r => r.last ? r.last.season + (r.last.date || '') + String(r.last.round).padStart(2, '0') : null, f: r => r.last ? `<a href="#/spiel/${enc(r.last.key)}">${score(r.last)}</a> ${badge(r.last)} <span class="dim">${r.last.season}</span>` : '<span class="dim">noch nicht</span>' },
  ];
  return `<div class="page-head"><div><h1>Gegner</h1><div class="muted small">Alle Saisons · gleiche Mannschaft über die Saisons zusammengefasst · Platz = aktuelle Tabelle</div></div></div>
  <section class="card">${table('gegner', cols, list, { sort: { k: 'n', asc: false } })}</section>`;
}
const resOf = (gf, ga) => gf > ga ? 'W' : gf < ga ? 'L' : 'D';
// Goals per 10-minute phase (per game): their goals vs. goals against them
function chartPhases(t, width) {
  const n = Math.max(1, t.n_rep), W = Math.max(300, width), H = 150, L = 30, R = 6, T = 10, B = 22, iw = W - L - R;
  const f = t.phase_for.map(v => v / n), a = t.phase_against.map(v => v / n);
  const max = niceMax(Math.max(...f, ...a, 1)), bw = iw / 6, bar = Math.min(18, bw / 2 - 4);
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H + T + B}" width="100%" role="img" aria-label="Tore nach Spielphase">` + yAxis(L, W - R, 0, max, H, T, 4, v => dec(v, v % 1 ? 1 : 0));
  for (let i = 0; i < 6; i++) {
    const cx = L + bw * i + bw / 2, h1 = H * f[i] / max, h2 = H * a[i] / max;
    s += `<path d="${roundTop(cx - bar - 1, T + H - h1, bar, h1)}" fill="var(--s2)"/><path d="${roundTop(cx + 1, T + H - h2, bar, h2)}" fill="var(--text-3)"/>`;
    s += `<text x="${cx}" y="${T + H + 15}" text-anchor="middle">${i * 10}–${i * 10 + 10}'</text>`;
    s += `<rect class="hit" x="${cx - bw / 2}" y="${T}" width="${bw}" height="${H}" ${tipAttr(`<b>Minute ${i * 10}–${i * 10 + 10}</b><br>Tore ${dec(f[i])} · Gegentore ${dec(a[i])} pro Spiel`)}/>`;
  }
  return s + '</svg>';
}
function viewGegnerDetail(club) {
  const c = clubs().find(x => x.club === club);
  if (!c) return `<div class="page-head"><div><div class="small"><a href="#/gegner">← Gegner</a></div><h1>${esc(club)}</h1></div></div><div class="empty">Unbekannter Gegner</div>`;
  const t = D.scout ? D.scout[club] : null;
  if (t) c.name = t.name;
  const fut = D.future.filter(f => !f.played && f.opp_club === club);
  const a = teamAgg(c.games);
  const ours = playerAgg(c.games).sort((x, y) => y.goals - x.goals).slice(0, 8);
  const ks = keeperAgg(c.games);
  const w = chartWidth('half');
  const tr = t ? tableRow(t.name) : null;
  let scoutHtml = '';
  if (t && t.games.length) {
    const g = t.games, n = g.length, gf = sum(g, x => x.gf), ga = sum(g, x => x.ga);
    const rec = g.reduce((r, x) => (r[resOf(x.gf, x.ga)]++, r), { W: 0, D: 0, L: 0 });
    const form = g.slice(-5);
    const showAll = S.mode['scout-' + club] === 'all';
    const pl = t.players.filter(p => p.goals || p.gp >= 2);
    const keyThrower = t.players.filter(p => p.m7a).sort((x, y) => y.m7a - x.m7a)[0];
    const hz = t.n_rep ? [t.half[0] / t.n_rep, t.half[1] / t.n_rep, t.half[2] / t.n_rep, t.half[3] / t.n_rep] : null;
    const pen = t.n_rep ? t.two / t.n_rep : null;
    scoutHtml = `
    <h2 style="margin:1.5rem 0 .25rem">${esc(shortOpp(t.name))} in der Liga <span class="muted small" style="font-weight:400">Saison ${esc(D.season)} · aus ${t.n_rep} Spielberichten</span></h2>
    <div class="kpis k8" style="margin-top:.5rem">
      ${kpi('Tabelle', tr ? `${tr.pos}.` : '–', tr ? `${tr.pts} Punkte` : '')}
      ${kpi('Bilanz', `${rec.W}-${rec.D}-${rec.L}`, `${n} Spiele`)}
      ${kpi('Tore / Spiel', per(gf, n), `Gegentore ${per(ga, n)}`)}
      ${kpi('Form', form.map(x => `<span class="badge res-${resOf(x.gf, x.ga)}" style="margin-right:2px">${RES_TXT[resOf(x.gf, x.ga)]}</span>`).join(''), 'letzte ' + form.length + ' Spiele')}
      ${kpi('1. / 2. Halbzeit', hz ? `${dec(hz[0])} / ${dec(hz[2])}` : '–', hz ? `Gegentore ${dec(hz[1])} / ${dec(hz[3])}` : '')}
      ${kpi('7m-Quote', pct(t.m7[0], t.m7[1]), `${t.m7[0]}/${t.m7[1]}${keyThrower ? ' · meist ' + esc(keyThrower.name.split(' ').pop()) : ''}`)}
      ${kpi('7m verursacht', `${dec(t.m7_against[1] / Math.max(1, t.n_rep))} / Sp`, `${t.m7_against[0]}/${t.m7_against[1]} verwandelt`)}
      ${kpi('2-Minuten / Spiel', dec(pen), `Gegner ${dec(t.two_against / Math.max(1, t.n_rep))}`)}
    </div>
    <div class="grid g2" style="margin-top:1rem">
      <section class="card"><div class="card-head"><h2>Torschützen ${esc(shortOpp(t.name))} <span class="muted" style="font-weight:500">· Saison</span></h2><div class="seg" data-mode="scout-${esc(club)}"><button data-v="top" class="${showAll ? '' : 'on'}">Top 8</button><button data-v="all" class="${showAll ? 'on' : ''}">Alle</button></div></div>
        <div class="tbl-wrap"><table class="t"><thead><tr><th>Nr</th><th class="l">Spieler</th><th>Sp</th><th>Tore</th><th>T/Sp</th><th>7m</th><th>2′</th><th title="Tore in Spielen gegen HC Winnenden 2 (diese Saison)">vs. Zwoide</th></tr></thead><tbody>
        ${(showAll ? pl : pl.slice(0, 8)).map(p => `<tr><td class="dim">${esc(p.no)}</td><td class="l name">${esc(p.name)}</td><td>${p.gp}</td><td><b>${p.goals}</b></td><td>${per(p.goals, p.gp)}</td><td>${p.m7a ? p.m7g + '/' + p.m7a : ''}</td><td>${p.two || ''}</td><td>${p.gp_us ? p.vs_us : ''}</td></tr>`).join('')}
        </tbody></table></div>
        <div class="small muted">Anteil Top 3 an ihren Toren: ${pct(sum(t.players.slice(0, 3), p => p.goals), sum(t.players, p => p.goals))}</div></section>
      <section class="card"><div class="card-head"><h2>Tore nach Spielphase</h2>${legend([['var(--s2)', 'Tore'], ['var(--text-3)', 'Gegentore']])}</div>${chartPhases(t, w)}
        <div class="small muted">Durchschnitt pro Spiel in 10-Minuten-Abschnitten</div>
        <h3 style="margin-top:1rem">Ergebnisse</h3><div class="tbl-wrap"><table class="t"><tbody>${g.slice().reverse().map(x => `<tr${x.us ? ' class="ours"' : ''}><td class="l dim">${x.date ? fmtDate({ date: x.date }) : ''}</td><td class="l name">${x.home ? 'vs' : '@'} ${esc(x.opp)}</td><td>${x.gf}:${x.ga}</td><td><span class="badge res-${resOf(x.gf, x.ga)}">${RES_TXT[resOf(x.gf, x.ga)]}</span></td></tr>`).join('')}</tbody></table></div></section>
    </div>`;
  }
  // How they attacked us: our goalkeepers by shot type (from our own stats)
  const gkGames = c.games.filter(g => g.keepers && g.keepers.length);
  let defHtml = '';
  if (gkGames.length) {
    const cat = {}; D.gk_cats.forEach(k => cat[k] = [0, 0]);
    gkGames.forEach(g => g.keepers.forEach(k => D.gk_cats.forEach(x => { cat[x][0] += k.cats[x][0]; cat[x][1] += k.cats[x][1]; })));
    const tot = sum(D.gk_cats, x => cat[x][0] + cat[x][1]);
    defHtml = `<section class="card"><h2>Würfe aufs Tor nach Wurfart</h2>
      <div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Wurfart</th><th>Würfe</th><th>Anteil</th><th>Tore</th><th>Gehalten</th><th>TW-Quote</th></tr></thead><tbody>
      ${D.gk_cats.map(x => `<tr><td class="l">${x}</td><td>${cat[x][0] + cat[x][1]}</td><td>${pct(cat[x][0] + cat[x][1], tot)}</td><td>${cat[x][0]}</td><td>${cat[x][1]}</td><td>${rateBar(pctN(cat[x][1], cat[x][0] + cat[x][1]))}</td></tr>`).join('')}
      </tbody></table></div>
      ${ks.length ? `<h3 style="margin-top:1rem">Torhüter</h3><div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Torhüter</th><th>Sp</th>${D.gk_cats.map(x => `<th>${x}</th>`).join('')}<th>Gesamt</th></tr></thead><tbody>
        ${ks.map(k => `<tr><td class="l">${esc(k.name || k.short)}</td><td>${k.gp}</td>${D.gk_cats.map(x => `<td>${k.cats[x][1]}/${k.cats[x][0] + k.cats[x][1]}</td>`).join('')}<td>${rateBar(k.rate)}</td></tr>`).join('')}</tbody></table></div><div class="small muted">gehalten / Würfe aufs Tor</div>` : ''}
    </section>`;
  }
  // Their scorers against us (seasons with match reports)
  const vsUs = new Map();
  c.games.forEach(g => (g.opp_players || []).forEach(p => { const e = vsUs.get(p.name) || { name: p.name, no: p.no, gp: 0, goals: 0, m7g: 0, m7a: 0, two: 0 }; e.gp++; e.goals += p.goals; e.m7g += p.m7g; e.m7a += p.m7a; e.two += p.two; e.no = p.no || e.no; vsUs.set(p.name, e); }));
  const vsList = [...vsUs.values()].filter(p => p.goals || p.two).sort((x, y) => y.goals - x.goals);
  return `<div class="page-head"><div><div class="small"><a href="#/gegner">← Gegner</a></div><h1>${esc(c.name)}</h1><div class="muted small">${c.games.length ? `${c.games.length} Spiele seit ${c.games[0].season}` : 'Noch kein direktes Duell'}</div></div>
  ${fut.length ? `<div class="card" style="padding:.6rem .9rem"><div class="small muted">Nächstes Spiel</div><b>${fmtDate(fut[0])} ${fut[0].time} · ${fut[0].home ? 'Heim' : 'Auswärts'}</b>${fut[0].venue ? `<div class="small muted">${esc(fut[0].venue)}</div>` : ''}</div>` : ''}</div>
  ${c.games.length ? `<h2 style="margin:.25rem 0 .5rem">Bilanz</h2>
  <div class="kpis">${kpi('Bilanz', `${a.W}-${a.D}-${a.L}`)}${kpi('Tore', `${a.goals}:${a.against}`, per(a.goals, a.scored) + ' : ' + per(a.against, a.scored) + ' pro Spiel')}${kpi('Wurfquote', a.shotRate == null ? '–' : Math.round(a.shotRate) + ' %')}${kpi('TW-Quote', a.gkRate == null ? '–' : Math.round(a.gkRate) + ' %')}${kpi('7m', pct(a.m7g, a.m7a), `${a.m7g}/${a.m7a}`)}</div>
  <section class="card" style="margin-top:1rem"><h2>Spiele gegen ${esc(shortOpp(c.name))}</h2><div class="games">${c.games.slice().reverse().map(gameRow).join('')}</div></section>` : ''}
  ${scoutHtml}
  ${c.games.length ? `<h2 style="margin:1.5rem 0 .5rem">Im direkten Duell</h2>${oppShotsSection(c)}<div class="grid g2">
    ${defHtml || '<section class="card"><h2>Würfe aufs Tor nach Wurfart</h2><div class="empty">Keine Torhüter-Werte erfasst</div></section>'}
    <section class="card"><h2>Torschützen ${esc(shortOpp(c.name))}</h2>${vsList.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Nr</th><th class="l">Spieler</th><th>Sp</th><th>Tore</th><th>7m</th><th>2′</th></tr></thead><tbody>${vsList.slice(0, 10).map(p => `<tr><td class="dim">${esc(p.no)}</td><td class="l name">${esc(p.name)}</td><td>${p.gp}</td><td><b>${p.goals}</b></td><td>${p.m7a ? p.m7g + '/' + p.m7a : ''}</td><td>${p.two || ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Nur für Spiele mit Spielbericht (ab 2026/27)</div>'}</section>
    <section class="card"><h2>Torschützen Zwoide</h2><div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Spieler</th><th>Sp</th><th>Tore</th><th>Wurfquote</th></tr></thead><tbody>${ours.map(p => `<tr><td class="l name"><a href="#/spieler/${enc(p.name)}">${esc(p.name)}</a></td><td>${p.gp}</td><td><b>${p.goals}</b></td><td>${rateBar(p.rate)}</td></tr>`).join('')}</tbody></table></div></section>
    <section class="card"><h2>Wurfbild Zwoide</h2>${a.mg ? court(a.pos) : '<div class="empty">Keine Positionswerte erfasst</div>'}</section>
  </div>` : ''}`;
}

/* ---------- opponent shots from the paper shot sheets ---------- */
const SIT_NAME = { A: 'Außen', R: 'Rückraum', F: 'Frei', '7m': '7m' };
const ZROW = ['oben', 'Mitte', 'unten'], ZCOL = ['links', 'Mitte', 'rechts'];
const shotSit = s => s.m7 ? '7m' : s.sit;
const shotZone = s => { const c = Math.min(2, Math.max(0, Math.floor(s.x * 3))), r = Math.min(2, Math.max(0, Math.floor(s.y * 3))); return r * 3 + c; };
const zoneName = z => z === 4 ? 'Mitte' : `${ZROW[Math.floor(z / 3)]} ${ZCOL[z % 3]}`;
// Goal as 3×3 boxes; each box lists the jersey numbers that threw there, coloured by situation.
// Goal/saved/miss are not told apart here: the point is shot selection (misses count for the nearest box).
const SIT_ORDER = ['A', 'R', 'F', '7m'];
function goalGrid(shots) {
  const n = shots.length, Z = Array.from({ length: 9 }, () => []);
  shots.forEach(s => Z[shotZone(s)].push(s));
  const maxK = Math.max(1, ...Z.map(z => z.length));
  const cells = Z.map((list, z) => {
    const m = new Map();
    list.forEach(s => { const sit = shotSit(s), k = s.no + '|' + sit; const e = m.get(k) || { no: s.no, sit, n: 0, goal: 0, save: 0, miss: 0, games: [] }; e.n++; e[s.res]++; e.games.push(s.game); m.set(k, e); });
    const chips = [...m.values()].sort((a, b) => SIT_ORDER.indexOf(a.sit) - SIT_ORDER.indexOf(b.sit) || b.n - a.n || (parseInt(a.no) || 0) - (parseInt(b.no) || 0))
      .map(e => `<span class="sc sit-${e.sit}" ${tipAttr(`<b>#${esc(e.no)}</b> · ${SIT_NAME[e.sit]} · ${e.n} Wurf${e.n > 1 ? 'e' : ''}<br>${[[e.goal, 'Tor'], [e.save, 'gehalten'], [e.miss, 'vorbei']].filter(x => x[0]).map(x => x[0] + ' ' + x[1]).join(', ')}<br>${[...new Set(e.games)].map(esc).join('<br>')}`)}>${esc(e.no)}${e.n > 1 ? `<small>×${e.n}</small>` : ''}</span>`).join('');
    const g = list.filter(s => s.res === 'goal').length;
    return `<div class="gz" style="--a:${list.length ? (0.06 + 0.3 * list.length / maxK).toFixed(3) : 0}" ${tipAttr(`<b>${zoneName(z)}</b><br>${list.length} Würfe (${pct(list.length, n)}) · davon ${g} Tore`)}>
      <div class="gz-h">${list.length ? `${list.length} · ${pct(list.length, n)}` : ''}</div><div class="gz-c">${chips}</div></div>`;
  }).join('');
  return `<div class="goalgrid">${cells}</div>`;
}
const shotGameDate = g => g.date ? fmtDate(g) + ' ' + g.season.slice(2) : g.opp_shots_date ? g.opp_shots_date.split('-').reverse().join('.') : 'Spieltag ' + g.round + ' ' + g.season.slice(2);
function oppShotsSection(c) {
  // Current roster (this season's match reports): who wears that number today
  const cur = new Map(((D.scout && D.scout[c.club] && D.scout[c.club].players) || []).filter(p => p.no).map(p => [String(p.no), p.name]));
  const games = c.games.filter(g => g.opp_shots && g.opp_shots.length);
  if (!games.length) return `<section class="card" style="margin-bottom:1rem"><h2>Würfe des Gegners (Wurfbögen)</h2><div class="empty">Noch keine Wurfbögen ausgewertet · Fotos unter <a href="#/bogen">Erfassen → Wurfbögen hochladen</a></div></section>`;
  const all = [];
  games.forEach(g => {
    const names = new Map((g.opp_players || []).filter(p => p.no).map(p => [String(p.no), p.name]));
    g.opp_shots.forEach(s => all.push({ ...s, name: names.get(String(s.no)) || '', game: `${shotGameDate(g)} ${g.home ? 'Heim' : 'Auswärts'}` }));
  });
  const kSit = 'shots-sit-' + c.club, kNo = 'shots-no-' + c.club;
  const sit = S.mode[kSit] || '', no = S.mode[kNo] || '';
  const bySit = all.filter(s => !sit || shotSit(s) === sit);
  const shown = bySit.filter(s => !no || s.no === no);
  const pm = new Map();
  for (const s of bySit) {
    const e = pm.get(s.no) || { no: s.no, name: s.name, n: 0, goal: 0, save: 0, miss: 0, sit: { A: 0, R: 0, F: 0, '7m': 0 }, z: Array(9).fill(0) };
    e.n++; e[s.res]++; e.sit[shotSit(s)]++; e.z[shotZone(s)]++; e.name = e.name || s.name; pm.set(s.no, e);
  }
  const pl = [...pm.values()].sort((a, b) => b.n - a.n || b.goal - a.goal);
  const pname = e => e.name ? esc(e.name) : cur.has(e.no) ? `<span class="dim" title="trägt diese Nummer in der Saison ${esc(D.season)}">${esc(cur.get(e.no))}*</span>` : '<span class="dim">–</span>';
  const fav = e => { const m = Math.max(...e.z); return e.n >= 3 && m >= 2 ? zoneName(e.z.indexOf(m)) + ` <span class="dim">(${m}/${e.n})</span>` : ''; };
  const sitCount = k => all.filter(s => shotSit(s) === k).length;
  const sitRow = k => { const l = all.filter(s => shotSit(s) === k), g = l.filter(s => s.res === 'goal').length; return `<tr><td class="l">${SIT_NAME[k]}</td><td>${l.length}</td><td>${pct(l.length, all.length)}</td><td>${g}</td><td>${l.filter(s => s.res === 'save').length}</td><td>${l.filter(s => s.res === 'miss').length}</td><td>${rateBar(pctN(g, l.length))}</td></tr>`; };
  const goalsOnSheet = sum(games, g => g.opp_shots.filter(s => s.res === 'goal').length), against = sum(games, g => g.against || 0);
  const nT = shown.filter(s => s.res === 'goal').length;
  const sel = no ? pm.get(no) : null;
  const club = esc(c.club);
  return `<section class="card" style="margin-bottom:1rem" id="shots-card"><div class="card-head"><h2>Würfe des Gegners <span class="muted small" style="font-weight:400">· Wurfbögen aus ${games.length} Spiel${games.length > 1 ? 'en' : ''}</span></h2>
    <div class="seg" data-mode="${esc(kSit)}"><button data-v="" class="${sit ? '' : 'on'}">Alle</button>${['A', 'R', 'F', '7m'].filter(k => sitCount(k)).map(k => `<button data-v="${k}" class="${sit === k ? 'on' : ''}">${SIT_NAME[k]}</button>`).join('')}</div></div>
    <div class="grid g2">
      <div>
        <div class="pchips"><button class="chip${no ? '' : ' on'}" data-shotno="" data-club="${club}">Alle</button>${pl.map(e => `<button class="chip${no === e.no ? ' on' : ''}" data-shotno="${esc(e.no)}" data-club="${club}"><b>${esc(e.no)}</b> <span class="pc-n">${e.goal}/${e.n}</span></button>`).join('')}</div>
        <div class="small" style="margin:.5rem 0 .4rem"><b>${sel ? '#' + esc(no) + ' ' + (sel.name ? esc(sel.name) : cur.has(no) ? esc(cur.get(no)) + '*' : '') : 'Alle Spieler'}</b>${sit ? ' · ' + SIT_NAME[sit] : ''} · ${shown.length} Würfe, ${nT} Tore (${pct(nT, shown.length)})${sel && fav(sel) ? ' · meist ' + fav(sel) : ''}</div>
        ${goalGrid(shown)}
        <div class="sc-legend small">${SIT_ORDER.map(k => `<span class="sc sit-${k}">${SIT_NAME[k]}</span>`).join('')}<span class="muted">· ×2 = zweimal · alle Würfe (auch gehalten und vorbei)</span></div>
      </div>
      <div>
        <div class="tbl-wrap"><table class="t"><thead><tr><th>Nr</th><th class="l">Spieler</th><th>Würfe</th><th>Tore</th><th>Quote</th><th title="Außen / Rückraum / Frei / 7m">A/R/F/7m</th><th class="l">Lieblingsecke</th></tr></thead><tbody>
        ${pl.map(e => `<tr class="${no === e.no ? 'ours ' : ''}click" data-shotno="${esc(e.no)}" data-club="${club}"><td><b>${esc(e.no)}</b></td><td class="l name">${pname(e)}</td><td>${e.n}</td><td><b>${e.goal}</b></td><td>${pct(e.goal, e.n)}</td><td class="dim">${['A', 'R', 'F', '7m'].map(k => e.sit[k] || '·').join('/')}</td><td class="l small">${fav(e)}</td></tr>`).join('')}
        </tbody></table></div>
        <div class="small muted">* = trägt die Nummer in der Saison ${esc(D.season)} (laut Spielberichten) – früher kann es ein anderer Spieler gewesen sein.</div>
        <h3 style="margin-top:1rem">Nach Situation</h3>
        <div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Situation</th><th>Würfe</th><th>Anteil</th><th>Tore</th><th>Geh.</th><th>Vorb.</th><th>Quote</th></tr></thead><tbody>${['A', 'R', 'F', '7m'].filter(k => sitCount(k)).map(sitRow).join('')}</tbody></table></div>
        <div class="small muted" style="margin-top:.5rem">Auf den Bögen: ${goalsOnSheet} von ${against} Gegentoren${goalsOnSheet < against ? ' – nicht jeder Wurf wird notiert' : ''}. Spiele: ${games.map(g => `<a href="#/spiel/${enc(g.key)}">${shotGameDate(g)}</a>`).join(', ')}.</div>
      </div>
    </div></section>`;
}
document.addEventListener('click', e => {
  const r = e.target.closest('[data-shotno]'); if (!r) return;
  e.preventDefault();
  const k = 'shots-no-' + r.dataset.club, v = r.dataset.shotno;
  S.mode[k] = S.mode[k] === v ? '' : v; render();
  if (r.tagName === 'TR') { const g = $('#shots-card .pchips'); if (g) g.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
});

document.addEventListener('click', e => {
  const z = e.target.closest('.court.click [data-zgrp]'), b = e.target.closest('.seg[data-gamegrp] button');
  if (!z && !b) return;
  const v = z ? z.dataset.zgrp : b.dataset.v;
  S.gameGrp = z && S.gameGrp === v ? '' : v;
  render();
  if (z) { const c = $('#pl-card'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
});

/* ---------- data entry ---------- */
const draftKey = k => 'zw_draft_' + k;
function emptyModel(g) {
  const positions = {}; D.positions.forEach(p => positions[p] = [0, 0, 0]);
  positions['7m'][0] = sum(g.players, p => p.m7g); // known from the match report
  const players = {}; g.players.forEach(p => players[p.name] = { saved: 0, miss: 0, tf: 0, bg: 0 });
  // default keepers: those of the previous game, if they played today
  const prev = D.games.filter(x => x.source === 'report' && x.manual && x.key !== g.key && (x.date || '') < (g.date || '')).pop();
  const names = new Set(g.players.map(p => p.name));
  const keepers = (prev ? prev.keepers : []).filter(k => names.has(k.name)).map(k => ({ name: k.name, short: k.short, cats: Object.fromEntries(D.gk_cats.map(c => [c, [0, 0]])) }));
  return { positions, team: { tf: null, bg: null }, keepers, players };
}
function viewErfassen() {
  const games = D.games.filter(g => g.source === 'report').slice().reverse();
  const open = games.filter(g => !g.manual);
  const waiting = playedWithoutReport();
  return `<div class="page-head"><div><h1>Statistik erfassen</h1><div class="muted small">Spiele mit Spielbericht · Tore, 7m und Strafen kommen automatisch</div></div><div class="chips"><a class="chip" href="#/bogen">📷 Wurfbögen hochladen</a>${tokenChip()}</div></div>
  ${open.length ? `<div class="notes" style="margin-bottom:1rem"><div class="note warn"><span class="i">!</span><span>${open.length} Spiel${open.length > 1 ? 'e' : ''} noch ohne eigene Werte</span></div></div>` : ''}
  ${waiting.length ? `<section class="card" style="margin-bottom:1rem"><div class="card-head"><h2>Spielbericht noch nicht geladen</h2><button class="btn primary" id="refresh-btn">Bericht jetzt laden</button></div>
    <div class="games">${waiting.map(f => `<div class="game-row"><div class="d">${fmtDate(f)}<br>${f.time} Uhr</div><div class="o">${f.home ? 'vs' : '@'} ${esc(f.opp_full || f.opp)}</div><div class="sc dim">–:–</div><span class="st warn">wartet</span></div>`).join('')}</div>
    <p class="small muted" style="margin:.6rem 0 0">Normalerweise kommt der Bericht automatisch. Mit dem Button wird die Seite sofort neu gebaut – in ca. 2 Minuten neu laden. Klappt es nicht, ist der Bericht bei handball4all noch nicht freigegeben.</p></section>` : ''}
  <section class="card"><div class="games">${games.map(g => `<a class="game-row" href="#/erfassen/${enc(g.key)}"><div class="d">${fmtDate(g)}<br>Spieltag ${g.round}</div><div class="o">${g.home ? 'vs' : '@'} ${esc(g.opp)}</div><div class="sc">${score(g)} ${badge(g)}</div>${g.manual ? '<span class="st ok">✓ erfasst</span>' : '<span class="st warn">offen</span>'}${localStorage.getItem(draftKey(g.key)) ? '<span class="st warn" style="grid-column:2">Entwurf vorhanden</span>' : ''}</a>`).join('') || '<div class="empty">Noch keine Spielberichte</div>'}</div></section>`;
}
// Games that should be over (kickoff + 75 min) but whose report is not in the published data yet
const playedWithoutReport = () => (D.future || []).filter(f => f.date && f.time && new Date(`${f.date}T${f.time}:00`).getTime() + 75 * 60000 < Date.now());
document.addEventListener('click', async e => {
  if (e.target.id !== 'refresh-btn') return;
  if (!localStorage.zw_token) return tokenDialog();
  const btn = e.target; btn.disabled = true; btn.textContent = 'Wird angestoßen …';
  try {
    await ghPut('data/refresh.json', JSON.stringify({ requested: new Date().toISOString(), games: playedWithoutReport().map(f => f.key) }, null, 1) + '\n', 'Spielbericht laden (aus der App)');
    btn.textContent = 'Angestoßen ✓';
    toast('Neuer Build läuft – in ca. 2 Minuten die Seite neu laden.', 6000);
  } catch (err) { btn.disabled = false; btn.textContent = 'Bericht jetzt laden'; toast('Fehlgeschlagen: ' + err.message, 8000); }
});
const tokenChip = () => `<button class="chip" id="tok-btn">${localStorage.zw_token ? '🔑 Zugang eingerichtet' : '🔑 Zugang einrichten'}</button>`;

let EM = null, EG = null; // entry model + game
function viewEntry(key) {
  const g = D.games.find(x => x.key === key && x.source === 'report');
  if (!g) return '<div class="empty">Spiel nicht gefunden oder noch kein Spielbericht</div>';
  EG = g;
  const draft = localStorage.getItem(draftKey(key));
  EM = draft ? JSON.parse(draft) : (modelFromGame(g) ? JSON.parse(JSON.stringify(modelFromGame(g))) : emptyModel(g));
  g.players.forEach(p => EM.players[p.name] = EM.players[p.name] || { saved: 0, miss: 0, tf: 0, bg: 0 });
  while (EM.keepers.length < 2) EM.keepers.push({ name: '', short: '', cats: Object.fromEntries(D.gk_cats.map(c => [c, [0, 0]])) });
  const inp = (path, v) => `<input class="n${v ? ' filled' : ''}" type="text" inputmode="numeric" pattern="[0-9]*" enterkeyhint="next" autocomplete="off" data-p="${path}" value="${v ? v : ''}" placeholder="0" aria-label="${esc(path)}">`;
  const pl = g.players.slice().sort((a, b) => (parseInt(a.no) || 999) - (parseInt(b.no) || 999));
  const roster = g.players.slice().sort((a, b) => a.name.localeCompare(b.name));
  const kSel = i => `<select data-k="${i}"><option value="">– Torhüter ${i + 1} –</option>${roster.map(p => `<option value="${esc(p.name)}" ${EM.keepers[i].name === p.name ? 'selected' : ''}>${esc(p.no ? '#' + p.no + ' ' : '')}${esc(p.name)}</option>`).join('')}</select>`;
  return `<div class="entry">
  <div class="page-head"><div><div class="small"><a href="#/erfassen">← Erfassen</a></div><h1>${esc(vs(g))} <span class="muted">${score(g)}</span></h1><div class="muted small">${fmtDate(g, true)} · Spieltag ${g.round}${g.updated ? ' · zuletzt gespeichert ' + new Date(g.updated).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : ''}${draft ? ' · <span class="warn">Entwurf (nicht gespeichert)</span>' : ''}</div></div>${tokenChip()}</div>
  <p class="small muted">Leer = 0. Weiter mit Tab oder Enter, auf dem Handy mit den Pfeilen über der Tastatur. Der Entwurf wird automatisch auf diesem Gerät gesichert.</p>
  <section class="card sec"><h2>Mannschaft – Angriff</h2>
    <div class="tbl-wrap"><table class="t"><thead><tr><th class="l">Position</th><th>Tor ✓</th><th>Gehalten ○</th><th>Fehlwurf ✕</th></tr></thead><tbody>
    ${D.positions.map(p => `<tr><td class="l">${p} <span class="dim small">${POS_NAME[p]}</span></td>${[0, 1, 2].map(i => `<td>${inp(`pos.${p}.${i}`, EM.positions[p][i])}</td>`).join('')}</tr>`).join('')}
    <tr class="sum"><td class="l">Summe</td><td id="s-p0"></td><td id="s-p1"></td><td id="s-p2"></td></tr></tbody></table></div>
    <div class="row2" style="margin-top:.75rem"><label class="f">Technische Fehler ${inp('team.tf', EM.team.tf)}</label><label class="f">Ballgewinn Abwehr ${inp('team.bg', EM.team.bg)}</label></div>
  </section>
  <section class="card sec"><h2>Torhüter / Abwehr</h2>
    <div class="row2"><label class="f">TW1 ${kSel(0)}</label><label class="f">TW2 ${kSel(1)}</label></div>
    <div class="tbl-wrap" style="margin-top:.5rem"><table class="t"><thead><tr><th class="l">Kategorie</th><th>TW1 Tor</th><th>TW1 Gehalten</th><th>TW2 Tor</th><th>TW2 Gehalten</th></tr></thead><tbody>
    ${D.gk_cats.map(c => `<tr><td class="l">${c}</td>${[0, 1].map(k => [0, 1].map(i => `<td>${inp(`gk.${k}.${c}.${i}`, EM.keepers[k].cats[c][i])}</td>`).join('')).join('')}</tr>`).join('')}
    <tr class="sum"><td class="l">Summe</td><td id="s-k00"></td><td id="s-k01"></td><td id="s-k10"></td><td id="s-k11"></td></tr></tbody></table></div>
  </section>
  <section class="card sec"><h2>Individuelle Aktionen</h2>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Nr</th><th class="l">Spieler</th><th>Tor</th><th>Gehalten</th><th>Fehlwurf</th><th>TF</th><th>Ballgewinn</th></tr></thead><tbody>
    ${pl.map(p => `<tr><td class="dim">${esc(p.no)}</td><td class="l name">${esc(p.name)}</td><td class="fixed"><b>${p.goals}</b></td>${['saved', 'miss', 'tf', 'bg'].map(k => `<td>${inp(`pl.${p.name}.${k}`, EM.players[p.name][k])}</td>`).join('')}</tr>`).join('')}
    <tr class="sum"><td></td><td class="l">Summe Spieler</td><td>${sum(pl, p => p.goals)}</td><td id="s-ps"></td><td id="s-pm"></td><td id="s-pt"></td><td id="s-pb"></td></tr></tbody></table></div>
  </section>
  <section class="card sec"><h2>Kontrolle</h2><div id="checks"></div></section>
  <div class="bar-actions"><button class="btn primary" id="save">Speichern</button><button class="btn" id="discard">Entwurf verwerfen</button><span class="small muted" id="save-state"></span></div>
  </div>`;
}
function entryUpdate() {
  if (!EM || !EG) return;
  const P = EM.positions;
  [0, 1, 2].forEach(i => { const el = $('#s-p' + i); if (el) el.textContent = sum(D.positions, p => P[p][i]); });
  [0, 1].forEach(k => [0, 1].forEach(i => { const el = $(`#s-k${k}${i}`); if (el) el.textContent = sum(D.gk_cats, c => EM.keepers[k].cats[c][i]); }));
  const pls = Object.values(EM.players);
  [['ps', 'saved'], ['pm', 'miss'], ['pt', 'tf'], ['pb', 'bg']].forEach(([id, k]) => { const el = $('#s-' + id); if (el) el.textContent = sum(pls, p => p[k]); });
  const c = $('#checks'); if (c) c.innerHTML = notesHtml(checks(EG, EM));
}
function setPath(path, v) {
  const parts = path.split('.');
  if (parts[0] === 'pos') EM.positions[parts[1]][+parts[2]] = v || 0;
  else if (parts[0] === 'team') EM.team[parts[1]] = v;
  else if (parts[0] === 'gk') EM.keepers[+parts[1]].cats[parts[2]][+parts[3]] = v || 0;
  else if (parts[0] === 'pl') { const k = parts.pop(); EM.players[parts.slice(1).join('.')][k] = v || 0; }
}
document.addEventListener('input', e => {
  const el = e.target;
  if (!el.matches('.entry input.n')) return;
  const clean = el.value.replace(/\D/g, '').slice(0, 3);
  if (clean !== el.value) el.value = clean;
  el.classList.toggle('filled', !!clean && clean !== '0');
  setPath(el.dataset.p, clean === '' ? (el.dataset.p.startsWith('team.') ? null : 0) : parseInt(clean, 10));
  localStorage.setItem(draftKey(EG.key), JSON.stringify(EM));
  entryUpdate();
});
document.addEventListener('change', e => {
  const el = e.target;
  if (!el.matches('.entry select[data-k]')) return;
  const i = +el.dataset.k;
  EM.keepers[i].name = el.value; EM.keepers[i].short = el.value ? el.value.split(' ')[0] : '';
  const known = Object.entries(D.keepers || {}).find(([, full]) => full === el.value);
  if (known) EM.keepers[i].short = known[0];
  localStorage.setItem(draftKey(EG.key), JSON.stringify(EM));
  entryUpdate();
});
document.addEventListener('focusin', e => { if (e.target.matches('.entry input.n')) setTimeout(() => e.target.select(), 0); });
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || !e.target.matches('.entry input.n, .entry select')) return;
  e.preventDefault();
  const f = $$('.entry input.n, .entry select'); const i = f.indexOf(e.target);
  (f[i + (e.shiftKey ? -1 : 1)] || $('#save')).focus();
});
document.addEventListener('click', async e => {
  if (e.target.id === 'tok-btn') return tokenDialog();
  if (e.target.id === 'discard') { if (EG && confirm('Entwurf verwerfen und gespeicherte Werte neu laden?')) { localStorage.removeItem(draftKey(EG.key)); render(); } return; }
  if (e.target.id !== 'save') return;
  if (!localStorage.zw_token) return tokenDialog(true);
  const btn = e.target; btn.disabled = true; $('#save-state').textContent = 'Speichert …';
  const keepers = EM.keepers.filter(k => k.name);
  const doc = { key: EG.key, positions: EM.positions, team: EM.team, keepers, players: EM.players, source: 'App', updated: new Date().toISOString() };
  try {
    await ghPut(`data/manual/${EG.key}.json`, JSON.stringify(doc, null, 1) + '\n', `Statistik ${fmtDate(EG)} ${vs(EG)}`);
    applyManual(EG, doc);
    const pend = JSON.parse(localStorage.zw_pending || '{}'); pend[EG.key] = doc; localStorage.zw_pending = JSON.stringify(pend);
    localStorage.removeItem(draftKey(EG.key));
    toast('Gespeichert ✓ – die Seite ist in ca. 2 Minuten für alle aktualisiert.');
    location.hash = '#/spiel/' + enc(EG.key);
  } catch (err) {
    $('#save-state').textContent = ''; btn.disabled = false;
    toast('Speichern fehlgeschlagen: ' + err.message + ' – der Entwurf bleibt auf diesem Gerät erhalten.', 8000);
  }
});
function applyManual(g, man) {
  g.manual = true; g.positions = man.positions; g.team = man.team; g.keepers = man.keepers; g.updated = man.updated;
  g.players.forEach(p => { const s = man.players[p.name] || { saved: 0, miss: 0, tf: 0, bg: 0 }; Object.assign(p, { saved: s.saved, miss: s.miss, tf: s.tf, bg: s.bg }); });
}
function b64(str) { const bytes = new TextEncoder().encode(str); let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(bin); }
async function ghPut(path, content, message) {
  const { owner, name, branch } = D.repo;
  const url = `https://api.github.com/repos/${owner}/${name}/contents/${path}`;
  const headers = { Authorization: 'Bearer ' + localStorage.zw_token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  let sha;
  const r0 = await fetch(`${url}?ref=${branch}&t=${Date.now()}`, { headers, cache: 'no-store' });
  if (r0.ok) sha = (await r0.json()).sha; else if (r0.status === 401) throw new Error('Zugang ungültig oder abgelaufen'); else if (r0.status !== 404) throw new Error('GitHub ' + r0.status);
  const r = await fetch(url, { method: 'PUT', headers, body: JSON.stringify({ message, content: b64(content), branch, sha }) });
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(r.status === 403 || r.status === 404 ? 'Zugang hat keine Schreibrechte für das Repository' : (j.message || 'GitHub ' + r.status)); }
}
function tokenDialog(thenSave) {
  let d = $('#tokdlg');
  if (!d) { d = document.createElement('dialog'); d.id = 'tokdlg'; document.body.appendChild(d); }
  const { owner, name } = D.repo;
  d.innerHTML = `<form method="dialog"><h2>Zugang zum Speichern</h2>
  <p class="small">Gespeichert wird direkt im GitHub-Repository <b>${esc(owner)}/${esc(name)}</b>. Dafür braucht dieses Gerät einmalig einen persönlichen Zugangsschlüssel (fine-grained token). Er bleibt nur in diesem Browser.</p>
  <ol class="small"><li>Auf <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">github.com → Fine-grained token erstellen</a> anmelden.</li>
  <li>Repository access: <b>Only select repositories</b> → <b>${esc(name)}</b>${D.scans_repo ? ` und <b>${esc(D.scans_repo.name)}</b> (für die Wurfbögen)` : ''}.</li><li>Permissions → Repository → <b>Contents: Read and write</b>.</li><li>Ablaufdatum z. B. Saisonende wählen, Token erzeugen und hier einfügen.</li></ol>
  <label class="small" for="tok">Token</label><input id="tok" type="password" autocomplete="off" placeholder="github_pat_…" value="">
  <p class="small muted" id="tokmsg"></p>
  <div class="row2" style="display:flex;gap:.5rem;justify-content:flex-end;flex-wrap:wrap">${localStorage.zw_token ? '<button class="btn" value="remove" id="tokrm">Zugang entfernen</button>' : ''}<button class="btn" value="cancel">Abbrechen</button><button class="btn primary" id="toksave" value="ok">Prüfen & speichern</button></div></form>`;
  d.showModal();
  $('#toksave', d).onclick = async ev => {
    ev.preventDefault();
    const t = $('#tok', d).value.trim(); if (!t) return;
    $('#tokmsg', d).textContent = 'Prüfe …';
    try {
      const r = await fetch(`https://api.github.com/repos/${owner}/${name}/contents/config.json`, { headers: { Authorization: 'Bearer ' + t, Accept: 'application/vnd.github+json' }, cache: 'no-store' });
      if (!r.ok) throw new Error(r.status === 401 ? 'Token ungültig' : 'Kein Zugriff auf das Repository (' + r.status + ')');
      localStorage.zw_token = t; d.close(); toast('Zugang gespeichert ✓');
      render(); if (thenSave) setTimeout(() => $('#save') && $('#save').click(), 50);
    } catch (err) { $('#tokmsg', d).textContent = err.message; }
  };
  const rm = $('#tokrm', d); if (rm) rm.onclick = () => { localStorage.removeItem('zw_token'); toast('Zugang entfernt'); setTimeout(render, 0); };
}
function toast(msg, ms = 4000) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, ms); }

/* ---------- shot sheet photos (private repo, read by Claude) ---------- */
const UP = { items: [], note: '', busy: false };
const MAX_SIDE = 2800;
function viewBogen() {
  const sr = D.scans_repo;
  if (!sr) return '<div class="empty">Kein Repository für Wurfbögen eingerichtet</div>';
  return `<div class="page-head"><div><div class="small"><a href="#/erfassen">← Erfassen</a></div><h1>Wurfbögen hochladen</h1><div class="muted small">Fotos der Gegner-Wurfbögen · privat gespeichert in ${esc(sr.owner)}/${esc(sr.name)}</div></div>${tokenChip()}</div>
  <section class="card sec up">
    <p class="small">Ein Foto pro Bogen: von oben, ganze Seite im Bild, gutes Licht. Mehrere Fotos auf einmal auswählen geht.</p>
    <label class="btn primary" for="up-files">Fotos auswählen</label>
    <input id="up-files" type="file" accept="image/*" multiple hidden>
    <label class="small" for="up-note" style="display:block;margin-top:.9rem">Notiz (optional)</label>
    <input id="up-note" type="text" autocomplete="off" placeholder="z. B. Schorndorf 24/25 Rückspiel" value="${esc(UP.note)}">
    <div id="up-list" class="up-grid"></div>
    <div class="bar-actions"><button class="btn primary" id="up-go" disabled>Hochladen</button><span class="small muted" id="up-state"></span></div>
  </section>
  <section class="card sec"><h2>Bereits hochgeladen</h2><div id="up-inbox" class="small muted">Lädt …</div></section>`;
}
function upList() {
  const el = $('#up-list'); if (!el) return;
  el.innerHTML = UP.items.map((it, i) => `<div class="up-item ${it.state}"><img src="${it.url}" alt=""><span class="up-st">${{ wait: '', work: '⏳', ok: '✓', err: '!' }[it.state]}</span>${it.state === 'wait' && !UP.busy ? `<button class="up-x" data-i="${i}" aria-label="Entfernen">✕</button>` : ''}${it.msg ? `<span class="up-msg">${esc(it.msg)}</span>` : ''}</div>`).join('');
  const go = $('#up-go'), todo = UP.items.filter(x => x.state === 'wait' || x.state === 'err').length;
  if (go) { go.disabled = UP.busy || !todo; go.textContent = todo ? `${todo} Foto${todo > 1 ? 's' : ''} hochladen` : 'Hochladen'; }
}
function scansApi(path) { const { owner, name } = D.scans_repo; return `https://api.github.com/repos/${owner}/${name}/contents/${path}`; }
const ghHeaders = () => ({ Authorization: 'Bearer ' + localStorage.zw_token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' });
const scansNoAccess = () => `Der Zugang darf noch nicht in ${D.scans_repo.name} schreiben: auf github.com → Settings → Developer settings → Fine-grained tokens den Token öffnen, unter Repository access zusätzlich ${D.scans_repo.name} auswählen und speichern.`;
async function upInbox() {
  const el = $('#up-inbox'); if (!el) return;
  if (!localStorage.zw_token) { el.innerHTML = 'Zum Hochladen und Anzeigen wird der Zugang gebraucht (🔑 oben).'; return; }
  try {
    const r = await fetch(scansApi('inbox') + '?t=' + Date.now(), { headers: ghHeaders(), cache: 'no-store' });
    if (r.status === 404) {
      const r2 = await fetch(scansApi('README.md'), { headers: ghHeaders(), cache: 'no-store' });
      el.textContent = r2.ok ? 'Noch nichts hochgeladen.' : scansNoAccess(); return;
    }
    if (!r.ok) throw new Error('GitHub ' + r.status);
    const dirs = (await r.json()).filter(x => x.type === 'dir').map(x => x.name).sort().reverse();
    el.innerHTML = dirs.length ? `<div class="muted" style="margin-bottom:.4rem">Noch nicht ausgewertet: ${dirs.length} Upload${dirs.length > 1 ? 's' : ''}</div><ul class="up-batches">${dirs.map(d => `<li>${esc(d.replace(/^(\d{4})-(\d\d)-(\d\d)_(\d\d)(\d\d)(\d\d)$/, '$3.$2.$1 $4:$5'))}</li>`).join('')}</ul>` : 'Alles ausgewertet – nichts im Eingang.';
  } catch (err) { el.textContent = 'Konnte den Eingang nicht laden: ' + err.message; }
}
function loadImg(file) {
  return new Promise((res, rej) => { const img = new Image(); img.onload = () => res(img); img.onerror = () => rej(new Error('Bild nicht lesbar')); img.src = URL.createObjectURL(file); });
}
async function shrink(file) {
  // Re-encode as JPEG (max MAX_SIDE px) – keeps handwriting readable, ~1 MB instead of 3–5 MB; falls back to the original file
  try {
    const img = await loadImg(file);
    const s = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(img.src);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
    if (blob && blob.size > 50000) return { blob, ext: 'jpg' };
  } catch (e) { /* fall through */ }
  return { blob: file, ext: ((file.name.match(/\.(\w+)$/) || [])[1] || 'jpg').toLowerCase() };
}
const blobB64 = blob => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = () => rej(fr.error); fr.readAsDataURL(blob); });
async function scansPut(path, b64content, message) {
  const r = await fetch(scansApi(path), { method: 'PUT', headers: ghHeaders(), body: JSON.stringify({ message, content: b64content, branch: D.scans_repo.branch }) });
  if (r.ok) return;
  if (r.status === 401) throw new Error('Zugang ungültig oder abgelaufen');
  if (r.status === 403 || r.status === 404) throw new Error(scansNoAccess());
  const j = await r.json().catch(() => ({})); throw new Error(j.message || 'GitHub ' + r.status);
}
async function upGo() {
  if (!localStorage.zw_token) return tokenDialog();
  const todo = UP.items.filter(x => x.state === 'wait' || x.state === 'err'); if (!todo.length) return;
  UP.busy = true; upList();
  const n = new Date(), p2 = v => String(v).padStart(2, '0');
  const batch = `${n.getFullYear()}-${p2(n.getMonth() + 1)}-${p2(n.getDate())}_${p2(n.getHours())}${p2(n.getMinutes())}${p2(n.getSeconds())}`;
  const st = $('#up-state'); let ok = 0, fatal = null;
  if (UP.note.trim()) { try { await scansPut(`inbox/${batch}/notiz.txt`, b64(UP.note.trim() + '\n'), `Wurfbögen ${batch}: Notiz`); } catch (err) { fatal = err; } }
  for (const [i, it] of todo.entries()) {
    if (fatal) { it.state = 'err'; it.msg = ''; continue; }
    it.state = 'work'; it.msg = ''; upList(); if (st) st.textContent = `Lädt ${i + 1} von ${todo.length} …`;
    try {
      const { blob, ext } = await shrink(it.file);
      await scansPut(`inbox/${batch}/${p2(i + 1)}.${ext}`, await blobB64(blob), `Wurfbögen ${batch}: Foto ${i + 1}/${todo.length}`);
      it.state = 'ok'; ok++;
    } catch (err) { it.state = 'err'; it.msg = err.message; if (/Zugang/.test(err.message)) fatal = err; }
    upList();
  }
  UP.busy = false;
  if (st) st.textContent = '';
  if (fatal) toast(fatal.message, 10000);
  else toast(ok === todo.length ? `${ok} Foto${ok > 1 ? 's' : ''} hochgeladen ✓` : `${ok} von ${todo.length} hochgeladen – fehlgeschlagene nochmal versuchen`, 6000);
  if (ok === todo.length) { UP.items = UP.items.filter(x => x.state !== 'ok'); UP.note = ''; const ni = $('#up-note'); if (ni) ni.value = ''; }
  upList(); upInbox();
}
document.addEventListener('change', e => {
  if (e.target.id !== 'up-files') return;
  for (const f of e.target.files) UP.items.push({ file: f, url: URL.createObjectURL(f), state: 'wait', msg: '' });
  e.target.value = ''; upList();
});
document.addEventListener('input', e => { if (e.target.id === 'up-note') UP.note = e.target.value; });
document.addEventListener('click', e => {
  const x = e.target.closest('.up-x');
  if (x) { const it = UP.items.splice(+x.dataset.i, 1)[0]; if (it) URL.revokeObjectURL(it.url); upList(); return; }
  if (e.target.id === 'up-go') upGo();
});
window.addEventListener('beforeunload', e => { if (UP.busy) { e.preventDefault(); e.returnValue = ''; } });

/* ---------- tooltip ---------- */
const tip = $('#tip');
function showTip(el, x, y) { tip.innerHTML = el.getAttribute('data-tip'); tip.hidden = false; const r = tip.getBoundingClientRect(); tip.style.left = Math.min(window.innerWidth - r.width - 8, Math.max(8, x + 12)) + 'px'; tip.style.top = Math.max(8, y - r.height - 12) + 'px'; }
document.addEventListener('pointermove', e => { const el = e.target.closest('[data-tip]'); if (el && e.pointerType === 'mouse') showTip(el, e.clientX, e.clientY); else if (e.pointerType === 'mouse') tip.hidden = true; });
document.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') return; const el = e.target.closest('[data-tip]'); if (el) { showTip(el, e.clientX, e.clientY); clearTimeout(showTip.t); showTip.t = setTimeout(() => tip.hidden = true, 3500); } else tip.hidden = true; });
document.addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });

/* ---------- router ---------- */
function render() {
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  const [r, ...rest] = h.split('/'); const arg = rest.join('/');
  const routes = { '': viewSaison, spiele: viewSpiele, spiel: () => viewSpiel(arg), spieler: () => arg ? viewPlayer(arg) : viewSpieler(), torhueter: viewTorhueter, wurfbild: viewWurfbild, gegner: () => arg ? viewGegnerDetail(arg) : viewGegner(), erfassen: () => arg ? viewEntry(arg) : viewErfassen(), bogen: viewBogen };
  const nav = r === 'spiel' ? 'spiele' : r === 'bogen' ? 'erfassen' : (r || 'saison');
  $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.r === nav));
  if (r !== 'erfassen' || !arg) { EM = null; EG = null; }
  const y = window.scrollY, same = render.last === h;
  app.innerHTML = (routes[r] || viewSaison)();
  render.last = h;
  window.scrollTo(0, same ? y : 0);
  if (EM) entryUpdate();
  if (r === 'bogen') { upList(); upInbox(); }
  document.title = 'Zwoide' + (r ? ' · ' + (nav.charAt(0).toUpperCase() + nav.slice(1)) : '');
}
window.addEventListener('hashchange', render);
let rz; window.addEventListener('resize', () => { if (EM || location.hash.startsWith('#/bogen')) return; clearTimeout(rz); rz = setTimeout(render, 200); });
$('#season').addEventListener('change', e => { S.season = e.target.value; localStorage.zw_season = S.season; render(); });

fetch('data.json?v=' + (window.BUILD || Date.now()), { cache: 'no-cache' }).then(r => r.json()).then(data => {
  D = data;
  // Saves from this device that the published data doesn't contain yet
  const pend = JSON.parse(localStorage.zw_pending || '{}');
  for (const [k, man] of Object.entries(pend)) {
    const g = D.games.find(x => x.key === k);
    if (!g || (g.updated && new Date(g.updated) >= new Date(man.updated))) delete pend[k]; else applyManual(g, man);
  }
  localStorage.zw_pending = JSON.stringify(pend);
  KEEPER_ORDER = [];
  D.games.slice().reverse().forEach(g => (g.keepers || []).forEach(k => { const id = k.name || k.short; if (!KEEPER_ORDER.includes(id)) KEEPER_ORDER.push(id); }));
  const seasons = Object.keys(seasonsInfo()).sort().reverse();
  if (!S.season || (S.season !== 'all' && !seasons.includes(S.season))) S.season = D.season;
  $('#season').innerHTML = seasons.map(s => `<option value="${s}">${s}</option>`).join('') + '<option value="all">Alle Saisons</option>';
  $('#season').value = S.season;
  render();
}).catch(err => { app.innerHTML = `<div class="empty">Daten konnten nicht geladen werden (${esc(err.message)}).</div>`; });
})();
