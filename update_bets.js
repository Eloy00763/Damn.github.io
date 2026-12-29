const fs = require('fs');

const API_KEY = process.env.ODDS_API_KEY;
const TIMEZONE = 'Europe/Paris';
const SPORTS = [
  'soccer_france_ligue_one',
  'soccer_epl',
  'soccer_spain_la_liga',
  'basketball_nba'
];

function getDayKeyInTz(isoString, timeZone = TIMEZONE) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('fr-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);

  const y = parts.find(p => p.type === 'year')?.value;
  const m = parts.find(p => p.type === 'month')?.value;
  const d = parts.find(p => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
}

function formatMatchDateTime(isoString, timeZone = TIMEZONE) {
  const date = new Date(isoString);
  const dateLabel = new Intl.DateTimeFormat('fr-FR', {
    timeZone,
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  }).format(date);

  const timeLabel = new Intl.DateTimeFormat('fr-FR', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit'
  }).format(date);

  return { dateLabel, timeLabel };
}

async function fetchAndSelect() {
  if (!API_KEY) {
    console.error('Erreur : ODDS_API_KEY manquante.');
    process.exit(1);
  }

  const todayKey = getDayKeyInTz(new Date().toISOString(), TIMEZONE);
  const allEvents = [];

  for (const sport of SPORTS) {
    const url = `https://api.the-odds-api.com/v4/sports/${sport}/odds/?apiKey=${API_KEY}&regions=eu&markets=h2h&oddsFormat=decimal`;
    const res = await fetch(url);
    if (!res.ok) continue;
    const data = await res.json();

    for (const match of data) {
      // Filtre strict : uniquement la journée calendaire en cours
      const matchDayKey = getDayKeyInTz(match.commence_time, TIMEZONE);
      if (matchDayKey !== todayKey) continue;

      const market = match.bookmakers?.[0]?.markets?.[0];
      if (!market || !Array.isArray(market.outcomes) || market.outcomes.length === 0) continue;

      const bestOutcome = market.outcomes.reduce((prev, curr) =>
        Math.abs(curr.price - 1.50) < Math.abs(prev.price - 1.50) ? curr : prev
      );

      const odd = Number(bestOutcome.price);
      if (!Number.isFinite(odd)) continue;

      const probImplicite = Math.round((1 / odd) * 100);
      const confidence = Math.min(95, Math.max(55, probImplicite + 3));
      const { dateLabel, timeLabel } = formatMatchDateTime(match.commence_time, TIMEZONE);

      allEvents.push({
        id: match.id,
        sport: sport.includes('basketball') ? 'Basketball' : 'Football',
        league: match.sport_title || sport,
        match: `${match.home_team} vs ${match.away_team}`,
        date: match.commence_time,
        dateLabel,
        time: timeLabel,
        pick: bestOutcome.name,
        odd: Number(odd.toFixed(2)),
        confidence
      });
    }
  }

  // Trier par proximité de 1.50 et garder au maximum 20 matchs du jour
  const top20 = allEvents
    .sort((a, b) => Math.abs(a.odd - 1.50) - Math.abs(b.odd - 1.50))
    .slice(0, 20);

  // Sélectionner les 2 meilleurs dans la zone 1.45 - 1.55 (sinon vide si aucun ne correspond)
  const dailyPicks = top20
    .filter(e => e.odd >= 1.45 && e.odd <= 1.55)
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 2);

  const output = {
    dayKey: todayKey,
    updatedAt: new Date().toISOString(),
    dailyPicks,
    events: top20
  };

  fs.writeFileSync('data.json', JSON.stringify(output, null, 2));
  console.log(`Jour ${todayKey} : ${top20.length} matchs retenus, ${dailyPicks.length} sélections.`);
}

fetchAndSelect();
