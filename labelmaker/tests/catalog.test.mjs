import test from "node:test";
import assert from "node:assert/strict";
import { getOffer, getQuote, newOrderId } from "../js/catalog.js";

test("50 labels: two deliveries, fast costs more", () => {
  const { ok, qty, options } = getOffer({ material: "label", qty: 50 });
  assert.equal(ok, true);
  assert.equal(qty, 50);
  assert.deepEqual(options, [
    { delivery: "normal", leadDays: 5, price: "$6.00" },
    { delivery: "fast", leadDays: 2, price: "$15.00" },
  ]);
});

test("rounds up to full packs", () => {
  assert.equal(getOffer({ material: "label", qty: 51 }).qty, 100);
  assert.equal(getQuote({ material: "label", qty: 47, delivery: "fast" }).qty, 50);
});

test("refuses what it cannot sell", () => {
  assert.equal(getOffer({ material: "label", qty: 2000 }).ok, true);
  assert.match(getOffer({ material: "label", qty: 2001 }).reason, /2000 labels are in stock/);
  assert.match(getOffer({ material: "label", qty: 0 }).reason, /whole number/);
  assert.match(getOffer({ material: "label", qty: NaN }).reason, /whole number/);
  assert.match(getOffer({ material: "button", qty: 50 }).reason, /only sells labels/);
  assert.match(getQuote({ material: "label", qty: 50, delivery: "drone" }).reason, /normal or fast/);
});

test("order numbers differ", () => {
  assert.match(newOrderId(), /^CLW-[0-9A-Z]{7}$/);
  assert.notEqual(newOrderId(), newOrderId());
});
