import { programs, rosterPlan } from './roster-materialization.mjs';

// - Exercise publication provenance with deterministic synthetic sources instead of private CSV files
export function enrichmentFixture() {
  const manifest = {
    seasonId: 'b0000000-0000-4000-8000-000000000002',
    season: '2026-27',
    issues: [],
    imports: Object.keys(programs).map((program, index) => ({
      kind: 'roster',
      source: `fixture/${program}.csv`,
      sourceHash: `source-${index}`,
      revisionHash: `revision-${index}`,
      issues: [],
      approval: {
        sourceHash: `source-${index}`,
        approvalId: `fixture-approval-${index}`,
        approvedBy: 'Fixture reviewer',
        scopes: ['athlete_identity', 'verified_positions', 'current_roster_approval'],
      },
      rows: [
        {
          rowNumber: 20,
          raw: { Name: `Fixture Athlete ${index + 1}` },
          normalized: {
            type: 'athlete_season_candidate',
            sourceSection: 'current_season',
            program,
            name: `Fixture Athlete ${index + 1}`,
            positions: [
              program.includes('hockey') ? 'F' : program.includes('basketball') ? 'BC' : 'HT',
            ],
            sourcePosition: 'Fixture position',
            jerseyNumber: String(index + 1),
            participationStatus: 'participating',
            identityStatus: 'source_owner_confirmed',
            membershipStatus: 'source_owner_confirmed',
            positionStatus: 'source_owner_confirmed',
            bio: { eligibility: '2', major: 'Fixture studies', hometown: 'Fixture town' },
            identityCandidates: [
              {
                sourcePlayerId: String(100 + index),
                sourceHash: 'a'.repeat(64),
                bioUrl: `https://gobadgers.ca/sports/${program.replaceAll('_', '-')}/roster/fixture/${100 + index}`,
              },
            ],
            historicalFantasyPoints: { kind: 'number', value: 20 },
            gamesPlayed: { kind: 'number', value: 5 },
            suppliedSeasonProjection: { kind: 'number', value: 100 },
            suppliedProjectedGames: { kind: 'number', value: 20 },
            suppliedAdp: { kind: 'number', value: 40.6 },
          },
        },
      ],
    })),
  };
  const roster = rosterPlan(manifest, '11111111-1111-4111-8111-111111111111');
  const headshots = {
    version: 1,
    season: '2026-27',
    permission: 'Fixture permission',
    missing: [],
    headshots: roster.players.map((player, index) => ({
      id: player.id,
      revisionHash: player.revisionHash,
      rowNumber: player.rowNumber,
      headshot: {
        sourcePlayerId: String(100 + index),
        rosterSourceHash: 'a'.repeat(64),
        season: '2026-27',
        sourceUrl: manifest.imports[index].rows[0].normalized.identityCandidates[0].bioUrl,
        permissionReference: 'operator-headshots-approved-2026-10-13',
        url: `https://gobadgers.ca/images/fixture-${index}.png`,
      },
    })),
  };
  const heights = {
    version: 1,
    season: '2026-27',
    missing: roster.players.slice(2).map((p) => ({ id: p.id })),
    heights: roster.players.slice(0, 2).map((player, index) => ({
      id: player.id,
      revisionHash: player.revisionHash,
      rowNumber: player.rowNumber,
      height: {
        raw: `6'2"`,
        inches: 74,
        centimetres: 187.96,
        sourcePlayerId: String(100 + index),
        sourceUrl: manifest.imports[index].rows[0].normalized.identityCandidates[0].bioUrl,
        season: '2026-27',
        sourceHash: 'a'.repeat(64),
        retrievedAt: '2026-10-14T15:00:00Z',
      },
    })),
  };
  let number = 0;
  const schedules = Array.from({ length: 4 }, (_, index) => ({
    kind: 'schedule',
    source: `fixture/schedule-${index}.csv`,
    sourceHash: `schedule-${index}`,
    revisionHash: `schedule-revision-${index}`,
    approval: { approvalId: `fixture-schedule-${index}` },
    rows: Array.from({ length: index === 0 ? 33 : 32 }, () => {
      const row = ++number,
        program = Object.keys(programs)[(row - 1) % 6];
      return {
        rowNumber: row,
        raw: { Location: 'H - Fixture venue' },
        normalized: {
          program,
          status: 'approved_mapping',
          startsAt: new Date(
            Date.parse('2027-01-08T20:00:00Z') + (row % 20) * 86400000,
          ).toISOString(),
          opponent: 'Fixture visitors',
          sourceRowNumber: row,
          location: 'Fixture venue',
          mappingEvidence: {
            approvalId: `fixture-game-${row}`,
            sourceUrl: 'https://gobadgers.ca/fixture-schedule',
          },
        },
      };
    }),
  }));
  return {
    manifest: { ...manifest, imports: [...manifest.imports, ...schedules] },
    headshots,
    heights,
  };
}
