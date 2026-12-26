import { detect, createDetector } from "../../domain/alignment/onsets.ts";
let stream: ReturnType<typeof createDetector> | undefined;
self.onmessage = ({ data }) => {
  if (data.start) {
    stream = createDetector(data.start);
    return;
  }
  if (data.chunk) {
    stream!.append(data.chunk);
    return;
  }
  const features = data.finish
    ? stream!.finish()
    : detect(data, (progress) => self.postMessage({ progress }));
  self.postMessage({ features });
};
