import {
  caseCategory,
  consolidateAttempt,
  participationIndicators,
  type CaseStatus,
} from '../src/modules/attempts/attempt-consolidation.js';
import { projectCaseFeedback, feedbackMessage } from '../src/modules/attempts/attempt-feedback.js';

const observed = new Date('2026-12-02T12:00:00Z');
const completed = (id: string, statusId: unknown): CaseStatus => ({
  testCaseId: id,
  state: 'COMPLETED',
  statusId,
  updatedAt: observed,
});
const result = (...ids: unknown[]) =>
  consolidateAttempt(
    ids.map((_item, index) => String(index)),
    ids.map((id, index) => completed(String(index), id)),
    observed,
  );

describe('B13 deterministic consolidation under T05', () => {
  it('calculates p/n only after all known results, with equal weights and two-decimal display rounding', () => {
    expect(result(3, 3, 4)).toEqual({
      state: 'COMPLETE',
      category: 'WRONG_ANSWER',
      counts: { expected: 3, accepted: 2, failed: 1, pending: 0, operational: 0 },
      percentage: 66.67,
      allAccepted: false,
    });
    expect(result(3, 3)).toMatchObject({
      category: 'ACCEPTED',
      percentage: 100,
      allAccepted: true,
    });
    expect(result(4, 4)).toMatchObject({ percentage: 0, allAccepted: false });
  });
  it.each([6, 7, 8, 9, 10, 11, 12, 14])(
    'recognizes program verdict %i without inventing a memory category',
    (status) => {
      expect(result(3, status, 5, 4)).toMatchObject({
        state: 'COMPLETE',
        category: 'PROGRAM_ERROR',
        percentage: 25,
        counts: { accepted: 1, failed: 3 },
      });
    },
  );
  it('prioritizes time over wrong answer', () =>
    expect(result(3, 4, 5)).toMatchObject({ category: 'TIME_LIMIT' }));
  it.each([null, undefined, 1, 2, 13, 99, 3.5, '3', {}, []])(
    'treats unknown/completed malformed verdict %j as operational',
    (status) => {
      expect(result(3, status)).toMatchObject({
        state: 'INCOMPLETE',
        category: 'OPERATIONAL',
        percentage: null,
        allAccepted: null,
        counts: { accepted: 1, operational: 1 },
      });
    },
  );
  it.each(['DISPATCHING', 'QUEUED', 'RUNNING'])(
    'keeps %s pending even with successful results',
    (state) => {
      const actual = consolidateAttempt(
        ['a', 'b'],
        [completed('a', 3), { ...completed('b', 3), state }],
        observed,
      );
      expect(actual).toMatchObject({
        state: 'PENDING',
        category: 'PROCESSING',
        percentage: null,
        counts: { expected: 2, accepted: 1, pending: 1 },
      });
    },
  );
  it('labels a never-dispatched battery NOT_DISPATCHED (pending, no percentage), below operational failures', () => {
    const prepared = (id: string): CaseStatus => ({ ...completed(id, null), state: 'PREPARED' });
    expect(consolidateAttempt(['a', 'b'], [prepared('a'), prepared('b')], observed)).toEqual({
      state: 'PENDING',
      category: 'NOT_DISPATCHED',
      counts: { expected: 2, accepted: 0, failed: 0, pending: 2, operational: 0 },
      percentage: null,
      allAccepted: null,
    });
    expect(
      consolidateAttempt(
        ['a', 'b'],
        [prepared('a'), { ...completed('b', 3), state: 'QUEUED' }],
        observed,
      ).category,
    ).toBe('NOT_DISPATCHED');
    expect(
      consolidateAttempt(
        ['a', 'b'],
        [prepared('a'), { ...completed('b', 3), state: 'ERROR' }],
        observed,
      ).category,
    ).toBe('OPERATIONAL');
  });
  it.each(['ERROR', 'REJECTED', 'DISPATCH_UNCERTAIN', 'UNKNOWN'])(
    'prioritizes operational %s over pending work and program errors',
    (state) => {
      expect(
        consolidateAttempt(
          ['a', 'b', 'c'],
          [
            { ...completed('a', 3), state },
            completed('b', 6),
            { ...completed('c', 3), state: 'QUEUED' },
          ],
          observed,
        ),
      ).toMatchObject({ category: 'OPERATIONAL', percentage: null });
    },
  );
  it('classifies a stale unconfirmed dispatch without writing or reading a wall clock internally', () => {
    const item = {
      ...completed('a', null),
      state: 'DISPATCHING',
      updatedAt: new Date(observed.getTime() - 30001),
    };
    expect(caseCategory(item, observed)).toBe('OPERATIONAL');
    expect(item.state).toBe('DISPATCHING');
    expect(caseCategory(item, new Date(observed.getTime() - 1))).toBe('PROCESSING');
  });
  it('retains missing cases in the denominator and never closes an empty/duplicate/foreign battery', () => {
    expect(consolidateAttempt(['a', 'b'], [completed('a', 3)], observed)).toMatchObject({
      percentage: null,
      counts: { expected: 2, accepted: 1, operational: 1 },
    });
    for (const [expected, actual] of [
      [[], []],
      [['a', 'a'], [completed('a', 3)]],
      [['a'], [completed('b', 3)]],
      [['a'], [completed('a', 3), completed('a', 3)]],
    ] as [string[], CaseStatus[]][]) {
      expect(consolidateAttempt(expected, actual, observed)).toMatchObject({
        state: 'INCOMPLETE',
        category: 'OPERATIONAL',
        percentage: null,
      });
    }
  });
  it('is idempotent and independent of result order', () => {
    const items = [completed('a', 3), completed('b', 4)];
    const before = structuredClone(items);
    expect(consolidateAttempt(['a', 'b'], items, observed)).toEqual(
      consolidateAttempt(['b', 'a'], items.toReversed(), observed),
    );
    expect(items).toEqual(before);
  });
  it('reproduces the explicit T05 N=8, S=6, C=4, P=1, F=1, A=2 example', () => {
    const actual = participationIndicators([
      'ACCEPTED',
      'ACCEPTED',
      'WRONG_ANSWER',
      'PROGRAM_ERROR',
      'PROCESSING',
      'OPERATIONAL',
      'NO_SUBMISSION',
      'NO_SUBMISSION',
    ]);
    expect(actual.counts).toEqual({
      eligible: 8,
      submitted: 6,
      noSubmission: 2,
      notDispatched: 0,
      complete: 4,
      pending: 1,
      operational: 1,
      allAccepted: 2,
    });
    expect(actual.participation).toEqual({ numerator: 6, denominator: 8, percentage: 75 });
    expect(actual.evaluationCoverage).toEqual({ numerator: 4, denominator: 6, percentage: 66.67 });
    expect(actual.approvalAmongEvaluated).toEqual({ numerator: 2, denominator: 4, percentage: 50 });
    expect(actual.approvalAmongParticipants).toEqual({
      numerator: 2,
      denominator: 6,
      percentage: 33.33,
    });
  });
  it('counts a student with only never-dispatched attempts apart, outside participation and coverage', () => {
    const actual = participationIndicators([
      'ACCEPTED',
      'PROCESSING',
      'NOT_DISPATCHED',
      'NO_SUBMISSION',
    ]);
    expect(actual.counts).toEqual({
      eligible: 4,
      submitted: 2,
      noSubmission: 1,
      notDispatched: 1,
      complete: 1,
      pending: 1,
      operational: 0,
      allAccepted: 1,
    });
    expect(actual.byCategory).toMatchObject({
      NOT_DISPATCHED: 1,
      PROCESSING: 1,
      NO_SUBMISSION: 1,
      ACCEPTED: 1,
    });
    expect(actual.participation).toEqual({ numerator: 2, denominator: 4, percentage: 50 });
    expect(actual.evaluationCoverage).toEqual({ numerator: 1, denominator: 2, percentage: 50 });
  });
  it('returns no data for every zero denominator', () => {
    const actual = participationIndicators([]);
    for (const metric of [
      actual.participation,
      actual.evaluationCoverage,
      actual.approvalAmongEvaluated,
      actual.approvalAmongParticipants,
    ])
      expect(metric).toEqual({ numerator: 0, denominator: 0, percentage: null });
    expect(participationIndicators(['NO_SUBMISSION']).participation.percentage).toBe(0);
  });
});

describe('B13 explicit feedback projection', () => {
  const secret = 'SYNTHETIC_HIDDEN';
  const cases = (['HIDDEN', 'PUBLIC', 'HIDDEN', 'PUBLIC'] as const).map((visibility, index) => ({
    id: String(index),
    position: index + 1,
    visibility,
    stdin: visibility === 'HIDDEN' ? secret : 'public',
    expectedOutput: 'expected',
    explanation: 'explanation',
    results: [
      {
        state: 'COMPLETED',
        updatedAt: observed,
        result: {
          status: { id: 3, description: secret },
          stdout: visibility === 'HIDDEN' ? secret : 'ação 👩🏽‍💻',
          stderr: null,
          compileOutput: null,
          time: '0.01',
          memory: 1,
          outputTruncated: false,
          judgeToken: secret,
          unknown: secret,
        },
      },
    ],
  }));
  it('omits whole hidden cases and renumbers only public feedback without gaps or arbitrary JSON fields', () => {
    const feedback = projectCaseFeedback(cases, false, observed);
    expect(feedback.map((item) => item.position)).toEqual([1, 2]);
    expect(feedback.map((item) => item.testCaseId)).toEqual(['1', '3']);
    expect(JSON.stringify(feedback)).not.toContain(secret);
    expect(feedback[0].stdout).toBe('ação 👩🏽‍💻');
  });
  it('allows authorized private feedback but still omits tokens/untrusted status descriptions', () => {
    const feedback = projectCaseFeedback(cases, true, observed);
    expect(feedback).toHaveLength(4);
    expect(feedback[0].stdout).toBe(secret);
    expect(feedback[0]).not.toHaveProperty('judgeToken');
    expect(feedback[0]).not.toHaveProperty('unknown');
    expect(feedback[0]).not.toHaveProperty('status');
  });
  it('does not label operational failure as wrong answer or official grade', () => {
    expect(feedbackMessage('OPERATIONAL')).toContain('não representa reprovação');
    expect(feedbackMessage('ACCEPTED')).toContain('sem atribuir nota oficial');
    expect(feedbackMessage('NOT_DISPATCHED')).toContain('ainda não foi enviada');
  });
  it('bounds text and omits non-text/invalid timing/memory diagnostics rather than serializing raw objects', () => {
    const input = {
      ...cases[1],
      results: [
        {
          state: 'COMPLETED',
          updatedAt: observed,
          result: {
            status: { id: 4 },
            stdout: 'x'.repeat(65537),
            stderr: { private: secret },
            compileOutput: null,
            time: 'NaN',
            memory: -1,
          },
        },
      ],
    };
    expect(projectCaseFeedback([input], false, observed)[0]).toMatchObject({
      category: 'WRONG_ANSWER',
      stderr: null,
      time: null,
      memory: null,
      outputTruncated: true,
    });
    expect(projectCaseFeedback([input], false, observed)[0].stdout?.length).toBe(65536);
  });
});
