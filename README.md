# Midad (مِداد)

**English** | [العربية](README.ar.md)

A lightweight, native Linux WYSIWYG Markdown editor built with **GTK4**, **Libadwaita**, and **WebKitGTK 6.0**, designed for developers and writers who want speed, zero Electron bloat, and first-class bidirectional (**RTL/LTR**) typography.

## Features

- **3-Way Editing Modes:** Seamless switching between **WYSIWYG** (`Ctrl+/`), **Side-by-Side Split Preview** (`Ctrl+Shift+/`) with optional bidirectional scroll sync, and **Raw Markdown Source**.
- **First-Class BiDi (RTL + LTR):** Per-block directional detection (`rtl` / `ltr`) for paragraphs, headings, blockquotes, tables, and nested lists—keeping Arabic flush-right with right-side bullets while isolating inline code and fenced code blocks strictly `LTR`.
- **Built for Developers:**
  - **YAML Frontmatter** card (`--- ... ---`) preserved byte-for-byte for Hugo, Jekyll, Astro, Obsidian, and Pandoc.
  - **GitHub-Flavored Alerts** (`> [!NOTE]`, `> [!TIP]`, `> [!IMPORTANT]`, `> [!WARNING]`, `> [!CAUTION]`).
  - **Offline Syntax Highlighting** for Python, Bash, JS/TS, C/C++, Rust, Go, JSON, YAML, and Diff—zero external CDNs or Node.js dependencies.
  - **Slash Command Palette (`/`):** Type `/` on an empty line to insert headings, code blocks, tables, alerts, task lists, or frontmatter without leaving the keyboard.
  - **Relative Local Image Resolution:** `![screenshot](docs/img.png)` resolves automatically relative to the open Markdown file.
  - **Copy as HTML** (`Menu → Copy as HTML`), **Export Standalone HTML** (`Ctrl+Shift+E`), and **Print / Save as PDF** (`Ctrl+P`).
- **Rich Markdown Editing:** Interactive task lists (`- [ ]` / `- [x]`), nested lists, editable tables with column alignment (`:---`, `:---:`, `---:`), live inline triggers (`` `code` ``, `**bold**`, `~~strike~~`, `==highlight==`), smart plain-text paste, and reliable snapshot Undo/Redo.
- **Native GNOME / Libadwaita Desktop Integration:** Live collapsible Document Outline (`F9`), Find & Replace (`Ctrl+F` / `Ctrl+H`), word/character/reading-time status bar, external file-change monitoring with one-click reload, Drag & Drop, Recent Files, Focus Mode (`F11`), bilingual **English / Arabic** UI, and native GTK4 clipboard/URI handling.

## Installation

### Void Linux (`x86_64-musl` & `x86_64`)

On Void Linux, WebKitGTK 6.0 is packaged as **`libwebkitgtk60`**:

```bash
sudo xbps-install -S python3-gobject gtk4 libadwaita libwebkitgtk60 python3-build python3-installer python3-setuptools python3-wheel
```

Run directly from the source directory:

```bash
PYTHONPATH=src python3 -m midad.main README.md
```

**Native Void Linux XBPS install (recommended — zero PEP 668 warnings, full GNOME app launcher & `.md` file association, cleanly removable with `sudo xbps-remove midad`):**

```bash
make install-xbps
```

Or install natively for your user only into `~/.local` (no root, no `pip`):

```bash
make install-user
```

> [!TIP]
> On some Wayland + Intel GPU configurations with `musl`, if WebKitGTK renders a blank surface, pass `--disable-dmabuf` (or set `MIDAD_DISABLE_DMABUF=1`).

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl+T` / `Ctrl+W` | New tab / Close tab |
| `Ctrl+PageUp` / `Ctrl+PageDown` | Previous / Next tab |
| `Ctrl+N` / `Ctrl+O` | New tab / Open one or more files |
| `Ctrl+S` / `Ctrl+Shift+S` | Save / Save As |
| `Ctrl+Shift+E` / `Ctrl+P` | Export standalone HTML / Print or Save as PDF |
| `Ctrl+F` / `Ctrl+H` | Find / Find & Replace |
| `Ctrl+/` | Toggle WYSIWYG / Raw Source |
| `Ctrl+Shift+/` | Toggle Side-by-Side Split Preview |
| `F9` / `F11` | Toggle Document Outline / Focus Mode |
| `/` (on empty line) | Open Slash Command Palette |
| `Ctrl+B` / `Ctrl+I` / `Ctrl+E` | Bold / Italic / Inline Code |
| `Ctrl+Shift+X` / `Ctrl+K` | Strikethrough / Insert Link |
| `Ctrl+1`..`Ctrl+4` | Headings H1–H4 |
| `Ctrl+Shift+Q` / `Ctrl+Shift+L` | Blockquote / Task List |
| `Ctrl+Enter` | Exit code block to a new paragraph |
| `Ctrl++` / `Ctrl+-` / `Ctrl+0` | Zoom in / Zoom out / Reset zoom |
| `Ctrl+Z` / `Ctrl+Shift+Z` | Undo / Redo |
| `Ctrl+Q` | Quit |

## Running Tests

```bash
python3 -m unittest discover -s tests -v
```

## Packaging for `void-packages`

A ready-to-use `xlint`-clean template is included in `packaging/void/template` (with `do_check()`, AppStream metainfo, desktop entry, SVG icon, and manpage `midad(1)`):

```bash
cp packaging/void/template /path/to/void-packages/srcpkgs/midad/template
cd /path/to/void-packages
xgensum -i midad
xlint srcpkgs/midad/template
./xbps-src pkg midad
```

## License

GNU General Public License v3.0 or later (`GPL-3.0-or-later`). See [LICENSE](LICENSE).
