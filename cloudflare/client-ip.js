// LP6 change B (docs/build/LP6.md, docs/decisions.md D-015): the visitor's
// address, as Cloudflare's edge saw it.
//
// src/server.js trusts one hop ("trust proxy" 1), so req.ip is the last
// X-Forwarded-For entry, and that is the address every rate limiter keys on.
// A visitor can send any X-Forwarded-For they like, so the Worker drops it and
// writes CF-Connecting-IP, which the edge sets and the visitor cannot, in its
// place. Without this, a visitor could choose their own rate-limit bucket.
"use strict";

// Returns a new Request with the same method, URL, headers and body, except
// that X-Forwarded-For is removed and, if the request has CF-Connecting-IP,
// set to exactly that value.
function forApp(request) {
  const headers = new Headers(request.headers);
  headers.delete("X-Forwarded-For");
  const edgeAddress = request.headers.get("CF-Connecting-IP");
  if (edgeAddress !== null) headers.set("X-Forwarded-For", edgeAddress);
  return new Request(request, { headers });
}

module.exports = { forApp };
