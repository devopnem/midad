"""Persistent JSON configuration for Midad."""

from __future__ import annotations

import json
import os
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any


def get_config_dir() -> Path:
    xdg = os.environ.get("XDG_CONFIG_HOME")
    base = Path(xdg) if xdg else Path.home() / ".config"
    return base / "midad"


def get_config_path() -> Path:
    return get_config_dir() / "settings.json"


@dataclass
class MidadConfig:
    window_width: int = 1120
    window_height: int = 760
    show_outline: bool = True
    show_statusbar: bool = True
    theme: str = "system"      # "system" | "light" | "dark"
    direction: str = "auto"    # "auto" | "rtl" | "ltr"
    ui_lang: str = "system"    # "system" | "en" | "ar"
    zoom: float = 1.0
    focus_mode: bool = False
    scroll_sync: bool = True
    show_diff_markers: bool = True
    restore_session: bool = True
    arabic_font: str = ""
    arabic_font_weight: int = 0
    recent_files: list[str] = field(default_factory=list)
    session_files: list[str] = field(default_factory=list)
    session_active_index: int = 0

    @classmethod
    def load(cls, path: Path | None = None) -> "MidadConfig":
        cfg_path = path or get_config_path()
        if not cfg_path.exists():
            return cls()
        try:
            raw: dict[str, Any] = json.loads(cfg_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return cls()

        cfg = cls()
        if isinstance(raw.get("window_width"), int) and raw["window_width"] >= 480:
            cfg.window_width = raw["window_width"]
        if isinstance(raw.get("window_height"), int) and raw["window_height"] >= 360:
            cfg.window_height = raw["window_height"]
        if isinstance(raw.get("show_outline"), bool):
            cfg.show_outline = raw["show_outline"]
        if isinstance(raw.get("show_statusbar"), bool):
            cfg.show_statusbar = raw["show_statusbar"]
        if raw.get("theme") in ("system", "light", "dark"):
            cfg.theme = raw["theme"]
        if raw.get("direction") in ("auto", "rtl", "ltr"):
            cfg.direction = raw["direction"]
        if raw.get("ui_lang") in ("system", "en", "ar"):
            cfg.ui_lang = raw["ui_lang"]
        if isinstance(raw.get("zoom"), (int, float)):
            cfg.zoom = max(0.7, min(2.0, float(raw["zoom"])))
        if isinstance(raw.get("focus_mode"), bool):
            cfg.focus_mode = raw["focus_mode"]
        if isinstance(raw.get("scroll_sync"), bool):
            cfg.scroll_sync = raw["scroll_sync"]
        if isinstance(raw.get("show_diff_markers"), bool):
            cfg.show_diff_markers = raw["show_diff_markers"]
        if isinstance(raw.get("restore_session"), bool):
            cfg.restore_session = raw["restore_session"]
        if isinstance(raw.get("arabic_font"), str):
            cfg.arabic_font = raw["arabic_font"].strip()
        if isinstance(raw.get("arabic_font_weight"), int):
            w = raw["arabic_font_weight"]
            cfg.arabic_font_weight = w if 100 <= w <= 900 else 0
        if isinstance(raw.get("recent_files"), list):
            cfg.recent_files = [
                str(p) for p in raw["recent_files"] if isinstance(p, str)
            ][:10]
        if isinstance(raw.get("session_files"), list):
            seen_session: set[str] = set()
            deduped: list[str] = []
            for p in raw["session_files"]:
                if isinstance(p, str) and p and p not in seen_session:
                    seen_session.add(p)
                    deduped.append(p)
            cfg.session_files = deduped[:30]
        if isinstance(raw.get("session_active_index"), int) and raw["session_active_index"] >= 0:
            cfg.session_active_index = raw["session_active_index"]
        return cfg

    def save(self, path: Path | None = None) -> None:
        cfg_path = path or get_config_path()
        try:
            cfg_path.parent.mkdir(parents=True, exist_ok=True)
            tmp_path = cfg_path.with_suffix(".tmp")
            tmp_path.write_text(
                json.dumps(asdict(self), ensure_ascii=False, indent=2),
                encoding="utf-8",
            )
            tmp_path.replace(cfg_path)
        except OSError:
            pass

    def add_recent_file(self, file_path: str) -> None:
        if not file_path:
            return
        self.recent_files = [p for p in self.recent_files if p != file_path]
        self.recent_files.insert(0, file_path)
        self.recent_files = self.recent_files[:10]
