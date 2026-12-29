import { actions, ModelError, readModel, type LocalModel } from "./local";

// Keep asset requests same-origin and independent of user-supplied manifests.
const root = "/companions/miku/";
async function asset(path: string) {
  const response = await fetch(root + path, { mode: "same-origin" });
  if (!response.ok)
    throw new ModelError("内置模型未能加载，请重试或选择其他模型。");
  const file = new File([await response.blob()], path.split("/").at(-1)!);
  return Object.defineProperty(file, "webkitRelativePath", { value: path });
}

let loading: Promise<LocalModel> | undefined;
export function builtinMiku() {
  if (!loading)
    loading = (async () => {
      const { loadCore } = await import("./render");
      await loadCore();
      const entry = await asset("miku.model3.json");
      const paths = [
        "miku.moc3",
        "miku.physics3.json",
        "模型使用说明.txt",
        ...Object.values(actions).map((name) => name + ".exp3.json"),
        ...Array.from(
          { length: 6 },
          (_, i) => "miku.4096/texture_0" + i + ".png",
        ),
      ];
      const model = await readModel([
        entry,
        ...(await Promise.all(paths.map(asset))),
      ]);
      return { ...model, name: "Miku", builtin: true };
    })().catch((error) => {
      loading = undefined;
      throw error;
    });
  return loading;
}
