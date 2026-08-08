/**
 * CORS headers, scoped to an allowlisted set of origins instead of "*".
 *
 * "*" was fine when the endpoint was an unauthenticated proxy that anyone could
 * call anyway; now that a valid session is required to get anywhere, a wildcard
 * origin just makes it easier for a malicious page to piggyback on a signed-in
 * user's browser session. `ALLOWED_ORIGINS` is a comma-separated env var; unset
 * falls back to "*" so local development and forks with no configured domain
 * don't break.
 */
export const buildCorsHeaders = (req: Request): HeadersInit => {
  const configured = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  const requestOrigin = req.headers.get("origin") ?? "";
  const allowOrigin =
    configured.length === 0
      ? "*"
      : configured.includes(requestOrigin)
        ? requestOrigin
        : configured[0];

  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type, x-access-code",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    vary: "origin"
  };
};
