// Admin-ändringar av spelschemat (resultat, lås, nya/borttagna matcher, återställning) -> commit i GitHub.
const { updateSchedule } = require('../lib/github-store');

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'POST krävs' };
  let b; try { b = JSON.parse(event.body || '{}'); } catch (e) { return { statusCode: 400, body: 'Ogiltig JSON' }; }
  if (b.code !== (process.env.ADMIN_CODE || 'hockeyjonas')) return { statusCode: 401, body: 'Fel adminkod.' };
  const ops = Array.isArray(b.ops) ? b.ops : [];
  if (!ops.length) return { statusCode: 400, body: 'Inga ändringar' };
  try {
    await updateSchedule((matches) => {
      let list = matches.slice();
      for (const o of ops) {
        if (o.op === 'patch') list = list.map((m) => (m.id === o.id ? Object.assign({}, m, o.fields) : m));
        else if (o.op === 'add') list.push(o.match);
        else if (o.op === 'delete') list = list.filter((m) => m.id !== o.id);
        else if (o.op === 'replaceAll') list = o.matches;
      }
      return list;
    }, 'Admin: uppdaterar spelschema');
    return { statusCode: 200, body: 'ok' };
  } catch (e) { return { statusCode: 500, body: e.message }; }
};
