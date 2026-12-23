import { NextResponse } from "next/server";
import { verifyAdminToken } from "@/lib/adminAuth";

export const EXTERNAL_REDIRECTS = {
  github:   "https://github.com/Messyginger0804",
  linkedin: "https://www.linkedin.com/in/dev-jc/",
  discord: "https://discordapp.com/users/1033153137923596379",
  jokes:    "https://chromewebstore.google.com/detail/fplggjklhidneilngfdodbbpkapamcld?utm_source=item-share-cb",
};

export const INTERNAL_REWRITES = {
  software:  "/",
  about:     "/about",
  portfolio: "/portfolio",
  portfili:  "/portfolio",
  contact:   "/contact",
  blogs:     "/blogs",
  jokes:     "/jokes",
};

const SITE_ORIGIN = "https://www.byjc.dev";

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

// Route handlers that export only GET and are stored on demand (generateStaticParams returns nothing). Next stores
// under the path whatever such a route answers, also its own 405 or 204 to another method, and no purge removes that.
// So only GET and HEAD of `path` reach the route, and the proxy answers the rest of `root` and everything under it.
// A new stored route is one line here and one matcher entry below (proxy.test.js fails without them).
export const STORED_ROUTES = [
  { path: "/feed.xml", root: "/feed.xml" },
  { path: "/sitemap.xml", root: "/sitemap.xml" },
  { path: "/api/jokes/deck/1", root: "/api/jokes/deck" },
];

// The answers to other methods are those Next gives for a route with only GET that is not stored.
function guardStoredRoute(req, { path }) {
  const { pathname } = req.nextUrl;
  if (pathname !== path) {
    const init = { status: 404, headers: { "Cache-Control": "no-store" } };
    return path.startsWith("/api/")
      ? NextResponse.json({ error: "Not found" }, init)
      : new NextResponse("Not found", init);
  }
  switch (req.method) {
    case "GET":
    case "HEAD":
      return NextResponse.next();
    case "OPTIONS":
      return new NextResponse(null, { status: 204, headers: { Allow: "GET, HEAD, OPTIONS" } });
    case "POST":
    case "PUT":
    case "PATCH":
    case "DELETE":
      return new NextResponse(null, { status: 405 });
    default:
      return new NextResponse(null, { status: 400 });
  }
}

// /blogs is an optional catch-all (src/app/blogs/[[...index]]), so a path two or more levels deep reaches that page
// and would be stored as its own 404. Nothing lives there, so the proxy answers and nothing is stored.
// The router matches the path as sent, but Next.js hands the proxy a changed one: it cuts off a final `.rsc` and then
// resolves a `..` that was in front of it (`/blogs/a/.rsc` arrives as `/blogs/a/`, `/blogs/a/...rsc` as `/blogs/`).
// Only the last segment changes, so a deeper path never arrives as `/blogs/<one segment>`: everything else is refused.
const BELOW_A_POST = /^\/blogs\/(?![^/]+$)/;
// What a segment prefetch of a post is called inside Vercel. Elsewhere it arrives as a header on the post's URL, and
// a request for such a path would be stored like any other. The names are Next.js's own and may change, and a 404
// would break the click on a post, so on Vercel any name of any depth passes: a stored entry for a made-up one does less
// harm. Next's router takes the form only with a final `.rsc` (build-complete.js). The proxy never sees that ending, so a
// path sent without it passes too. A limit on names or depth would not bound the entries: the slug in front is free.
const SEGMENT_PREFETCH = /^\/blogs\/[^/]+\.segments\/.+\.segment(\.rsc)?$/;

export async function proxy(req) {
  const { pathname } = req.nextUrl;

  if (pathname.startsWith("/admin")) {
    return handleAdminAuth(req);
  }

  // `root` itself counts only when it is the stored path: /api/jokes/deck is answered by another route.
  const stored = STORED_ROUTES.find(({ path, root }) => pathname === path || pathname.startsWith(`${root}/`));
  if (stored) return guardStoredRoute(req, stored);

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
  // A file name is passed through on every host, so it is checked here too; other paths of a handled subdomain redirect.
  const redirects = sub === "resume" || Object.hasOwn(EXTERNAL_REDIRECTS, sub) || Object.hasOwn(INTERNAL_REWRITES, sub);
  if (BELOW_A_POST.test(p) && (isAsset || !redirects) && !(process.env.VERCEL && SEGMENT_PREFETCH.test(p))) {
    return new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  }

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

// Runs on /admin, below a post and on the stored routes above everywhere, and on other pages only for the subdomains handled above, so
// public pages come straight from the cache. Next reads this at build time: it has to be literal, so the host names
// repeat the two tables plus `resume` (proxy.test.js compares them). The host pattern is the "more than two labels" rule of proxy()
// for every name DNS can hold (no empty labels).
export const config = {
  matcher: [
    "/(admin.*)",
    "/feed.xml/:path*",
    "/sitemap.xml/:path*",
    "/api/jokes/deck/:path+",
    "/blogs/:slug/:rest+",
    {
      source: "/((?!_next/|api/|.*\\..*).*)",
      has: [{ type: "host", value: "(github|linkedin|discord|jokes|software|about|portfolio|portfili|contact|blogs|resume)\\.[^.]+\\..+" }],
    },
    {
      source: "/",
      has: [{ type: "host", value: "(github|linkedin|discord|jokes|software|about|portfolio|portfili|contact|blogs|resume)\\.[^.]+\\..+" }],
    },
  ],
};
