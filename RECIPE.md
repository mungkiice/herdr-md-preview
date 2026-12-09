# Markdown Preview

Herdr's own window, with Changes and Files panels that render Markdown. Click a changed `.md` file in Changes and you read the document as formatted text, with every added or edited line marked in green and Mermaid diagrams drawn as pictures. The Files panel renders any `.md` file you open the same way. You review a document an agent wrote without opening an editor.

![Markdown Preview](preview.png)

## What you see

The layout is Herdr's `main` layout, unchanged except for the right panel: sidebar (268px) with spaces and agents, tab bar (42px), panes as cards, status bar (28px). The right panel (368px, resizable 280–900px) is a stack of two blocks, `files` and `changes`, opened from the tab bar's Files and Changes buttons.

**Changes panel (`changes-md`)**, top to bottom:

- Header (42px): "Changes", a file count chip, total `+N` in `ansi2` (green) and `−N` in `ansi1` (red).
- The changed-file list (28px rows): status letter (`A` green, `M` in the `blocked` color, `D` and `U` red), folder in `dim`, file name, `+N`/`−N`.
- For a selected Markdown file (`.md`, `.markdown`, `.mdx`, `.mkd`) that is not deleted: a 30px bar with two pills, **Preview** and **Diff**. The selected pill has the `selected` background; the other is `muted` text with a `hover` background.
- Preview (13px text, 16px side padding, 12px top padding, 10px between parts, scrolls vertically):
  - A note line in 11px `dim`: "N changed lines highlighted · M lines removed", or "New file" for an untracked or first-commit file.
  - The document rendered as Markdown: headings, lists, tables, code blocks, links. Lines that the diff added or changed have an `ansi2` background at alpha `33`. A new file has no highlights.
  - Each ```` ```mermaid ```` block is a framed figure: 8px padding, 8px corners, 1px `border` border. When the diagram's lines changed, the border is `ansi2` and the fill is `ansi2` at alpha `12`. The picture is centered, at most its natural width, and scales down to fit the panel. Below it, 11px `dim` text: "Mermaid · click to open full size", and "changed" in `ansi2` when it changed.
  - A line that holds only a local image (`![alt](path)`) shows as the same kind of figure, with the alt text or path as its label.
- Diff: Herdr's original line-numbered diff, unchanged.
- Commit message field and Commit button at the bottom, unchanged.

**Files panel (`files-md`)**: Herdr's file tree, unchanged. When an opened file is Markdown, a 30px **Preview | Source** bar sits under the header. Preview is the same renderer without highlights. Source is the read-only editor with Markdown colors (heading `ansi4`, emphasis `ansi3`, code `ansi2`, quote `dim`, list `ansi5`, link `ansi6`).

## How it behaves

- Agent statuses look as they do in Herdr's `main` layout. This layout changes nothing there.
- Clicking a Markdown file in Changes opens Preview first. The Preview/Diff choice stays when you pick another Markdown file.
- When the file changes on disk (an agent keeps writing), the panel refreshes through Herdr's folder watch and the highlights follow the new diff.
- A diagram shows "Rendering diagram…" until its picture is ready, usually 2–3 seconds the first time. After that it shows at once until its text changes. Dark and light appearance get separate pictures (`mmdc -t dark` or `-t default`, transparent background).
- Clicking a diagram or image opens the picture in the system viewer (`open` on macOS).
- If `mmdc` is missing or fails, the figure shows the error in `ansi1` ("mmdc not found. Install it: brew install mermaid-cli") and the diagram source as a code block. A failed diagram is tried again on the next refresh that comes 15 seconds or more after the failure.
- Selecting text in the preview copies it as normal.
- Files: ← goes back to the tree, as before.

## Built from

- `layouts/main-md.json`: a clone of Herdr's `main` (`layout.clone`), where the two `content.mod` values in `panel-body` change from `files` to `files-md` and from `changes` to `changes-md`. The block ids `files` and `changes` stay, so the shipped `tabs` mod still opens them.
- `mods/changes-md/main.js`: a clone of the shipped `changes` mod (`mod.clone`, Herdr 0.1.18). Changes: `load(path, context, cx)` reads the file text after the diff. It builds a set of new-side line numbers from `+` rows and counts `-` rows. Then it calls `MarkdownPreview.set`. `render` puts the toggle and either the preview or the original diff list in the lower area.
- `mods/files-md/main.js`: a clone of the shipped `files` mod. `show()` also feeds Markdown files to `MarkdownPreview`, and `render` adds the Preview/Source toggle.
- `mods/*/md.js` (the same file in both folders; mods cannot import each other):
  - `segments(text)` splits the source into text runs, mermaid fences and single-line local images. It tracks ``` and ~~~ fences, so a mermaid word inside another code block is left alone.
  - Text runs render with `TextView.markdown(id, text)` from `gpui-base`, `.selectable(true)`, plus one `.highlight_range(start, end, color)` per run of changed lines. The ranges are UTF-16 offsets into that run's text.
  - Pictures use `image("data/md-preview/<hash>.png")` with `.w_full().h(h).max_w(w)`. The size comes from `sips -g pixelWidth -g pixelHeight`, divided by 2 for Mermaid (`-s 2`). The height is capped at 1400px, and is 320px when the size is unknown (SVG, non-macOS).
  - Diagrams: `writeTextFile(<appHome>/data/md-preview/<hash>.mmd)`, then `exec("mmdc", ["-i", …, "-o", ….png, "-t", dark ? "dark" : "default", "-b", "transparent", "-s", "2", "-q"], { timeout: 60000 })`. Local images are copied there with `cp -f`. The hash is 64 bits of FNV-1a over appearance and source.
  - One render queue and one asset map on `globalThis`, shared by every copy. Waiting copies poll every 150ms and `cx.notify()` when an item finishes.
- `herdr` functions: `exec`, `readTextFile`, `writeTextFile`, `appHome`, `checking`, `settings`, `window`, `theme`.
- Programs: `mmdc` (mermaid-cli, optional), `sips` and `open` (macOS), `mkdir`, `test`, `rm`, `cp`, `git` (as in the shipped mods).

## Watch out

- `TextView` comes from `gpui-base`, not `gpui-kit`. Importing it from `gpui-kit` fails the check.
- Write the cache under `data/`, not under `mods/`. A file saved under `mods/` makes Herdr reload the mod.
- `image()` paths resolve against the app home (`~/.config/herdr-app`), not absolute paths. That is why pictures are copied into `data/md-preview/` first.
- The diff is capped at 1,500 lines (the shipped limit), so highlights past that point are missing. Removed lines cannot show in a rendered preview. Only their count is shown.
- Images in a space on a remote machine show only their path. Mermaid still renders, on this computer.
- `mmdc` starts a headless Chrome. The single queue keeps it to one at a time.
- Herdr does not update clones. After a Herdr update, compare `main.js` with the shipped `changes` and `files` mods.
- The cache in `data/md-preview/` is never pruned.

## Done when

- `herdr-app check ~/.config/herdr-app/mods/changes-md` and `…/files-md` both pass.
- `herdr-app do layout.switch '{"name":"main-md"}'` shows the window. `herdr-app status` lists no error for `main-md`, `changes-md` or `files-md`.
- In a git repo, edit a committed `.md` file: add a list item and change a ```` ```mermaid ```` block. Changes shows Preview with the new item highlighted, the note "N changed lines highlighted", and the diagram as a picture with a green border and "changed".
- Diff shows the original line diff for the same file.
- `data/md-preview/` holds one PNG per diagram. Reopening the file shows the picture without "Rendering diagram…".
- With `mmdc` off the `PATH`, the diagram shows "mmdc not found…" and its source.
- In Files, opening a `.md` file shows Preview and Source. Source is the colored read-only editor.
