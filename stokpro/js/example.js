// A written example of getting prices and ordering, for visitors without an AI account.
// It contacts nobody, runs no model and never touches the saved stock.
import { button, element, offerCard } from "./dom.js";

const QTY = 50;
const FAST = { delivery: "fast", leadDays: 2, price: "$15.00", verdict: "arrives in time" };
const NORMAL = { delivery: "normal", leadDays: 5, price: "$6.00", verdict: "too late" };

const STEPS = [
  (next) => [
    "The assistant asks first",
    element("p", "You pressed Get prices. The assistant wants to send this to Corner Label Works:"),
    element("blockquote", `What do ${QTY} labels cost, and how fast can they arrive?`),
    button("Allow", "primary", () => next()),
  ],
  (next) => {
    const offers = element("div", "", "offers");
    offers.append(...[FAST, NORMAL].map((offer) => offerCard(offer, QTY, () => next(offer))));
    return ["Choose a delivery", element("p", "Your labels last 2 more working days."), offers];
  },
  (next, offer) => {
    const facts = element("dl", "", "sum");
    for (const [name, value] of [["Labels", QTY], ["Delivery", `${offer.delivery}, ${offer.leadDays} working days`], ["Price", offer.price]]) {
      const line = element("div", "");
      line.append(element("dt", name), element("dd", String(value)));
      facts.append(line);
    }
    return ["Confirm with the label maker", element("p", "In a real order, this opens in Corner Label Works' own window."), facts, button(`Order ${QTY} labels`, "primary", () => next(offer))];
  },
  (next, offer) => [
    `${QTY} labels are on the way`,
    element("p", offer === FAST ? "They arrive before your labels run out. StokPro writes the order down for you." : "They arrive after your labels run out, so sewing may have to wait. StokPro writes the order down for you."),
    element("p", "To do this with your own count, connect the assistant."),
  ],
];

export function showExample() {
  const dialog = element("dialog", "", "example");
  dialog.setAttribute("aria-labelledby", "example-title");
  const show = (step, choice) => {
    const [title, ...content] = STEPS[step]((picked) => show(step + 1, picked), choice);
    const heading = element("h2", title);
    heading.id = "example-title";
    heading.tabIndex = -1;
    dialog.replaceChildren(
      element("p", "Example. Nobody is contacted and nothing is ordered.", "hint"),
      element("p", `Step ${step + 1} of ${STEPS.length}`, "note"),
      heading,
      ...content,
      button("Close example", "quiet", () => dialog.close()),
    );
    heading.focus();
  };
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  show(0);
}
