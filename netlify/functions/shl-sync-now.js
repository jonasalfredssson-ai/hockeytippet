// Manuell provkörning (går förbi tidsfönstret). Anropas från Admin-vyn.
//   /.netlify/functions/shl-sync-now?code=ADMINKOD            -> hämtar och sparar resultat nu
//   ...&dry=1                                                -> provkör, sparar ingenting
//   ...&date=2026-12-17                                      -> annan speldag än idag
// OBS: varje körning där det finns oavslutade matcher för datumet kostar 1 API-anrop.
const { sync } = require('../lib/shl-sync');

exports.handler = async (event) => {
  const q = event.queryStringParameters || {};
  if (q.code !== (process.env.ADMIN_CODE || 'hockeyjonas')) return { statusCode: 401, body: 'Fel adminkod.' };
  try {
    const report = await sync({ dry: q.dry === '1', date: /^\d{4}-\d{2}-\d{2}$/.test(q.date || '') ? q.date : undefined });
    return { statusCode: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(report, null, 2) };
  } catch (e) {
    return { statusCode: 500, body: 'Fel: ' + e.message };
  }
};
