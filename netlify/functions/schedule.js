// Ger appen spelschemat direkt från GitHub (alltid färskt, även när sidan inte publicerats om).
const { configured, readSchedule } = require('../lib/github-store');

exports.handler = async () => {
  if (!configured()) return { statusCode: 404, body: 'GitHub inte konfigurerat' }; // appen faller då tillbaka på schedule.json på sajten
  try {
    const { matches } = await readSchedule();
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=0, must-revalidate', 'Netlify-CDN-Cache-Control': 'public, s-maxage=15' },
      body: JSON.stringify({ matches }),
    };
  } catch (e) { return { statusCode: 502, body: e.message }; }
};
