// Safe native-order operational sequence shared by the kitchen and the orders board.
export function nextNativeStatus(status, fulfillmentType) {
  const stages = { received: "preparing", preparing: "ready", out_for_delivery: "completed" };
  if (status === "ready") return fulfillmentType === "delivery" ? "out_for_delivery" : "completed";
  return stages[status] || null;
}
