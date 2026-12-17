import { NextRequest } from "next/server";
import { readBoundedBytes, refusalStatus } from "./boundedBody";

/**
 * The Auth.js POST endpoints (`/api/auth/callback/credentials`, `/signout`,
 * `/session`, …) are public route handlers. Next applies no body limit to
 * route handlers, and Auth.js reads the whole form before `authorize()` runs
 * the credentials schema — so without this, an unauthenticated client could
 * make the server buffer, trim, lowercase and regex-match an arbitrarily large
 * "email".
 *
 * Every legitimate Auth.js POST is a small form (CSRF token, email, password,
 * callback URL), far under {@link AUTH_MAX_BODY_BYTES}. The body is read under
 * that ceiling first, then handed to Auth.js unchanged as a fresh request.
 */
export const AUTH_MAX_BODY_BYTES = 8 * 1024;

export type AuthPostHandler = (request: NextRequest) => Promise<Response>;

export function boundedAuthPost(handler: AuthPostHandler, maxBytes = AUTH_MAX_BODY_BYTES): AuthPostHandler {
  return async (request) => {
    const body = await readBoundedBytes(request, maxBytes);
    if (!body.ok) return new Response(null, { status: refusalStatus(body.reason), headers: { "cache-control": "no-store" } });

    const headers = new Headers(request.headers);
    // The bytes are now in hand: describe them exactly, whatever framing the
    // client used to send them.
    headers.delete("transfer-encoding");
    headers.set("content-length", String(body.bytes.byteLength));
    return handler(new NextRequest(request.url, { method: request.method, headers, body: body.bytes }));
  };
}
