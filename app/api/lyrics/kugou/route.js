import { lyrics } from "../../../../server/http/request.mjs";
import { searchKugou } from "../../../../server/services/kugou.mjs";

export function GET(request) {
  return lyrics(request, searchKugou);
}
