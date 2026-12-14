// Läser och skriver spelschemat (schedule.json) i ditt GitHub-repo via GitHub:s API.
// Miljövariabler i Netlify: GITHUB_TOKEN (kan läsa/skriva Contents), GITHUB_REPO ("användare/repo"),
// valfritt GITHUB_BRANCH (standard main) och SCHEDULE_PATH (standard schedule.json).
const REPO = process.env.GITHUB_REPO;
const BRANCH = process.env.GITHUB_BRANCH || 'main';
const PATH = process.env.SCHEDULE_PATH || 'schedule.json';

function configured() { return !!(process.env.GITHUB_TOKEN && REPO); }

async function gh(method, body) {
  const url = `https://api.github.com/repos/${REPO}/contents/${PATH}` + (method === 'GET' ? `?ref=${encodeURIComponent(BRANCH)}` : '');
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json',
      'User-Agent': 'shl-tippet', 'X-GitHub-Api-Version': '2022-11-28',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) { const e = new Error(`GitHub ${res.status}: ${text.slice(0, 200)}`); e.status = res.status; throw e; }
  return JSON.parse(text);
}

async function readSchedule() {
  if (!configured()) throw new Error('GITHUB_TOKEN och GITHUB_REPO saknas i Netlify.');
  const f = await gh('GET');
  const json = JSON.parse(Buffer.from(f.content, 'base64').toString('utf8'));
  return { matches: Array.isArray(json) ? json : json.matches, sha: f.sha };
}

async function writeSchedule(matches, sha, message) {
  const content = Buffer.from(JSON.stringify({ matches }, null, 0).replace(/\},\{/g, '},\n{'), 'utf8').toString('base64');
  // [skip ci] gör att Netlify inte publicerar om sidan för varje resultat (appen läser schemat direkt från GitHub)
  return gh('PUT', { message: `${message} [skip ci]`, content, sha, branch: BRANCH });
}

// Läs -> ändra -> skriv. Vid krock (någon annan skrev samtidigt) läses filen om och försöker igen.
async function updateSchedule(mutate, message) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { matches, sha } = await readSchedule();
    const next = mutate(matches);
    if (next === null) return { changed: false };
    try { await writeSchedule(next, sha, message); return { changed: true }; }
    catch (e) { if (e.status !== 409 && e.status !== 422) throw e; }
  }
  throw new Error('Kunde inte skriva schemat efter flera försök (krock).');
}

module.exports = { configured, readSchedule, updateSchedule };
