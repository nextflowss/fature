// Retired integration endpoint. No reads, writes or credential handling.
export default function (): Response {
  return Response.json({ok:false,error:"INTEGRATION_RETIRED"},{status:410,headers:{"cache-control":"no-store"}});
}
