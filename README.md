# herdr-md-preview

Read Markdown in Herdr's Changes and Files panels as formatted text. Changed lines are marked in green, and Mermaid diagrams show as pictures, so you can review documents that agents write without opening an editor.

![Markdown Preview](preview.png)

## Features

- **Changes panel:** a changed `.md` file opens with **Preview | Diff** buttons. Preview marks added and edited lines, gives the count of removed lines, and puts a green border around diagrams and images that changed.
- **Files panel:** any `.md` file opens with **Preview | Source** buttons.
- **Mermaid diagrams:** rendered on your computer with `mmdc`, with no network. Each diagram is stored after its first render, follows light or dark appearance, and opens full size when you click it.
- **Local images:** a line such as `![alt](docs/flow.png)` shows the image.

## Requirements

- Herdr desktop app (built from the 0.1.18 Files and Changes mods).
- Optional, for diagrams: [mermaid-cli](https://github.com/mermaid-js/mermaid-cli), with `brew install mermaid-cli` or `npm i -g @mermaid-js/mermaid-cli`.

## Install

Ask your Herdr agent: "add herdr.dev/layouts/mungkiice/herdr-md-preview". Or install it by hand:

```sh
git clone https://github.com/mungkiice/herdr-md-preview
cd herdr-md-preview
cp layouts/main-md.json ~/.config/herdr-app/layouts/
cp -R mods/changes-md mods/files-md ~/.config/herdr-app/mods/
herdr-app check ~/.config/herdr-app/mods/changes-md
herdr-app check ~/.config/herdr-app/mods/files-md
herdr-app do layout.switch '{"name":"main-md"}'
```

If a name is already in use, rename the new file or folder first. Do not overwrite yours. To return to the default layout, press `Ctrl+Shift+L`.

## Security

This layout runs local programs: `git`, `mmdc`, `sips`, `open`, `cp`, `mkdir`, `rm` and `test`. It reads the files you open. It writes only under `~/.config/herdr-app/data/md-preview/`. It makes no network requests. Read the code before you install it, as you would for any Herdr mod.

## License

Apache-2.0. The mods are modified copies of Herdr's shipped `changes` and `files` mods. See [NOTICE](NOTICE).
