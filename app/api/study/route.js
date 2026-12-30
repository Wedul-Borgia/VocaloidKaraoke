import { localPost, deadline } from "../../../server/http/request.mjs";
import {
  analyze,
  deepRead,
  companionChat,
} from "../../../server/services/study-server.mjs";

export function POST(request) {
  return localPost(request, async (input) => {
    if (input.mode === "companionChat")
      return companionChat(input, deadline(request, 60000));
    if (input.mode === "deepRead") {
      return { result: await deepRead(input, deadline(request, 600000)) };
    }
    return { items: await analyze(input, deadline(request, 120000)) };
  });
}
