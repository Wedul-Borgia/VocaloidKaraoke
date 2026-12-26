// Keep IPADIC decompression and tokenization off the playback thread.
importScripts("./kuromoji/kuromoji.js");
const queue = [];
let tokenizer;
function read(text) {
  const words = tokenizer
    .tokenize(text)
    .map((t) => [
      t.surface_form,
      t.reading || "",
      t.basic_form || t.surface_form,
      t.pos || "",
      t.conjugated_form || "",
      t.conjugated_type || "",
    ]);
  self.postMessage({ text, words });
}
self.onmessage = ({ data }) => (tokenizer ? read(data) : queue.push(data));
self.kuromoji.builder({ dicPath: "./kuromoji/dict/" }).build((error, value) => {
  if (error) {
    self.postMessage({ failed: true });
    return;
  }
  tokenizer = value;
  queue.splice(0).forEach(read);
});
