"""Automated verification suite for Midad (Python modules, i18n, and Void packaging)."""

from __future__ import annotations

import json
import py_compile
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"

if str(SRC) not in sys.path:
    sys.path.insert(0, str(SRC))


class TestMidadIntegrity(unittest.TestCase):
    def test_all_python_files_compile(self) -> None:
        py_files = list(SRC.rglob("*.py"))
        self.assertGreaterEqual(len(py_files), 5)
        for path in py_files:
            py_compile.compile(str(path), doraise=True)

    def test_config_persistence_and_clamping(self) -> None:
        from midad.config import MidadConfig

        with tempfile.TemporaryDirectory() as td:
            cfg_path = Path(td) / "settings.json"
            cfg = MidadConfig(
                window_width=1200,
                window_height=800,
                show_outline=False,
                theme="dark",
                direction="rtl",
                ui_lang="ar",
                zoom=1.25,
            )
            cfg.add_recent_file("/tmp/a.md")
            cfg.add_recent_file("/tmp/b.md")
            cfg.add_recent_file("/tmp/a.md")
            cfg.save(cfg_path)

            loaded = MidadConfig.load(cfg_path)
            self.assertEqual(loaded.window_width, 1200)
            self.assertEqual(loaded.window_height, 800)
            self.assertFalse(loaded.show_outline)
            self.assertEqual(loaded.theme, "dark")
            self.assertEqual(loaded.direction, "rtl")
            self.assertEqual(loaded.ui_lang, "ar")
            self.assertAlmostEqual(loaded.zoom, 1.25)
            self.assertTrue(loaded.scroll_sync)
            self.assertEqual(loaded.recent_files, ["/tmp/a.md", "/tmp/b.md"])

            cfg.scroll_sync = False
            cfg.arabic_font = "Cairo"
            cfg.arabic_font_weight = 500
            cfg.save(cfg_path)
            reloaded = MidadConfig.load(cfg_path)
            self.assertFalse(reloaded.scroll_sync)
            self.assertEqual(reloaded.arabic_font, "Cairo")
            self.assertEqual(reloaded.arabic_font_weight, 500)

            cfg_path.write_text(
                json.dumps({"zoom": 9.9, "theme": "invalid", "ui_lang": "xx", "window_width": 10}),
                encoding="utf-8",
            )
            clamped = MidadConfig.load(cfg_path)
            self.assertEqual(clamped.zoom, 2.0)
            self.assertEqual(clamped.theme, "system")
            self.assertEqual(clamped.ui_lang, "system")
            self.assertEqual(clamped.window_width, 1120)

    def test_i18n_keys_complete(self) -> None:
        from midad.i18n import STRINGS, Translator

        self.assertEqual(set(STRINGS["en"].keys()), set(STRINGS["ar"].keys()))
        en_tr = Translator("en")
        ar_tr = Translator("ar")
        self.assertEqual(en_tr.t("app_name"), "Midad")
        self.assertIn("مِداد", ar_tr.t("app_name"))

    def test_void_packaging_best_practices(self) -> None:
        tpl = (ROOT / "packaging" / "void" / "template").read_text(encoding="utf-8")
        self.assertIn("libwebkitgtk60", tpl)
        self.assertNotIn("webkitgtk6.0", tpl)
        self.assertIn("do_check()", tpl)
        self.assertIn("metainfo.xml", tpl)
        self.assertIn("vman data/midad.1", tpl)

        # Validate AppStream XML well-formedness
        meta = ROOT / "data" / "io.github.devopnem.Midad.metainfo.xml"
        tree = ET.parse(meta)
        root = tree.getroot()
        self.assertEqual(root.tag, "component")
        self.assertIsNotNone(root.find("id"))
        self.assertTrue((ROOT / "LICENSE").exists())
        self.assertTrue((ROOT / "data" / "midad.1").exists())


if __name__ == "__main__":
    unittest.main()
