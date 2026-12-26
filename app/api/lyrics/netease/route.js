import { lyrics } from "../../../../server/http/request.mjs";
import { search } from "../../../../server/services/music-server.mjs";

export function GET(request) {
  return lyrics(request, search);
}
