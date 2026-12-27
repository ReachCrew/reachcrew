const UPSTREAM = "https://wandering-salad-8281.reachcrew-bb1.workers.dev";

export async function onRequest({ request }) {
  const incoming = new URL(request.url);
  const browserOrigin = request.headers.get("Origin");
  // Email Centre runs on both its stable Pages alias and unique deployment URLs.
  // Accept only same-origin requests served from a ReachCrew Pages hostname.
  const isReachCrewPagesHost =
    incoming.hostname === "reachcrew.pages.dev" ||
    incoming.hostname.endsWith(".reachcrew.pages.dev");
  if (browserOrigin && (browserOrigin !== incoming.origin || !isReachCrewPagesHost)) {
    return Response.json({ success: false, message: "Email Centre origin not allowed." }, { status: 403 });
  }
  const allowed = new Set(["GET", "POST", "PUT", "OPTIONS"]);
  if (!allowed.has(request.method)) {
    return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, POST, PUT, OPTIONS" } });
  }

  // Fixed upstream host: this is a narrow API proxy, not an open proxy.
  const upstreamUrl = UPSTREAM + incoming.pathname + incoming.search;
  const headers = new Headers(request.headers);
  headers.delete("host");
  // This request is now a server-to-server hop from the validated Pages proxy.
  // Do not forward the browser Origin; the Worker accepts trusted proxy requests
  // without an Origin header and the browser was checked above.
  headers.delete("origin");
  headers.delete("cf-connecting-ip");
  headers.delete("cf-ray");

  const init = {
    method: request.method,
    headers,
    redirect: "manual"
  };
  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = request.body;
  }

  try {
    const upstream = await fetch(upstreamUrl, init);
    const responseHeaders = new Headers(upstream.headers);
    // The browser sees this response as coming from reachcrew.pages.dev.
    // Set-Cookie is intentionally passed through so the session cookie is
    // stored for this same-origin host and sent back through this proxy.
    responseHeaders.delete("access-control-allow-origin");
    responseHeaders.delete("access-control-allow-credentials");
    responseHeaders.delete("access-control-allow-headers");
    responseHeaders.delete("access-control-allow-methods");
    responseHeaders.delete("access-control-max-age");
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders
    });
  } catch {
    return Response.json({ success: false, error: "Email Centre service temporarily unavailable." }, { status: 502 });
  }
}
