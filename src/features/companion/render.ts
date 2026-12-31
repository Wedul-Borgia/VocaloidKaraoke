import type { VocalFrame } from "./performance";
import { ModelError, type Preview, type Action, type Reaction } from "./local";
import type {
  Cubism4InternalModel,
  Live2DModel,
} from "pixi-live2d-display/cubism4";
import type { Renderer, Texture } from "pixi.js";

import { coreSource, integrity } from "./core";

let core: Promise<void> | undefined;
export function loadCore() {
  if (!core)
    core = coreSource().then(src => new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.integrity = integrity;
      script.onload = () => { URL.revokeObjectURL(src); resolve(); };
      script.onerror = () => {
        core = undefined;
        URL.revokeObjectURL(src);
        script.remove();
        reject(
          new ModelError(
            "未能加载 Cubism Core，请在练歌伴侣面板导入官方 Web SDK。",
          ),
        );
      };
      document.head.append(script);
    })).catch(error => { core = undefined; throw error; });
  return core;
}

async function bitmap(file: File, limit: number) {
  const header = new DataView(await file.slice(0, 24).arrayBuffer());
  if (header.getUint32(0) !== 0x89504e47)
    throw new ModelError("模型贴图不是有效的 PNG。");
  const w = header.getUint32(16),
    h = header.getUint32(20);
  if (!w || !h || w > 8192 || h > 8192)
    throw new ModelError("模型贴图尺寸超出预览范围。");
  const scale = Math.min(1, limit / Math.max(w, h));
  return createImageBitmap(file, {
    premultiplyAlpha: "premultiply",
    resizeWidth: Math.max(1, Math.round(w * scale)),
    resizeHeight: Math.max(1, Math.round(h * scale)),
    resizeQuality: "high",
  });
}

export async function render(
  canvas: HTMLCanvasElement,
  { model, limit }: Preview,
  signal: AbortSignal,
  onReady: (bytes: number) => void,
  onError: (error: unknown) => void,
  performanceFrame: (now: number) => VocalFrame | undefined,
) {
  let renderer: Renderer | undefined;
  let avatar: Live2DModel<Cubism4InternalModel> | undefined;
  const textures: Texture[] = [];
  let frame = 0,
    observer: ResizeObserver | undefined,
    visibility: IntersectionObserver | undefined;
  function release() {
    cancelAnimationFrame(frame);
    observer?.disconnect();
    visibility?.disconnect();
    avatar?.destroy();
    for (const texture of textures) texture.destroy(true);
    renderer?.destroy(false);
  }
  signal.throwIfAborted();
  signal.addEventListener("abort", release, { once: true });
  const [pixi, live] = await Promise.all([
    import("pixi.js"),
    loadCore().then(() => import("pixi-live2d-display/cubism4")),
  ]);
  await live.cubism4Ready();
  signal.throwIfAborted();
  const settings = new live.Cubism4ModelSettings({
    Version: 3,
    url: "local/model.model3.json",
    Groups: model.groups,
    FileReferences: {
      Moc: model.moc.name,
      Textures: model.textures.map((f) => f.name),
    },
  });
  const runtime = live.Live2DFactory.findRuntime(settings)!;
  const [moc, physics] = await Promise.all([
    model.moc.arrayBuffer(),
    model.physics?.text().then(JSON.parse),
  ]);
  const { expressions } = model;
  signal.throwIfAborted();
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    stencil: true,
  });
  if (!gl) throw new ModelError("需要 WebGL 2，请检查浏览器硬件加速。");
  renderer = new pixi.Renderer({
    view: canvas,
    context: gl,
    backgroundAlpha: 0,
    resolution: Math.min(devicePixelRatio, 1.5),
  });
  canvas.addEventListener(
    "webglcontextlost",
    () => onError(new ModelError("图形设备连接中断，请重新加载伴侣。")),
    { signal },
  );
  let bytes = 0;
  // Decode one atlas at a time to bound peak memory. Keep original files untouched.
  for (const file of model.textures) {
    const image = await bitmap(file, limit);
    if (signal.aborted) {
      image.close();
      return;
    }
    try {
      // Full mip chain for smoother hair and linework at banner scale.
      bytes += (image.width * image.height * 4 * 4) / 3;
      const base = new pixi.BaseTexture(image, {
        mipmap: pixi.MIPMAP_MODES.ON,
        alphaMode: pixi.ALPHA_MODES.PMA,
      });
      textures.push(new pixi.Texture(base));
      renderer.texture.bind(base);
    } finally {
      image.close();
    }
  }
  const inner = runtime.createInternalModel(
    runtime.createCoreModel(moc),
    settings,
  ) as Cubism4InternalModel;
  const actor = (avatar = new live.Live2DModel<Cubism4InternalModel>({
    autoInteract: false,
    autoUpdate: false,
  }));
  actor.internalModel = inner;
  actor.textures = textures;
  actor.emit("modelLoaded", inner);
  if (physics) inner.physics = runtime.createPhysics(inner.coreModel, physics);
  const manager = inner.motionManager;
  const group = "Local";
  const motions = model.motions ?? [];
  manager.definitions[group] = motions.map(({file}) => ({File: file.name}));
  manager.motionGroups[group] = [];
  let request = 0;
  canvas.addEventListener("local-motion", async event => {
    const index = (event as CustomEvent<number>).detail;
    const serial = ++request;
    manager.stopAllMotions();
    delete canvas.dataset.motion;
    if (!motions[index]) return;
    try {
      const slots = manager.motionGroups[group]!;
      if (!slots[index]) {
        const data = JSON.parse(await motions[index].file.text());
        if (signal.aborted || serial !== request) return;
        slots[index] = manager.createMotion(data, group, manager.definitions[group]![index]);
      }
      if (await manager.startMotion(group, index, live.MotionPriority.FORCE))
        canvas.dataset.motion = String(index);
    } catch {
      canvas.dispatchEvent(new Event("motion-error"));
    }
  }, {signal});
  const view = renderer;
  const miku =
    model.name.toLowerCase() === "miku" && expressions.比心 && expressions.水印;
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    view.resize(w, h);
    actor.anchor.set(0.5, 0);
    if (miku) {
      // This model has a transparent gutter on the left and a full-length canvas.
      const height = Math.min(h * 0.95, 1.95 * w);
      actor.scale.set(height / inner.height);
      actor.position.set(w / 2 - height * 0.116, 0);
    } else {
      actor.scale.set(Math.min(w / inner.width, h / inner.height));
      actor.position.set(w / 2, 0);
    }
  }
  resize();
  observer = new ResizeObserver(resize);
  observer.observe(canvas);
  let action: Reaction | undefined;
  const weights = new Map<Reaction, number>();
  let dt = 0;
  let last = 0,
    next = 0,
    first = true,
    visible = true,
    reaction = -Infinity;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const active = () => visible && !document.hidden && !signal.aborted;
  function tick(now: number) {
    frame = 0;
    if (!active()) return;
    if (now >= next - 1) {
      try {
        const period = 1000 / (reduced.matches ? 12 : 30);
        next = now - next > period ? now + period : next + period;
        dt = last ? Math.min(75, now - last) : 16;
        actor.update(dt);
        last = now;
        view.render(actor);
        if (first) {
          first = false;
          onReady(bytes);
        }
      } catch (error) {
        onError(error);
        return;
      }
    }
    frame = requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(frame);
    last = next = 0;
    if (active()) frame = requestAnimationFrame(tick);
  }
  visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  });
  visibility.observe(canvas);
  document.addEventListener("visibilitychange", sync, { signal });
  canvas.addEventListener(
    "pointermove",
    (e) => {
      if (!reduced.matches)
        inner.focusController.focus(
          (e.offsetX / canvas.clientWidth - 0.5) * 1.4,
          (0.4 - e.offsetY / canvas.clientHeight) * 1.2,
        );
    },
    { signal },
  );
  canvas.addEventListener(
    "pointerleave",
    () => inner.focusController.focus(0, 0),
    { signal },
  );
  canvas.addEventListener(
    "companion-reaction",
    (event) => {
      action = (event as CustomEvent<Reaction>).detail;
      reaction = performance.now();
    },
    { signal },
  );
  function applyExpression(key: Action, weight = 1) {
    for (const param of expressions[key] ?? [])
      inner.coreModel.addParameterValueById(param.Id, param.Value * weight);
  }

  let mic = 0,
    leek = 0,
    tilt = 0,
    pitch = 0;
  function perform(frame: VocalFrame) {
    const { phase, mouth, sway, nod } = frame;
    const rhythm = Number(canvas.dataset.rhythm ?? 100) / 100;
    if (canvas.dataset.phase !== phase) canvas.dataset.phase = phase;
    const singing = phase === "sing";
    const blend = reduced.matches ? 1 : 1 - Math.exp(-dt / 65);
    mic += ((singing ? 1 : 0) - mic) * blend;
    leek += ((phase === "interlude" ? 1 : 0) - leek) * blend;
    if (mic > 0.001) applyExpression("唱歌", mic);
    if (leek > 0.001) applyExpression("拿葱", leek);
    const core = inner.coreModel;
    core.setParameterValueById("ParamMouthOpenY", mouth);
    if (!reduced.matches) {
      tilt += (sway * rhythm - tilt) * blend;
      pitch += (nod * rhythm - pitch) * blend;
      core.addParameterValueById("ParamAngleZ", tilt * 5);
      core.addParameterValueById("ParamBodyAngleX", tilt * 3.5);
      core.addParameterValueById("ParamAngleY", pitch * 3);
    }
  }
  inner.on("beforeModelUpdate", () => {
    if (canvas.dataset.watermark === "false") applyExpression("水印");
    if (canvas.dataset.mini === "true") applyExpression("Q版");
    const vocal = performanceFrame(performance.now());
    if (vocal) perform(vocal);
    else if (canvas.dataset.phase) {
      delete canvas.dataset.phase;
      mic = leek = tilt = pitch = 0;
    }
    if (canvas.dataset.voice !== undefined)
      inner.coreModel.setParameterValueById("ParamMouthOpenY", Number(canvas.dataset.voice));
    const age = performance.now() - reaction;
    if (action && age < 2400) {
      const weight = reduced.matches
        ? 1
        : Math.min(1, age / 220, (2400 - age) / 320);
      weights.set(action, weight);
    }
    for (const [key, value] of weights) {
      const weight =
        key === action
          ? age >= 2400
            ? 0
            : value
          : reduced.matches
            ? 0
            : Math.max(0, value - dt / 170);
      if (!weight) {
        weights.delete(key);
        continue;
      }
      weights.set(key, weight);
      applyExpression(key, weight);
    }
    // Keep the hair accessories within the canvas during the forward lean.
    if (miku)
      actor.y =
        view.screen.height *
        (0.01 +
          (canvas.dataset.mini === "true" ? 0.01 : 0.04) *
            (weights.get("前倾") ?? 0));
  });
  sync();
}
