import assert from "node:assert/strict";
import { test } from "node:test";
import {
  deltas, emptyLadder, expected, type Options, parseLadder, PROVISIONAL_GAMES, rankOf, ranking, record, undo, UNDO_DEPTH,
} from "../src/elo.ts";

const O: Options = { k: 32, start: 1000, boost: false };

test("equal ratings: a win moves both by K/2, a draw by nothing", () => {
  const l = emptyLadder();
  assert.deepEqual(deltas(l, "A", "B", 1, O), [16, -16]);
  assert.deepEqual(deltas(l, "A", "B", 0.5, O), [0, 0]);
  assert.deepEqual(deltas(l, "A", "B", 0, O), [-16, 16]);
});

test("expected score follows the Elo curve", () => {
  assert.equal(expected(1000, 1000), 0.5);
  assert.ok(Math.abs(expected(1400, 1000) - 0.909) < 0.001);
  assert.ok(Math.abs(expected(1000, 1400) + expected(1400, 1000) - 1) < 1e-12);
});

test("an upset gains more than an expected win", () => {
  const l = emptyLadder();
  l.p.A = { r: 1200, w: 20, d: 0, l: 0, last: 0 };
  l.p.B = { r: 1000, w: 0, d: 0, l: 20, last: 0 };
  const [favourite] = deltas(l, "A", "B", 1, O);
  const [, underdog] = deltas(l, "A", "B", 0, O);
  assert.ok(underdog > favourite);
  assert.ok(Math.abs(favourite - 7.69) < 0.01);
});

test("new players' matches count double while provisional", () => {
  const l = emptyLadder();
  const boost = { ...O, boost: true };
  assert.deepEqual(deltas(l, "A", "B", 1, boost), [32, -32]);
  l.p.A = { r: 1000, w: PROVISIONAL_GAMES, d: 0, l: 0, last: 0 };
  assert.deepEqual(deltas(l, "A", "B", 1, boost), [16, -32]);
});

test("record updates ratings, records and last change; undo restores them exactly", () => {
  const l = emptyLadder();
  record(l, "A", "B", 1, O);
  record(l, "B", "C", 0.5, O);
  const snapshot = JSON.stringify(l);
  record(l, "C", "A", 1, O);
  assert.equal(l.n, 3);
  assert.equal(l.p.C.w, 1);
  assert.equal(l.p.A.l, 1);
  const m = undo(l);
  assert.ok(m);
  assert.equal(JSON.stringify(l), snapshot);
  assert.equal(l.p.B.d, 1);
  assert.ok(Math.abs(l.p.B.last - (l.p.B.r - 984)) < 1e-9);
});

test("undo history is bounded", () => {
  const l = emptyLadder();
  for (let i = 0; i < UNDO_DEPTH + 5; i += 1) record(l, "A", "B", 1, O);
  assert.equal(l.m.length, UNDO_DEPTH);
  assert.equal(l.n, UNDO_DEPTH + 5);
  for (let i = 0; i < UNDO_DEPTH; i += 1) assert.ok(undo(l));
  assert.equal(undo(l), null);
});

test("ranking: by rating, unplayed players last without a rank, equal ratings share a rank", () => {
  const l = emptyLadder();
  record(l, "B", "A", 1, O);
  record(l, "C", "D", 1, O);
  const r = ranking(l, ["A", "B", "C", "D", "E"], O);
  assert.deepEqual(r.map((e) => [e.name, e.rank]), [["B", 1], ["C", 1], ["A", 3], ["D", 3], ["E", null]]);
  assert.equal(rankOf(r, "E"), null);
});

test("a stored ladder survives a round trip; junk gives an empty one", () => {
  const l = emptyLadder();
  record(l, "A", "B", 0, O);
  assert.deepEqual(parseLadder(JSON.stringify(l)), l);
  assert.deepEqual(parseLadder("{not json"), emptyLadder());
  assert.deepEqual(parseLadder(null), emptyLadder());
});
