// What other sites may use. The notebook is not here, so no other site can reach it.
import { handOverSlip, readShop } from "../shared-actions.js";
import { CALLERS, SHOP_ID } from "../stall-config.js";

export function registerActions(actions) {
  actions.register({ ...readShop, availability: "bridge", callerOrigins: ["*"] });
  actions.register({ ...handOverSlip(SHOP_ID), availability: "bridge", callerOrigins: CALLERS });
}
