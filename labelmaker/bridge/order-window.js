// The order, shared with StokPro's assistant. The runtime runs it in this shop's own
// window. Nothing is ordered until the visitor presses the button here.
import { DELIVERIES, getQuote, SHOP } from "../js/catalog.js";
import { fillOrderBox } from "../js/order-box.js";

export const ORDER_ACTION = {
  name: "place_order",
  description: "Order labels, once the visitor has chosen a delivery. A window opens on this shop's site, where the visitor checks the order and confirms or cancels, so do not ask them to confirm in the chat. Returns only after they answer: ok true with orderId, qty, leadDays and price, or ok false with the reason, such as the visitor cancelling. Always repeat orderId, qty and leadDays exactly. Demo: no payment.",
  effect: "irreversible",
  // The window below asks the visitor itself, so the runtime's generic dialog is skipped.
  confirmsInWindow: true,
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["material", "qty", "delivery"],
    properties: {
      material: { type: "string", enum: ["label"], description: "What to order." },
      qty: { type: "integer", minimum: 1, maximum: 100000, description: "How many labels." },
      delivery: { type: "string", enum: Object.keys(DELIVERIES), description: "The delivery the visitor chose." },
    },
  },
  execute: (args) => {
    const quote = getQuote(args);
    return quote.ok ? new Promise((resolve) => showOrder(quote, resolve)) : quote;
  },
};

function showOrder(quote, resolve) {
  document.title = `Order from ${SHOP}`;
  const sheet = Object.assign(document.createElement("link"), { rel: "stylesheet", href: new URL("../styles.css", import.meta.url).href });
  document.head.append(sheet);
  document.body.classList.add("order-window");
  const box = document.createElement("main");
  document.body.append(box);
  fillOrderBox(box, quote, resolve);
}
