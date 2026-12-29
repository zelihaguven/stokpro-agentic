import { button, cap, element, offerCard } from "./js/dom.js";
import { showExample } from "./js/example.js";
import { arrivesInTime, buyerSum, roundUpToPack } from "./js/forecast.js";
import { Store } from "./js/store.js";

const MATERIAL = "label";
const FIELDS = ["day", "sewn", "left", "lost"];
const $ = (id) => document.getElementById(id);

function browserStorage() {
  try {
    return window.localStorage;
  } catch {
    return null; // Blocked: Store falls back to memory.
  }
}

class StokProPage {
  constructor() {
    this.store = new Store(browserStorage());
    this.form = $("count-form");
    this.form.addEventListener("submit", (event) => {
      event.preventDefault();
      this.saveCount();
    });
    $("reset").addEventListener("click", () => this.resetDemo());
    $("ask").addEventListener("click", () => this.askForPrices());
    $("example").addEventListener("click", showExample);
    $("fix").addEventListener("click", () => {
      if (!this.fixing) return this.fixLastCount();
      this.startNextCount();
      this.showMessage("", true);
    });
    $("ordered-form").addEventListener("submit", (event) => {
      event.preventDefault();
      this.writeDownOrder(event.target);
    });
    $("ordered-form").addEventListener("input", () => { $("ordered-message").textContent = ""; });
    // Like a spreadsheet: Enter goes to the next box, and saves from the last one.
    this.form.elements.sewn.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      this.form.elements.left.focus();
    });
    // New numbers make the old message, or the question under them, out of date.
    this.form.addEventListener("input", () => this.showMessage("", true));
    this.offers = null; // The seller's last answer. Shown until the stock changes.
    this.startNextCount();
    this.render();
  }

  /** Saves the form. Asks first when many labels vanished at once, which is often a typing mistake. */
  saveCount({ sure = false } = {}) {
    const read = (name) => {
      const input = this.form.elements[name];
      if (input.value === "" && !input.validity.badInput) return name === "lost" ? 0 : NaN;
      return input.valueAsNumber;
    };
    const count = { materialId: MATERIAL, fix: this.fixing, ...Object.fromEntries(FIELDS.map((n) => [n, read(n)])) };
    const waste = sure ? null : this.store.wasteToConfirm(count);
    if (waste) return this.askAboutWaste(waste);
    const result = this.store.addCount(count);
    if (!result.ok) {
      this.showMessage(result.reason, false);
      const wrong = ["sewn", "left", "lost", "day"].find((name) => !Number.isInteger(count[name]) || count[name] < 0);
      if (wrong) {
        const input = this.form.elements[wrong];
        const more = input.closest("details");
        if (more) more.open = true;
        input.setAttribute("aria-invalid", "true");
        input.focus();
      }
      $("save").scrollIntoView({ block: "nearest" });
      return result;
    }
    this.clearOffers();
    this.startNextCount();
    this.render();
    $("saved").textContent = `Day ${count.day} saved: ${count.sewn} sewn, ${count.left} left.`;
    window.scrollTo({ top: 0 }); // The answer is at the top, out of sight on a small screen.
    return result;
  }

  askAboutWaste({ shirts, used, wasted }) {
    this.showMessage(`${shirts} ${this.store.state.counts.length > (this.fixing ? 1 : 0) ? "more " : ""}shirts, but ${used} labels are gone. That means ${wasted} spoiled or lost. Is that right?`, false);
    const answers = element("span", "", "answers");
    answers.append(
      button("Yes, save it", "quiet", () => this.saveCount({ sure: true })),
      button("No, let me check", "quiet", () => {
        this.showMessage("", true);
        this.form.elements.left.select();
      }),
    );
    $("message").append(answers);
    $("save").scrollIntoView({ block: "nearest" }); // Below the question, so both are in sight.
    return { ok: false, reason: "Waiting for the visitor to confirm." };
  }

  /** Puts the last count back in the form, so that saving replaces it. */
  fixLastCount() {
    this.setFixing(true);
    this.writeForm(this.store.latestCount(MATERIAL));
    this.showMessage("", true);
    this.form.elements.sewn.select();
  }

  setFixing(fixing) {
    this.fixing = fixing;
    $("count-title").textContent = fixing ? `Fix the day ${this.store.latestCount(MATERIAL).day} count` : "Today's count";
    $("save").textContent = fixing ? "Save the fix" : "Save count";
    $("fix").textContent = fixing ? "Cancel" : "Fix last count";
  }

  /** Fills the form for the visitor to check. Saving stays with the visitor. */
  fillForm({ day, sewn, left, lost = 0 }) {
    const last = this.store.latestCount(MATERIAL);
    // Without a day, more shirts than last time means a new day.
    const filled = { day: day ?? (last ? last.day + (sewn > last.sewn ? 1 : 0) : 1), sewn, left, lost };
    const reason = this.store.reasonAgainst({ materialId: MATERIAL, ...filled });
    if (reason) return { ok: false, reason };
    this.setFixing(false);
    this.writeForm(filled);
    this.showMessage("Check the numbers, then save.", true);
    return { ok: true, filled, saved: false, next: "The visitor checks the form and presses Save count." };
  }

  /** What the assistant reads: plain copies of what the page shows. */
  getState() {
    const { order } = this.store.state;
    const { id, name, unit, packSize, received } = this.store.material(MATERIAL);
    const f = this.store.forecast(MATERIAL);
    const seller = $("seller");
    return {
      demoData: true,
      sewingOrder: { ...order },
      material: { id, name, unit, packSize, received },
      lastSavedCount: { ...this.store.latestCount(MATERIAL) },
      forecast: { ...f, daysLeft: f.daysLeft === null ? null : Number(f.daysLeft.toFixed(2)), tooEarlyToMeasure: f.early },
      onPage: { headline: $("headline").textContent, advice: $("advice").textContent },
      orders: this.store.state.orders.map((o) => ({ ...o })),
      seller: { name: seller.textContent, page: seller.href },
    };
  }

  /** Works out whether each delivery is in time, and shows the offers with order buttons. */
  checkOffer({ qty, offers }) {
    const f = this.store.forecast(MATERIAL);
    const checked = offers.map((offer) => {
      const inTime = arrivesInTime(offer.leadDays, f);
      return { ...offer, verdict: inTime === null ? "cannot tell yet, nothing is sewn" : inTime ? "arrives in time" : "too late" };
    });
    this.offers = { qty, options: checked.toSorted((a, b) => (a.verdict === "too late") - (b.verdict === "too late")) };
    this.showHint("");
    this.renderOffers();
    return { ok: true, shownOnPage: true, workingDaysLeft: f.daysLeft === null ? null : Number(f.daysLeft.toFixed(2)), offers: checked };
  }

  clearOffers() {
    this.offers = null;
    this.showHint("");
  }

  recordOrder(args) {
    const result = this.store.addOrder({ materialId: MATERIAL, ...args });
    if (result.ok) {
      this.clearOffers();
      this.render();
    }
    return result.ok ? { ...result, forecast: this.getState().forecast } : result;
  }

  /** Writes down an order placed somewhere else, from the visitor's own words. */
  writeDownOrder(form) {
    const { qty, leadDays, orderId } = form.elements;
    const wrong = [[qty, 1, "How many labels?"], [leadDays, 0, "Arrives in how many working days?"]].find(([input, least]) => !(Number.isInteger(input.valueAsNumber) && input.valueAsNumber >= least));
    if (wrong) {
      $("ordered-message").textContent = `${wrong[2]} Type a whole number.`;
      return wrong[0].focus();
    }
    if (!orderId.value.trim()) {
      $("ordered-message").textContent = "Write the order number, or who you ordered from.";
      return orderId.focus();
    }
    const result = this.recordOrder({ orderId: orderId.value, qty: qty.valueAsNumber, leadDays: leadDays.valueAsNumber, typed: true });
    if (!result.ok) {
      $("ordered-message").textContent = result.reason;
      return;
    }
    form.reset();
    $("ordered").open = false;
    $("saved").textContent = "Your order is written down.";
    window.scrollTo({ top: 0 });
  }

  removeOrder(orderId) {
    this.store.removeOrder(orderId);
    this.clearOffers();
    this.render();
    $("saved").textContent = "The order is removed.";
  }

  markArrived(orderId) {
    const result = this.store.markArrived(orderId);
    this.clearOffers();
    this.render();
    return result;
  }

  resetDemo() {
    this.store.reset();
    this.clearOffers();
    this.startNextCount();
    this.showMessage("", true);
    this.render();
  }

  askForPrices() {
    this.say(`What do ${this.store.forecast(MATERIAL).order} labels cost, and when can they arrive?`, "Press Allow in the assistant to contact the label maker.");
  }

  order({ delivery }, qty) {
    this.say(`Order ${qty} labels with ${delivery} delivery.`, "Press Allow in the assistant. Nothing is ordered until you confirm in the label maker's own window.");
  }

  /** Sends a button's request to the assistant, as if the visitor had typed it. */
  say(text, hint) {
    if ($("assistant-status").textContent === "Connecting…") return this.showHint("The assistant is still starting. Try again in a moment.");
    const seller = $("seller");
    if ($("agent-app").classList.contains("needs-key")) {
      this.showHint("To get prices here, connect the assistant to an AI account once. You can also see them at ", seller);
      return $("hint").append(button("Connect the assistant", "quiet", () => this.connect()));
    }
    $("assistant").scrollIntoView({ block: "nearest" });
    const input = $("ns-input");
    if (!input) return this.showHint("The assistant is not ready. See prices at ", seller);
    input.value = text;
    $("ns-send").click();
    this.showHint(hint);
  }

  connect() {
    $("assistant-setup").open = true;
    $("ns-key")?.focus();
  }

  showHint(text, link = null) {
    $("hint").replaceChildren(text);
    if (link) {
      const copy = link.cloneNode(true);
      copy.removeAttribute("id");
      $("hint").append(copy, ".");
    }
  }

  startNextCount() {
    this.setFixing(false);
    this.writeForm({ day: this.store.latestCount(MATERIAL).day + 1, sewn: "", left: "", lost: 0 });
  }

  writeForm(count) {
    for (const name of FIELDS) this.form.elements[name].value = name === "lost" ? count.lost || "" : count[name];
  }

  showMessage(text, saved) {
    $("message").textContent = text;
    $("message").classList.toggle("saved", saved);
    $("saved").textContent = "";
    for (const name of FIELDS) this.form.elements[name].removeAttribute("aria-invalid");
  }

  render() {
    const { order } = this.store.state;
    const material = this.store.material(MATERIAL);
    const count = this.store.latestCount(MATERIAL);
    const f = this.store.forecast(MATERIAL);
    const onOrder = this.store.onOrder(MATERIAL);
    const sum = buyerSum({ qty: order.qty, material, count, onOrder });
    const { unit, packSize } = material;
    const coming = this.comingOrders();

    $("order-line").textContent = `${order.qty} shirts, ${count.sewn} sewn`;
    if (f.short > 0) {
      $("headline").textContent = `Buy ${f.order} ${onOrder ? "more " : ""}${unit}`;
      $("advice").textContent = `${this.timeLeft(f)}${f.early ? " It is too early to measure waste, so this uses the plan." : ""}`;
    } else if (onOrder) {
      $("headline").textContent = `${onOrder} ${unit} are on the way`;
      $("advice").textContent = coming.some((o) => !o.inTime) ? `They arrive after your ${unit} run out. Sewing may have to wait.` : `They arrive before your ${unit} run out. Nothing else to buy.`;
    } else {
      $("headline").textContent = `You have enough ${unit}`;
      $("advice").textContent = "Nothing to buy.";
    }
    $("get").hidden = f.short === 0;
    $("ordered").hidden = f.short === 0;

    const lines = [
      [`Shirts still to sew`, sum.shirtsToSew],
      [`${cap(unit)} needed for them`, sum.toFinish, sum.spoiled > 0 && !f.early && sum.shirtsToSew > 0 ? `with spares, since ${sum.spoiled} were spoiled or lost so far` : ""],
      [`${cap(unit)} you have`, sum.have],
      ...(onOrder ? [[`On the way`, onOrder]] : []),
      ...(f.short > 0 ? [["Short", f.short, f.order === f.short ? "" : `sold in packs of ${packSize}, so buy ${f.order}`]] : []),
    ];
    $("sum").replaceChildren(...lines.map(([name, value, note]) => {
      const line = element("div", "");
      const label = element("dt", name);
      if (note) label.append(element("small", note));
      line.append(label, element("dd", String(value)));
      return line;
    }));

    const nextTime = roundUpToPack(f.needed, packSize);
    $("next-time").textContent = !f.early && nextTime > order.qty * material.plannedPerShirt ? `Next time, buy ${nextTime} for ${order.qty} shirts.` : "";
    $("last-sewn").textContent = `Last count: ${count.sewn}`;
    $("last-left").textContent = `Last count: ${count.left}`;
    this.renderOffers();
    this.renderOrders(coming, unit);
  }

  timeLeft({ daysLeft }) {
    if (daysLeft === null) return "Buy them before you run out.";
    const days = Math.floor(daysLeft);
    if (days < 1) return "You run out in less than 1 working day.";
    return `They must arrive within ${days} working ${days === 1 ? "day" : "days"}.`;
  }

  renderOffers() {
    $("ask").textContent = this.offers ? "Get prices again" : "Get prices";
    $("ask").classList.toggle("primary", !this.offers);
    $("ask").classList.toggle("quiet", Boolean(this.offers));
    if (!this.offers) return $("offers").replaceChildren();
    const { qty, options } = this.offers;
    $("offers").replaceChildren(...options.map((offer) => offerCard(offer, qty, () => this.order(offer, qty))));
  }

  /** Orders on the way, with the day they are due and whether that beats the stock. */
  comingOrders() {
    const f = this.store.forecast(MATERIAL);
    const today = this.store.latestCount(MATERIAL).day;
    return this.store.state.orders
      .filter((o) => o.materialId === MATERIAL && o.status === "on the way")
      .map((o) => ({ ...o, dueDay: o.day + o.leadDays, inTime: arrivesInTime(o.day + o.leadDays - today, f) !== false }));
  }

  renderOrders(orders, unit) {
    $("orders").replaceChildren(...orders.map((o) => {
      const item = element("li", `${o.qty} ${unit}, due on day ${o.dueDay}. Order ${o.orderId}`);
      const actions = element("span", "");
      actions.append(button("They arrived", "quiet", () => this.markArrived(o.orderId)));
      if (o.typed) actions.append(button("Remove", "quiet", () => this.removeOrder(o.orderId)));
      item.append(actions);
      return item;
    }));
  }
}

/** The page's operations. The buttons use these same methods. */
export class App {
  static page = new StokProPage();
}
