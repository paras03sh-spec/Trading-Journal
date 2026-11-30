import { mergeDay } from './planData';

test('stale tab keeps newer sync data and added trades', () => {
  const stale = { pre: { dailyBias: 'bearish' }, trades: [{ ticker: '', notes: '' }], eod: { review: '' } };
  const server = { pre: { claude: { synced_at: '2026-11-18T16:20:00' } }, trades: [{ ticker: 'ES', _syncKey: 'k1', points: '10' }], eod: { review: 'Session notes' } };
  const m = mergeDay(server, stale);
  expect(m.pre.claude.synced_at).toBe('2026-11-18T16:20:00');
  expect(m.pre.dailyBias).toBe('bearish');
  expect(m.trades.map(t => t._syncKey)).toEqual(['k1']);
  expect(m.eod.review).toBe('Session notes');
});

test('local edits win, deleted synced trades stay deleted', () => {
  const server = { pre: { claude: { synced_at: 'b' } }, trades: [{ ticker: 'ES', _syncKey: 'k1', notes: 'auto', mfe: '5' }, { ticker: 'ES', _syncKey: 'k2' }] };
  const local = { pre: { claude: { synced_at: 'a' } }, trades: [{ ticker: 'ES', _syncKey: 'k1', notes: 'mine', mfe: '1' }], deletedSyncKeys: ['k2'] };
  const m = mergeDay(server, local);
  expect(m.trades.length).toBe(1);
  expect(m.trades[0].notes).toBe('mine');
  expect(m.trades[0].mfe).toBe('5');
  expect(m.deletedSyncKeys).toEqual(['k2']);
});

test('daily stop: 1 invalid trade stops the day and lists later trades', () => {
  const { dailyStop } = require('./planData');
  const ds = dailyStop([
    { ticker: 'ES', result: 'L', entryTime: '09:57', valid: true, sl: '8', points: '-7.75', contracts: '1' },
    { ticker: 'ES', result: 'L', entryTime: '10:43', valid: false, sl: '7', points: '-7', contracts: '1' },
    { ticker: 'ES', result: 'L', entryTime: '10:45', valid: false, sl: '10.75', points: '-10', contracts: '1' },
  ]);
  expect(ds.hit).toBe('1 invalid trade (10:43)');
  expect(ds.after).toEqual(['10:45']);
  expect(ds.losses).toBe(3);
  expect(ds.R).toBeCloseTo(-2.9, 1);
});

test('options observations rows', () => {
  const { obsRows } = require('./planData');
  const rows = obsRows({ ar_mfc: { es_pivot: 7419.5, spx_pivot: 7400, score_after_close: { pivot_respected: true, first_break_dir: 'down' } },
    observations: { premarket_drift: { call: 'bearish', outcome: 'down', match: true }, vix: { level: 24.6, key_level: null, outcome: 'not scored', match: null } } });
  expect(rows.map(r => r[0])).toEqual(['AR pivot', 'Pre-market drift', 'VIX']);
  expect(rows[0][3]).toBe(true);
  expect(rows[2][3]).toBe(null);
});

describe('1m test bucket', () => {
  const { testStats, testTradesOf } = require('./planData');
  const t1 = { result: 'L', ticker: 'MES', contracts: '1', rStats: { R: -1, points: -8.25, mfe_R: 0.42 }, sizeTaken: '2 ES' };
  const t2 = { result: 'L', ticker: 'MES', contracts: '1', rStats: { R: -1, points: -6.75, mfe_R: 0.3 } };
  const t3 = { result: 'W', ticker: 'MES', contracts: '1', points: '10' };
  test('scores every test as 1 MES', () => {
    const s = testStats([t1, t2]);
    expect(s.n).toBe(2); expect(s.wins).toBe(0); expect(s.totalR).toBe(-2);
    expect(s.pnl).toBe(-75);
  });
  test('falls back to points field', () => { expect(testStats([t3]).pnl).toBe(50); });
  test('reads only test_trades_1m, never trades', () => {
    expect(testTradesOf({ trades: [t3], test_trades_1m: [t1, {}] })).toEqual([t1]);
    expect(testTradesOf({})).toEqual([]);
  });
});

test('a newer sync replaces the 1m test list in a stale tab', () => {
  const stale = { pre: {}, trades: [], test_trades_1m: [{ result: 'L' }] };
  const server = { pre: { claude: { synced_at: '2026-11-30T11:00' } }, trades: [], test_trades_1m: [{ result: 'L' }, { result: 'W' }] };
  expect(mergeDay(server, stale).test_trades_1m).toHaveLength(2);
  expect(mergeDay({ trades: [], test_trades_1m: [{ result: 'W' }] }, { trades: [] }).test_trades_1m).toHaveLength(1);
});
