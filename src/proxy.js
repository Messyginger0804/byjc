import { NextResponse } from "next/server";
import { verifyAdminToken } from "@/lib/adminAuth";

const EXTERNAL_REDIRECTS = {
  github:   "https://github.com/Messyginger0804",
  linkedin: "https://www.linkedin.com/in/dev-jc/",
  discord: "https://discordapp.com/users/1033153137923596379",
  jokes:    "https://chromewebstore.google.com/detail/fplggjklhidneilngfdodbbpkapamcld?utm_source=item-share-cb",
};

const INTERNAL_REWRITES = {
  software:  "/",
  about:     "/about",
  portfolio: "/portfolio",
  portfili:  "/portfolio",
  contact:   "/contact",
  blogs:     "/blogs",
  jokes:     "/jokes",
};

const SITE_ORIGIN = "https://byjc.dev";

// Build the target from parts so the host can never change: leading slashes are
// collapsed (a "//host" path would otherwise be read as a protocol-relative URL)
// and path and query are set separately on a URL with the fixed origin.
function siteUrl(path, search = "") {
  const dest = new URL(SITE_ORIGIN);
  dest.pathname = `/${String(path).replace(/^\/+/, "")}`;
  dest.search = search;
  return dest;
}

async function handleAdminAuth(req) {
  const { pathname } = req.nextUrl;
  if (pathname === "/admin/login") return NextResponse.next();

  const token = req.cookies.get("admin_session")?.value;
  if (!token) {
    return NextResponse.redirect(new URL("/admin/login", req.url));
  }

  try {
    await verifyAdminToken(token);
    return NextResponse.next();
  } catch {
    return NextResponse.redirect(new URL("/admin/login", req.url));
  }
}

export async function proxy(req) {
  const { pathname } = req.nextUrl;

  if (pathname.startsWith("/admin")) {
    return handleAdminAuth(req);
  }

  const url = req.nextUrl;
  const host = req.headers.get("host") || "";
  const sub = host.split(".").length > 2 ? host.split(".")[0] : "";

  const p = url.pathname;
  const isAsset =
    p.startsWith("/_next/") ||
    p.startsWith("/api/") ||
    p.startsWith("/favicon") ||
    p.startsWith("/icons") ||
    p.startsWith("/images") ||
    /\.[a-zA-Z0-9]+$/.test(p);
  if (isAsset) return NextResponse.next();

  if (sub === "resume") {
    if (p === "/") {
      const dest = siteUrl("/resume", url.search);
      return NextResponse.redirect(dest, { status: 302 });
    }
    const dest = siteUrl(p, url.search);
    return NextResponse.redirect(dest, { status: 308 });
  }

  if (EXTERNAL_REDIRECTS[sub]) {
    return NextResponse.redirect(EXTERNAL_REDIRECTS[sub], { status: 308 });
  }

  if (INTERNAL_REWRITES[sub]) {
    if (p !== "/") {
      const dest = siteUrl(p, url.search);
      return NextResponse.redirect(dest, { status: 308 });
    }

    const next = url.clone();
    next.pathname = INTERNAL_REWRITES[sub];
    return NextResponse.rewrite(next);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/|api/|.*\\..*).*)", "/"],
};