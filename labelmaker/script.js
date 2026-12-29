import { getOffer, getQuote } from "./js/catalog.js";
import { fillOrderBox } from "./js/order-box.js";

const $ = (id) => document.getElementById(id);
const element = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });

class LabelMakerPage {
  constructor() {
    $("qty").addEventListener("input", () => this.render());
    this.render();
  }

  render() {
    const offer = getOffer({ material: "label", qty: $("qty").valueAsNumber });
    const rounded = offer.ok && offer.qty !== $("qty").valueAsNumber;
    $("summary").textContent = rounded ? `In full packs, that is ${offer.qty} labels.` : offer.reason ?? "";
    $("options").replaceChildren(...(offer.ok ? offer.options : []).map((o) => {
      const row = document.createElement("tr");
      row.append(
        element("td", o.delivery === "fast" ? "Fast" : "Normal"),
        element("td", `${o.leadDays} working days`),
        element("td", o.price),
        element("td", ""),
      );
      const order = element("button", "Order");
      order.type = "button";
      order.className = "primary";
      order.setAttribute("aria-label", `Order ${offer.qty} labels, ${o.delivery} delivery`);
      order.addEventListener("click", () => this.order({ material: "label", qty: offer.qty, delivery: o.delivery }));
      row.lastChild.append(order);
      return row;
    }));
  }

  /** Opens the same confirmation the order window shows. Nothing is ordered until the visitor confirms. */
  order(choice) {
    const dialog = document.createElement("dialog");
    dialog.setAttribute("aria-label", "Your order");
    const box = document.createElement("div");
    dialog.append(box);
    dialog.addEventListener("close", () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
    fillOrderBox(box, getQuote(choice), (result) => {
      if (!result.ok) return dialog.close();
      const close = element("button", "Close");
      close.className = "quiet";
      close.addEventListener("click", () => dialog.close());
      box.append(close);
    });
  }
}

/** The page's operations. */
export class App {
  static page = new LabelMakerPage();
}
