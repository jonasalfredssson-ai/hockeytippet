// Gemensam logik för automatisk hämtning av SHL-resultat (API-Hockey -> Supabase).
// Används av både den schemalagda funktionen och testfunktionen. Inga externa paket behövs.

const TZ = 'Europe/Stockholm';
const store = require('./github-store');
const API_BASE = 'https://v1.hockey.api-sports.io';
const LEAGUE_ID = 47;      // SHL
const SEASON = 2026;
const FINISHED = ['FT', 'AOT', 'AP'];

// Samma som i appen (SUPABASE_URL / SUPABASE_ANON_KEY i index.html). Kan åsidosättas med miljövariabler.
const SUPABASE_URL = (process.env.SUPABASE_URL || 'https://wjjynvvjbxixzvvllejw.supabase.co').replace(/\/+$/, '');
const SUPABASE_KEY = process.env.SUPABASE_KEY || 'sb_publishable_mKIAhk0jZZKgQZFFfFQOkg_araisMlD';

// ---------- svensk tid ----------
function stockholmNow(d = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23',
  }).formatToParts(d);
  const g = (t) => parts.find((p) => p.type === t).value;
  const dow = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[g('weekday')];
  return {
    date: `${g('year')}-${g('month')}-${g('day')}`,
    dow,
    minutes: parseInt(g('hour'), 10) * 60 + parseInt(g('minute'), 10), // minuter sedan midnatt
  };
}
const hm = (h, m) => h * 60 + m;

// Tis/tors 21:00–22:39 (100 min) · lör 17:15–18:04 (50 min) och 20:15–21:04 (50 min)
function inWindow(now) {
  const t = now.minutes;
  if (now.dow === 2 || now.dow === 4) return t >= hm(21, 0) && t <= hm(22, 39);
  if (now.dow === 6) return (t >= hm(17, 15) && t <= hm(18, 4)) || (t >= hm(20, 15) && t <= hm(21, 4));
  return false;
}

// ---------- Supabase (REST) ----------
async function sb(path, opts = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...opts,
    headers: {
      apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`,
      'Content-Type': 'application/json', Prefer: 'return=representation', ...(opts.headers || {}),
    },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Supabase ${res.status} på ${path}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

// ---------- lagnamn ----------
const norm = (s) => String(s || '').toLowerCase()
  .replace(/å|ä/g, 'a').replace(/ö/g, 'o').replace(/é/g, 'e')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]/g, '');
// "Färjestad BK" ~ "Färjestad", "HV 71" ~ "HV71", "Lulea HF" ~ "Luleå" ...
function sameTeam(apiName, appName) {
  const a = norm(apiName), b = norm(appName);
  if (!a || !b) return false;
  return a === b || a.startsWith(b) || b.startsWith(a) || a.includes(b) || b.includes(a);
}

// ---------- resultat ----------
function sumPeriods(periods) {
  if (!periods) return null;
  let h = 0, a = 0;
  for (const k of ['first', 'second', 'third']) {
    const m = /^\s*(\d+)\s*-\s*(\d+)\s*$/.exec(periods[k] || '');
    if (!m) return null;
    h += +m[1]; a += +m[2];
  }
  return { h, a };
}
// Appen poängsätter på resultat efter 60 min. API:ets scores = slutresultat (inkl. förlängning/straffar).
function toResult(game) {
  const status = game.status && game.status.short;
  const fh = game.scores && game.scores.home, fa = game.scores && game.scores.away;
  if (!FINISHED.includes(status) || fh == null || fa == null) return null;
  let reg;
  if (status === 'FT') reg = { h: fh, a: fa };
  else reg = sumPeriods(game.periods) || { h: Math.min(fh, fa), a: Math.min(fh, fa) };
  return { reg, final: { h: fh, a: fa }, ot: status !== 'FT', status };
}

// ---------- poäng (samma regler som scorePrediction i index.html) ----------
function score(pred, reg, scoring) {
  const pick = reg.h > reg.a ? '1' : reg.h < reg.a ? '2' : 'X';
  const homeHit = pred.home_goals === reg.h, awayHit = pred.away_goals === reg.a, winnerHit = pred.pick === pick;
  const points = (homeHit ? scoring.home : 0) + (awayHit ? scoring.away : 0) + (winnerHit ? scoring.winner : 0);
  const result = homeHit && awayHit ? 'exact' : points > 0 ? 'partial' : 'wrong';
  return { points, result };
}

// ---------- själva synkningen ----------
// opts: { date, dry, apiFetch }  – returnerar en rapport (utan hemligheter)
async function sync(opts = {}) {
  const key = process.env.HOCKEY_API_KEY;
  const date = opts.date || stockholmNow().date;
  const report = { date, apiCalls: 0, dry: !!opts.dry, pending: 0, updated: [], unmatched: [], notFinished: [], note: '' };

  // 1) Anropsskydd: finns det oavslutade matcher i appen för dagens datum? Annars inget API-anrop.
  const schedule = await store.readSchedule();
  const pending = schedule.matches.filter((m) => m.date === date && m.homeScoreReg == null);
  report.pending = pending.length;
  if (!pending.length) { report.note = 'Alla matcher för datumet har redan resultat (eller inga matcher finns) – inget API-anrop gjordes.'; return report; }
  if (!key) throw new Error('Miljövariabeln HOCKEY_API_KEY saknas i Netlify.');

  // 2) EN begäran hämtar alla dagens SHL-matcher
  const url = `${API_BASE}/games?league=${LEAGUE_ID}&season=${SEASON}&date=${date}&timezone=${encodeURIComponent(TZ)}`;
  const res = await (opts.apiFetch || fetch)(url, { headers: { 'x-apisports-key': key } });
  report.apiCalls = 1;
  if (!res.ok) throw new Error(`API-Hockey svarade ${res.status}`);
  const body = await res.json();
  const errs = body && body.errors && (Array.isArray(body.errors) ? body.errors : Object.values(body.errors));
  if (errs && errs.length) throw new Error('API-Hockey: ' + JSON.stringify(body.errors));
  const games = body.response || [];
  report.apiGames = games.length;

  // 3) Matcha och spara
  const scoringRow = (await sb('app_settings?id=eq.main&select=scoring'))[0];
  const scoring = (scoringRow && scoringRow.scoring) || { home: 2, away: 2, winner: 2 };

  const toSave = [];
  for (const game of games) {
    const home = game.teams && game.teams.home && game.teams.home.name;
    const away = game.teams && game.teams.away && game.teams.away.name;
    const r = toResult(game);
    const m = pending.find((x) => sameTeam(home, x.homeTeam) && sameTeam(away, x.awayTeam));
    if (!m) { if (r) report.unmatched.push(`${home} – ${away}`); continue; }
    if (!r) { report.notFinished.push(`${m.homeTeam} – ${m.awayTeam} (${game.status && game.status.short})`); continue; }

    const item = { match: `${m.homeTeam} – ${m.awayTeam}`, status: r.status, reg: `${r.reg.h}-${r.reg.a}`, final: `${r.final.h}-${r.final.a}`, tips: 0 };
    item.tips = 0;
    toSave.push({ m, r, item });
    report.updated.push(item);
  }
  if (!opts.dry && toSave.length) {
    // 1 commit i GitHub för alla nyss avslutade matcher
    await store.updateSchedule((matches) => matches.map((x) => {
      const hit = toSave.find((t) => t.m.id === x.id);
      if (!hit || x.homeScoreReg != null) return x;
      return Object.assign({}, x, { homeScoreReg: hit.r.reg.h, awayScoreReg: hit.r.reg.a, homeScoreFinal: hit.r.final.h, awayScoreFinal: hit.r.final.a, wentToOT: hit.r.ot });
    }), `Resultat: ${toSave.map((t) => `${t.m.homeTeam}-${t.m.awayTeam} ${t.r.final.h}-${t.r.final.a}`).join(', ')}`);
    // poäng för alla tips (tips ligger kvar i Supabase)
    for (const { m, r, item } of toSave) {
      const preds = await sb(`predictions?match_id=eq.${encodeURIComponent(m.id)}&select=id,pick,home_goals,away_goals`);
      for (const p of preds) await sb(`predictions?id=eq.${encodeURIComponent(p.id)}`, { method: 'PATCH', body: JSON.stringify(score(p, r.reg, scoring)) });
      item.tips = preds.length;
    }
  }
  return report;
}

module.exports = { sync, inWindow, stockholmNow, sameTeam, toResult, score, norm };
