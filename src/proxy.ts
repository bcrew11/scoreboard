import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PATHS = ["/login", "/admin/login", "/auth", "/setup", "/manifest.webmanifest", "/sw.js", "/offline"];

/**
 * Refreshes the Supabase session cookie on every request (so installed iPhone
 * apps stay signed in) and sends signed-out visitors to the login page.
 * Authorization itself is enforced on the server and by row-level security.
 */
export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const path = request.nextUrl.pathname;
  if (!url || !key) {
    return path.startsWith("/setup") ? NextResponse.next() : NextResponse.redirect(new URL("/setup", request.url));
  }
  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
      },
    },
  });
  const { data } = await supabase.auth.getUser();
  if (!data.user && !PUBLIC_PATHS.some((p) => path === p || path.startsWith(p + "/"))) {
    const login = new URL(path.startsWith("/admin") ? "/admin/login" : "/login", request.url);
    if (path !== "/") login.searchParams.set("next", path + request.nextUrl.search);
    return NextResponse.redirect(login);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/|apple-touch-icon.png|.*\\.(?:svg|png|jpg|webp)$).*)"],
};
