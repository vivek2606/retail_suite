import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "./auth.config";

// Only reads the session cookie. Client pages (/app, /till) need a client login,
// the control panel (/platform) a platform login; pages check the rest.
const { auth } = NextAuth(authConfig);

export default auth((req) => {
  const path = req.nextUrl.pathname;
  const s = req.auth as unknown as { kind?: string } | null;
  if (path.startsWith("/platform") && !path.startsWith("/platform/login") && s?.kind !== "platform")
    return NextResponse.redirect(new URL("/platform/login", req.nextUrl.origin));
  if ((path.startsWith("/app") || path.startsWith("/till")) && s?.kind !== "tenant") return NextResponse.redirect(new URL("/login", req.nextUrl.origin));
  return NextResponse.next();
});

export const config = { matcher: ["/app/:path*", "/till/:path*", "/platform/:path*"] };
