"""WebKitGTK 6.0 WYSIWYG Markdown surface and Python-JS bridge."""

from __future__ import annotations

import importlib.resources
import json
import sys
from typing import Any, Callable

import gi

gi.require_version("Adw", "1")
gi.require_version("Gdk", "4.0")
gi.require_version("Gtk", "4.0")

try:
    gi.require_version("WebKit", "6.0")
except ValueError as err:
    print(
        "Error: WebKitGTK 6.0 (WebKit-6.0.typelib) is not installed.\n"
        "On Void Linux (musl or glibc), install it with:\n"
        "  sudo xbps-install -S libwebkitgtk60\n",
        file=sys.stderr,
    )
    raise SystemExit(1) from err

from gi.repository import Adw, Gdk, GLib, Gtk, WebKit  # noqa: E402


class MarkdownWebView(WebKit.WebView):
    """Embedded WebKitGTK 6.0 editor view with bidirectional Markdown sync."""

    def __init__(
        self,
        on_modified: Callable[[bool], None],
        on_mode_changed: Callable[[str], None],
        on_toast: Callable[[str], None],
        on_meta: Callable[[list[dict[str, Any]], dict[str, int]], None] | None = None,
        on_find_result: Callable[[int, int], None] | None = None,
        ui_lang: str = "en",
        copied_toast: str = "Code copied",
        enable_inspector: bool = False,
    ) -> None:
        super().__init__()
        self._on_modified = on_modified
        self._on_mode_changed = on_mode_changed
        self._on_toast = on_toast
        self._on_meta = on_meta
        self._on_find_result = on_find_result
        self._copied_toast = copied_toast

        self._ready = False
        self._pending_markdown: str | None = None
        self._pending_base_href: str | None = None
        self._theme_pref: str = "system"
        self._direction_pref: str = "auto"
        self._ui_lang: str = ui_lang
        self._focus_mode: bool = False
        self._scroll_sync: bool = True
        self._arabic_font: str = ""
        self._arabic_font_weight: int = 0

        self.set_vexpand(True)
        self.set_hexpand(True)

        settings = self.get_settings()
        settings.set_javascript_can_access_clipboard(True)
        settings.set_enable_back_forward_navigation_gestures(False)
        settings.set_enable_developer_extras(enable_inspector)
        settings.set_enable_smooth_scrolling(True)

        ucm = self.get_user_content_manager()
        ucm.register_script_message_handler("midad")
        ucm.connect("script-message-received::midad", self._on_script_message)

        self.connect("decide-policy", self._on_decide_policy)

        style_manager = Adw.StyleManager.get_default()
        style_manager.connect("notify::dark", self._on_theme_notify)

        self._load_bundled_ui()

    def _load_bundled_ui(self) -> None:
        web_pkg = importlib.resources.files("midad").joinpath("web")
        html = web_pkg.joinpath("index.html").read_text(encoding="utf-8")
        css = web_pkg.joinpath("editor.css").read_text(encoding="utf-8")
        js = web_pkg.joinpath("editor.js").read_text(encoding="utf-8")

        document = html.replace("/*__INLINE_CSS__*/", css).replace(
            "/*__INLINE_JS__*/", js
        )
        self.load_html(document, "file:///")

    def _on_decide_policy(
        self,
        _webview: WebKit.WebView,
        decision: WebKit.PolicyDecision,
        decision_type: WebKit.PolicyDecisionType,
    ) -> bool:
        if decision_type == WebKit.PolicyDecisionType.NAVIGATION_ACTION:
            nav_action = decision.get_navigation_action()
            request = nav_action.get_request() if nav_action else None
            uri = request.get_uri() if request else ""
            if uri in ("", "about:blank", "file:///"):
                decision.use()
                return True
            decision.ignore()
            if uri.startswith(("http://", "https://", "mailto:")):
                self._open_external_uri(uri)
            return True
        if decision_type == WebKit.PolicyDecisionType.NEW_WINDOW_ACTION:
            decision.ignore()
            return True
        return False

    def _open_external_uri(self, uri: str) -> None:
        if not uri.startswith(("http://", "https://", "mailto:")):
            return
        root = self.get_root()
        parent = root if isinstance(root, Gtk.Window) else None
        launcher = Gtk.UriLauncher.new(uri)
        launcher.launch(parent, None, None)

    def copy_to_clipboard(self, text: str, toast_msg: str | None = None) -> None:
        display = Gdk.Display.get_default()
        if display is not None:
            display.get_clipboard().set(text)
        self._on_toast(toast_msg or self._copied_toast)

    def _on_script_message(
        self, _manager: WebKit.UserContentManager, value: object
    ) -> None:
        raw = value.to_string() if hasattr(value, "to_string") else str(value)
        try:
            msg = json.loads(raw)
        except json.JSONDecodeError:
            return

        event = msg.get("type")
        if event == "ready":
            self._ready = True
            self.set_ui_lang(self._ui_lang)
            self.sync_theme()
            self.set_direction(self._direction_pref)
            self.set_focus_mode(self._focus_mode)
            self.set_scroll_sync(self._scroll_sync)
            self.set_arabic_font(self._arabic_font, self._arabic_font_weight)
            if self._pending_base_href is not None:
                self.set_base_href(self._pending_base_href)
                self._pending_base_href = None
            if self._pending_markdown is not None:
                self.set_markdown(self._pending_markdown)
                self._pending_markdown = None
        elif event == "dirty":
            self._on_modified(bool(msg.get("value", True)))
        elif event == "mode":
            mode = str(msg.get("mode", "source" if msg.get("sourceMode") else "wysiwyg"))
            self._on_mode_changed(mode)
        elif event == "toast":
            text = msg.get("text", "")
            if text:
                self._on_toast(str(text))
        elif event == "copy":
            self.copy_to_clipboard(str(msg.get("text", "")))
        elif event == "openLink":
            self._open_external_uri(str(msg.get("url", "")))
        elif event == "meta" and self._on_meta is not None:
            outline = msg.get("outline", [])
            stats = msg.get("stats", {})
            if isinstance(outline, list) and isinstance(stats, dict):
                self._on_meta(outline, stats)
        elif event == "findResult" and self._on_find_result is not None:
            self._on_find_result(
                int(msg.get("current", 0)),
                int(msg.get("total", 0)),
            )

    def _on_theme_notify(self, *_args: object) -> None:
        self.sync_theme()

    def set_ui_lang(self, lang: str) -> None:
        self._ui_lang = "ar" if lang == "ar" else "en"
        self._run_js(f"window.MidadEditor?.setUiLang({json.dumps(self._ui_lang)});")

    def set_base_href(self, dir_uri: str) -> None:
        if not dir_uri.endswith("/"):
            dir_uri += "/"
        if not self._ready:
            self._pending_base_href = dir_uri
            return
        self._run_js(f"window.MidadEditor?.setBaseHref({json.dumps(dir_uri)});")

    def set_theme_preference(self, pref: str) -> None:
        self._theme_pref = pref if pref in ("system", "light", "dark") else "system"
        self.sync_theme()

    def sync_theme(self) -> None:
        if self._theme_pref == "dark":
            is_dark = True
        elif self._theme_pref == "light":
            is_dark = False
        else:
            is_dark = Adw.StyleManager.get_default().get_dark()
        self._run_js(f"window.MidadEditor?.setDarkMode({json.dumps(is_dark)});")

    def set_direction(self, direction: str) -> None:
        self._direction_pref = direction if direction in ("auto", "rtl", "ltr") else "auto"
        self._run_js(
            f"window.MidadEditor?.setDirection({json.dumps(self._direction_pref)});"
        )

    def set_focus_mode(self, enabled: bool) -> None:
        self._focus_mode = bool(enabled)
        self._run_js(
            f"window.MidadEditor?.setFocusMode({json.dumps(self._focus_mode)});"
        )

    def set_scroll_sync(self, enabled: bool) -> None:
        self._scroll_sync = bool(enabled)
        self._run_js(
            f"window.MidadEditor?.setScrollSync({json.dumps(self._scroll_sync)});"
        )

    def set_arabic_font(self, font_family: str, font_weight: int = 0) -> None:
        self._arabic_font = (font_family or "").strip()
        self._arabic_font_weight = font_weight if 100 <= font_weight <= 900 else 0
        self._run_js(
            f"window.MidadEditor?.setArabicFont({json.dumps(self._arabic_font)}, {json.dumps(self._arabic_font_weight)});"
        )

    def set_markdown(self, content: str) -> None:
        if not self._ready:
            self._pending_markdown = content
            return
        self._run_js(f"window.MidadEditor?.setMarkdown({json.dumps(content)});")

    def get_markdown(self, callback: Callable[[str], None]) -> None:
        def _on_eval(source: WebKit.WebView, result: object) -> None:
            try:
                val = source.evaluate_javascript_finish(result)
                text = val.to_string() if val is not None else ""
            except GLib.Error:
                text = ""
            callback(text)

        self.evaluate_javascript(
            "window.MidadEditor ? window.MidadEditor.getMarkdown() : ''",
            -1,
            None,
            None,
            None,
            _on_eval,
        )

    def get_export_html(self, title: str, callback: Callable[[str], None]) -> None:
        def _on_eval(source: WebKit.WebView, result: object) -> None:
            try:
                val = source.evaluate_javascript_finish(result)
                html = val.to_string() if val is not None else ""
            except GLib.Error:
                html = ""
            callback(html)

        self.evaluate_javascript(
            f"window.MidadEditor ? window.MidadEditor.getExportHtml({json.dumps(title)}) : ''",
            -1,
            None,
            None,
            None,
            _on_eval,
        )

    def get_fragment_html(self, callback: Callable[[str], None]) -> None:
        def _on_eval(source: WebKit.WebView, result: object) -> None:
            try:
                val = source.evaluate_javascript_finish(result)
                html = val.to_string() if val is not None else ""
            except GLib.Error:
                html = ""
            callback(html)

        self.evaluate_javascript(
            "window.MidadEditor ? window.MidadEditor.getFragmentHtml() : ''",
            -1,
            None,
            None,
            None,
            _on_eval,
        )

    def exec_command(self, cmd: str, arg: str | None = None) -> None:
        payload = json.dumps({"cmd": cmd, "arg": arg})
        self._run_js(f"window.MidadEditor?.execCommand({payload});")

    def toggle_source_mode(self) -> None:
        self._run_js("window.MidadEditor?.toggleSourceMode();")

    def toggle_split_mode(self) -> None:
        self._run_js("window.MidadEditor?.toggleSplitMode();")

    def scroll_to_heading(self, heading_id: str, line: int | None = None) -> None:
        self._run_js(
            f"window.MidadEditor?.scrollToHeading({json.dumps(heading_id)}, {json.dumps(line)});"
        )

    def find_text(self, query: str, case_sensitive: bool = False) -> None:
        self._run_js(
            f"window.MidadEditor?.find({json.dumps(query)}, {json.dumps(case_sensitive)});"
        )

    def find_next(self) -> None:
        self._run_js("window.MidadEditor?.findNext();")

    def find_prev(self) -> None:
        self._run_js("window.MidadEditor?.findPrev();")

    def replace_one(self, replacement: str) -> None:
        self._run_js(
            f"window.MidadEditor?.replaceOne({json.dumps(replacement)});"
        )

    def replace_all(self, replacement: str) -> None:
        self._run_js(
            f"window.MidadEditor?.replaceAll({json.dumps(replacement)});"
        )

    def clear_find(self) -> None:
        self._run_js("window.MidadEditor?.clearFind();")

    def undo(self) -> None:
        self._run_js("window.MidadEditor?.undo();")

    def redo(self) -> None:
        self._run_js("window.MidadEditor?.redo();")

    def print_document(self, parent: Gtk.Window) -> None:
        op = WebKit.PrintOperation.new(self)
        op.run_dialog(parent)

    def _run_js(self, script: str) -> None:
        self.evaluate_javascript(script, -1, None, None, None, None)
