"""Main GTK4 + Libadwaita multi-tab application window and CLI entry point."""

from __future__ import annotations

import os
import sys
from pathlib import Path
from typing import Any, Callable


def _preparse_cli_flags(argv: list[str]) -> tuple[list[str], bool]:
    """Handle early renderer/debug flags before GTK/WebKit initialization."""
    enable_inspector = False
    remaining = [argv[0]]
    for arg in argv[1:]:
        if arg == "--disable-dmabuf":
            os.environ["WEBKIT_DISABLE_DMABUF_RENDERER"] = "1"
        elif arg == "--inspector":
            enable_inspector = True
        else:
            remaining.append(arg)
    if os.environ.get("MIDAD_DISABLE_DMABUF") == "1":
        os.environ.setdefault("WEBKIT_DISABLE_DMABUF_RENDERER", "1")
    return remaining, enable_inspector


import gi

gi.require_version("Adw", "1")
gi.require_version("Gdk", "4.0")
gi.require_version("Gtk", "4.0")

from gi.repository import Adw, Gdk, Gio, GLib, Gtk, Pango  # noqa: E402

from midad import __app_id__, __version__  # noqa: E402
from midad.config import MidadConfig  # noqa: E402
from midad.i18n import Translator, resolve_language  # noqa: E402
from midad.webview import MarkdownWebView  # noqa: E402


class EditorTab:
    """Self-contained state and WebView for a single open document tab."""

    def __init__(
        self,
        window: "MidadWindow",
        config: MidadConfig,
        translator: Translator,
        enable_inspector: bool = False,
    ) -> None:
        self._win = window
        self._tr = translator
        self.current_file: Gio.File | None = None
        self.file_monitor: Gio.FileMonitor | None = None
        self.ignore_next_monitor_event = False
        self.is_modified = False
        self.view_mode = "wysiwyg"
        self.outline_items: list[dict[str, Any]] = []
        self.stats: dict[str, int] = {"words": 0, "chars": 0, "readingMinutes": 1}
        self.has_external_change = False
        self.page: Adw.TabPage | None = None

        self.editor = MarkdownWebView(
            on_modified=self._on_modified,
            on_mode_changed=self._on_mode_changed,
            on_toast=window.show_toast,
            on_meta=self._on_meta,
            on_find_result=self._on_find_result,
            ui_lang=translator.lang,
            copied_toast=translator.t("copied_code"),
            enable_inspector=enable_inspector,
        )
        self.editor.set_zoom_level(config.zoom)
        self.editor.set_theme_preference(config.theme)
        self.editor.set_direction(config.direction)
        self.editor.set_focus_mode(config.focus_mode)
        self.editor.set_scroll_sync(config.scroll_sync)
        self.editor.set_arabic_font(config.arabic_font, config.arabic_font_weight)

    @property
    def is_clean_untitled(self) -> bool:
        return (
            self.current_file is None
            and not self.is_modified
            and self.stats.get("chars", 0) == 0
        )

    def display_name(self) -> str:
        return (
            self.current_file.get_basename()
            if self.current_file is not None
            else self._tr.t("untitled")
        )

    def update_page_metadata(self) -> None:
        if self.page is None:
            return
        name = self.display_name()
        prefix = "• " if self.is_modified else ""
        self.page.set_title(f"{prefix}{name}")
        tooltip = (
            self.current_file.get_parse_name()
            if self.current_file is not None
            else name
        )
        self.page.set_tooltip(tooltip)

    def _on_modified(self, modified: bool) -> None:
        if self.is_modified != modified:
            self.is_modified = modified
            self.update_page_metadata()
            self._win.sync_from_active_tab(self)

    def _on_mode_changed(self, mode: str) -> None:
        self.view_mode = mode
        self._win.sync_from_active_tab(self)

    def _on_meta(
        self, outline: list[dict[str, Any]], stats: dict[str, int]
    ) -> None:
        self.outline_items = outline
        self.stats = stats
        self._win.sync_meta_from_tab(self)

    def _on_find_result(self, current: int, total: int) -> None:
        self._win.sync_find_from_tab(self, current, total)

    def watch_file(self) -> None:
        if self.file_monitor is not None:
            self.file_monitor.cancel()
            self.file_monitor = None
        self.has_external_change = False

        if self.current_file is None:
            self._win.sync_from_active_tab(self)
            return
        try:
            monitor = self.current_file.monitor_file(Gio.FileMonitorFlags.NONE, None)
            monitor.connect("changed", self._on_file_changed)
            self.file_monitor = monitor
        except GLib.Error:
            self.file_monitor = None
        self._win.sync_from_active_tab(self)

    def _on_file_changed(
        self,
        _monitor: Gio.FileMonitor,
        _file: Gio.File,
        _other: Gio.File | None,
        event_type: Gio.FileMonitorEvent,
    ) -> None:
        if event_type not in (
            Gio.FileMonitorEvent.CHANGES_DONE_HINT,
            Gio.FileMonitorEvent.CHANGED,
        ):
            return
        if self.ignore_next_monitor_event:
            self.ignore_next_monitor_event = False
            return
        self.has_external_change = True
        self._win.sync_from_active_tab(self)

    def load_gfile(self, gfile: Gio.File) -> bool:
        try:
            ok, contents, _etag = gfile.load_contents(None)
        except GLib.Error as err:
            self._win.show_toast(self._tr.t("open_failed", err=err.message))
            return False

        if not ok:
            return False

        text = contents.decode("utf-8", errors="replace")
        self.current_file = gfile
        parent = gfile.get_parent()
        if parent is not None:
            self.editor.set_base_href(parent.get_uri())
        self.editor.set_markdown(text)
        self.is_modified = False
        self.has_external_change = False
        self.update_page_metadata()
        self.watch_file()
        self._win.sync_from_active_tab(self)
        return True

    def dispose(self) -> None:
        if self.file_monitor is not None:
            self.file_monitor.cancel()
            self.file_monitor = None


class MidadWindow(Adw.ApplicationWindow):
    """Primary multi-tab editor window with outline sidebar, split view, and search bar."""

    def __init__(
        self,
        app: Adw.Application,
        config: MidadConfig,
        translator: Translator,
        enable_inspector: bool = False,
    ) -> None:
        super().__init__(application=app)
        self._config = config
        self._tr = translator
        self._enable_inspector = enable_inspector
        self.set_default_size(config.window_width, config.window_height)

        self._tabs_by_page: dict[Adw.TabPage, EditorTab] = {}
        self._syncing_toggle = False
        self._closing_window = False

        self._toast_overlay = Adw.ToastOverlay()
        self._split_view = Adw.OverlaySplitView()
        self._split_view.set_sidebar_width_fraction(0.24)
        self._split_view.set_min_sidebar_width(210)
        self._split_view.set_max_sidebar_width(340)
        self._split_view.set_show_sidebar(config.show_outline)

        self._split_view.set_sidebar(self._build_outline_sidebar())

        toolbar_view = Adw.ToolbarView()
        toolbar_view.add_top_bar(self._build_headerbar())

        # Native Libadwaita TabView + TabBar
        self._tab_view = Adw.TabView()
        self._tab_view.connect("notify::selected-page", self._on_selected_page_changed)
        self._tab_view.connect("close-page", self._on_tab_close_page)

        self._tab_bar = Adw.TabBar()
        self._tab_bar.set_view(self._tab_view)
        self._tab_bar.set_autohide(False)
        self._tab_bar.set_expand_tabs(False)

        new_tab_btn = Gtk.Button(
            icon_name="tab-new-symbolic",
            tooltip_text=self._tr.t("new_tab_tip"),
        )
        new_tab_btn.add_css_class("flat")
        new_tab_btn.set_action_name("win.new-tab")
        self._tab_bar.set_end_action_widget(new_tab_btn)
        toolbar_view.add_top_bar(self._tab_bar)

        self._change_banner = Adw.Banner(
            title=self._tr.t("external_change"),
            button_label=self._tr.t("reload"),
            revealed=False,
        )
        self._change_banner.connect("button-clicked", self._on_reload_from_disk)
        toolbar_view.add_top_bar(self._change_banner)

        self._search_bar = self._build_search_bar()
        toolbar_view.add_top_bar(self._search_bar)

        toolbar_view.set_content(self._tab_view)

        self._statusbar = self._build_statusbar()
        self._statusbar.set_visible(config.show_statusbar)
        toolbar_view.add_bottom_bar(self._statusbar)

        self._split_view.set_content(toolbar_view)
        self._toast_overlay.set_child(self._split_view)
        self.set_content(self._toast_overlay)

        # Drag-and-drop multiple files onto the window
        drop_target = Gtk.DropTarget.new(Gdk.FileList, Gdk.DragAction.COPY)
        drop_target.connect("drop", self._on_files_drop)
        self.add_controller(drop_target)

        self.connect("close-request", self._on_close_request)
        self._apply_theme_to_adw(config.theme)
        self._refresh_recent_menu()

        # Open initial empty tab
        self.new_tab()

    # --- Tab Management ---

    def active_tab(self) -> EditorTab | None:
        page = self._tab_view.get_selected_page()
        return self._tabs_by_page.get(page) if page is not None else None

    def all_tabs(self) -> list[EditorTab]:
        return list(self._tabs_by_page.values())

    def new_tab(self, select: bool = True) -> EditorTab:
        tab = EditorTab(
            self,
            self._config,
            self._tr,
            enable_inspector=self._enable_inspector,
        )
        page = self._tab_view.append(tab.editor)
        tab.page = page
        self._tabs_by_page[page] = tab
        tab.update_page_metadata()
        if select:
            self._tab_view.set_selected_page(page)
            self.sync_from_active_tab(tab)
        return tab

    def _find_tab_for_gfile(self, gfile: Gio.File) -> EditorTab | None:
        for tab in self._tabs_by_page.values():
            if tab.current_file is not None and tab.current_file.equal(gfile):
                return tab
        return None

    def open_gfiles(self, files: list[Gio.File]) -> None:
        for gfile in files:
            existing = self._find_tab_for_gfile(gfile)
            if existing is not None and existing.page is not None:
                self._tab_view.set_selected_page(existing.page)
                continue

            cur = self.active_tab()
            if cur is not None and cur.is_clean_untitled:
                target_tab = cur
            else:
                target_tab = self.new_tab(select=True)

            if target_tab.load_gfile(gfile):
                path = gfile.get_path()
                if path:
                    self._config.add_recent_file(path)
                    self._refresh_recent_menu()

    def close_current_tab(self) -> None:
        page = self._tab_view.get_selected_page()
        if page is not None:
            self._tab_view.close_page(page)

    def select_next_tab(self) -> None:
        n = self._tab_view.get_n_pages()
        if n <= 1:
            return
        cur = self._tab_view.get_selected_page()
        idx = self._tab_view.get_page_position(cur) if cur else 0
        self._tab_view.set_selected_page(self._tab_view.get_nth_page((idx + 1) % n))

    def select_prev_tab(self) -> None:
        n = self._tab_view.get_n_pages()
        if n <= 1:
            return
        cur = self._tab_view.get_selected_page()
        idx = self._tab_view.get_page_position(cur) if cur else 0
        self._tab_view.set_selected_page(self._tab_view.get_nth_page((idx - 1) % n))

    def _on_selected_page_changed(self, _view: Adw.TabView, _pspec: object) -> None:
        tab = self.active_tab()
        if tab is not None:
            self.sync_from_active_tab(tab)
            self.sync_meta_from_tab(tab)
            if self._search_bar.get_search_mode():
                self._on_find_changed()

    def _on_tab_close_page(self, _view: Adw.TabView, page: Adw.TabPage) -> bool:
        tab = self._tabs_by_page.get(page)
        if tab is None:
            return False

        def _finish_close(confirm: bool) -> None:
            if confirm:
                tab.dispose()
                self._tabs_by_page.pop(page, None)
            self._tab_view.close_page_finish(page, confirm)
            if confirm and self._tab_view.get_n_pages() == 0 and not self._closing_window:
                self.new_tab()

        if not tab.is_modified:
            _finish_close(True)
            return True

        self._tab_view.set_selected_page(page)
        self._confirm_discard_for_tab(
            tab,
            on_discard=lambda: _finish_close(True),
            on_cancel=lambda: _finish_close(False),
        )
        return True

    def sync_from_active_tab(self, tab: EditorTab) -> None:
        if tab is not self.active_tab():
            return
        name = tab.display_name()
        prefix = "• " if tab.is_modified else ""
        self._title_widget.set_title(f"{prefix}{name}")
        path_str = ""
        if tab.current_file is not None and tab.current_file.get_parent():
            path_str = tab.current_file.get_parent().get_parse_name()
        self._title_widget.set_subtitle(path_str)
        self.set_title(f"{prefix}{name} — {self._tr.t('app_name')}")

        self._change_banner.set_revealed(tab.has_external_change)

        self._syncing_toggle = True
        self._source_btn.set_active(tab.view_mode == "source")
        self._split_btn.set_active(tab.view_mode == "split")
        self._scroll_sync_btn.set_visible(tab.view_mode == "split")
        self._scroll_sync_btn.set_active(self._config.scroll_sync)
        self._update_scroll_sync_btn_ui()
        self._syncing_toggle = False
        label_key = {
            "wysiwyg": "mode_wysiwyg",
            "split": "mode_split",
            "source": "mode_source",
        }.get(tab.view_mode, "mode_wysiwyg")
        self._mode_label.set_label(self._tr.t(label_key))

    def sync_meta_from_tab(self, tab: EditorTab) -> None:
        if tab is not self.active_tab():
            return
        stats = tab.stats
        self._stats_label.set_label(
            self._tr.t(
                "stats_fmt",
                words=stats.get("words", 0),
                chars=stats.get("chars", 0),
                mins=stats.get("readingMinutes", 1),
            )
        )

        while True:
            row = self._outline_list.get_first_child()
            if row is None:
                break
            self._outline_list.remove(row)

        for idx, item in enumerate(tab.outline_items):
            level = max(1, min(6, int(item.get("level", 1))))
            text = str(item.get("text", "")).strip()
            lbl = Gtk.Label(label=text, xalign=0)
            lbl.set_ellipsize(3)
            lbl.set_margin_start((level - 1) * 12 + 8)
            lbl.set_margin_end(8)
            lbl.set_margin_top(4)
            lbl.set_margin_bottom(4)
            if level == 1:
                lbl.add_css_class("heading")
            elif level >= 3:
                lbl.add_css_class("dim-label")

            row = Gtk.ListBoxRow()
            row.set_child(lbl)
            row.outline_index = idx  # type: ignore[attr-defined]
            self._outline_list.append(row)

    def sync_find_from_tab(self, tab: EditorTab, current: int, total: int) -> None:
        if tab is self.active_tab():
            self._find_count_label.set_label(f"{current}/{total}")

    # --- UI Builders ---

    def _build_outline_sidebar(self) -> Gtk.Widget:
        sidebar_view = Adw.ToolbarView()
        bar = Adw.HeaderBar()
        bar.set_show_end_title_buttons(False)
        bar.set_show_start_title_buttons(False)
        bar.set_title_widget(Adw.WindowTitle(title=self._tr.t("outline"), subtitle=""))
        sidebar_view.add_top_bar(bar)

        scrolled = Gtk.ScrolledWindow()
        scrolled.set_policy(Gtk.PolicyType.NEVER, Gtk.PolicyType.AUTOMATIC)

        self._outline_list = Gtk.ListBox()
        self._outline_list.add_css_class("navigation-sidebar")
        self._outline_list.set_selection_mode(Gtk.SelectionMode.NONE)
        self._outline_list.connect("row-activated", self._on_outline_row_activated)

        placeholder = Gtk.Label(label=self._tr.t("no_headings"))
        placeholder.add_css_class("dim-label")
        placeholder.set_margin_top(24)
        self._outline_list.set_placeholder(placeholder)

        scrolled.set_child(self._outline_list)
        sidebar_view.set_content(scrolled)
        return sidebar_view

    def _build_headerbar(self) -> Adw.HeaderBar:
        t = self._tr.t
        header = Adw.HeaderBar()

        self._title_widget = Adw.WindowTitle(title=t("untitled"), subtitle="")
        header.set_title_widget(self._title_widget)

        self._sidebar_btn = Gtk.ToggleButton(
            icon_name="sidebar-show-symbolic",
            tooltip_text=t("toggle_outline"),
            active=self._config.show_outline,
        )
        self._sidebar_btn.connect(
            "toggled",
            lambda btn: self._set_outline_visible(btn.get_active()),
        )
        header.pack_start(self._sidebar_btn)

        open_btn = Gtk.Button(
            icon_name="document-open-symbolic", tooltip_text=t("open_tip")
        )
        open_btn.set_action_name("win.open")
        header.pack_start(open_btn)

        save_btn = Gtk.Button(
            icon_name="document-save-symbolic", tooltip_text=t("save_tip")
        )
        save_btn.set_action_name("win.save")
        header.pack_start(save_btn)

        fmt_box = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=0)
        fmt_box.add_css_class("linked")

        heading_menu = Gio.Menu()
        heading_menu.append(t("h1"), "win.fmt-h1")
        heading_menu.append(t("h2"), "win.fmt-h2")
        heading_menu.append(t("h3"), "win.fmt-h3")
        heading_menu.append(t("h4"), "win.fmt-h4")
        heading_menu.append(t("paragraph"), "win.fmt-p")

        heading_btn = Gtk.MenuButton(
            label="H",
            menu_model=heading_menu,
            tooltip_text=t("headings_tip"),
        )
        fmt_box.append(heading_btn)

        buttons = [
            ("format-text-bold-symbolic", t("bold_tip"), "bold"),
            ("format-text-italic-symbolic", t("italic_tip"), "italic"),
            ("code-context-symbolic", t("codeblock_tip"), "codeblock"),
            ("insert-link-symbolic", t("link_tip"), "link"),
            ("view-list-bullet-symbolic", t("ul_tip"), "ul"),
            ("object-select-symbolic", t("checklist_tip"), "checklist"),
            ("view-grid-symbolic", t("table_tip"), "table"),
        ]
        for icon, tip, cmd in buttons:
            btn = Gtk.Button(icon_name=icon, tooltip_text=tip)
            btn.connect("clicked", lambda _b, c=cmd: self.exec_on_active(c))
            fmt_box.append(btn)

        header.pack_start(fmt_box)

        find_btn = Gtk.Button(
            icon_name="edit-find-symbolic",
            tooltip_text=t("find_tip"),
        )
        find_btn.set_action_name("win.find")
        header.pack_end(find_btn)

        mode_box = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=0)
        mode_box.add_css_class("linked")

        self._split_btn = Gtk.ToggleButton(
            icon_name="view-dual-symbolic",
            tooltip_text=t("split_tip"),
        )
        self._split_btn.connect("toggled", self._on_split_btn_toggled)
        mode_box.append(self._split_btn)

        self._source_btn = Gtk.ToggleButton(
            icon_name="xml-node-symbolic",
            tooltip_text=t("source_tip"),
        )
        self._source_btn.connect("toggled", self._on_source_btn_toggled)
        mode_box.append(self._source_btn)

        self._scroll_sync_btn = Gtk.ToggleButton(
            icon_name="insert-link-symbolic",
            tooltip_text=t(
                "scroll_sync_bound_tip"
                if self._config.scroll_sync
                else "scroll_sync_unbound_tip"
            ),
            active=self._config.scroll_sync,
            visible=False,
        )
        self._scroll_sync_btn.connect("toggled", self._on_scroll_sync_btn_toggled)
        mode_box.append(self._scroll_sync_btn)
        header.pack_end(mode_box)

        menu = Gio.Menu()

        file_sec = Gio.Menu()
        file_sec.append(t("new_doc"), "win.new-tab")
        file_sec.append(t("close_tab"), "win.close-tab")
        self._recent_menu = Gio.Menu()
        file_sec.append_submenu(t("open_recent"), self._recent_menu)
        file_sec.append(t("save_as"), "win.save-as")
        file_sec.append(t("copy_html"), "win.copy-html")
        file_sec.append(t("export_html"), "win.export-html")
        file_sec.append(t("print_pdf"), "win.print")
        menu.append_section(None, file_sec)

        view_sec = Gio.Menu()
        view_sec.append(t("focus_mode"), "win.toggle-focus")
        view_sec.append(t("status_bar"), "win.toggle-statusbar")
        view_sec.append(t("zoom_in"), "win.zoom-in")
        view_sec.append(t("zoom_out"), "win.zoom-out")
        view_sec.append(t("zoom_reset"), "win.zoom-reset")
        view_sec.append(t("arabic_font_menu"), "win.choose-arabic-font")
        view_sec.append(t("arabic_font_reset"), "win.reset-arabic-font")
        menu.append_section(t("view_section"), view_sec)

        dir_sub = Gio.Menu()
        dir_sub.append(t("dir_auto"), "win.dir::auto")
        dir_sub.append(t("dir_rtl"), "win.dir::rtl")
        dir_sub.append(t("dir_ltr"), "win.dir::ltr")
        menu.append_submenu(t("direction_menu"), dir_sub)

        theme_sub = Gio.Menu()
        theme_sub.append(t("theme_system"), "win.theme::system")
        theme_sub.append(t("theme_light"), "win.theme::light")
        theme_sub.append(t("theme_dark"), "win.theme::dark")
        menu.append_submenu(t("theme_menu"), theme_sub)

        lang_sub = Gio.Menu()
        lang_sub.append(t("lang_system"), "win.ui-lang::system")
        lang_sub.append(t("lang_en"), "win.ui-lang::en")
        lang_sub.append(t("lang_ar"), "win.ui-lang::ar")
        menu.append_submenu(t("lang_menu"), lang_sub)

        about_sec = Gio.Menu()
        about_sec.append(t("about"), "app.about")
        menu.append_section(None, about_sec)

        menu_btn = Gtk.MenuButton(
            icon_name="open-menu-symbolic",
            menu_model=menu,
            tooltip_text=t("menu_tip"),
        )
        header.pack_end(menu_btn)

        return header

    def _build_search_bar(self) -> Gtk.SearchBar:
        t = self._tr.t
        bar = Gtk.SearchBar()
        bar.set_show_close_button(True)

        box = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=6)

        self._find_entry = Gtk.SearchEntry()
        self._find_entry.set_placeholder_text(t("find_placeholder"))
        self._find_entry.set_width_chars(22)
        self._find_entry.connect("search-changed", self._on_find_changed)
        self._find_entry.connect(
            "activate",
            lambda _e: (tab := self.active_tab()) and tab.editor.find_next(),
        )
        box.append(self._find_entry)

        self._find_count_label = Gtk.Label(label="0/0")
        self._find_count_label.add_css_class("dim-label")
        self._find_count_label.set_width_chars(6)
        box.append(self._find_count_label)

        nav_box = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=0)
        nav_box.add_css_class("linked")
        prev_btn = Gtk.Button(icon_name="go-up-symbolic", tooltip_text=t("prev_tip"))
        prev_btn.connect(
            "clicked",
            lambda _b: (tab := self.active_tab()) and tab.editor.find_prev(),
        )
        next_btn = Gtk.Button(icon_name="go-down-symbolic", tooltip_text=t("next_tip"))
        next_btn.connect(
            "clicked",
            lambda _b: (tab := self.active_tab()) and tab.editor.find_next(),
        )
        nav_box.append(prev_btn)
        nav_box.append(next_btn)
        box.append(nav_box)

        self._case_toggle = Gtk.ToggleButton(label="Aa", tooltip_text=t("case_tip"))
        self._case_toggle.connect("toggled", self._on_find_changed)
        box.append(self._case_toggle)

        self._replace_entry = Gtk.Entry()
        self._replace_entry.set_placeholder_text(t("replace_placeholder"))
        self._replace_entry.set_width_chars(18)
        box.append(self._replace_entry)

        rep_btn = Gtk.Button(label=t("replace_btn"))
        rep_btn.connect(
            "clicked",
            lambda _b: (tab := self.active_tab())
            and tab.editor.replace_one(self._replace_entry.get_text()),
        )
        box.append(rep_btn)

        rep_all_btn = Gtk.Button(label=t("replace_all_btn"))
        rep_all_btn.connect(
            "clicked",
            lambda _b: (tab := self.active_tab())
            and tab.editor.replace_all(self._replace_entry.get_text()),
        )
        box.append(rep_all_btn)

        bar.set_child(box)
        bar.connect_entry(self._find_entry)
        bar.connect("notify::search-mode-enabled", self._on_search_bar_toggled)
        return bar

    def _build_statusbar(self) -> Gtk.Box:
        bar = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=14)
        bar.set_margin_start(14)
        bar.set_margin_end(14)
        bar.set_margin_top(5)
        bar.set_margin_bottom(5)

        self._stats_label = Gtk.Label(
            label=self._tr.t("stats_fmt", words=0, chars=0, mins=1)
        )
        self._stats_label.add_css_class("caption")
        self._stats_label.add_css_class("dim-label")
        self._stats_label.set_halign(Gtk.Align.START)
        self._stats_label.set_hexpand(True)
        bar.append(self._stats_label)

        self._mode_label = Gtk.Label(label=self._tr.t("mode_wysiwyg"))
        self._mode_label.add_css_class("caption")
        self._mode_label.add_css_class("dim-label")
        bar.append(self._mode_label)

        self._zoom_label = Gtk.Label(label=f"{round(self._config.zoom * 100)}%")
        self._zoom_label.add_css_class("caption")
        self._zoom_label.add_css_class("dim-label")
        bar.append(self._zoom_label)

        return bar

    def _refresh_recent_menu(self) -> None:
        self._recent_menu.remove_all()
        valid = [p for p in self._config.recent_files if Path(p).exists()]
        if not valid:
            item = Gio.MenuItem.new(self._tr.t("no_recent"), None)
            self._recent_menu.append_item(item)
            return
        for path in valid[:8]:
            name = Path(path).name
            item = Gio.MenuItem.new(name, "win.open-recent")
            item.set_action_and_target_value(
                "win.open-recent", GLib.Variant.new_string(path)
            )
            self._recent_menu.append_item(item)

    # --- Actions & Events ---

    def exec_on_active(self, cmd: str) -> None:
        tab = self.active_tab()
        if tab is not None:
            tab.editor.exec_command(cmd)

    def _set_outline_visible(self, visible: bool) -> None:
        self._split_view.set_show_sidebar(visible)
        self._config.show_outline = visible
        if self._sidebar_btn.get_active() != visible:
            self._sidebar_btn.set_active(visible)

    def toggle_outline(self) -> None:
        self._set_outline_visible(not self._split_view.get_show_sidebar())

    def _on_outline_row_activated(
        self, _listbox: Gtk.ListBox, row: Gtk.ListBoxRow
    ) -> None:
        tab = self.active_tab()
        idx = getattr(row, "outline_index", -1)
        if tab is not None and 0 <= idx < len(tab.outline_items):
            item = tab.outline_items[idx]
            tab.editor.scroll_to_heading(str(item.get("id", "")), item.get("line"))

    def open_find(self, focus_replace: bool = False) -> None:
        self._search_bar.set_search_mode(True)
        if focus_replace:
            self._replace_entry.grab_focus()
        else:
            self._find_entry.grab_focus()

    def _on_find_changed(self, *_args: object) -> None:
        tab = self.active_tab()
        if tab is None:
            return
        query = self._find_entry.get_text()
        case_sensitive = self._case_toggle.get_active()
        tab.editor.find_text(query, case_sensitive)

    def _on_search_bar_toggled(self, bar: Gtk.SearchBar, _pspec: object) -> None:
        if not bar.get_search_mode():
            for tab in self.all_tabs():
                tab.editor.clear_find()

    def _apply_theme_to_adw(self, pref: str) -> None:
        sm = Adw.StyleManager.get_default()
        if pref == "dark":
            sm.set_color_scheme(Adw.ColorScheme.FORCE_DARK)
        elif pref == "light":
            sm.set_color_scheme(Adw.ColorScheme.FORCE_LIGHT)
        else:
            sm.set_color_scheme(Adw.ColorScheme.DEFAULT)

    def set_theme(self, pref: str) -> None:
        self._config.theme = pref
        self._apply_theme_to_adw(pref)
        for tab in self.all_tabs():
            tab.editor.set_theme_preference(pref)

    def set_direction(self, direction: str) -> None:
        self._config.direction = direction
        for tab in self.all_tabs():
            tab.editor.set_direction(direction)

    def choose_arabic_font_dialog(self) -> None:
        dialog = Gtk.FontDialog(title=self._tr.t("arabic_font_dialog_title"))
        initial_desc = None
        if self._config.arabic_font:
            desc_str = self._config.arabic_font
            if self._config.arabic_font_weight:
                desc_str = f"{desc_str} {self._config.arabic_font_weight}"
            initial_desc = Pango.FontDescription.from_string(desc_str)
        dialog.choose_font(self, initial_desc, None, self._on_arabic_font_chosen)

    def _on_arabic_font_chosen(
        self, dialog: Gtk.FontDialog, result: object
    ) -> None:
        try:
            desc = dialog.choose_font_finish(result)
        except GLib.Error:
            return
        if desc is None:
            return
        family = (desc.get_family() or "").strip()
        if not family:
            return
        weight = int(desc.get_weight())
        weight = weight if 100 <= weight <= 900 else 0
        self._config.arabic_font = family
        self._config.arabic_font_weight = weight
        self._config.save()
        for tab in self.all_tabs():
            tab.editor.set_arabic_font(family, weight)
        label = f"{family} ({weight})" if weight and weight != 400 else family
        self.show_toast(self._tr.t("arabic_font_set", font=label))

    def reset_arabic_font(self) -> None:
        self._config.arabic_font = ""
        self._config.arabic_font_weight = 0
        self._config.save()
        for tab in self.all_tabs():
            tab.editor.set_arabic_font("", 0)
        self.show_toast(self._tr.t("arabic_font_reset_toast"))

    def set_ui_lang(self, pref: str) -> None:
        self._config.ui_lang = pref
        resolved = resolve_language(pref)
        for tab in self.all_tabs():
            tab.editor.set_ui_lang(resolved)
        self._config.save()
        self.show_toast(self._tr.t("lang_restart"))

    def toggle_focus_mode(self) -> None:
        self._config.focus_mode = not self._config.focus_mode
        for tab in self.all_tabs():
            tab.editor.set_focus_mode(self._config.focus_mode)
        self.show_toast(
            self._tr.t("focus_on" if self._config.focus_mode else "focus_off")
        )

    def toggle_statusbar(self) -> None:
        self._config.show_statusbar = not self._config.show_statusbar
        self._statusbar.set_visible(self._config.show_statusbar)

    def change_zoom(self, delta: float | None) -> None:
        new_zoom = 1.0 if delta is None else max(0.7, min(2.0, self._config.zoom + delta))
        self._config.zoom = round(new_zoom, 2)
        for tab in self.all_tabs():
            tab.editor.set_zoom_level(self._config.zoom)
        self._zoom_label.set_label(f"{round(self._config.zoom * 100)}%")

    def _on_source_btn_toggled(self, _btn: Gtk.ToggleButton) -> None:
        if self._syncing_toggle:
            return
        tab = self.active_tab()
        if tab is not None:
            tab.editor.toggle_source_mode()

    def _on_split_btn_toggled(self, _btn: Gtk.ToggleButton) -> None:
        if self._syncing_toggle:
            return
        tab = self.active_tab()
        if tab is not None:
            tab.editor.toggle_split_mode()

    def _update_scroll_sync_btn_ui(self) -> None:
        bound = self._config.scroll_sync
        self._scroll_sync_btn.set_tooltip_text(
            self._tr.t("scroll_sync_bound_tip" if bound else "scroll_sync_unbound_tip")
        )

    def _on_scroll_sync_btn_toggled(self, btn: Gtk.ToggleButton) -> None:
        if self._syncing_toggle:
            return
        bound = bool(btn.get_active())
        self._config.scroll_sync = bound
        self._update_scroll_sync_btn_ui()
        for tab in self.all_tabs():
            tab.editor.set_scroll_sync(bound)
        self.show_toast(
            self._tr.t("scroll_sync_on" if bound else "scroll_sync_off")
        )

    def show_toast(self, message: str) -> None:
        toast = Adw.Toast.new(message)
        toast.set_timeout(2)
        self._toast_overlay.add_toast(toast)

    def _on_reload_from_disk(self, _banner: Adw.Banner) -> None:
        tab = self.active_tab()
        if tab is not None and tab.current_file is not None:
            tab.has_external_change = False
            self._change_banner.set_revealed(False)
            if tab.load_gfile(tab.current_file):
                self.show_toast(self._tr.t("reloaded"))

    def _on_files_drop(
        self, _target: Gtk.DropTarget, value: object, _x: float, _y: float
    ) -> bool:
        if isinstance(value, Gdk.FileList):
            files = value.get_files()
            if files:
                self.open_gfiles(files)
                return True
        elif isinstance(value, Gio.File):
            self.open_gfiles([value])
            return True
        return False

    # --- File Dialogs (Multi-File Open + Per-Tab Save/Export) ---

    def open_recent_path(self, path: str) -> None:
        self.open_gfiles([Gio.File.new_for_path(path)])

    def open_file_dialog(self) -> None:
        dialog = Gtk.FileDialog(title=self._tr.t("open_dialog_title"))
        filters = Gio.ListStore.new(Gtk.FileFilter)

        md_filter = Gtk.FileFilter()
        md_filter.set_name(self._tr.t("md_files"))
        md_filter.add_pattern("*.md")
        md_filter.add_pattern("*.markdown")
        md_filter.add_pattern("*.txt")
        filters.append(md_filter)

        all_filter = Gtk.FileFilter()
        all_filter.set_name(self._tr.t("all_files"))
        all_filter.add_pattern("*")
        filters.append(all_filter)

        dialog.set_filters(filters)
        dialog.open_multiple(self, None, self._on_open_multiple_finish)

    def _on_open_multiple_finish(
        self, dialog: Gtk.FileDialog, result: object
    ) -> None:
        try:
            file_list = dialog.open_multiple_finish(result)
        except GLib.Error:
            return
        if file_list is None:
            return
        files: list[Gio.File] = []
        for idx in range(file_list.get_n_items()):
            item = file_list.get_item(idx)
            if isinstance(item, Gio.File):
                files.append(item)
        if files:
            self.open_gfiles(files)

    def save_file(
        self,
        tab: EditorTab | None = None,
        after_save: Callable[[], None] | None = None,
    ) -> None:
        target = tab or self.active_tab()
        if target is None:
            return
        if target.current_file is None:
            self.save_file_as(tab=target, after_save=after_save)
            return
        self._write_tab_to_gfile(target, target.current_file, after_save=after_save)

    def save_file_as(
        self,
        tab: EditorTab | None = None,
        after_save: Callable[[], None] | None = None,
    ) -> None:
        target = tab or self.active_tab()
        if target is None:
            return
        dialog = Gtk.FileDialog(title=self._tr.t("save_dialog_title"))
        dialog.set_initial_name(
            target.current_file.get_basename()
            if target.current_file is not None
            else "document.md"
        )
        dialog.save(
            self,
            None,
            lambda d, res: self._on_save_dialog_finish(d, res, target, after_save),
        )

    def _on_save_dialog_finish(
        self,
        dialog: Gtk.FileDialog,
        result: object,
        tab: EditorTab,
        after_save: Callable[[], None] | None,
    ) -> None:
        try:
            gfile = dialog.save_finish(result)
        except GLib.Error:
            return
        if gfile is not None:
            tab.current_file = gfile
            parent = gfile.get_parent()
            if parent is not None:
                tab.editor.set_base_href(parent.get_uri())
            self._write_tab_to_gfile(tab, gfile, after_save=after_save)

    def _write_tab_to_gfile(
        self,
        tab: EditorTab,
        gfile: Gio.File,
        after_save: Callable[[], None] | None = None,
    ) -> None:
        def _on_markdown_ready(md_text: str) -> None:
            data = md_text.encode("utf-8")
            tab.ignore_next_monitor_event = True
            try:
                gfile.replace_contents(
                    data,
                    None,
                    False,
                    Gio.FileCreateFlags.REPLACE_DESTINATION,
                    None,
                )
            except GLib.Error as err:
                tab.ignore_next_monitor_event = False
                self.show_toast(self._tr.t("save_failed", err=err.message))
                return

            path = gfile.get_path()
            if path:
                self._config.add_recent_file(path)
                self._refresh_recent_menu()
            tab.is_modified = False
            tab.update_page_metadata()
            tab.watch_file()
            self.sync_from_active_tab(tab)
            self.show_toast(self._tr.t("saved"))
            if after_save is not None:
                after_save()

        tab.editor.get_markdown(_on_markdown_ready)

    def copy_as_html(self) -> None:
        tab = self.active_tab()
        if tab is None:
            return
        tab.editor.get_fragment_html(
            lambda html: tab.editor.copy_to_clipboard(html, self._tr.t("copied_html"))
        )

    def export_html_dialog(self) -> None:
        tab = self.active_tab()
        if tab is None:
            return
        dialog = Gtk.FileDialog(title=self._tr.t("export_dialog_title"))
        base = (
            tab.current_file.get_basename().rsplit(".", 1)[0]
            if tab.current_file is not None
            else "document"
        )
        dialog.set_initial_name(f"{base}.html")
        dialog.save(self, None, lambda d, res: self._on_export_html_finish(d, res, tab))

    def _on_export_html_finish(
        self, dialog: Gtk.FileDialog, result: object, tab: EditorTab
    ) -> None:
        try:
            gfile = dialog.save_finish(result)
        except GLib.Error:
            return
        if gfile is None:
            return

        title = gfile.get_basename().rsplit(".", 1)[0]

        def _on_html_ready(html: str) -> None:
            try:
                gfile.replace_contents(
                    html.encode("utf-8"),
                    None,
                    False,
                    Gio.FileCreateFlags.REPLACE_DESTINATION,
                    None,
                )
                self.show_toast(self._tr.t("exported_html"))
            except GLib.Error as err:
                self.show_toast(self._tr.t("export_failed", err=err.message))

        tab.editor.get_export_html(title, _on_html_ready)

    def print_document(self) -> None:
        tab = self.active_tab()
        if tab is not None:
            tab.editor.print_document(self)

    def _confirm_discard_for_tab(
        self,
        tab: EditorTab,
        on_discard: Callable[[], None],
        on_cancel: Callable[[], None] | None = None,
    ) -> None:
        t = self._tr.t
        dialog = Adw.AlertDialog(
            heading=t("discard_heading"),
            body=f"{tab.display_name()} — {t('discard_body')}",
        )
        dialog.add_response("cancel", t("cancel"))
        dialog.add_response("discard", t("discard"))
        dialog.add_response("save", t("save"))
        dialog.set_response_appearance("discard", Adw.ResponseAppearance.DESTRUCTIVE)
        dialog.set_response_appearance("save", Adw.ResponseAppearance.SUGGESTED)
        dialog.set_default_response("save")
        dialog.set_close_response("cancel")

        def _on_response(dlg: Adw.AlertDialog, res: object) -> None:
            choice = dlg.choose_finish(res)
            if choice == "discard":
                on_discard()
            elif choice == "save":
                self.save_file(tab=tab, after_save=on_discard)
            elif on_cancel is not None:
                on_cancel()

        dialog.choose(self, None, _on_response)

    def _save_window_state(self) -> None:
        width, height = self.get_default_size()
        if width > 0 and height > 0:
            self._config.window_width = width
            self._config.window_height = height
        self._config.save()

    def _on_close_request(self, _win: Gtk.Window) -> bool:
        self._save_window_state()
        dirty_tabs = [t for t in self.all_tabs() if t.is_modified]
        if not dirty_tabs:
            self._closing_window = True
            for t in self.all_tabs():
                t.dispose()
            return False

        first_dirty = dirty_tabs[0]
        if first_dirty.page is not None:
            self._tab_view.set_selected_page(first_dirty.page)

        def _after_resolved() -> None:
            first_dirty.is_modified = False
            self.close()

        self._confirm_discard_for_tab(first_dirty, on_discard=_after_resolved)
        return True


class MidadApplication(Adw.Application):
    """Main Libadwaita application."""

    def __init__(self, enable_inspector: bool = False) -> None:
        super().__init__(
            application_id=__app_id__,
            flags=Gio.ApplicationFlags.HANDLES_OPEN,
        )
        self._config = MidadConfig.load()
        self._translator = Translator(resolve_language(self._config.ui_lang))
        self._enable_inspector = enable_inspector

    def do_startup(self) -> None:
        Adw.Application.do_startup(self)
        Gtk.Window.set_default_icon_name(__app_id__)
        self._register_actions()

    def _register_actions(self) -> None:
        about_action = Gio.SimpleAction.new("about", None)
        about_action.connect("activate", self._on_about)
        self.add_action(about_action)

        quit_action = Gio.SimpleAction.new("quit", None)
        quit_action.connect("activate", lambda *_: self.quit())
        self.add_action(quit_action)
        self.set_accels_for_action("app.quit", ["<Primary>q"])

    def _attach_window_actions(self, win: MidadWindow) -> None:
        simple_actions: list[tuple[str, Callable[[], None], list[str]]] = [
            ("new-tab", lambda: win.new_tab(select=True), ["<Primary>t", "<Primary>n"]),
            ("close-tab", win.close_current_tab, ["<Primary>w"]),
            ("next-tab", win.select_next_tab, ["<Primary>Page_Down"]),
            ("prev-tab", win.select_prev_tab, ["<Primary>Page_Up"]),
            ("open", win.open_file_dialog, ["<Primary>o"]),
            ("save", lambda: win.save_file(), ["<Primary>s"]),
            ("save-as", lambda: win.save_file_as(), ["<Primary><Shift>s"]),
            ("copy-html", win.copy_as_html, []),
            ("export-html", win.export_html_dialog, ["<Primary><Shift>e"]),
            ("print", win.print_document, ["<Primary>p"]),
            ("find", lambda: win.open_find(False), ["<Primary>f"]),
            ("replace", lambda: win.open_find(True), ["<Primary>h"]),
            ("toggle-outline", win.toggle_outline, ["F9"]),
            ("toggle-focus", win.toggle_focus_mode, ["F11"]),
            ("toggle-statusbar", win.toggle_statusbar, []),
            ("zoom-in", lambda: win.change_zoom(0.1), ["<Primary>plus", "<Primary>equal"]),
            ("zoom-out", lambda: win.change_zoom(-0.1), ["<Primary>minus"]),
            ("zoom-reset", lambda: win.change_zoom(None), ["<Primary>0"]),
            ("choose-arabic-font", win.choose_arabic_font_dialog, []),
            ("reset-arabic-font", win.reset_arabic_font, []),
            ("fmt-h1", lambda: win.exec_on_active("h1"), []),
            ("fmt-h2", lambda: win.exec_on_active("h2"), []),
            ("fmt-h3", lambda: win.exec_on_active("h3"), []),
            ("fmt-h4", lambda: win.exec_on_active("h4"), []),
            ("fmt-p", lambda: win.exec_on_active("paragraph"), []),
        ]
        for name, handler, accels in simple_actions:
            act = Gio.SimpleAction.new(name, None)
            act.connect("activate", lambda _a, _p, fn=handler: fn())
            win.add_action(act)
            if accels:
                self.set_accels_for_action(f"win.{name}", accels)

        recent_act = Gio.SimpleAction.new("open-recent", GLib.VariantType.new("s"))
        recent_act.connect(
            "activate", lambda _a, p: win.open_recent_path(p.get_string())
        )
        win.add_action(recent_act)

        theme_act = Gio.SimpleAction.new_stateful(
            "theme",
            GLib.VariantType.new("s"),
            GLib.Variant.new_string(self._config.theme),
        )
        theme_act.connect(
            "activate",
            lambda a, p: (a.set_state(p), win.set_theme(p.get_string())),
        )
        win.add_action(theme_act)

        dir_act = Gio.SimpleAction.new_stateful(
            "dir",
            GLib.VariantType.new("s"),
            GLib.Variant.new_string(self._config.direction),
        )
        dir_act.connect(
            "activate",
            lambda a, p: (a.set_state(p), win.set_direction(p.get_string())),
        )
        win.add_action(dir_act)

        lang_act = Gio.SimpleAction.new_stateful(
            "ui-lang",
            GLib.VariantType.new("s"),
            GLib.Variant.new_string(self._config.ui_lang),
        )
        lang_act.connect(
            "activate",
            lambda a, p: (a.set_state(p), win.set_ui_lang(p.get_string())),
        )
        win.add_action(lang_act)

    def _create_window(self) -> MidadWindow:
        win = MidadWindow(
            self,
            self._config,
            self._translator,
            enable_inspector=self._enable_inspector,
        )
        self._attach_window_actions(win)
        return win

    def _get_or_create_window(self) -> MidadWindow:
        win = self.get_active_window()
        if isinstance(win, MidadWindow):
            return win
        return self._create_window()

    def do_activate(self) -> None:
        win = self._get_or_create_window()
        win.present()

    def do_open(self, files: list[Gio.File], _n_files: int, _hint: str) -> None:
        win = self._get_or_create_window()
        if files:
            win.open_gfiles(files)
        win.present()

    def _on_about(self, *_args: object) -> None:
        about = Adw.AboutDialog(
            application_name=self._translator.t("app_name"),
            application_icon=__app_id__,
            developer_name="devopnem",
            version=__version__,
            comments=self._translator.t("about_comments"),
            license_type=Gtk.License.GPL_3_0,
            website="https://github.com/devopnem/midad",
        )
        about.present(self.get_active_window())


def main() -> int:
    argv, enable_inspector = _preparse_cli_flags(sys.argv)
    GLib.set_prgname(__app_id__)
    GLib.set_application_name("Midad")
    app = MidadApplication(enable_inspector=enable_inspector)
    return app.run(argv)


if __name__ == "__main__":
    raise SystemExit(main())
