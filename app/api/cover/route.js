import { videoCover } from "../../../server/services/cover-server.mjs";
import { localQuery, deadline } from "../../../server/http/request.mjs";

export async function GET(request) {
  const key = localQuery(request, "key");
  if (!key) return new Response(null, { status: 400 });
  try {
    const { type, buffer } = await videoCover(key, deadline(request, 8500));
    return new Response(buffer, {
      headers: {
        "Content-Type": type,
        "Cache-Control": "private, max-age=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response(null, { status: 502 });
  }
}
