// Next.js dispatches methods. Keep origin and payload checks at the HTTP boundary.
const localHost = /^(127\.0\.0\.1|localhost)(:\d+)?$/;
const headers = { "Cache-Control": "no-store" };

export function deadline(request, ms) {
  return AbortSignal.any([request.signal, AbortSignal.timeout(ms)]);
}

export function localQuery(request, name) {
  if (
    !localHost.test(request.headers.get("host")) ||
    request.headers.get("sec-fetch-site") === "cross-site"
  )
    return null;
  return new URL(request.url).searchParams.get(name);
}

export async function lyrics(request, lookup) {
  const q = localQuery(request, "q")?.trim();
  if (!q || q.length > 120) return Response.json({}, { status: 400, headers });
  try {
    const rows = await lookup(q, deadline(request, 11500));
    return Response.json(rows, { headers });
  } catch {
    return Response.json({}, { status: 502, headers });
  }
}

async function readInput(request) {
  if (!request.body) throw Error("input");
  let body = "";
  // Bound the decoded input while streaming, including requests without Content-Length.
  for await (const chunk of request.body.pipeThrough(new TextDecoderStream())) {
    body += chunk;
    if (body.length > 120000) throw Error("input");
  }
  return JSON.parse(body);
}

export async function localPost(request, execute) {
  const host = request.headers.get("host");
  if (
    !localHost.test(host) ||
    !host.includes(":") ||
    request.headers.get("origin") !== "http://" + host ||
    request.headers.get("content-type") !== "application/json"
  )
    return Response.json({}, { status: 403, headers });

  try {
    return Response.json(await execute(await readInput(request)), { headers });
  } catch (e) {
    const error =
      e.name === "TimeoutError"
        ? "timeout"
        : ["balance", "key", "limit", "input", "format"].includes(e.message)
          ? e.message
          : "provider";
    return Response.json({ error }, { status: 502, headers });
  }
}
