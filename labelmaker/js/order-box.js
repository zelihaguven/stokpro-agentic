// The one place where an order is confirmed. The window StokPro's assistant opens and the
// buttons on this shop's own page both show it.
import { newOrderId, SHOP } from "./catalog.js";

const element = (tag, text, className = "") => Object.assign(document.createElement(tag), { textContent: text, className });

/**
 * Shows a quote with Order and Cancel in `box`, which must be in the document.
 * `onAnswer` gets ok true with the order number, or ok false with the reason.
 */
export function fillOrderBox(box, quote, onAnswer) {
  box.classList.add("order-box");
  const facts = element("dl", "");
  for (const [name, value] of [
    ["Labels", `${quote.qty} (${quote.packs})`],
    ["Delivery", `${quote.delivery}, ${quote.leadDays} working days`],
    ["Price", quote.price],
  ]) facts.append(element("dt", name), element("dd", value));

  const focusable = (heading) => Object.assign(heading, { tabIndex: -1 });
  const answer = (title, text, result) => {
    const heading = focusable(element("h1", title));
    box.replaceChildren(heading, element("p", text));
    heading.focus();
    onAnswer(result);
  };
  const confirm = element("button", `Order ${quote.qty} labels`, "primary");
  const cancel = element("button", "Cancel", "quiet");
  confirm.addEventListener("click", () => {
    const orderId = newOrderId();
    const { material, qty, delivery, leadDays, price } = quote;
    answer("Ordered", `Your order number is ${orderId}.`, { ok: true, orderId, material, qty, delivery, leadDays, price, note: "Demo order. Nothing is paid or sent." });
  }, { once: true });
  cancel.addEventListener("click", () => {
    answer("Cancelled", "Nothing was ordered.", { ok: false, reason: "The visitor cancelled in the order window. Nothing was ordered." });
  }, { once: true });

  const buttons = element("div", "", "buttons");
  buttons.append(confirm, cancel);
  const heading = focusable(element("h1", `Order from ${SHOP}?`)); // Focus starts here, so a stray Enter orders nothing.
  box.replaceChildren(heading, facts, buttons, element("p", "Demo data. Nothing is paid or sent.", "note"));
  heading.focus();
}
