// The page's operations, as actions the assistant can call. Each wraps a method of
// App.page, so the assistant and the page's own buttons follow the same rules.
// Import script.js by the same URL index.html uses, or there would be two pages.
import { App } from "./script.js";

const count = (description) => ({ type: "integer", minimum: 0, maximum: 100000, description });

export function registerActions(actions) {
  actions.register({
    name: "get_stock_state",
    description: "Read the sewing order, the last saved count, the forecast (needed, short, how many to order, the shirt where labels run out, working days left), orders on the way, and the seller's name and page. Call it before answering about any of these, and again in each turn that needs it: the visitor can also use the page.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: () => App.page.getState(),
  });

  actions.register({
    name: "fill_count_form",
    description: "Call it only when the visitor asks or tells you a count, such as \"200 sewn so far, 280 labels left\". Fills in the count form and saves nothing: tell the visitor to check it and press Save count. The forecast stays the old one until they do. Left means still in the box, not used. If it is unclear whether a number is left or used, or sewn today or in total, ask first. Returns ok false with a reason when the count cannot be right.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["sewn", "left"],
      properties: {
        sewn: count("Shirts sewn since the order began, not just today."),
        left: count("Labels still in the box."),
        lost: count("Labels lost at once, such as a missing box, since the order began. Leave it out if not mentioned."),
        day: { type: "integer", minimum: 1, maximum: 1000, description: "Working day of the order. Leave it out if not mentioned." },
      },
    },
    execute: (args) => App.page.fillForm(args),
  });

  actions.register({
    name: "check_offer",
    description: "Work out whether delivery times beat the day the labels run out, and show the offers on the page with an Order button each. Call it with every delivery option a seller gives, before you tell the visitor about them, and repeat its verdicts. Never judge this yourself. It orders nothing.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["qty", "offers"],
      properties: {
        qty: { type: "integer", minimum: 1, maximum: 100000, description: "Labels the offers are for, from the seller's reply." },
        offers: {
          type: "array",
          minItems: 1,
          maxItems: 6,
          description: "One line per delivery option.",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["delivery", "leadDays", "price"],
            properties: {
              delivery: { type: "string", maxLength: 40, description: "The seller's name for the option, such as fast." },
              leadDays: { type: "integer", minimum: 0, maximum: 365, description: "Working days until it arrives, from the seller." },
              price: { type: "string", minLength: 1, maxLength: 20, description: "The total price exactly as the seller gave it, such as $15.00." },
            },
          },
        },
      },
    },
    execute: (args) => App.page.checkOffer(args),
  });

  actions.register({
    name: "record_order",
    description: "Write down an order as on the way. Call it once, right after the seller's reply gives an order number, with exactly the number, quantity and days in that reply. Never call it without a seller's order number, for an offer, or for an order the visitor cancelled. It orders nothing itself. Refuses a number it already has.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["orderId", "qty", "leadDays"],
      properties: {
        orderId: { type: "string", minLength: 1, maxLength: 40, description: "The seller's order number." },
        qty: { type: "integer", minimum: 1, maximum: 100000, description: "Labels ordered, from the seller's reply." },
        leadDays: { type: "integer", minimum: 0, maximum: 365, description: "Working days until it arrives, from the seller's reply." },
      },
    },
    execute: (args) => App.page.recordOrder(args),
  });
}
