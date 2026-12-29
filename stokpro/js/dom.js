export const element = (tag, text, className = "") => Object.assign(document.createElement(tag), { textContent: text, className });
export const cap = (text) => text[0].toUpperCase() + text.slice(1);

export function button(text, className, onClick) {
  const made = element("button", text, className);
  made.type = "button";
  made.addEventListener("click", onClick);
  return made;
}

/** One delivery option, with its verdict and an order button. */
export function offerCard({ price, delivery, leadDays, verdict }, qty, onOrder) {
  const late = verdict === "too late";
  const card = element("div", "", late ? "offer late" : "offer");
  card.append(
    element("strong", price),
    element("span", `${cap(delivery)}, ${leadDays} working ${leadDays === 1 ? "day" : "days"}`),
    element("span", cap(verdict), "verdict"),
    button(late ? "Order anyway" : `Order ${qty}`, late ? "quiet" : "primary", onOrder),
  );
  return card;
}
