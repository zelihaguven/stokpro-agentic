import { checkCount, forecast, suspiciousWaste } from "./forecast.js";

const KEY = "stokpro.v1";

const demoState = () => ({
  order: { product: "Shirt", qty: 500 },
  materials: [
    { id: "label", name: "Label", unit: "labels", plannedPerShirt: 1, packSize: 50, received: 500, seller: "labelmaker" },
  ],
  counts: [
    { materialId: "label", day: 2, sewn: 200, left: 280, lost: 0, receivedAtCount: 500 },
  ],
  orders: [],
});

const looksValid = (s) =>
  s?.order?.qty > 0 && Array.isArray(s.materials) && s.materials.length > 0 && Array.isArray(s.counts) && Array.isArray(s.orders);

/** The one saved record. `storage` is localStorage, or a stand-in in tests. */
export class Store {
  constructor(storage) {
    this.storage = storage;
    this.state = this.#load();
  }

  #load() {
    try {
      const saved = JSON.parse(this.storage.getItem(KEY));
      if (looksValid(saved)) return saved;
    } catch {
      // Blocked or damaged storage: start from the demo.
    }
    return demoState();
  }

  #save() {
    try {
      this.storage.setItem(KEY, JSON.stringify(this.state));
    } catch {
      // Blocked or full storage: the page still works until it is closed.
    }
  }

  reset() {
    this.state = demoState();
    this.#save();
  }

  material(id) {
    return this.state.materials.find((m) => m.id === id);
  }

  counts(materialId) {
    return this.state.counts.filter((c) => c.materialId === materialId);
  }

  latestCount(materialId) {
    return this.counts(materialId).at(-1) ?? null;
  }

  onOrder(materialId) {
    return this.state.orders
      .filter((o) => o.materialId === materialId && o.status === "on the way")
      .reduce((sum, o) => sum + o.qty, 0);
  }

  /** Checks a count without saving it. `fix` corrects the last count instead of adding one. */
  #review({ materialId, day, sewn, left, lost = 0, fix = false }) {
    const material = this.material(materialId);
    const count = { materialId, day, sewn, left, lost, receivedAtCount: material.received };
    const mine = this.counts(materialId);
    if (fix || mine.at(-1)?.day === day) {
      const replaced = mine.pop();
      // A correction is about that day, before any delivery that arrived since.
      if (fix && replaced) count.receivedAtCount = replaced.receivedAtCount;
    }
    const check = { qty: this.state.order.qty, material, count, previous: mine.at(-1) ?? null };
    const reason = checkCount(check);
    return { count, mine, reason, waste: reason ? null : suspiciousWaste(check) };
  }

  /** The reason addCount would refuse this count, or null. Changes nothing. */
  reasonAgainst(count) {
    return this.#review(count).reason;
  }

  /** What to ask the visitor about before saving this count, or null. Changes nothing. */
  wasteToConfirm(count) {
    return this.#review(count).waste;
  }

  /** Saves a count, or refuses it and changes nothing. A second count for the last day replaces it. */
  addCount(input) {
    const { count, mine, reason } = this.#review(input);
    if (reason) return { ok: false, reason };
    this.state.counts = [...this.state.counts.filter((c) => c.materialId !== input.materialId), ...mine, count];
    this.#save();
    return { ok: true };
  }

  /** Writes down an order the seller confirmed. The same number is never written twice.
   * `typed` marks one the visitor wrote down, which they may remove again. */
  addOrder({ orderId, materialId, qty, leadDays, typed = false }) {
    const material = this.material(materialId);
    if (!material) return { ok: false, reason: "That material is not tracked here." };
    const id = String(orderId ?? "").trim();
    if (!id) return { ok: false, reason: "The seller's order number is missing." };
    if (this.state.orders.some((o) => o.orderId === id)) return { ok: false, reason: `Order ${id} is already written down.` };
    if (!Number.isInteger(qty) || qty < 1) return { ok: false, reason: "The quantity must be a whole number above zero." };
    if (!Number.isInteger(leadDays) || leadDays < 0) return { ok: false, reason: "The delivery time must be in whole days." };
    const order = { orderId: id, materialId, qty, leadDays, day: this.latestCount(materialId)?.day ?? 0, status: "on the way", ...(typed && { typed }) };
    this.state.orders = [...this.state.orders, order];
    this.#save();
    return { ok: true, order: { ...order } };
  }

  /** Forgets an order the visitor typed in by mistake. A seller's own confirmation stays. */
  removeOrder(orderId) {
    const order = this.state.orders.find((o) => o.orderId === orderId && o.typed && o.status === "on the way");
    if (!order) return { ok: false, reason: "Only an order you wrote down yourself can be removed." };
    this.state.orders = this.state.orders.filter((o) => o !== order);
    this.#save();
    return { ok: true };
  }

  /** Moves an order's quantity into stock, once. */
  markArrived(orderId) {
    const order = this.state.orders.find((o) => o.orderId === orderId && o.status === "on the way");
    if (!order) return { ok: false, reason: "That order is not on the way." };
    order.status = "arrived";
    this.material(order.materialId).received += order.qty;
    this.#save();
    return { ok: true };
  }

  forecast(materialId) {
    const count = this.latestCount(materialId);
    if (!count) return null;
    return forecast({
      qty: this.state.order.qty,
      material: this.material(materialId),
      count,
      onOrder: this.onOrder(materialId),
    });
  }
}
