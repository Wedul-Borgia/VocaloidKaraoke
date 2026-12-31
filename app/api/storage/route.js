import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, stat, unlink } from "node:fs/promises";
import { resolve } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { asset, database } from "../../../server/services/database.mjs";
import { fullBackup } from "../../../server/services/fullBackup.mjs";
import {
  backupSettings,
  startScheduler,
} from "../../../server/services/backupSchedule.mjs";
import { validate } from "../../../src/domain/model.ts";

export const runtime = "nodejs";
const headers = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};
export async function POST(request) {
  const host = request.headers.get("host");
  if (
    !/^(localhost|127\.0\.0\.1):\d+$/.test(host) ||
    request.headers.get("origin") !== "http://" + host ||
    request.headers.get("x-uta-local") !== "1"
  )
    return new Response(null, { status: 403 });
  const root = resolve(process.env.UTA_DATA_DIR || "data");
  try {
    const type = request.headers.get("content-type");
    if (type === "application/octet-stream") {
      const bucket = request.headers.get("x-uta-bucket");
      const id = randomUUID(),
        path = asset(root, bucket, id);
      const size = Number(request.headers.get("content-length"));
      if (
        !request.body ||
        !Number.isSafeInteger(size) ||
        size <= 0 ||
        size > 4294967296
      )
        return new Response(null, { status: 413 });
      await mkdir(resolve(root, bucket), { recursive: true });
      const hash = createHash("sha256");
      try {
        await pipeline(
          Readable.fromWeb(request.body),
          new Transform({
            transform(chunk, _encoding, done) {
              hash.update(chunk);
              done(null, chunk);
            },
          }),
          createWriteStream(path, { flags: "wx" }),
        );
        if ((await stat(path)).size !== size) throw Error("size");
      } catch (error) {
        await unlink(path).catch(() => {});
        throw error;
      }
      return Response.json({ id, sha256: hash.digest("hex") }, { headers });
    }
    if (type !== "application/json" || !request.body)
      return new Response(null, { status: 400 });
    let text = "";
    for await (const chunk of request.body.pipeThrough(
      new TextDecoderStream(),
    )) {
      text += chunk;
      if (text.length > 128 * 1024 * 1024)
        return new Response(null, { status: 413 });
    }
    const input = JSON.parse(text);
    if (input.op === "scheduleGet" || input.op === "scheduleSet") {
      const settings = backupSettings(root, input);
      if (settings.frequency !== "off" && !globalThis.utaBackupTimer)
        startScheduler();
      return Response.json(settings, { headers });
    }
    if (
      ["fullCreate", "fullList", "fullRestore", "fullVerify"].includes(input.op)
    )
      return Response.json(
        await fullBackup(root, input, validate, request.signal),
        { headers },
      );
    if (input.op === "file") {
      const path = asset(root, input.bucket, input.id);
      const { size } = await stat(path);
      return new Response(Readable.toWeb(createReadStream(path)), {
        headers: {
          ...headers,
          "Content-Type": "application/octet-stream",
          "Content-Length": String(size),
        },
      });
    }
    return Response.json(
      await database(root, input, validate, request.signal),
      { headers },
    );
  } catch (e) {
    return Response.json(
      { error: "storage" },
      {
        headers,
        status:
          e.message === "conflict" ? 409 : e.message === "input" ? 400 : 500,
      },
    );
  }
}
