import { NextResponse, NextRequest } from "next/server";
// Best-effort per-instance protection. Set edge quotas on the host as well.
const clients = new Map<string, { until: number; count: number }>();
export function middleware(req: NextRequest) {
  const ip = req.ip || req.headers.get("x-vercel-forwarded-for") || req.headers.get("x-real-ip") || "local";
  const now = Date.now();
  let client = clients.get(ip);
  if (!client || client.until <= now) {
    client = { until: now + 60000, count: 0 };
    if (clients.size >= 5000) clients.delete(clients.keys().next().value!);
    clients.set(ip, client);
  }
  if (++client.count > 100)
    return NextResponse.json({ error: "Too many requests. Try again in a minute." }, { status: 429 });
  if (Number(req.headers.get("content-length")) > 1500000)
    return NextResponse.json({ error: "Request too large." }, { status: 413 });
  return NextResponse.next();
}
export const config = { matcher: "/api/:path*" };
