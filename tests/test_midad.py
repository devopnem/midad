"""Automated verification suite for Midad (Python modules, i18n, JS engine, and Void packaging)."""

from __future__ import annotations

import json
import py_compile
import shutil
import subprocess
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
            self.assertTrue(loaded.show_diff_markers)
            self.assertEqual(loaded.recent_files, ["/tmp/a.md", "/tmp/b.md"])

            cfg.scroll_sync = False
            cfg.show_diff_markers = False
            cfg.restore_session = False
            cfg.session_files = ["/tmp/one.md", "/tmp/two.md", "/tmp/one.md"]
            cfg.session_active_index = 1
            cfg.arabic_font = "Cairo"
            cfg.arabic_font_weight = 500
            cfg.save(cfg_path)
            reloaded = MidadConfig.load(cfg_path)
            self.assertFalse(reloaded.scroll_sync)
            self.assertFalse(reloaded.show_diff_markers)
            self.assertFalse(reloaded.restore_session)
            self.assertEqual(reloaded.session_files, ["/tmp/one.md", "/tmp/two.md"])
            self.assertEqual(reloaded.session_active_index, 1)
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
        self.assertIn("Rich Text", en_tr.t("copy_rich_text"))
        self.assertIn("نسخ نص منسق", ar_tr.t("copy_rich_text"))

    def test_web_assets_and_js_features(self) -> None:
        web_dir = SRC / "midad" / "web"
        html = (web_dir / "index.html").read_text(encoding="utf-8")
        css = (web_dir / "editor.css").read_text(encoding="utf-8")
        js = (web_dir / "editor.js").read_text(encoding="utf-8")

        self.assertIn('id="diff-drawer"', html)
        self.assertIn(".toc-block", css)
        self.assertIn('[data-diff="added"]', css)
        self.assertIn("activeHeading", js)
        self.assertIn("getRichCopyPayload", js)
        self.assertIn("prepareForPrint", js)
        self.assertIn("insertOrUpdateToc", js)
        self.assertIn("computeLineDiff", js)
        self.assertIn("deleteHeadingSection", js)
        wv_src = (SRC / "midad" / "webview.py").read_text(encoding="utf-8")
        self.assertIn("set_background_color", wv_src)
        self.assertIn('class="dark"', wv_src)

        node = shutil.which("node")
        if node:
            subprocess.run([node, "--check", str(web_dir / "editor.js")], check=True)
            # Run behavioral verification of pure JS helpers inside Node.js
            harness = r"""
const fs = require('fs');
const vm = require('vm');
const noop = () => {};
const makeEl = () => ({
  addEventListener: noop,
  classList: { add: noop, remove: noop, toggle: noop, contains: () => true },
  dataset: {},
  style: { setProperty: noop, removeProperty: noop },
  setAttribute: noop,
  removeAttribute: noop,
  querySelector: () => null,
  querySelectorAll: () => [],
  children: [],
  value: '',
  innerHTML: '',
});
const sandbox = {
  window: { addEventListener: noop, getSelection: () => null, getComputedStyle: () => ({ lineHeight: '24px', getPropertyValue: () => '' }) },
  document: {
    getElementById: () => makeEl(),
    addEventListener: noop,
    querySelector: () => null,
    documentElement: makeEl(),
    body: makeEl(),
  },
  Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
  requestAnimationFrame: (fn) => fn(),
  cancelAnimationFrame: noop,
  setTimeout: () => 0,
  clearTimeout: noop,
  Uint32Array,
  Map, Set, RegExp, JSON, Math, Date, Number, String, Boolean, Array,
};
sandbox.window.document = sandbox.document;
vm.runInNewContext(fs.readFileSync(process.argv[1], 'utf8'), sandbox);
const api = sandbox.window.MidadEditor;

// 1. Arabic & English slugify with deduplication
const seen = new Map();
const s1 = api.slugifyHeading('المقدمة الأولى', seen);
const s2 = api.slugifyHeading('المقدمة الأولى', seen);
const s3 = api.slugifyHeading('Hello, World!', seen);
if (s1 !== 'المقدمة-الأولى' || s2 !== 'المقدمة-الأولى-1' || s3 !== 'hello-world') {
  throw new Error(`Unexpected slugs: ${s1}, ${s2}, ${s3}`);
}

// 2. extractSourceHeadings skips frontmatter & fenced code blocks
const sampleMd = [
  '---',
  'title: Test',
  '---',
  '# العنوان الرئيسي',
  '```bash',
  '# not a heading',
  'echo hi',
  '```',
  '## القسم الفرعي',
].join('\n');
const headings = api.extractSourceHeadings(sampleMd);
if (headings.length !== 2 || headings[0].text !== 'العنوان الرئيسي' || headings[1].line !== 8) {
  throw new Error('extractSourceHeadings failed: ' + JSON.stringify(headings));
}

// 3. Auto-TOC Markdown generation
const toc = api.buildTocMarkdown(headings);
if (!toc.includes('<!-- TOC -->') || !toc.includes('- [العنوان الرئيسي](#العنوان-الرئيسي)') || !toc.includes('  - [القسم الفرعي](#القسم-الفرعي)')) {
  throw new Error('buildTocMarkdown failed: ' + toc);
}

// 4. Line Diff engine
const diff = api.computeLineDiff('سطر أول\nسطر قديم\nسطر أخير', 'سطر أول\nسطر معدّل\nسطر مضاف\nسطر أخير');
if (diff.added !== 2 || diff.removed !== 1) {
  throw new Error('computeLineDiff failed: ' + JSON.stringify(diff));
}
// 5. Granular per-item diff markers (inserting 1 bullet marks ONLY that bullet as added)
const baseList = ['li:أول', 'li:ثاني', 'li:ثالث', 'li:خامس'];
const insertedList = ['li:أول', 'li:ثاني', 'li:ثالث', 'li:جملة مضافة جديدة', 'li:خامس'];
const stInsert = api.computeUnitDiffStatuses(baseList, insertedList);
if (JSON.stringify(stInsert) !== JSON.stringify([null, null, null, 'added', null])) {
  throw new Error('Per-item insert diff failed: ' + JSON.stringify(stInsert));
}
const editedList = ['li:أول', 'li:ثاني معدّل', 'li:ثالث', 'li:خامس'];
const stEdit = api.computeUnitDiffStatuses(baseList, editedList);
if (JSON.stringify(stEdit) !== JSON.stringify([null, 'modified', null, null])) {
  throw new Error('Per-item edit diff failed: ' + JSON.stringify(stEdit));
}
// 6. Tight Markdown paragraph grouping (no spurious blank lines inserted)
const khutba = [
  'أريد خطبة جمعة حول',
  'الرياء',
  '',
  'أرجو أن تكون الخطبة مركبة من خطبتين:',
  '# الخطبة الأولى',
  '1. الفكرة الأولى',
  '2. الفكرة الثانية',
  'وبنفس الطريقة الخطبة الثانية.',
  'حاول أن تكون الخطبة مدللة.',
].join('\n');
const khutbaHtml = api.markdownToHtml(khutba);
if (!khutbaHtml.includes('أريد خطبة جمعة حول<br>الرياء')) {
  throw new Error('Consecutive lines were not grouped with <br>: ' + khutbaHtml);
}
if (!khutbaHtml.includes('وبنفس الطريقة الخطبة الثانية.<br>حاول أن تكون الخطبة مدللة.')) {
  throw new Error('Trailing consecutive lines were not grouped with <br>: ' + khutbaHtml);
}
if (!khutbaHtml.includes('data-tight="true"')) {
  throw new Error('Tight block marker missing: ' + khutbaHtml);
}
// 7. Tables with <br>, multiline wrapped rows, and escaped pipes
const tableMd = [
  '| الموضع الحالي | التقسيم المقترح |',
  '| --- | --- |',
  '| **فصل 1** | **أولًا:** نص أول.<br>',
  '',
  '<br>**ثانيًا:** نص ثانٍ مع `<br>` حرفي. |',
  '| **فصل 2** | وصف عادي مع \\| عمود |',
  '| **فصل 3** | سطر أخير.',
  '',
  '|',
].join('\n');
const tableHtml = api.markdownToHtml(tableMd);
const tbodyMatch = tableHtml.match(/<tbody>([\s\S]*?)<\/tbody>/);
if (!tbodyMatch) {
  throw new Error('Table tbody missing: ' + tableHtml);
}
const trCount = (tbodyMatch[1].match(/<tr>/g) || []).length;
if (trCount !== 3) {
  throw new Error(`Expected 3 table body rows, got ${trCount}: ` + tableHtml);
}
if (!tbodyMatch[1].includes('<br><br><strong>ثانيًا:</strong>')) {
  throw new Error('Expected <br><br> and bold inside multiline table cell: ' + tbodyMatch[1]);
}
if (!tbodyMatch[1].includes('<code dir="ltr">&lt;br&gt;</code>')) {
  throw new Error('Expected inline code `<br>` to stay escaped: ' + tbodyMatch[1]);
}
if (!tbodyMatch[1].includes('وصف عادي مع | عمود')) {
  throw new Error('Expected escaped pipe to render literally inside cell: ' + tbodyMatch[1]);
}
console.log('NODE_TESTS_PASSED');
"""
            res = subprocess.run(
                [node, "-e", harness, str(web_dir / "editor.js")],
                check=True,
                capture_output=True,
                text=True,
            )
            self.assertIn("NODE_TESTS_PASSED", res.stdout)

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
