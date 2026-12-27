import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseEnv } from "./env";
import { safeReturnPath } from "@/lib/auth/redirects";
import { REQUEST_ID_HEADER, resolveRequestId } from "../backend/request";

const AUTH_PAGES = [
  "/login",
  "/signup",
  "/forgot-password",
  "/verify",
];

function isPublicPath(pathname: string) {
  if (pathname.startsWith("/auth/")) return true;
  if (pathname === "/api/public-control") return true;
  if (pathname === "/api/health" || pathname === "/api/ready") return true;
  return AUTH_PAGES.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

function copySessionCookies(from: NextResponse, to: NextResponse) {
  from.cookies.getAll().forEach((cookie) => {
    to.cookies.set(cookie);
  });
  for (const header of ["cache-control", "expires", "pragma", REQUEST_ID_HEADER]) {
    const value = from.headers.get(header);
    if (value) to.headers.set(header, value);
  }
  return to;
}

export async function updateSession(request: NextRequest) {
  const requestId = resolveRequestId(request);
  request.headers.set(REQUEST_ID_HEADER, requestId);
  const { url, key, configured } = getSupabaseEnv();
  let supabaseResponse = NextResponse.next({ request });
  supabaseResponse.headers.set(REQUEST_ID_HEADER, requestId);

  if (!configured) {
    return supabaseResponse;
  }

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({ request });
        supabaseResponse.headers.set(REQUEST_ID_HEADER, requestId);
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
        Object.entries(headers).forEach(([headerKey, value]) => {
          supabaseResponse.headers.set(headerKey, value);
        });
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims);
  const { pathname } = request.nextUrl;
  const code = request.nextUrl.searchParams.get("code");

  if (code && pathname !== "/auth/callback") {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/auth/callback";
    const safeNext = safeReturnPath(request.nextUrl.searchParams.get("next"));
    redirectUrl.searchParams.set("next", safeNext);
    return copySessionCookies(supabaseResponse, NextResponse.redirect(redirectUrl));
  }

  if (!signedIn && !isPublicPath(pathname) && !pathname.startsWith("/api/")) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/login";
    redirectUrl.searchParams.set("next", pathname);
    return copySessionCookies(supabaseResponse, NextResponse.redirect(redirectUrl));
  }

  if (signedIn && AUTH_PAGES.includes(pathname)) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/";
    redirectUrl.search = "";
    return copySessionCookies(supabaseResponse, NextResponse.redirect(redirectUrl));
  }

  if (!signedIn && pathname.startsWith("/api/") && !isPublicPath(pathname)) {
    return copySessionCookies(
      supabaseResponse,
      NextResponse.json(
        {
          error: {
            code: "unauthorized",
            message: "Sign in required.",
            retryable: false,
            requestId,
          },
        },
        { status: 401, headers: { [REQUEST_ID_HEADER]: requestId } },
      ),
    );
  }

  return supabaseResponse;
}
