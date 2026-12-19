import { NextResponse, type NextRequest } from "next/server";
import { createProxyClient } from "@/utils/supabase/proxy-client";
import { AUTHENTICATED_PATH, PUBLIC_PATH } from "@/utils/routes";
import { unauthenticated } from "@/utils/api-envelope";

function withCookies(target: NextResponse, source: NextResponse): NextResponse {
  source.cookies.getAll().forEach((cookie) => target.cookies.set(cookie));
  return target;
}

export async function proxy(request: NextRequest) {
  const { supabase, getResponse } = createProxyClient(request);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const isApi = pathname.startsWith("/api/");
  const isLogin = pathname === PUBLIC_PATH.LOGIN;

  if (!user) {
    if (isApi) {
      const denied = unauthenticated();
      const requestId = denied.headers.get("X-Request-Id") ?? "";
      const body: unknown = await denied.json();
      const deniedResponse = NextResponse.json(body, {
        status: 401,
        headers: { "X-Request-Id": requestId },
      });
      return withCookies(deniedResponse, getResponse());
    }
    if (!isLogin) {
      const url = request.nextUrl.clone();
      url.pathname = PUBLIC_PATH.LOGIN;
      url.search = "";
      return withCookies(NextResponse.redirect(url), getResponse());
    }
  } else if (isLogin) {
    const url = request.nextUrl.clone();
    url.pathname = AUTHENTICATED_PATH.EQUIPMENT;
    url.search = "";
    return withCookies(NextResponse.redirect(url), getResponse());
  }

  return getResponse();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
