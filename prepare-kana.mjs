import {
  copyFileSync,
  readFileSync,
  writeFileSync,
  readdirSync,
  mkdirSync,
} from "node:fs";
copyFileSync("node_modules/node-unrar-js/esm/js/unrar.wasm", "public/unrar.wasm");
const source = "node_modules/kuromoji/";
const target = "public/kuromoji/";
mkdirSync(target + "dict", { recursive: true });
// Vite sets Content-Encoding on .gz. Kuromoji needs compressed bytes, so
// serve the same dictionary as binary files and adapt the bundled loader.
for (const file of readdirSync(source + "dict")) {
  if (file.endsWith(".dat.gz"))
    copyFileSync(
      source + "dict/" + file,
      target + "dict/" + file.replace(".dat.gz", ".bin"),
    );
}
const js = readFileSync(source + "build/kuromoji.js", "utf8");
writeFileSync(
  target + "kuromoji.js",
  "// Modified dictionary paths for static serving (.dat.gz -> .bin)\n" +
    js.replaceAll(".dat.gz", ".bin"),
);
for (const file of ["LICENSE-2.0.txt", "NOTICE.md"])
  copyFileSync(source + file, target + file);
