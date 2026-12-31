import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { matchOuaGameLinks, ouaPrograms, parseOuaGameLinks } from './lib/oua-links.mjs';

const { values } = parseArgs({
  options: {
    games: { type: 'string' },
    output: { type: 'string' },
    csv: { type: 'string' },
    sql: { type: 'string' },
    cached: { type: 'string' },
  },
});
assert.ok(values.games && values.output, 'Provide --games and --output paths');
const input = JSON.parse(await readFile(values.games, 'utf8'));
const games = Array.isArray(input) ? input : input.rows.map((row) => row.game);
const cached = values.cached ? JSON.parse(await readFile(values.cached, 'utf8')) : null;
if (cached)
  assert.ok(
    Date.now() - Date.parse(cached.checkedAt) < 3600000,
    'Refresh official evidence older than one hour',
  );
const pages = cached
  ? []
  : await Promise.all(
      Object.entries(ouaPrograms).map(async ([program, sport]) => {
        const response = await fetch(`https://oua.ca/sports/${sport}/2026-27/schedule`, {
          signal: AbortSignal.timeout(20000),
          redirect: 'error',
        });
        assert.equal(response.status, 200, `Official ${program} schedule unavailable`);
        return parseOuaGameLinks(await response.text(), program);
      }),
    );
const result = cached
  ? matchOuaGameLinks(games, cached.matches)
  : matchOuaGameLinks(games, pages.flat());
// - Bound destination checks to six concurrent requests and retain failures for review
for (let offset = 0; !cached && offset < result.matches.length; offset += 6) {
  await Promise.all(
    result.matches.slice(offset, offset + 6).map(async (game) => {
      try {
        const response = await fetch(game.url, {
          signal: AbortSignal.timeout(15000),
          redirect: 'error',
        });
        game.httpStatus = response.status;
        await response.arrayBuffer();
      } catch {
        game.httpStatus = 0;
      }
    }),
  );
}
const report = { checkedAt: new Date().toISOString(), ...result };
await writeFile(values.output, JSON.stringify(report, null, 2) + '\n');
if (values.csv) {
  const columns = ['id', 'program', 'date', 'time', 'home', 'away', 'url', 'source', 'httpStatus'];
  const cell = (text) => `"${String(text ?? '').replaceAll('"', '""')}"`;
  await writeFile(
    values.csv,
    [
      columns.join(','),
      ...result.matches.map((game) => columns.map((column) => cell(game[column])).join(',')),
    ].join('\n') + '\n',
  );
}
if (values.sql) {
  assert.equal(
    result.unresolved.length,
    0,
    'Resolve every ambiguous or missing event before publication',
  );
  // - Retain explicit provider rate limits without bypassing them or treating them as successful page reads
  assert.ok(
    result.matches.every((game) => [200, 459].includes(game.httpStatus)),
    'Review unavailable destinations before publication',
  );
  const quote = (text) => `'${String(text).replaceAll("'", "''")}'`;
  for (const game of result.matches)
    assert.match(game.id, /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/iu);
  const rows = result.matches
    .map(
      (game) =>
        `(${quote(game.id)}::uuid,${quote(game.url)},${quote(game.starts_at)}::timestamptz,${quote(game.home)},${quote(game.away)})`,
    )
    .join(',\n');
  const sql =
    `do $publish$ declare affected integer; begin\n` +
    `with mapping(id,url,starts_at,home,away) as (values\n${rows}\n)\n` +
    `update public.games g set oua_url=m.url from mapping m,public.teams h,public.teams a\n` +
    `where g.id=m.id and g.starts_at=m.starts_at and h.id=g.home_team_id and a.id=g.away_team_id and h.name=m.home and a.name=m.away\n` +
    `and (g.oua_url is null or g.oua_url=m.url);\nget diagnostics affected=row_count;\n` +
    `if affected<>${result.matches.length} then raise exception 'Schedule changed or existing OUA mapping conflicts'; end if;\nend $publish$;\n`;
  await writeFile(values.sql, sql);
}
console.log(
  JSON.stringify({
    games: games.length,
    matched: result.matches.length,
    unresolved: result.unresolved.length,
    destinationsVerified: result.matches.filter((game) => game.httpStatus === 200).length,
  }),
);
