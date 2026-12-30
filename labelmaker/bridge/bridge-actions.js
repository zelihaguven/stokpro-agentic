// What this shop shares with other sites' assistants. bridge/agent-manifest.json loads
// this module in a hidden frame, or in the order window, never in the shop's page.
import { OFFER_ACTION } from "../offer-action.js";
import { ORDER_ACTION } from "./order-window.js";

/** The sites allowed to ask and to order: StokPro, as an exact origin. */
const CALLERS = ["https://stokpro-agentic.vercel.app"];

export function registerActions(actions) {
  for (const action of [OFFER_ACTION, ORDER_ACTION]) {
    actions.register({ ...action, availability: "bridge", callerOrigins: CALLERS });
  }
}
