import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CASE_MOVES,
  CASE_TRANSITIONS,
  FAILED_CASE_STATES,
  IN_FLIGHT_CASE_STATES,
  POLLABLE_CASE_STATES,
  TERMINAL_CASE_STATES,
  canMove,
} from '../src/modules/attempts/case-state.js';

// R3: the TypeScript lifecycle must be the one PostgreSQL enforces. Reads the committed migrations
// (no database): the last definition of the trigger function wins, as `migrate deploy` applies them.
const migrations = join(process.cwd(), 'prisma', 'migrations');
const sql = readdirSync(migrations)
  .filter((name) => /^\d+_/.test(name))
  .sort()
  .map((name) => readFileSync(join(migrations, name, 'migration.sql'), 'utf8'));
const lastDefinition = (pattern: RegExp) =>
  sql.flatMap((text) => text.match(pattern) ?? []).at(-1) ?? '';
const quoted = (list: string) => [...list.matchAll(/'(\w+)'/g)].map((match) => match[1]);

describe('R3 CaseResult state machine', () => {
  const trigger = lastDefinition(
    /CREATE OR REPLACE FUNCTION b11_case_identity\(\)[\s\S]*?END \$\$;/g,
  );
  const schemaEnum =
    readFileSync(join(process.cwd(), 'prisma', 'schema.prisma'), 'utf8').match(
      /enum CaseExecutionState \{([^}]*)\}/,
    )?.[1] ?? '';

  it('covers exactly the states of the Prisma enum', () => {
    expect(Object.keys(CASE_TRANSITIONS).sort()).toEqual(
      schemaEnum.split(/\s+/).filter(Boolean).sort(),
    );
  });

  it('allows exactly the transitions of the database trigger', () => {
    expect(trigger).toContain('Invalid case transition');
    const fromTrigger: Record<string, string[]> = {};
    for (const [, from, single, list] of trigger.matchAll(
      /\(OLD\."state" = '(\w+)' AND NEW\."state" (?:= '(\w+)'|IN \(([^)]*)\))\)/g,
    )) {
      fromTrigger[from] = single ? [single] : quoted(list);
    }
    const nonTerminal = Object.fromEntries(
      Object.entries(CASE_TRANSITIONS)
        .filter(([, to]) => to.length)
        .map(([from, to]) => [from, [...to].sort()]),
    );
    expect(
      Object.fromEntries(Object.entries(fromTrigger).map(([from, to]) => [from, to.sort()])),
    ).toEqual(nonTerminal);
  });

  it('freezes the same terminal states as the trigger', () => {
    const frozen = trigger.match(/IF OLD\."state" IN \(([^)]*)\) AND/)?.[1] ?? '';
    expect([...TERMINAL_CASE_STATES].sort()).toEqual(quoted(frozen).sort());
    expect([...TERMINAL_CASE_STATES].sort()).toEqual(['COMPLETED', 'ERROR', 'REJECTED']);
  });

  it('calls pollable exactly the states the CHECK constraint requires a token and no result for', () => {
    const check = lastDefinition(/ADD CONSTRAINT "CaseResult_state_check" CHECK \([\s\S]*?\);/g);
    const withToken =
      check.match(
        /\("state" IN \(([^)]*)\) AND "judgeToken" IS NOT NULL AND "result" IS NULL\)/,
      )?.[1] ?? '';
    expect([...POLLABLE_CASE_STATES].sort()).toEqual(quoted(withToken).sort());
  });

  it('only performs moves the database accepts, and every non-terminal state can still progress', () => {
    for (const [name, move] of Object.entries(CASE_MOVES)) {
      for (const from of move.from)
        expect([name, from, move.to, canMove(from, move.to)]).toEqual([name, from, move.to, true]);
    }
    expect(canMove('COMPLETED', 'COMPLETED')).toBe(false); // terminal rows never change, even in place
    expect(canMove('RUNNING', 'QUEUED')).toBe(false);
    expect(canMove('DISPATCH_UNCERTAIN', 'DISPATCHING')).toBe(false); // never posted again
    const reachable = new Set(Object.values(CASE_MOVES).flatMap((move) => [...move.from, move.to]));
    expect([...reachable].sort()).toEqual(Object.keys(CASE_TRANSITIONS).sort());
  });

  it('keeps the groups disjoint where the summaries rely on it', () => {
    const overlap = (a: readonly string[], b: readonly string[]) =>
      a.filter((state) => b.includes(state));
    expect(overlap(IN_FLIGHT_CASE_STATES, FAILED_CASE_STATES)).toEqual([]);
    expect(overlap(IN_FLIGHT_CASE_STATES, TERMINAL_CASE_STATES)).toEqual([]);
    expect(overlap(POLLABLE_CASE_STATES, IN_FLIGHT_CASE_STATES)).toEqual([...POLLABLE_CASE_STATES]);
  });
});
