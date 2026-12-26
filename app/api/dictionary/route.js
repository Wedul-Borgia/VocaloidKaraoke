import { localPost, deadline } from "../../../server/http/request.mjs";
import { lookupWord } from "../../../server/services/study-server.mjs";

export function POST(request) {
  return localPost(request, async ({ base, source }) => ({
    entry: await lookupWord(base, deadline(request, 8000), fetch, source),
  }));
}
