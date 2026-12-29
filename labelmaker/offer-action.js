// The one read this shop offers, on its own page and to StokPro's assistant.
import { getOffer } from "./js/catalog.js";

export const OFFER_ACTION = {
  name: "get_offer",
  description: "Read the price and the delivery time of both delivery options, normal and fast, for a number of labels. The shop sells full packs, so the quantity may be rounded up. Orders nothing. Always report both options with quantity, days and price.",
  effect: "read",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["material", "qty"],
    properties: {
      material: { type: "string", enum: ["label"], description: "What the visitor needs." },
      qty: { type: "integer", minimum: 1, maximum: 100000, description: "How many labels the visitor needs." },
    },
  },
  execute: (args) => getOffer(args),
};
