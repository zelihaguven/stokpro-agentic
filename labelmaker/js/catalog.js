// Made-up shop data and the shop's own rules. The page, the assistant and the order
// window all use these functions.
export const SHOP = "Corner Label Works";
const PACK = 50;
const STOCK = 2000;
const PACK_CENTS = 600;

export const DELIVERIES = {
  normal: { leadDays: 5, cents: 0 },
  fast: { leadDays: 2, cents: 900 },
};

export const money = (cents) => `$${(cents / 100).toFixed(2)}`;

/** Prices a quantity, rounded up to full packs, or refuses it with a reason. */
export function getOffer({ material, qty }) {
  if (material !== "label") return { ok: false, reason: "This shop only sells labels." };
  if (!Number.isInteger(qty) || qty < 1) return { ok: false, reason: "Enter a whole number of labels, 1 or more." };
  if (qty > STOCK) return { ok: false, reason: `Only ${STOCK} labels are in stock.` };
  const packs = Math.ceil(qty / PACK);
  return {
    ok: true,
    material,
    askedFor: qty,
    qty: packs * PACK,
    packs: `${packs} × ${PACK}`,
    options: Object.entries(DELIVERIES).map(([delivery, { leadDays, cents }]) => ({
      delivery,
      leadDays,
      price: money(packs * PACK_CENTS + cents),
    })),
    note: "Demo data. Days are working days. Prices include delivery.",
  };
}

/** Picks one delivery of an offer, or refuses. Used just before the visitor confirms. */
export function getQuote({ material, qty, delivery }) {
  const offer = getOffer({ material, qty });
  if (!offer.ok) return offer;
  const option = offer.options.find((o) => o.delivery === delivery);
  if (!option) return { ok: false, reason: "Choose normal or fast delivery." };
  return { ok: true, material, qty: offer.qty, packs: offer.packs, ...option };
}

export function newOrderId() {
  const [n] = crypto.getRandomValues(new Uint32Array(1));
  return `CLW-${n.toString(36).toUpperCase().padStart(7, "0")}`;
}
