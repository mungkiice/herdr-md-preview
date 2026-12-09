import { div, image } from "gpui-kit";
import { v_flex, h_flex, TextView } from "gpui-base";
import { exec, writeTextFile, appHome, checking, settings, window } from "herdr";

const CACHE = "data/md-preview";
const assets = globalThis[Symbol.for("herdr.mdPreview.assets.v1")] ??= new Map();
const queue = globalThis[Symbol.for("herdr.mdPreview.queue.v1")] ??= { items: [], running: false, listeners: new Set() };

export const isMarkdown = (path) => /\.(md|markdown|mdx|mkd)$/i.test(path ?? "");

function hash(text) {
  let a = 0x811c9dc5, b = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x85ebca6b) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)/;
const IMAGE = /^\s*!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)\s*$/;

export function segments(text) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n"), out = [];
  let buf = [], bufStart = 1, fence = null;
  const flush = () => {
    if (buf.length && buf.some((l) => l.trim())) out.push({ kind: "text", start: bufStart, text: buf.join("\n") });
    buf = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], n = i + 1;
    if (fence) {
      if (fence.mermaid) {
        if (new RegExp(`^ {0,3}${fence.mark[0]}{${fence.mark.length},}\\s*$`).test(line)) {
          out.push({ kind: "mermaid", start: fence.start, end: n, source: fence.body.join("\n") });
          fence = null; bufStart = n + 1;
        } else fence.body.push(line);
        continue;
      }
      if (new RegExp(`^ {0,3}${fence.mark[0]}{${fence.mark.length},}\\s*$`).test(line)) fence = null;
      buf.push(line);
      continue;
    }
    const open = FENCE.exec(line);
    if (open) {
      if (open[2].toLowerCase() === "mermaid") {
        flush();
        fence = { mark: open[1], mermaid: true, start: n, body: [] };
      } else {
        if (!buf.length) bufStart = n;
        fence = { mark: open[1], mermaid: false };
        buf.push(line);
      }
      continue;
    }
    const img = IMAGE.exec(line);
    if (img && !/^[a-z][a-z0-9+.-]*:/i.test(img[2])) {
      flush();
      out.push({ kind: "image", start: n, end: n, alt: img[1], src: decodeURIComponent(img[2].split("#")[0].split("?")[0]), text: line });
      bufStart = n + 1;
      continue;
    }
    if (!buf.length) bufStart = n;
    buf.push(line);
  }
  if (fence?.mermaid) {
    out.push({ kind: "text", start: fence.start, text: ["```mermaid", ...fence.body].join("\n") });
  }
  flush();
  for (const s of out) if (s.kind === "text") s.end = s.start + s.text.split("\n").length - 1;
  return out;
}

function ranges(segment, changed) {
  if (!changed?.size) return [];
  const lines = segment.text.split("\n"), out = [];
  let offset = 0, open = null;
  for (let i = 0; i < lines.length; i++) {
    const end = offset + lines[i].length;
    if (changed.has(segment.start + i) && lines[i].trim()) {
      if (open && open.end + 1 >= offset) open.end = end;
      else { open = { start: offset, end }; out.push(open); }
    }
    offset = end + 1;
  }
  return out;
}

const touched = (s, changed) => {
  if (!changed?.size) return false;
  for (let n = s.start; n <= s.end; n++) if (changed.has(n)) return true;
  return false;
};

async function dimensions(path) {
  if (window()?.platform !== "macos") return null;
  const r = await exec("sips", ["-g", "pixelWidth", "-g", "pixelHeight", path]).catch(() => null);
  const w = /pixelWidth:\s*(\d+)/.exec(r?.stdout ?? ""), h = /pixelHeight:\s*(\d+)/.exec(r?.stdout ?? "");
  return w && h ? { w: +w[1], h: +h[1] } : null;
}

async function ensureDir() {
  if (queue.dirReady) return;
  const r = await exec("mkdir", ["-p", `${appHome()}/${CACHE}`]);
  if (r.code !== 0) throw new Error(r.stderr || "Cannot create the preview cache");
  queue.dirReady = true;
}

async function renderMermaid(item) {
  const home = appHome(), base = `${CACHE}/${item.id}`;
  const png = `${home}/${base}.png`;
  const have = await exec("test", ["-s", png]);
  if (have.code !== 0) {
    await writeTextFile(`${home}/${base}.mmd`, item.source, null).catch(async () => {
      await exec("rm", ["-f", `${home}/${base}.mmd`]);
      await writeTextFile(`${home}/${base}.mmd`, item.source, null);
    });
    const r = await exec("mmdc", ["-i", `${home}/${base}.mmd`, "-o", png, "-t", item.dark ? "dark" : "default", "-b", "transparent", "-s", "2", "-q"], { timeout: 60000 })
      .catch((e) => ({ code: -1, stderr: String(e) }));
    await exec("rm", ["-f", `${home}/${base}.mmd`]).catch(() => null);
    if (r.code !== 0) {
      const missing = /not found|No such file|ENOENT|cannot start/i.test(r.stderr ?? "");
      throw new Error(missing ? "mmdc not found. Install it: brew install mermaid-cli" : (r.stderr || "mmdc failed").trim().split("\n").slice(-3).join(" "));
    }
  }
  return { path: `${base}.png`, abs: png, size: await dimensions(png), scale: 2 };
}

async function copyImage(item) {
  const ext = (/\.([a-z0-9]+)$/i.exec(item.src)?.[1] ?? "png").toLowerCase();
  const rel = `${CACHE}/${item.id}.${ext}`, abs = `${appHome()}/${rel}`;
  const r = await exec("cp", ["-f", item.src, abs]);
  if (r.code !== 0) throw new Error(`Cannot read image ${item.src}`);
  return { path: rel, abs, size: ext === "svg" ? null : await dimensions(abs), scale: 1 };
}

async function drain() {
  if (queue.running) return;
  queue.running = true;
  try {
    while (queue.items.length) {
      const item = queue.items.shift(), entry = assets.get(item.id);
      try {
        await ensureDir();
        Object.assign(entry, { state: "ok" }, item.kind === "mermaid" ? await renderMermaid(item) : await copyImage(item));
      } catch (e) {
        Object.assign(entry, { state: "error", error: String(e?.message ?? e) });
      }
      for (const wake of queue.listeners) wake();
    }
  } finally { queue.running = false; }
}

function request(item) {
  let entry = assets.get(item.id);
  if (!entry || (entry.state === "error" && Date.now() - entry.at > 15000)) {
    entry = { state: "pending", at: Date.now() };
    assets.set(item.id, entry);
    queue.items.push(item);
  }
  return entry;
}

export class MarkdownPreview {
  constructor(prefix) {
    this.prefix = prefix; this.parts = []; this.changed = null; this.removed = 0; this.fresh = false;
    this.wake = null;
  }

  set(text, { dir, on, changed, removed, fresh }, cx) {
    const dark = settings().dark !== false;
    this.parts = segments(text ?? "");
    this.changed = changed ?? null; this.removed = removed ?? 0; this.fresh = Boolean(fresh);
    this.on = on;
    if (checking()) return;
    const wanted = [];
    for (const p of this.parts) {
      if (p.kind === "mermaid") {
        p.id = "m" + hash(`${dark ? "d" : "l"}\n${p.source}`);
        wanted.push(request({ kind: "mermaid", id: p.id, source: p.source, dark }));
      } else if (p.kind === "image") {
        if (on) { p.id = null; continue; }
        const abs = p.src.startsWith("/") ? p.src : `${dir}/${p.src}`;
        p.id = "i" + hash(abs);
        p.abs = abs;
        wanted.push(request({ kind: "image", id: p.id, src: abs }));
      }
    }
    if (wanted.some((e) => e.state === "pending") && cx) {
      cx.spawn(async (cx) => {
        let done = false;
        const wake = () => { done = true; };
        queue.listeners.add(wake);
        try {
          drain();
          while (wanted.some((e) => e.state === "pending")) {
            await cx.sleep(150);
            if (done) { done = false; cx.notify(); }
          }
          cx.notify();
        } finally { queue.listeners.delete(wake); }
      });
    }
  }

  clear() { this.parts = []; this.changed = null; this.removed = 0; this.fresh = false; }

  figure(p, t, i, changed) {
    const entry = p.id ? assets.get(p.id) : null;
    const frame = v_flex().w_full().gap(6).p(8).rounded(8).border_1().border_color(changed ? t.ansi2 : t.border).when(changed, (e) => e.bg(t.ansi2 + "12"));
    const label = (text, color) => div().text_size(11).text_color(color ?? t.dim).child(text);
    if (p.kind === "image" && !p.id) return frame.child(label(`Image on a remote machine: ${p.src}`));
    if (!entry || entry.state === "pending") return frame.child(label(p.kind === "mermaid" ? "Rendering diagram…" : "Loading image…"));
    if (entry.state === "error") {
      const fallback = p.kind === "mermaid" ? TextView.markdown(`${this.prefix}-src-${i}`, "```mermaid\n" + p.source + "\n```").selectable(true) : null;
      return frame.child(label(entry.error, t.ansi1)).when(Boolean(fallback), (e) => e.child(fallback));
    }
    const size = entry.size, scale = entry.scale ?? 1;
    const w = size ? size.w / scale : null, h = size ? Math.min(size.h / scale, 1400) : 320;
    const pic = image(entry.path).w_full().h(h).when(w !== null, (e) => e.max_w(w));
    return frame
      .child(h_flex().w_full().justify_center().id(`${this.prefix}-fig-${i}`).cursor_pointer().on_click(() => { exec("open", [entry.abs]).catch(() => null); }).child(pic))
      .child(h_flex().gap(8)
        .child(label(p.kind === "mermaid" ? "Mermaid · click to open full size" : (p.alt || p.src)))
        .when(changed, (e) => e.child(label("changed", t.ansi2))));
  }

  view(t, size) {
    const highlight = t.ansi2 + "33";
    const notes = [];
    if (this.fresh) notes.push("New file");
    else if (this.changed?.size) notes.push(`${this.changed.size} changed line${this.changed.size === 1 ? "" : "s"} highlighted`);
    if (this.removed) notes.push(`${this.removed} line${this.removed === 1 ? "" : "s"} removed`);
    return v_flex().id(`${this.prefix}-scroll`).size_full().min_h(0).overflow_y_scrollbar().px(16).py(12).gap(10).text_size(size)
      .when(notes.length > 0, (e) => e.child(div().text_size(11).text_color(t.dim).child(notes.join(" · "))))
      .children(this.parts.map((p, i) => {
        if (p.kind !== "text") return this.figure(p, t, i, !this.fresh && touched(p, this.changed));
        let view = TextView.markdown(`${this.prefix}-seg-${i}`, p.text).selectable(true).w_full();
        if (!this.fresh) for (const r of ranges(p, this.changed)) view = view.highlight_range(r.start, r.end, highlight);
        return view;
      }))
      .when(!this.parts.length, (e) => e.child(div().text_color(t.dim).child("Empty file")));
  }
}

export function toggle(t, id, options, value, onPick) {
  return h_flex().h(30).flex_none().px(10).gap(4).items_center().border_b(1).border_color(t.border)
    .children(options.map(([key, text]) => div().id(`${id}-${key}`).px(8).py(2).rounded(5).text_size(11).cursor_pointer()
      .when(value === key, (e) => e.bg(t.selected).text_color(t.foreground))
      .when(value !== key, (e) => e.text_color(t.muted).hover((s) => s.bg(t.hover)))
      .on_click((_e, cx) => onPick(key, cx)).child(text)));
}
