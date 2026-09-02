import { handleRequest } from "./handler.ts";

// Authenticated provisioning endpoint for Next Delivery tenant access.

export default async function (request: Request): Promise<Response> {
  return handleRequest(request);
}
