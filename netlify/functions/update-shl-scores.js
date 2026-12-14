// Schemalagd funktion (schemat ligger i netlify.toml, i UTC). Netlify startar den varje minut kl 15–21 UTC
// på tis/tors/lör; här släpps bara de exakta svenska tidsfönstren igenom, sommar som vinter.
const { sync, inWindow, stockholmNow } = require('../lib/shl-sync');

exports.handler = async () => {
  const now = stockholmNow();
  if (!inWindow(now)) return { statusCode: 200, body: 'Utanför tidsfönstret – inget gjort.' };
  try {
    const report = await sync();
    console.log('update-shl-scores', JSON.stringify(report));
    return { statusCode: 200, body: JSON.stringify(report) };
  } catch (e) {
    console.error('update-shl-scores fel:', e.message);
    return { statusCode: 500, body: e.message };
  }
};
