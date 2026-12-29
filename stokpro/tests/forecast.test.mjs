import test from "node:test";
import assert from "node:assert/strict";
import { arrivesInTime, checkCount, forecast, buyerSum, suspiciousWaste } from "../js/forecast.js";

const label = { unit: "labels", plannedPerShirt: 1, packSize: 50, received: 500 };
const button = { unit: "buttons", plannedPerShirt: 8, packSize: 100, received: 4200 };
const count = (day, sewn, left, lost = 0, receivedAtCount = 500) => ({ day, sewn, left, lost, receivedAtCount });

const run = (c, material = label, onOrder = 0) => {
  assert.equal(checkCount({ qty: 500, material, count: c }), null);
  return forecast({ qty: 500, material, count: c, onOrder });
};
const has = (actual, expected) => assert.deepEqual({ ...actual, ...expected }, actual);

test("demo", () => {
  const f = run(count(2, 200, 280));
  has(f, { early: false, used: 220, needed: 550, short: 50, order: 50, runsOutAt: 454, daysLeft: 2.54 });
  assert.equal(arrivesInTime(5, f), false);
  assert.equal(arrivesInTime(2, f), true);
});

test("second example", () => {
  const f = run(count(3, 320, 150));
  has(f, { needed: 547, short: 47, order: 50, runsOutAt: 457 });
  assert.equal(f.daysLeft.toFixed(2), "1.28");
});

test("lost box is not counted as usage", () => {
  has(run(count(3, 320, 1496, 144, 4200), button), { needed: 4144, short: 0, order: 0, runsOutAt: null });
});

test("order on the way: nothing more to order", () => {
  has(run(count(2, 200, 280), label, 50), { short: 0, order: 0, runsOutAt: 454 });
});

test("delivery after the count does not distort usage", () => {
  has(run(count(2, 200, 280), { ...label, received: 550 }), { needed: 550, short: 0, runsOutAt: null });
});

test("too early to measure", () => {
  has(run(count(1, 20, 470)), { early: true, needed: 510, short: 10, runsOutAt: 490 });
});

test("measuring starts at exactly 10% of the order", () => {
  assert.equal(run(count(1, 49, 451)).early, true);
  assert.equal(run(count(1, 50, 450)).early, false);
});

test("no waste", () => {
  has(run(count(2, 200, 300)), { needed: 500, short: 0, runsOutAt: null, daysLeft: null });
});

test("nothing sewn", () => {
  has(run(count(1, 0, 500)), { needed: 500, short: 0, runsOutAt: null, daysLeft: null });
  const f = run(count(1, 0, 490));
  has(f, { short: 10, runsOutAt: 490, daysLeft: null });
  assert.equal(arrivesInTime(2, f), null);
});

test("impossible counts are refused with a reason", () => {
  const previous = count(2, 200, 280);
  const refused = (c, pattern, prev = null) =>
    assert.match(checkCount({ qty: 500, material: label, count: c, previous: prev }) ?? "accepted", pattern);
  refused(count(2, -1, 280), /^Shirts sewn in total: type a whole number/);
  refused(count(2, 200, NaN), /^Labels left in the box: type a whole number/);
  refused(count(0, 200, 280), /day must be/);
  refused(count(2, 501, 0), /only 500 shirts/);
  refused(count(3, 150, 250), /total so far/, previous);
  refused(count(1, 210, 270), /later day/, previous);
  refused(count(2, 200, 480, 30), /Only 500 labels/);
  refused(count(2, 200, 350), /at least 200/);
  refused(count(3, 210, 281), /delivery arrive/, previous);
});

test("left may rise after a delivery or when a lost box is found", () => {
  const ok = (c, previous) => assert.equal(checkCount({ qty: 500, material: label, count: c, previous }), null);
  ok(count(3, 210, 319, 0, 550), count(2, 200, 280));
  ok(count(3, 210, 285, 0), count(2, 200, 275, 20));
});

test("the buyer's sum gives the same shortage as the forecast", () => {
  const material = { unit: "labels", plannedPerShirt: 1, packSize: 50, received: 500 };
  const count = { day: 2, sewn: 200, left: 280, lost: 0, receivedAtCount: 500 };
  assert.deepEqual(buyerSum({ qty: 500, material, count }), { shirtsToSew: 300, toFinish: 330, have: 280, onOrder: 0, short: 50, spoiled: 20 });
  for (const [sewn, left, lost, received, onOrder] of [[320, 150, 0, 500, 0], [20, 470, 5, 500, 0], [200, 200, 80, 500, 50], [200, 280, 0, 550, 0]]) {
    const sum = buyerSum({ qty: 500, material: { ...material, received }, count: { ...count, sewn, left, lost }, onOrder });
    assert.equal(Math.max(0, sum.toFinish - sum.have - sum.onOrder), sum.short);
  }
});

test("asks about labels that vanish at once, and not about normal waste or a reported loss", () => {
  const material = { unit: "labels", plannedPerShirt: 1, packSize: 50, received: 500 };
  const count = (sewn, left, lost = 0) => ({ day: 3, sewn, left, lost, receivedAtCount: 500 });
  const check = (now, previous = count(200, 280)) => suspiciousWaste({ qty: 500, material, count: now, previous });
  assert.equal(check(count(310, 170)), null);
  assert.equal(check(count(320, 150)), null);
  assert.deepEqual(check(count(310, 20)), { shirts: 110, used: 260, wasted: 150 });
  assert.equal(check(count(310, 110)).wasted, 80 - 20); // Used typed instead of left.
  assert.equal(check(count(310, 20, 150)), null);
  assert.equal(check(count(200, 280), null), null);
  assert.equal(check(count(200, 28), null).wasted, 272);
});
