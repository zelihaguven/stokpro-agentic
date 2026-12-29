// The page's action for the assistant. Ordering is not here: it happens only in the
// order window (bridge/order-window.js), where the visitor confirms it.
import { OFFER_ACTION } from "./offer-action.js";

export function registerActions(actions) {
  actions.register(OFFER_ACTION);
}
