export const ouaPrograms = {
  mens_basketball: 'mbkb',
  womens_basketball: 'wbkb',
  mens_volleyball: 'mvball',
  womens_volleyball: 'wvball',
  mens_hockey: 'mice',
  womens_hockey: 'wice',
};

const decode = (text) =>
  text.replace(
    /&(?:amp|quot|apos|#39|#x27|nbsp);/giu,
    (entity) =>
      ({
        '&amp;': '&',
        '&quot;': '"',
        '&apos;': "'",
        '&#39;': "'",
        '&#x27;': "'",
        '&nbsp;': ' ',
      })[entity.toLowerCase()],
  );
const teamKey = (name) =>
  /^Brock(?:\s|$)/iu.test(name)
    ? 'brock'
    : name
        .normalize('NFKD')
        .replace(/[^a-z0-9]/giu, '')
        .toLowerCase();
const day = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Toronto',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const time = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'America/Toronto',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const key = (game) => [game.program, game.date, teamKey(game.home), teamKey(game.away)].join(':');

export function parseOuaGameLinks(html, program) {
  const sport = ouaPrograms[program];
  if (!sport) throw new Error('Unknown OUA program');
  const links = new Map();
  for (const anchor of html.matchAll(/<a\b([^>]+)>[\s\S]*?<\/a>/giu)) {
    const attr = (name) => decode(new RegExp(`${name}="([^"]*)"`, 'iu').exec(anchor[1])?.[1] ?? '');
    const label = attr('aria-label');
    const event =
      /event: .*? (\d{1,2}):(\d{2}) (AM|PM): (.+?) at (.+?): (?:Live stats|Box Score)$/iu.exec(
        label,
      );
    if (!event || ![event[4], event[5]].some((name) => teamKey(name) === 'brock')) continue;
    const url = new URL(attr('href'), 'https://oua.ca');
    const date = new RegExp(
      `^/sports/${sport}/2026-27/boxscores/(\\d{4})(\\d{2})(\\d{2})_[a-z0-9]+\\.xml$`,
      'u',
    ).exec(url.pathname);
    if (url.origin !== 'https://oua.ca' || !date || url.search || url.hash) continue;
    links.set(url.href, {
      program,
      date: `${date[1]}-${date[2]}-${date[3]}`,
      time: `${String((Number(event[1]) % 12) + (event[3].toUpperCase() === 'PM' ? 12 : 0)).padStart(2, '0')}:${event[2]}`,
      home: event[5],
      away: event[4],
      url: url.href,
      label,
      source: `https://oua.ca/sports/${sport}/2026-27/schedule`,
    });
  }
  return [...links.values()];
}

export function matchOuaGameLinks(games, links) {
  const index = new Map();
  // - Index by program, Toronto date and both teams to avoid cross-program or repeat-opponent matches
  for (const link of links) {
    const group = index.get(key(link)) ?? [];
    group.push(link);
    index.set(key(link), group);
  }
  const matches = [];
  const unresolved = [];
  for (const game of games) {
    const date = day.format(new Date(game.starts_at));
    const expectedTime = time.format(new Date(game.starts_at));
    const candidates = index.get(key({ ...game, date })) ?? [];
    if (candidates.length !== 1 || candidates[0].time !== expectedTime) {
      unresolved.push({
        ...game,
        date,
        reason:
          candidates.length > 1
            ? 'Ambiguous official event'
            : candidates.length === 1
              ? 'Official start time differs'
              : 'Official game link unavailable',
      });
      continue;
    }
    matches.push({
      ...candidates[0],
      ...game,
      date,
      time: expectedTime,
      officialHome: candidates[0].home,
      officialAway: candidates[0].away,
    });
  }
  return { matches, unresolved };
}
