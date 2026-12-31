import { readMotions } from "./motions.ts";
export const actions = {
  唱歌: "唱歌",
  比心: "比心",
  脸红: "脸红",
  前倾: "前倾",
  拿葱: "葱",
  Q版: "QQ人",
  水印: "水印",
} as const;
export type Action = keyof typeof actions;
export const reactions = ["比心", "脸红", "前倾", "拿葱"] as const;
export type Reaction = (typeof reactions)[number];
type Parameter = { Id: string; Value: number; Blend: "Add" };
export type Expressions = Partial<Record<Action, Parameter[]>>;
async function readExpressions(byPath: Map<string, File>, root: string) {
  const expressions: Expressions = {};
  for (const key of Object.keys(actions) as Action[]) {
    const file = byPath.get(root + actions[key] + ".exp3.json");
    if (!file || file.size > 65536) continue;
    try {
      const params = JSON.parse(await file.text()).Parameters;
      if (
        Array.isArray(params) &&
        params.length &&
        params.every(
          (p) =>
            p?.Blend === "Add" &&
            typeof p.Id === "string" &&
            Number.isFinite(p.Value),
        )
      )
        expressions[key] = params;
    } catch {
      /* An invalid optional expression must not prevent loading the model. */
    }
  }
  return expressions;
}
export class ModelError extends Error {}

export async function readModel(files: File[]) {
  const entries = files.filter((f) => f.name.endsWith(".model3.json"));
  if (entries.length !== 1)
    throw new ModelError("请选择只含一个 .model3.json 的已解压模型文件夹。");
  const entry = entries[0];
  const path = (f: File) => f.webkitRelativePath || f.name;
  const root = path(entry).slice(0, -entry.name.length);
  const byPath = new Map(files.map((f) => [path(f), f]));
  function local(ref: unknown, suffix: string) {
    if (
      typeof ref !== "string" ||
      !ref.endsWith(suffix) ||
      /[:\\]|^\/|(^|\/)\.\.(\/|$)/.test(ref)
    )
      throw new ModelError("模型只能引用文件夹内的本地资源。");
    const file = byPath.get(root + ref.replace(/^\.\//, ""));
    if (!file)
      throw new ModelError(
        "缺少模型文件「" + ref.split("/").pop() + "」，请检查目录。",
      );
    return file;
  }
  const json = JSON.parse(await entry.text());
  const refs = json?.FileReferences;
  if (
    !Array.isArray(refs?.Textures) ||
    !refs.Textures.length ||
    refs.Textures.length > 16
  )
    throw new ModelError("请选择含 1 到 16 张 PNG 贴图的 Cubism 模型。");
  const moc = local(refs.Moc, ".moc3");
  if ((await moc.slice(0, 4).text()) !== "MOC3")
    throw new ModelError("模型数据无效，请检查 .moc3 文件。");
  const textures: File[] = refs.Textures.map((name: unknown) =>
    local(name, ".png"),
  );
  const physics = refs.Physics
    ? local(refs.Physics, ".physics3.json")
    : undefined;
  const expressions = await readExpressions(byPath, root);
  const notes = byPath.get(root + "模型使用说明.txt");
  const credits = (await notes?.slice(0, 1024).text())
    ?.match(/^人物(?:绘制|建模)[：:].{1,32}$/gm)
    ?.join(" · ");
  // Retain only the files used by this preview. Never pass user URLs to a network loader.
  return {
    token: crypto.randomUUID(),
    moc,
    textures,
    physics,
    expressions,
    motions: await readMotions(byPath, root),
    credits,
    groups: json.Groups,
    name: entry.name.slice(0, -12),
  };
}

export type LocalModel = Awaited<ReturnType<typeof readModel>>;
export type Preview = { model: LocalModel; limit: number };
