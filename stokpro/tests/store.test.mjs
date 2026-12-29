import test from "node:test";
import assert from "node:assert/strict";
import { Store } from "../js/store.js";

class FakeStorage {
  data = new Map();
  getItem(key) { return this.data.get(key) ?? null; }
  setItem(key, value) { this.data.set(key, value); }
}

test("opens with the demo", () => {
  const f = new Store(new FakeStorage()).forecast("label");
  assert.deepEqual([f.runsOutAt, f.short], [454, 50]);
});

test("a saved count survives a reload, and reset brings the demo back", () => {
  const storage = new FakeStorage();
  assert.deepEqual(new Store(storage).addCount({ materialId: "label", day: 3, sewn: 320, left: 150 }), { ok: true });
  const reopened = new Store(storage);
  assert.equal(reopened.forecast("label").runsOutAt, 457);
  assert.equal(reopened.state.counts.length, 2);
  reopened.reset();
  assert.equal(new Store(storage).forecast("label").runsOutAt, 454);
});

test("a second count for the same day replaces the first", () => {
  const store = new Store(new FakeStorage());
  assert.equal(store.addCount({ materialId: "label", day: 2, sewn: 190, left: 300 }).ok, true);
  assert.equal(store.state.counts.length, 1);
  assert.equal(store.latestCount("label").sewn, 190);
});

test("a refused count changes nothing", () => {
  const store = new Store(new FakeStorage());
  const before = structuredClone(store.state);
  assert.equal(store.addCount({ materialId: "label", day: 3, sewn: 100, left: 100 }).ok, false);
  assert.deepEqual(store.state, before);
});

test("damaged or blocked storage falls back to the demo", () => {
  const damaged = new FakeStorage();
  damaged.setItem("stokpro.v1", "{oops");
  assert.equal(new Store(damaged).forecast("label").short, 50);
  const blocked = { getItem() { throw new Error("no"); }, setItem() { throw new Error("no"); } };
  assert.equal(new Store(blocked).addCount({ materialId: "label", day: 3, sewn: 320, left: 150 }).ok, true);
});

test("an order on the way covers the shortage, and arriving moves it into stock once", () => {
  const storage = new FakeStorage();
  const store = new Store(storage);
  const order = { orderId: "CLW-1", materialId: "label", qty: 50, leadDays: 2 };
  assert.equal(store.addOrder(order).ok, true);
  assert.equal(store.forecast("label").short, 0);
  assert.equal(new Store(storage).onOrder("label"), 50);
  assert.equal(store.markArrived("CLW-1").ok, true);
  assert.equal(store.markArrived("CLW-1").ok, false);
  assert.equal(store.material("label").received, 550);
  assert.equal(store.onOrder("label"), 0);
  const f = store.forecast("label");
  assert.deepEqual([f.needed, f.short, f.runsOutAt], [550, 0, null]);
});

test("the same order number is never written twice, and bad orders change nothing", () => {
  const store = new Store(new FakeStorage());
  const order = { orderId: "CLW-1", materialId: "label", qty: 50, leadDays: 2 };
  store.addOrder(order);
  assert.match(store.addOrder({ ...order, qty: 100 }).reason, /already/);
  assert.match(store.addOrder({ ...order, orderId: " " }).reason, /missing/);
  assert.match(store.addOrder({ ...order, orderId: "B", qty: 0 }).reason, /quantity/);
  assert.match(store.addOrder({ ...order, orderId: "B", leadDays: 1.5 }).reason, /days/);
  assert.equal(store.state.orders.length, 1);
  store.markArrived("CLW-1");
  assert.match(store.addOrder(order).reason, /already/);
});

test("checking a count saves nothing", () => {
  const store = new Store(new FakeStorage());
  const before = structuredClone(store.state);
  assert.equal(store.reasonAgainst({ materialId: "label", day: 3, sewn: 320, left: 150 }), null);
  assert.match(store.reasonAgainst({ materialId: "label", day: 3, sewn: 320, left: 400 }), /delivery arrive|at least/);
  assert.deepEqual(store.state, before);
});

test("fixing replaces the last count and keeps what had arrived by then", () => {
  const store = new Store(new FakeStorage());
  store.addCount({ materialId: "label", day: 3, sewn: 310, left: 20 });
  assert.match(store.reasonAgainst({ materialId: "label", day: 4, sewn: 310, left: 170 }), /Fix last count/);
  store.addOrder({ orderId: "CLW-1", materialId: "label", qty: 50, leadDays: 1 });
  store.markArrived("CLW-1");
  assert.equal(store.addCount({ materialId: "label", day: 3, sewn: 310, left: 170, fix: true }).ok, true);
  assert.equal(store.state.counts.length, 2);
  assert.deepEqual(store.latestCount("label"), { materialId: "label", day: 3, sewn: 310, left: 170, lost: 0, receivedAtCount: 500 });
});

test("an order the visitor typed can be removed, a seller's order cannot", () => {
  const store = new Store(new FakeStorage());
  store.addOrder({ orderId: "Phone", materialId: "label", qty: 50, leadDays: 2, typed: true });
  assert.equal(store.forecast("label").short, 0);
  assert.equal(store.removeOrder("Phone").ok, true);
  assert.equal(store.forecast("label").short, 50);
  store.addOrder({ orderId: "CLW-1", materialId: "label", qty: 50, leadDays: 2 });
  assert.equal(store.removeOrder("CLW-1").ok, false);
  assert.equal(store.onOrder("label"), 50);
});
