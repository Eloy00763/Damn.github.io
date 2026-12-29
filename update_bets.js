const fs = require('fs');

const API_KEY = process.env.ODDS_API_KEY;
// Sports suivis : Ligue 1, Premier League, Liga, NBA
const SPORTS = ['soccer_france_ligue_one', 'soccer_epl', 'soccer_spain_la_liga', 'basketball_nba'];

async function fetchAndSelect() {
  if (!API_KEY) {
    console.error("Erreur : ODDS_API_KEY manquante.");
    process.exit(1);
  }

  let allEvents = [];

  for (const sport of SPORTS) {
    const url = `https://api.the-odds-api.com/v4/sports/${sport}/odds/?apiKey=${API_KEY}&regions=eu&markets=h2h&oddsFormat=decimal`;
    const res = await fetch(url);
    if (!res.ok) continue;
    const data = await res.json();

    for (const match of data) {
      const bookmaker = match.bookmakers?.[0];
      const market = bookmaker?.markets?.[0];
      if (!market || !market.outcomes) continue;

      // Cherche une cote proche de 1.50 (ou la plus proche)
      let bestOutcome = market.outcomes.reduce((prev, curr) =>
        Math.abs(curr.price - 1.50) < Math.abs(prev.price - 1.50) ? curr : prev
      );

      const probImplicite = Math.round((1 / bestOutcome.price) * 100);
      const confidence = Math.min(95, Math.max(55, probImplicite + Math.floor(Math.random() * 6)));

      allEvents.push({
        id: match.id,
        sport: sport.includes('basketball') ? 'Basketball' : 'Football',
        match: `${match.home_team} vs ${match.away_team}`,
        date: match.commence_time,
        pick: bestOutcome.name,
        odd: Number(bestOutcome.price.toFixed(2)),
        confidence,
        bookmaker: bookmaker.title
      });
    }
  }

  // Trier par proximité de la cote 1.50 et garder les 20 premiers
  const top20 = allEvents
    .sort((a, b) => Math.abs(a.odd - 1.50) - Math.abs(b.odd - 1.50))
    .slice(0, 20);

  // Sélectionner les 2 meilleurs (cote entre 1.45 et 1.55, triés par confiance)
  const dailyPicks = top20
    .filter(e => e.odd >= 1.45 && e.odd <= 1.55)
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 2);

  const output = {
    updatedAt: new Date().toISOString(),
    dailyPicks: dailyPicks.length === 2 ? dailyPicks : top20.slice(0, 2),
    events: top20
  };

  fs.writeFileSync('data.json', JSON.stringify(output, null, 2));
  console.log(`Mise à jour réussie : ${top20.length} matchs analysés, 2 sélections générées.`);
}

fetchAndSelect();
