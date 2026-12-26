import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import test from "node:test";
import ts from "typescript";

function checkModules(root, check) {
  for (const path of readdirSync(root, { recursive: true })) {
    if (!/\.(tsx?|mjs)$/.test(path)) continue;
    const file = resolve(root, path);
    const text = readFileSync(file, "utf8");
    const imports = ts.preProcessFile(text, true, true).importedFiles;
    for (const { fileName } of imports) {
      const target = fileName.startsWith(".")
        ? resolve(dirname(file), fileName)
        : fileName;
      assert.ok(check(target), `${path} → ${fileName}`);
    }
  }
}

test("业务模块只依赖业务层，客户端不加载服务端代码", () => {
  checkModules("src/domain", (target) =>
    target.startsWith(resolve("src/domain") + sep),
  );
  const clientOnly = (target) =>
    !target.startsWith(resolve("server") + sep) &&
    !target.startsWith(resolve("app/api") + sep) &&
    !target.startsWith("node:");
  checkModules("src", clientOnly);
});

test("外部服务实现不依赖 HTTP 适配器、Next.js 或 React", () => {
  checkModules(
    "server/services",
    (target) =>
      target.startsWith(resolve("server/services") + sep) ||
      target.startsWith("node:"),
  );
});
