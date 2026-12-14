(() => {
  const editor = document.getElementById("wysiwyg-editor");
  const sourceArea = document.getElementById("source-editor");
  const sourcePane = document.getElementById("source-pane");
  const wysiwygPane = document.getElementById("wysiwyg-pane");
  const slashMenu = document.getElementById("slash-menu");
  const modal = document.getElementById("midad-modal");
  const modalTitle = document.getElementById("modal-title");
  const modalBody = document.getElementById("modal-body");
  const modalCancel = document.getElementById("modal-cancel");
  const modalConfirm = document.getElementById("modal-confirm");
  const diffDrawer = document.getElementById("diff-drawer");
  const diffTitle = document.getElementById("diff-title");
  const diffStats = document.getElementById("diff-stats");
  const diffModeTabs = document.getElementById("diff-mode-tabs");
  const diffBody = document.getElementById("diff-body");
  const diffClose = document.getElementById("diff-close");

  // View mode: "wysiwyg" | "split" | "source"
  let viewMode = "wysiwyg";
  let uiLang = "en";
  let suppressDirty = false;
  let metaTimer = null;
  let undoTimer = null;
  let splitSyncTimer = null;
  let diffTimer = null;
  let scrollSyncEnabled = true;
  let scrollSyncOrigin = null;
  let scrollSyncReleaseTimer = null;
  let customArabicFont = "";
  let customArabicWeight = 0;

  // Active Heading Tracking state
  let activeHeadingId = "";
  let headingScrollLockUntil = 0;
  let activeHeadingRaf = null;

  // Auto-TOC state
  let lastTocSignature = "";

  // Inline Diff & Baseline state
  let savedBaseline = "";
  let savedBaselineUnits = [];
  let previousVersion = null;
  let externalDiskContent = null;
  let diffDrawerMode = "saved";
  let showDiffMarkers = true;

  const undoStack = [];
  let undoIndex = -1;
  const MAX_HISTORY = 100;

  let findMatches = [];
  let findIndex = -1;
  let lastFindQuery = "";
  let lastFindCase = false;

  let activeModalConfirm = null;
  let savedSelectionRange = null;

  let slashOpen = false;
  let slashIndex = 0;
  let slashBlock = null;

  const UI_TEXT = {
    en: {
      placeholder: "Start writing… Type / for commands, # for headings, or ``` for code",
      sourcePlaceholder: "# Start writing here...",
      copy: "Copy",
      wrap: "Wrap",
      addRow: "+ Row",
      addCol: "+ Col",
      delRow: "- Row",
      delCol: "- Col",
      frontmatter: "YAML Frontmatter",
      collapse: "Toggle",
      insertLink: "Insert Link",
      linkText: "Label",
      linkUrl: "URL",
      insertTable: "Insert Table",
      rowsLabel: "Rows (including header)",
      colsLabel: "Columns",
      cancel: "Cancel",
      insert: "Insert",
      linkTip: "Ctrl+Click to open link",
      tocTitle: "Table of Contents",
      tocRefresh: "Update",
      tocRemove: "Remove",
      tocEmpty: "Add headings to populate the table of contents.",
      tocUpdated: "Table of contents updated",
      diffTitleSaved: "Unsaved Changes (vs. Last Save)",
      diffTitlePrev: "Changes vs. Previous Version",
      diffTitleDisk: "Current Buffer vs. External File on Disk",
      diffTabSaved: "Last Save",
      diffTabPrev: "Previous",
      diffTabDisk: "Disk File",
      diffNoChanges: "No differences found.",
      diffNoPrev: "No previous saved version is available yet.",
      diffNoDisk: "No external disk changes detected.",
      slash: [
        { cmd: "h1", label: "Heading 1", hint: "# " },
        { cmd: "h2", label: "Heading 2", hint: "## " },
        { cmd: "h3", label: "Heading 3", hint: "### " },
        { cmd: "toc", label: "Table of Contents", hint: "[TOC]" },
        { cmd: "codeblock", label: "Code Block", hint: "```" },
        { cmd: "table", label: "Table", hint: "| |" },
        { cmd: "checklist", label: "Task List", hint: "- [ ]" },
        { cmd: "alert-NOTE", label: "GitHub Note Alert", hint: "[!NOTE]" },
        { cmd: "alert-WARNING", label: "GitHub Warning Alert", hint: "[!WARNING]" },
        { cmd: "quote", label: "Blockquote", hint: "> " },
        { cmd: "frontmatter", label: "YAML Frontmatter", hint: "---" },
        { cmd: "hr", label: "Horizontal Rule", hint: "---" },
      ],
    },
    ar: {
      placeholder: "ابدأ الكتابة… اكتب / للأوامر، # للعنوان، أو ``` لكتلة كود",
      sourcePlaceholder: "# ابدأ الكتابة هنا...",
      copy: "نسخ",
      wrap: "التفاف",
      addRow: "+ صف",
      addCol: "+ عمود",
      delRow: "- صف",
      delCol: "- عمود",
      frontmatter: "بيانات YAML (Frontmatter)",
      collapse: "طي/فتح",
      insertLink: "إدراج رابط",
      linkText: "النص",
      linkUrl: "الرابط (URL)",
      insertTable: "إدراج جدول",
      rowsLabel: "عدد الصفوف (مع الترويسة)",
      colsLabel: "عدد الأعمدة",
      cancel: "إلغاء",
      insert: "إدراج",
      linkTip: "Ctrl+Click لفتح الرابط",
      tocTitle: "جدول المحتويات",
      tocRefresh: "تحديث",
      tocRemove: "حذف",
      tocEmpty: "أضف عناوين لتعبئة جدول المحتويات.",
      tocUpdated: "تم تحديث جدول المحتويات",
      diffTitleSaved: "التعديلات غير المحفوظة (مقارنة بآخر حفظ)",
      diffTitlePrev: "الفروقات مقارنة بالنسخة السابقة",
      diffTitleDisk: "المحتوى الحالي مقارنة بالملف على القرص",
      diffTabSaved: "آخر حفظ",
      diffTabPrev: "النسخة السابقة",
      diffTabDisk: "ملف القرص",
      diffNoChanges: "لا توجد فروقات.",
      diffNoPrev: "لا توجد نسخة سابقة محفوظة بعد.",
      diffNoDisk: "لا توجد تعديلات خارجية على القرص.",
      slash: [
        { cmd: "h1", label: "عنوان رئيسي 1", hint: "# " },
        { cmd: "h2", label: "عنوان 2", hint: "## " },
        { cmd: "h3", label: "عنوان 3", hint: "### " },
        { cmd: "toc", label: "جدول المحتويات (TOC)", hint: "[TOC]" },
        { cmd: "codeblock", label: "كتلة كود برمجي", hint: "```" },
        { cmd: "table", label: "جدول", hint: "| |" },
        { cmd: "checklist", label: "قائمة مهام", hint: "- [ ]" },
        { cmd: "alert-NOTE", label: "تنبيه ملاحظة (Note)", hint: "[!NOTE]" },
        { cmd: "alert-WARNING", label: "تنبيه تحذير (Warning)", hint: "[!WARNING]" },
        { cmd: "quote", label: "اقتباس", hint: "> " },
        { cmd: "frontmatter", label: "بيانات YAML", hint: "---" },
        { cmd: "hr", label: "خط فاصل", hint: "---" },
      ],
    },
  };

  function tr(key) {
    return (UI_TEXT[uiLang] || UI_TEXT.en)[key];
  }

  function postToHost(payload) {
    try {
      window.webkit?.messageHandlers?.midad?.postMessage(JSON.stringify(payload));
    } catch (_) {}
  }

  function markDirty() {
    if (!suppressDirty) {
      postToHost({ type: "dirty", value: true });
    }
    scheduleMetaUpdate();
    scheduleUndoSnapshot();
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // --- First-class BiDi Direction Detection ---
  const RTL_RE = /[\u0591-\u07FF\u08A0-\u08FF\uFB1D-\uFDFD\uFE70-\uFEFC]/;
  const ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
  const LTR_RE = /[A-Za-z\u00C0-\u02B8]/;

  function hasArabic(rawText) {
    return ARABIC_RE.test(String(rawText || ""));
  }

  function dirLangAttrs(rawText, explicitDir) {
    const dir = explicitDir || detectDir(rawText);
    return dir === "rtl" && hasArabic(rawText) ? `dir="rtl" lang="ar"` : `dir="${dir}"`;
  }

  function syncSourceLang() {
    if (hasArabic(sourceArea.value)) {
      sourceArea.setAttribute("lang", "ar");
    } else {
      sourceArea.removeAttribute("lang");
    }
  }

  function detectDir(rawText) {
    // Strip Markdown prefixes, inline code, and URLs so Arabic text starting with `code` still detects RTL
    const cleaned = String(rawText || "")
      .replace(/`[^`]*`/g, " ")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/^[#>*\-+\d.\s\[\]xX]+/, "");

    for (const ch of cleaned) {
      if (RTL_RE.test(ch)) return "rtl";
      if (LTR_RE.test(ch)) return "ltr";
    }
    // Secondary pass including inline text if first pass had only symbols/code
    for (const ch of String(rawText || "")) {
      if (RTL_RE.test(ch)) return "rtl";
      if (LTR_RE.test(ch)) return "ltr";
    }
    return "auto";
  }


  function unwrapListItemToParagraph(li) {
    const listEl = li.parentElement;
    if (!listEl || (listEl.tagName !== "UL" && listEl.tagName !== "OL")) return null;

    // Preserve any nested sub-lists separately
    const nestedLists = Array.from(li.children).filter(
      (ch) => ch.tagName === "UL" || ch.tagName === "OL"
    );
    nestedLists.forEach((nl) => nl.remove());

    const p = document.createElement("p");
    p.innerHTML = li.innerHTML || "<br>";
    p.removeAttribute("style");
    syncBlockDir(p);

    const siblings = Array.from(listEl.children);
    const idx = siblings.indexOf(li);
    const beforeItems = siblings.slice(0, idx);
    const afterItems = siblings.slice(idx + 1);

    if (beforeItems.length === 0 && afterItems.length === 0) {
      listEl.replaceWith(p);
    } else if (beforeItems.length === 0) {
      li.remove();
      listEl.before(p);
    } else if (afterItems.length === 0) {
      li.remove();
      listEl.after(p);
    } else {
      const tailList = document.createElement(listEl.tagName.toLowerCase());
      if (listEl.className) tailList.className = listEl.className;
      afterItems.forEach((item) => tailList.appendChild(item));
      li.remove();
      listEl.after(p);
      p.after(tailList);
      syncBlockDir(tailList.firstElementChild || tailList);
    }

    let anchor = p;
    for (const nl of nestedLists) {
      anchor.after(nl);
      anchor = nl;
    }
    return p;
  }

  function normalizeEditorBlockDirs() {
    // Strip WebKit-injected inline background/direction styles on unwrapped blocks and sync dir
    for (const el of Array.from(editor.children)) {
      if (
        el.classList.contains("code-block") ||
        el.classList.contains("frontmatter-block") ||
        el.classList.contains("toc-block") ||
        el.classList.contains("table-wrap") ||
        el.classList.contains("gh-alert")
      ) {
        continue;
      }
      if (el.tagName === "DIV") {
        el.removeAttribute("style");
        syncBlockDir(el);
      } else if (el.tagName === "P" || /^H[1-6]$/.test(el.tagName) || el.tagName === "BLOCKQUOTE") {
        if (el.hasAttribute("style")) el.removeAttribute("style");
        if (!el.getAttribute("dir") || el.getAttribute("dir") === "auto") {
          syncBlockDir(el);
        }
      } else if (el.tagName === "UL" || el.tagName === "OL") {
        for (const li of Array.from(el.querySelectorAll("li"))) {
          if (li.hasAttribute("style")) li.removeAttribute("style");
          if (!li.getAttribute("dir") || li.getAttribute("dir") === "auto") {
            syncBlockDir(li);
          }
        }
      }
    }
  }

  function syncBlockDir(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return;
    if (el.classList.contains("code-block") || el.classList.contains("frontmatter-block")) {
      return;
    }
    const txt = el.textContent || "";
    const dir = detectDir(txt);
    el.setAttribute("dir", dir);
    if (dir === "rtl" && hasArabic(txt)) {
      el.setAttribute("lang", "ar");
    } else {
      el.removeAttribute("lang");
    }
    if (el.tagName === "LI") {
      const parentList = el.parentElement;
      if (parentList && (parentList.tagName === "UL" || parentList.tagName === "OL")) {
        const firstLi = parentList.querySelector(":scope > li");
        if (firstLi) {
          const firstTxt = firstLi.textContent || "";
          const pDir = detectDir(firstTxt);
          parentList.setAttribute("dir", pDir);
          if (pDir === "rtl" && hasArabic(firstTxt)) {
            parentList.setAttribute("lang", "ar");
          } else {
            parentList.removeAttribute("lang");
          }
        }
      }
    }
  }

  // --- Lightweight Offline Syntax Highlighter ---
  const LANG_KEYWORDS = {
    python: /\b(def|class|return|if|elif|else|for|while|import|from|as|try|except|finally|with|yield|async|await|lambda|None|True|False|pass|break|continue|raise|in|is|not|and|or)\b/g,
    py: /\b(def|class|return|if|elif|else|for|while|import|from|as|try|except|finally|with|yield|async|await|lambda|None|True|False|pass|break|continue|raise|in|is|not|and|or)\b/g,
    bash: /\b(if|then|else|elif|fi|for|in|do|done|while|case|esac|function|local|export|sudo|echo|cd|return|exit)\b/g,
    sh: /\b(if|then|else|elif|fi|for|in|do|done|while|case|esac|function|local|export|sudo|echo|cd|return|exit)\b/g,
    js: /\b(const|let|var|function|return|if|else|for|while|switch|case|break|continue|class|new|import|export|from|async|await|try|catch|finally|throw|true|false|null|undefined)\b/g,
    javascript: /\b(const|let|var|function|return|if|else|for|while|switch|case|break|continue|class|new|import|export|from|async|await|try|catch|finally|throw|true|false|null|undefined)\b/g,
    ts: /\b(const|let|var|function|return|if|else|for|while|interface|type|enum|class|new|import|export|from|async|await|try|catch|true|false|null|undefined)\b/g,
    c: /\b(int|char|void|float|double|long|short|unsigned|signed|struct|typedef|enum|const|static|extern|return|if|else|for|while|switch|case|break|continue|sizeof|NULL)\b/g,
    cpp: /\b(int|char|void|auto|bool|class|struct|template|typename|namespace|using|const|static|virtual|override|return|if|else|for|while|nullptr|true|false)\b/g,
    rust: /\b(fn|let|mut|pub|struct|enum|impl|trait|match|if|else|for|while|loop|return|use|mod|crate|self|Self|true|false|Some|None|Ok|Err)\b/g,
    go: /\b(func|package|import|var|const|type|struct|interface|return|if|else|for|range|switch|case|go|defer|chan|map|nil|true|false)\b/g,
    json: /\b(true|false|null)\b/g,
  };

  function highlightCode(code, lang) {
    const l = (lang || "").trim().toLowerCase();
    if (l === "diff") {
      return escapeHtml(code)
        .split("\n")
        .map((line) => {
          if (line.startsWith("+")) return `<span class="hl-add">${line}</span>`;
          if (line.startsWith("-")) return `<span class="hl-del">${line}</span>`;
          if (line.startsWith("@@")) return `<span class="hl-kw">${line}</span>`;
          return line;
        })
        .join("\n");
    }

    const tokens = [];
    const stash = (html) => {
      const idx = tokens.length;
      tokens.push(html);
      return `\u0001HL${idx}\u0001`;
    };

    let out = escapeHtml(code);
    // Comments
    if (["python", "py", "bash", "sh", "yaml", "yml", "toml"].includes(l)) {
      out = out.replace(/(#[^\n]*)/g, (m) => stash(`<span class="hl-com">${m}</span>`));
    } else if (["js", "javascript", "ts", "c", "cpp", "rust", "go"].includes(l)) {
      out = out.replace(/(\/\/[^\n]*|\/\*[\s\S]*?\*\/)/g, (m) =>
        stash(`<span class="hl-com">${m}</span>`)
      );
    }
    // Strings
    out = out.replace(/(&quot;(?:\\.|[^&]|&(?!quot;))*?&quot;|'(?:\\.|[^'\\])*')/g, (m) =>
      stash(`<span class="hl-str">${m}</span>`)
    );
    // Numbers
    out = out.replace(/\b(\d+(?:\.\d+)?)\b/g, '<span class="hl-num">$1</span>');
    // Keywords
    const kwRe = LANG_KEYWORDS[l];
    if (kwRe) {
      out = out.replace(kwRe, '<span class="hl-kw">$1</span>');
    }
    return out.replace(/\u0001HL(\d+)\u0001/g, (_m, i) => tokens[Number(i)]);
  }

  function applyHighlightToCodeBlock(cb) {
    const codeEl = cb.querySelector("pre code");
    if (!codeEl || document.activeElement === codeEl) return;
    const lang = cb.querySelector(".code-lang")?.value || "";
    const raw = codeEl.textContent || "";
    codeEl.innerHTML = highlightCode(raw, lang);
  }

  function parseInline(text) {
    const codeTokens = [];
    let processed = String(text || "").replace(/`([^`]+)`/g, (_m, code) => {
      const idx = codeTokens.length;
      codeTokens.push(`<code dir="ltr">${escapeHtml(code)}</code>`);
      return `\u0000CODE${idx}\u0000`;
    });

    processed = escapeHtml(processed);
    processed = processed.replace(/&lt;br\s*\/?&gt;/gi, "<br>");
    processed = processed.replace(
      /!\[([^\]]*)\]\(([^)\s]+)\)/g,
      '<img src="$2" alt="$1">'
    );
    processed = processed.replace(
      /\[([^\]]+)\]\(([^)\s]+)\)/g,
      `<a href="$2" title="${escapeHtml(tr("linkTip"))}">$1</a>`
    );
    processed = processed.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    processed = processed.replace(/__([^_]+)__/g, "<strong>$1</strong>");
    processed = processed.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
    processed = processed.replace(/~~([^~]+)~~/g, "<del>$1</del>");
    processed = processed.replace(/==([^=]+)==/g, "<mark>$1</mark>");

    return processed.replace(
      /\u0000CODE(\d+)\u0000/g,
      (_m, i) => codeTokens[Number(i)]
    );
  }

  function createFrontmatterHtml(yamlText) {
    return (
      `<div class="frontmatter-block" dir="ltr" contenteditable="false">` +
      `<div class="frontmatter-header">` +
      `<span>${escapeHtml(tr("frontmatter"))}</span>` +
      `<button type="button" class="frontmatter-toggle">${escapeHtml(tr("collapse"))}</button>` +
      `</div>` +
      `<textarea class="frontmatter-text" spellcheck="false">${escapeHtml(yamlText)}</textarea>` +
      `</div>`
    );
  }

  function createCodeBlockHtml(lang, codeText) {
    const safeLang = escapeHtml((lang || "").trim());
    const highlighted = highlightCode(codeText || "", lang);
    return (
      `<div class="code-block" dir="ltr">` +
      `<div class="code-toolbar" contenteditable="false">` +
      `<input class="code-lang" type="text" value="${safeLang}" placeholder="language" aria-label="Language">` +
      `<div class="code-actions">` +
      `<button type="button" class="wrap-btn">${escapeHtml(tr("wrap"))}</button>` +
      `<button type="button" class="copy-btn">${escapeHtml(tr("copy"))}</button>` +
      `</div>` +
      `</div>` +
      `<pre><code spellcheck="false" dir="ltr">${highlighted}</code></pre>` +
      `</div>`
    );
  }

  function createTableHtml(headers, alignments, rows) {
    const tblDir = detectDir(headers.join(" "));
    const thead =
      "<thead><tr>" +
      headers
        .map((h, idx) => {
          const al = alignments[idx] || "";
          const alAttr = al ? ` data-align="${al}"` : "";
          return `<th ${dirLangAttrs(h)}${alAttr}>${parseInline(h)}</th>`;
        })
        .join("") +
      "</tr></thead>";

    const tbody =
      "<tbody>" +
      rows
        .map(
          (r) =>
            "<tr>" +
            headers
              .map((_h, idx) => {
                const cell = r[idx] || "";
                const al = alignments[idx] || "";
                const alAttr = al ? ` data-align="${al}"` : "";
                return `<td ${dirLangAttrs(cell)}${alAttr}>${parseInline(cell)}</td>`;
              })
              .join("") +
            "</tr>"
        )
        .join("") +
      "</tbody>";

    return (
      `<div class="table-wrap">` +
      `<div class="table-toolbar" contenteditable="false">` +
      `<button type="button" class="table-btn" data-tcmd="add-row">${escapeHtml(tr("addRow"))}</button>` +
      `<button type="button" class="table-btn" data-tcmd="add-col">${escapeHtml(tr("addCol"))}</button>` +
      `<button type="button" class="table-btn" data-tcmd="del-row">${escapeHtml(tr("delRow"))}</button>` +
      `<button type="button" class="table-btn" data-tcmd="del-col">${escapeHtml(tr("delCol"))}</button>` +
      `</div>` +
      `<table dir="${tblDir}">${thead}${tbody}</table>` +
      `</div>`
    );
  }

  function splitTableRow(rowStr) {
    let s = String(rowStr || "").trim();
    if (s.startsWith("|")) s = s.slice(1);
    if (/(?:^|[^\\])\|$/.test(s)) s = s.slice(0, -1);
    const cells = [];
    let cur = "";
    let inCode = false;
    for (let idx = 0; idx < s.length; idx++) {
      const ch = s[idx];
      if (ch === "`") {
        inCode = !inCode;
        cur += ch;
      } else if (ch === "\\" && !inCode && idx + 1 < s.length && s[idx + 1] === "|") {
        cur += "|";
        idx++;
      } else if (ch === "|" && !inCode) {
        cells.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells;
  }

  function isTableSeparatorLine(line) {
    const s = String(line || "").trim();
    if (!s.includes("|")) return false;
    const cells = splitTableRow(s);
    if (cells.length === 0) return false;
    if (cells.length === 1 && !(s.startsWith("|") && s.endsWith("|"))) return false;
    return cells.every((c) => /^:?\s*-{2,}\s*:?$/.test(c) || (cells.length >= 2 && /^:?\s*-+\s*:?$/.test(c)));
  }

  function endsWithUnescapedPipe(line) {
    const s = String(line || "").trim();
    return s.length > 0 && /(?:^|[^\\])\|$/.test(s);
  }

  function joinMultilineTableRow(rowLines) {
    let acc = "";
    for (const raw of rowLines) {
      const seg = String(raw || "").trim();
      if (!seg) continue;
      if (!acc) {
        acc = seg;
        continue;
      }
      if (seg === "|") {
        acc += "|";
        continue;
      }
      const prevEndsBr = /<br\s*\/?>$/i.test(acc);
      const nextStartsBr = /^<br\s*\/?>/i.test(seg);
      if (prevEndsBr || nextStartsBr) {
        acc += seg;
      } else {
        acc += "<br>" + seg;
      }
    }
    return acc;
  }

  function parseTableAlignment(sepLine) {
    return splitTableRow(sepLine).map((cell) => {
      const c = cell.trim();
      const left = c.startsWith(":");
      const right = c.endsWith(":");
      if (left && right) return "center";
      if (right) return "right";
      if (left) return "left";
      return "";
    });
  }

  function createTaskItemHtml(checked, contentHtml, dir = "auto", rawText = "") {
    const state = checked ? "true" : "false";
    const checkedAttr = checked ? " checked" : "";
    const langAttr = dir === "rtl" && hasArabic(rawText || contentHtml) ? ' lang="ar"' : "";
    return (
      `<li class="task-item" data-checked="${state}" dir="${dir}"${langAttr}>` +
      `<input type="checkbox" class="task-checkbox"${checkedAttr} contenteditable="false">` +
      `<span class="task-text" dir="${dir}"${langAttr}>${contentHtml || "<br>"}</span>` +
      `</li>`
    );
  }

  // Recursive nested list parser (supports indented ul/ol/task lists with proper RTL/LTR dir)
  function parseListBlock(lines, startIdx) {
    const items = [];
    let i = startIdx;
    const listRe = /^(\s*)([-*+]|\d+\.)\s+(.*)$/;

    while (i < lines.length) {
      const m = lines[i].match(listRe);
      if (!m) break;
      const indent = m[1].replace(/\t/g, "  ").length;
      const marker = m[2];
      const rawRest = m[3];
      const taskMatch = rawRest.match(/^\[([ xX])\]\s+(.*)$/);
      items.push({
        indent,
        type: /\d+\./.test(marker) ? "ol" : taskMatch ? "task" : "ul",
        checked: taskMatch ? taskMatch[1].toLowerCase() === "x" : false,
        text: taskMatch ? taskMatch[2] : rawRest,
      });
      i++;
    }

    function buildTree(idx, minIndent) {
      if (idx >= items.length) return { html: "", nextIdx: idx };
      const first = items[idx];
      const listType = first.type;
      const listDir = detectDir(first.text);
      const tag = listType === "ol" ? "ol" : "ul";
      const cls = listType === "task" ? ' class="task-list"' : "";
      const parts = [];
      let cur = idx;

      while (cur < items.length) {
        const it = items[cur];
        if (it.indent < minIndent) break;
        if (it.indent > minIndent) {
          // Attach nested list to previous item
          const sub = buildTree(cur, it.indent);
          if (parts.length > 0) {
            parts[parts.length - 1] = parts[parts.length - 1].replace(
              /<\/li>$/,
              `${sub.html}</li>`
            );
          } else {
            parts.push(sub.html);
          }
          cur = sub.nextIdx;
          continue;
        }
        if (it.type !== listType) break;
        const itemDir = detectDir(it.text);
        if (listType === "task") {
          parts.push(createTaskItemHtml(it.checked, parseInline(it.text), itemDir, it.text));
        } else {
          parts.push(`<li ${dirLangAttrs(it.text, itemDir)}>${parseInline(it.text)}</li>`);
        }
        cur++;
      }

      return {
        html: `<${tag}${cls} ${dirLangAttrs(first.text, listDir)}>${parts.join("")}</${tag}>`,
        nextIdx: cur,
      };
    }

    let cur = 0;
    const htmlParts = [];
    while (cur < items.length) {
      const res = buildTree(cur, items[cur].indent);
      if (res.html) htmlParts.push(res.html);
      if (res.nextIdx <= cur) break;
      cur = res.nextIdx;
    }
    return { html: htmlParts.join(""), nextIdx: i };
  }


  // --- Unicode/Arabic-safe Heading Slugifier & Auto-TOC Generator ---
  function stripMarkdownInline(raw) {
    return String(raw || "")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[*_~`]/g, "")
      .replace(/==/g, "")
      .trim();
  }

  function slugifyHeading(text, seenMap) {
    const clean = stripMarkdownInline(text)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\p{M}\s-]/gu, "")
      .trim()
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-") || "section";
    if (!seenMap) return clean;
    const count = seenMap.get(clean) || 0;
    seenMap.set(clean, count + 1);
    return count === 0 ? clean : `${clean}-${count}`;
  }

  function extractSourceHeadings(mdText) {
    const lines = String(mdText || "").replace(/\r\n/g, "\n").split("\n");
    const headings = [];
    const seen = new Map();
    let i = 0;

    // Skip YAML frontmatter
    if (lines.length >= 3 && lines[0].trim() === "---") {
      for (let j = 1; j < lines.length; j++) {
        if (lines[j].trim() === "---" || lines[j].trim() === "...") {
          i = j + 1;
          break;
        }
      }
    }

    let inFence = false;
    let fenceChar = "";
    let fenceLen = 0;

    for (; i < lines.length; i++) {
      const line = lines[i];
      if (!inFence) {
        const fm = line.match(/^(`{3,}|~{3,})/);
        if (fm) {
          inFence = true;
          fenceChar = fm[1][0];
          fenceLen = fm[1].length;
          continue;
        }
      } else {
        const closeRe = new RegExp(`^${fenceChar}{${fenceLen},}\\s*$`);
        if (closeRe.test(line)) {
          inFence = false;
        }
        continue;
      }

      const hm = line.match(/^(#{1,6})\s+(.+)$/);
      if (hm) {
        const text = stripMarkdownInline(hm[2]);
        if (text) {
          headings.push({
            line: i,
            ordinal: headings.length,
            level: hm[1].length,
            text,
            slug: slugifyHeading(text, seen),
          });
        }
      }
    }
    return headings;
  }

  function buildTocLines(headings) {
    if (!headings || headings.length === 0) return [];
    const minLevel = Math.min(...headings.map((h) => h.level));
    return headings.map((h) => {
      const indent = "  ".repeat(Math.max(0, h.level - minLevel));
      return `${indent}- [${h.text}](#${h.slug})`;
    });
  }

  function buildTocMarkdown(headings) {
    const body = buildTocLines(headings).join("\n");
    return body ? `<!-- TOC -->\n${body}\n<!-- /TOC -->` : `<!-- TOC -->\n<!-- /TOC -->`;
  }

  function renderTocItemsHtml(headings) {
    if (!headings || headings.length === 0) {
      return `<div class="toc-empty">${escapeHtml(tr("tocEmpty"))}</div>`;
    }
    const minLevel = Math.min(...headings.map((h) => h.level));
    const items = headings
      .map((h) => {
        const depth = Math.max(0, h.level - minLevel);
        const pad = depth * 16;
        return (
          `<li class="toc-item" style="padding-inline-start: ${pad}px" ${dirLangAttrs(h.text)}>` +
          `<a href="#${escapeHtml(h.slug)}" data-toc-slug="${escapeHtml(h.slug)}">${escapeHtml(h.text)}</a>` +
          `</li>`
        );
      })
      .join("");
    return `<ul class="toc-list">${items}</ul>`;
  }

  function createTocBlockHtml(headings) {
    const sample = (headings || []).map((h) => h.text).join(" ") || tr("tocTitle");
    const dir = detectDir(sample);
    return (
      `<nav class="toc-block" data-auto-toc="true" contenteditable="false" ${dirLangAttrs(sample, dir)}>` +
      `<div class="toc-header">` +
      `<span class="toc-title">${escapeHtml(tr("tocTitle"))}</span>` +
      `<div class="toc-actions">` +
      `<button type="button" class="toc-btn toc-refresh-btn">${escapeHtml(tr("tocRefresh"))}</button>` +
      `<button type="button" class="toc-btn toc-remove-btn">${escapeHtml(tr("tocRemove"))}</button>` +
      `</div>` +
      `</div>` +
      `<div class="toc-content">${renderTocItemsHtml(headings)}</div>` +
      `</nav>`
    );
  }

  function collectDomHeadings(rootEl) {
    const seen = new Map();
    const list = [];
    rootEl.querySelectorAll("h1, h2, h3, h4, h5, h6").forEach((h, idx) => {
      const text = (h.textContent || "").trim();
      const id = `midad-h-${idx}`;
      h.dataset.headingId = id;
      const slug = slugifyHeading(text || `section-${idx + 1}`, seen);
      h.id = slug;
      if (text) {
        list.push({ id, slug, level: Number(h.tagName[1]), text, el: h });
      }
    });
    return list;
  }

  function syncAutoTocIfPresent(domHeadings) {
    if (viewMode !== "source") {
      const tocBlocks = editor.querySelectorAll('.toc-block[data-auto-toc="true"]');
      if (tocBlocks.length === 0) return;
      const headings = domHeadings || collectDomHeadings(editor);
      const sig = headings.map((h) => `${h.level}:${h.slug}:${h.text}`).join("|");
      if (sig === lastTocSignature) return;
      lastTocSignature = sig;
      const listHtml = renderTocItemsHtml(headings);
      const sample = headings.map((h) => h.text).join(" ") || tr("tocTitle");
      const dir = detectDir(sample);
      tocBlocks.forEach((nav) => {
        nav.setAttribute("dir", dir);
        if (dir === "rtl" && hasArabic(sample)) nav.setAttribute("lang", "ar");
        else nav.removeAttribute("lang");
        const content = nav.querySelector(".toc-content");
        if (content) content.innerHTML = listHtml;
      });
    }

    if (viewMode === "source" || viewMode === "split") {
      const val = sourceArea.value;
      const tocRe = /<!--\s*TOC\s*-->[\s\S]*?<!--\s*\/TOC\s*-->/;
      if (!tocRe.test(val)) return;
      const headings = extractSourceHeadings(val);
      const nextBlock = buildTocMarkdown(headings);
      const currentMatch = val.match(tocRe);
      if (currentMatch && currentMatch[0] !== nextBlock) {
        const start = sourceArea.selectionStart;
        const end = sourceArea.selectionEnd;
        const matchIdx = currentMatch.index || 0;
        const delta = nextBlock.length - currentMatch[0].length;
        sourceArea.value = val.replace(tocRe, nextBlock);
        const newStart = start > matchIdx + currentMatch[0].length ? Math.max(0, start + delta) : start;
        const newEnd = end > matchIdx + currentMatch[0].length ? Math.max(0, end + delta) : end;
        sourceArea.setSelectionRange(newStart, newEnd);
      }
    }
  }

  function isBlockStartLine(lines, idx) {
    const line = lines[idx];
    if (line == null) return true;
    const trimmed = line.trim();
    if (trimmed === "") return true;
    if (/^(`{3,}|~{3,})/.test(line)) return true;
    if (/^<!--\s*TOC\s*-->$/i.test(trimmed) || /^\[TOC\]$/i.test(trimmed)) return true;
    if (/^(#{1,6})\s+/.test(line)) return true;
    if (/^(\*\*\*+|---+|___+)\s*$/.test(line)) return true;
    if (
      /^\|.+\|\s*$/.test(line) &&
      idx + 1 < lines.length &&
      /^\|[\s:|-]+\|\s*$/.test(lines[idx + 1])
    ) {
      return true;
    }
    if (/^>\s?/.test(line)) return true;
    if (/^\s*([-*+]|\d+\.)\s+/.test(line)) return true;
    return false;
  }

  function addTightAttr(html, isTight) {
    if (!isTight || !html) return html;
    return html.replace(/^<([a-zA-Z0-9-]+)/, '<$1 data-tight="true"');
  }

  function markdownToHtml(md) {
    const lines = (md || "").replace(/\r\n/g, "\n").split("\n");
    const docHeadings = extractSourceHeadings(md || "");
    const slugSeen = new Map();
    const out = [];
    let i = 0;
    let hadBlankBefore = true;

    // YAML Frontmatter at top of document
    if (lines.length >= 3 && lines[0].trim() === "---") {
      let endIdx = -1;
      for (let j = 1; j < lines.length; j++) {
        if (lines[j].trim() === "---" || lines[j].trim() === "...") {
          endIdx = j;
          break;
        }
      }
      if (endIdx > 0) {
        out.push(createFrontmatterHtml(lines.slice(1, endIdx).join("\n")));
        i = endIdx + 1;
      }
    }

    while (i < lines.length) {
      const line = lines[i];

      if (line.trim() === "") {
        hadBlankBefore = true;
        i++;
        continue;
      }

      const isTight = !hadBlankBefore && out.length > 0;

      // Fenced code blocks
      const fenceMatch = line.match(/^(`{3,}|~{3,})(.*)$/);
      if (fenceMatch) {
        const fenceChar = fenceMatch[1][0];
        const fenceLen = fenceMatch[1].length;
        const lang = fenceMatch[2].trim();
        const codeLines = [];
        const closeRe = new RegExp(`^${fenceChar}{${fenceLen},}\\s*$`);
        i++;
        while (i < lines.length && !closeRe.test(lines[i])) {
          codeLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) i++;
        out.push(addTightAttr(createCodeBlockHtml(lang, codeLines.join("\n")), isTight));
        hadBlankBefore = false;
        continue;
      }

      // Auto-TOC markers: <!-- TOC --> ... <!-- /TOC --> or [TOC]
      if (/^<!--\s*TOC\s*-->$/i.test(line.trim())) {
        i++;
        while (i < lines.length && !/^<!--\s*\/TOC\s*-->$/i.test(lines[i].trim())) {
          i++;
        }
        if (i < lines.length) i++;
        out.push(addTightAttr(createTocBlockHtml(docHeadings), isTight));
        hadBlankBefore = false;
        continue;
      }
      if (/^\[TOC\]$/i.test(line.trim())) {
        out.push(addTightAttr(createTocBlockHtml(docHeadings), isTight));
        hadBlankBefore = false;
        i++;
        continue;
      }

      // Headings
      const headingMatch = line.match(/^(#{1,6})\s+(.*)$/);
      if (headingMatch) {
        const lvl = headingMatch[1].length;
        const text = headingMatch[2];
        const slug = slugifyHeading(text, slugSeen);
        out.push(addTightAttr(`<h${lvl} id="${escapeHtml(slug)}" ${dirLangAttrs(text)}>${parseInline(text)}</h${lvl}>`, isTight));
        hadBlankBefore = false;
        i++;
        continue;
      }

      // Horizontal rule
      if (/^(\*{3,}|-{3,}|_{3,})\s*$/.test(line)) {
        out.push(addTightAttr("<hr>", isTight));
        hadBlankBefore = false;
        i++;
        continue;
      }

      // Pipe tables (supports standard GFM tables and multiline wrapped pipe rows)
      if (
        line.includes("|") &&
        i + 1 < lines.length &&
        isTableSeparatorLine(lines[i + 1])
      ) {
        const headers = splitTableRow(line);
        const alignments = parseTableAlignment(lines[i + 1]);
        const pipedHeader = line.trim().startsWith("|");
        if (headers.length > 0 && headers.length === alignments.length) {
          i += 2;
          const rows = [];
          while (i < lines.length) {
            const rowLine = lines[i];
            const trimmedRow = rowLine.trim();
            if (!trimmedRow) break;
            if (/^(#{1,6}\s+|```|~~~|(\*{3,}|-{3,}|_{3,})\s*$)/.test(trimmedRow)) break;

            if (pipedHeader) {
              if (!trimmedRow.startsWith("|")) break;
              if (endsWithUnescapedPipe(trimmedRow) && trimmedRow.length > 1) {
                rows.push(splitTableRow(trimmedRow));
                i++;
                continue;
              }
              // Multiline row recovery: look ahead for the closing pipe
              let endIdx = -1;
              for (let j = i + 1; j < lines.length; j++) {
                const cand = lines[j].trim();
                if (/^(#{1,6}\s+|```|~~~|(\*{3,}|-{3,}|_{3,})\s*$)/.test(cand)) break;
                if (cand.startsWith("|") && cand.length > 1 && endsWithUnescapedPipe(cand)) break;
                if (endsWithUnescapedPipe(cand)) {
                  endIdx = j;
                  break;
                }
              }
              if (endIdx !== -1) {
                const joined = joinMultilineTableRow(lines.slice(i, endIdx + 1));
                rows.push(splitTableRow(joined));
                i = endIdx + 1;
                continue;
              }
              break;
            } else {
              if (!trimmedRow.includes("|")) break;
              rows.push(splitTableRow(trimmedRow));
              i++;
            }
          }
          out.push(addTightAttr(createTableHtml(headers, alignments, rows), isTight));
          hadBlankBefore = false;
          continue;
        }
      }

      // Blockquotes & GitHub-Flavored Alerts
      if (/^>\s?(.*)$/.test(line)) {
        const quoteLines = [];
        while (i < lines.length && /^>\s?(.*)$/.test(lines[i])) {
          quoteLines.push(lines[i].replace(/^>\s?/, ""));
          i++;
        }
        const alertMatch = quoteLines[0].trim().match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]$/i);
        if (alertMatch) {
          const alertType = alertMatch[1].toUpperCase();
          const bodyLines = quoteLines.slice(1);
          const dir = detectDir(bodyLines.join(" "));
          const bodyHtml = bodyLines
            .join("\n")
            .split(/\n{2,}/)
            .map((chunk) => {
              return `<p ${dirLangAttrs(chunk)}>${chunk.split("\n").map(parseInline).join("<br>")}</p>`;
            })
            .join("");
          out.push(
            addTightAttr(
              `<div class="gh-alert" data-alert="${alertType}" ${dirLangAttrs(bodyLines.join(" "), dir)}>` +
              `<div class="gh-alert-title" contenteditable="false">${alertType}</div>` +
              `${bodyHtml || `<p dir="${dir}"><br></p>`}` +
              `</div>`,
              isTight
            )
          );
        } else {
          const dir = detectDir(quoteLines.join(" "));
          const paragraphs = quoteLines
            .join("\n")
            .split(/\n{2,}/)
            .map((chunk) => {
              return `<p ${dirLangAttrs(chunk)}>${chunk.split("\n").map(parseInline).join("<br>")}</p>`;
            })
            .join("");
          out.push(addTightAttr(`<blockquote ${dirLangAttrs(quoteLines.join(" "), dir)}>${paragraphs}</blockquote>`, isTight));
        }
        hadBlankBefore = false;
        continue;
      }

      // Lists (unordered, ordered, task, nested)
      if (/^\s*([-*+]|\d+\.)\s+(.*)$/.test(line)) {
        const parsed = parseListBlock(lines, i);
        out.push(addTightAttr(parsed.html, isTight));
        hadBlankBefore = false;
        i = parsed.nextIdx;
        continue;
      }

      // Group consecutive plain paragraph lines into a single <p> with <br>
      const paraLines = [line];
      i++;
      while (i < lines.length && !isBlockStartLine(lines, i)) {
        paraLines.push(lines[i]);
        i++;
      }
      const paraText = paraLines.join("\n");
      out.push(
        addTightAttr(
          `<p ${dirLangAttrs(paraText)}>${paraLines.map(parseInline).join("<br>")}</p>`,
          isTight
        )
      );
      hadBlankBefore = false;
    }

    if (out.length === 0) {
      out.push('<p dir="auto"><br></p>');
    }
    return out.join("");
  }

  function serializeInline(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      return (node.nodeValue || "").replace(/\u200B/g, "");
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return "";
    }
    const tag = node.tagName;
    if (tag === "BR") return "\n";
    if (tag === "INPUT" || tag === "BUTTON" || tag === "UL" || tag === "OL") return "";
    if (tag === "CODE") return `\`${node.textContent || ""}\``;
    if (tag === "IMG") {
      return `![${node.getAttribute("alt") || ""}](${node.getAttribute("src") || ""})`;
    }
    if (tag === "MARK" && node.classList.contains("midad-find")) {
      return Array.from(node.childNodes).map(serializeInline).join("");
    }
    const inner = Array.from(node.childNodes).map(serializeInline).join("");
    if (tag === "STRONG" || tag === "B") return inner ? `**${inner}**` : "";
    if (tag === "EM" || tag === "I") return inner ? `*${inner}*` : "";
    if (tag === "DEL" || tag === "S") return inner ? `~~${inner}~~` : "";
    if (tag === "MARK") return inner ? `==${inner}==` : "";
    if (tag === "A") return `[${inner}](${node.getAttribute("href") || ""})`;
    return inner;
  }

  function serializeList(listEl, depth = 0) {
    const indent = "  ".repeat(depth);
    const isOrdered = listEl.tagName === "OL";
    const isTask = listEl.classList.contains("task-list");
    const lines = [];

    Array.from(listEl.children).forEach((li, idx) => {
      if (li.tagName !== "LI") return;
      let prefix = isOrdered ? `${idx + 1}. ` : "- ";
      let txt = "";
      if (isTask || li.classList.contains("task-item")) {
        const cb = li.querySelector(":scope > input.task-checkbox");
        const checked = cb ? cb.checked : li.getAttribute("data-checked") === "true";
        prefix = `- [${checked ? "x" : " "}] `;
        const txtEl = li.querySelector(":scope > .task-text") || li;
        txt = serializeInline(txtEl).replace(/\n+/g, " ").trim();
      } else {
        txt = serializeInline(li).replace(/\n+/g, " ").trim();
      }
      lines.push(`${indent}${prefix}${txt}`);

      for (const child of Array.from(li.children)) {
        if (child.tagName === "UL" || child.tagName === "OL") {
          const sub = serializeList(child, depth + 1);
          if (sub) lines.push(sub);
        }
      }
    });

    return lines.join("\n");
  }

  function serializeTable(tableEl) {
    const trs = Array.from(tableEl.querySelectorAll("tr"));
    if (trs.length === 0) return "";
    const rowText = (tr) =>
      "| " +
      Array.from(tr.children)
        .map((c) =>
          serializeInline(c)
            .replace(/^\n+|\n+$/g, "")
            .replace(/\n/g, "<br>")
            .trim()
        )
        .join(" | ") +
      " |";
    const headerCells = Array.from(trs[0].children);
    const headerLine = rowText(trs[0]);
    const sepLine =
      "| " +
      headerCells
        .map((c) => {
          const al = c.getAttribute("data-align") || "";
          if (al === "center") return ":---:";
          if (al === "right") return "---:";
          if (al === "left") return ":---";
          return "---";
        })
        .join(" | ") +
      " |";
    const bodyLines = trs.slice(1).map(rowText);
    return [headerLine, sepLine, ...bodyLines].join("\n");
  }

  function htmlToMarkdown(root) {
    const blocks = [];
    const pushBlock = (text, el) => {
      if (text && text.length > 0) {
        blocks.push({ text, tight: el?.dataset?.tight === "true" });
      }
    };
    for (const el of Array.from(root.children)) {
      const tag = el.tagName;
      if (el.classList.contains("frontmatter-block")) {
        const yaml = (el.querySelector(".frontmatter-text")?.value || "").replace(/\n$/, "");
        pushBlock(`---\n${yaml}\n---`, el);
      } else if (el.classList.contains("toc-block")) {
        const liveHeadings = collectDomHeadings(root);
        pushBlock(buildTocMarkdown(liveHeadings), el);
      } else if (/^H[1-6]$/.test(tag)) {
        const lvl = Number(tag[1]);
        const txt = serializeInline(el).replace(/\n+/g, " ").trim();
        if (txt) pushBlock(`${"#".repeat(lvl)} ${txt}`, el);
      } else if (el.classList.contains("code-block")) {
        const lang = (el.querySelector(".code-lang")?.value || "").trim();
        const code = (el.querySelector("pre code")?.textContent || "").replace(/\n$/, "");
        const fence = code.includes("```") ? "~~~~" : "```";
        pushBlock(`${fence}${lang}\n${code}\n${fence}`, el);
      } else if (el.classList.contains("gh-alert")) {
        const alertType = (el.dataset.alert || "NOTE").toUpperCase();
        const ps = Array.from(el.querySelectorAll(":scope > p"));
        const bodyLines = ps
          .map((p) =>
            serializeInline(p)
              .trim()
              .split("\n")
              .map((l) => `> ${l}`)
              .join("\n")
          )
          .filter(Boolean);
        pushBlock([`> [!${alertType}]`, ...bodyLines].join("\n"), el);
      } else if (tag === "BLOCKQUOTE") {
        const ps = Array.from(el.querySelectorAll(":scope > p"));
        if (ps.length > 0) {
          const qBlocks = ps
            .map((p) =>
              serializeInline(p)
                .trim()
                .split("\n")
                .map((l) => `> ${l}`)
                .join("\n")
            )
            .filter(Boolean);
          if (qBlocks.length > 0) pushBlock(qBlocks.join("\n>\n"), el);
        } else {
          const text = serializeInline(el).trim();
          if (text) {
            pushBlock(text.split("\n").map((l) => `> ${l}`).join("\n"), el);
          }
        }
      } else if (tag === "UL" || tag === "OL") {
        const serialized = serializeList(el, 0);
        if (serialized) pushBlock(serialized, el);
      } else if (tag === "HR") {
        pushBlock("---", el);
      } else if (el.classList.contains("table-wrap")) {
        const tbl = el.querySelector("table");
        if (tbl) {
          const mdTbl = serializeTable(tbl);
          if (mdTbl) pushBlock(mdTbl, el);
        }
      } else if (tag === "TABLE") {
        const mdTbl = serializeTable(el);
        if (mdTbl) pushBlock(mdTbl, el);
      } else {
        const txt = serializeInline(el).trim();
        if (txt.length > 0) pushBlock(txt, el);
      }
    }
    if (blocks.length === 0) return "";
    let out = blocks[0].text;
    for (let k = 1; k < blocks.length; k++) {
      out += (blocks[k].tight ? "\n" : "\n\n") + blocks[k].text;
    }
    return out + "\n";
  }

  function placeCaretAtStart(el) {
    if (!el) return;
    const range = document.createRange();
    const sel = window.getSelection();
    range.selectNodeContents(el);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function placeCaretAtEnd(el) {
    if (!el) return;
    const range = document.createRange();
    const sel = window.getSelection();
    range.selectNodeContents(el);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function getCurrentBlock() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    let node = sel.anchorNode;
    while (node && node !== editor) {
      if (node.nodeType === Node.ELEMENT_NODE && node.parentElement === editor) {
        return node;
      }
      node = node.parentNode;
    }
    return null;
  }

  function isCaretAtStartOf(el) {
    const sel = window.getSelection();
    if (!sel || !sel.isCollapsed || sel.rangeCount === 0) return false;
    const range = sel.getRangeAt(0).cloneRange();
    const test = document.createRange();
    test.selectNodeContents(el);
    test.setEnd(range.startContainer, range.startOffset);
    return test.toString().replace(/\u200B/g, "").length === 0;
  }

  function updateEmptyPlaceholder() {
    const md = htmlToMarkdown(editor).trim();
    editor.classList.toggle("is-empty", md.length === 0);
  }

  function updateFocusBlock() {
    if (!document.body.classList.contains("focus-mode")) return;
    const cur = getCurrentBlock();
    for (const ch of Array.from(editor.children)) {
      ch.classList.toggle("is-active-block", ch === cur);
    }
  }

  // --- Layout-Independent Shortcut Key Helper (Arabic / Non-Latin safe) ---
  function resolveShortcutKey(e) {
    const k = (e.key || "").toLowerCase();
    if (/^[a-z0-9/?.]$/.test(k)) return k;
    const code = e.code || "";
    if (/^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase();
    if (/^Digit[0-9]$/.test(code)) return code.slice(5);
    if (code === "Slash") return "/";
    return k;
  }

  // --- Undo/Redo ---
  function pushUndoSnapshot(force = false) {
    if (viewMode === "source" || viewMode === "split") return;
    const html = editor.innerHTML;
    if (!force && undoIndex >= 0 && undoStack[undoIndex] === html) return;
    undoStack.splice(undoIndex + 1);
    undoStack.push(html);
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    undoIndex = undoStack.length - 1;
  }

  function scheduleUndoSnapshot() {
    clearTimeout(undoTimer);
    undoTimer = setTimeout(() => pushUndoSnapshot(false), 320);
  }

  function performUndo() {
    if (viewMode === "source" || viewMode === "split") {
      sourceArea.focus();
      document.execCommand("undo");
      if (viewMode === "split") {
        suppressDirty = true;
        editor.innerHTML = markdownToHtml(sourceArea.value);
        suppressDirty = false;
      }
      scheduleMetaUpdate();
      return;
    }
    clearTimeout(undoTimer);
    pushUndoSnapshot(false);
    if (undoIndex > 0) {
      undoIndex--;
      suppressDirty = true;
      editor.innerHTML = undoStack[undoIndex];
      suppressDirty = false;
      updateEmptyPlaceholder();
      scheduleMetaUpdate();
      postToHost({ type: "dirty", value: true });
    }
  }

  function performRedo() {
    if (viewMode === "source" || viewMode === "split") {
      sourceArea.focus();
      document.execCommand("redo");
      if (viewMode === "split") {
        suppressDirty = true;
        editor.innerHTML = markdownToHtml(sourceArea.value);
        suppressDirty = false;
      }
      scheduleMetaUpdate();
      return;
    }
    if (undoIndex < undoStack.length - 1) {
      undoIndex++;
      suppressDirty = true;
      editor.innerHTML = undoStack[undoIndex];
      suppressDirty = false;
      updateEmptyPlaceholder();
      scheduleMetaUpdate();
      postToHost({ type: "dirty", value: true });
    }
  }

  // --- Outline, Stats, Active Heading Tracking & Inline Diff ---
  function collectMeta() {
    const md = viewMode === "source" || viewMode === "split"
      ? sourceArea.value
      : htmlToMarkdown(editor);
    const plain = viewMode === "source" ? sourceArea.value : editor.innerText || "";
    const words = plain
      .trim()
      .split(/\s+/)
      .filter((w) => w.length > 0).length;
    const chars = plain.replace(/\n/g, "").length;
    const lines = md ? md.replace(/\n$/, "").split("\n").length : 0;
    const readingMinutes = Math.max(1, Math.ceil(words / 200));

    const outline = [];
    if (viewMode !== "source") {
      const domHeadings = collectDomHeadings(editor);
      const srcHeadings = viewMode === "split" ? extractSourceHeadings(sourceArea.value) : [];
      domHeadings.forEach((h, idx) => {
        const item = { id: h.id, slug: h.slug, level: h.level, text: h.text };
        if (srcHeadings[idx]) item.line = srcHeadings[idx].line;
        outline.push(item);
      });
      syncAutoTocIfPresent(domHeadings);
    } else {
      const srcHeadings = extractSourceHeadings(sourceArea.value);
      srcHeadings.forEach((h) => {
        outline.push({
          id: `src-line-${h.line}`,
          slug: h.slug,
          level: h.level,
          text: h.text,
          line: h.line,
        });
      });
      syncAutoTocIfPresent();
    }

    return { outline, stats: { words, chars, lines, readingMinutes } };
  }

  function scheduleMetaUpdate() {
    clearTimeout(metaTimer);
    metaTimer = setTimeout(() => {
      updateEmptyPlaceholder();
      postToHost({ type: "meta", ...collectMeta() });
      scheduleActiveHeadingUpdate("cursor");
      scheduleInlineDiffUpdate();
    }, 180);
  }

  // --- Active Heading Tracking (Scroll + Cursor) ---
  function emitActiveHeading(id) {
    const next = id || "";
    if (next === activeHeadingId) return;
    activeHeadingId = next;
    postToHost({ type: "activeHeading", id: activeHeadingId });
  }

  function computeActiveHeadingFromScroll() {
    if (viewMode === "source") {
      const headings = extractSourceHeadings(sourceArea.value);
      if (headings.length === 0) return "";
      const cs = window.getComputedStyle(sourceArea);
      const lh = parseFloat(cs.lineHeight) || 25;
      const topLine = Math.max(0, Math.floor(sourceArea.scrollTop / lh) + 1);
      let active = headings[0];
      for (const h of headings) {
        if (h.line <= topLine) active = h;
        else break;
      }
      return `src-line-${active.line}`;
    }

    const headings = Array.from(editor.querySelectorAll("h1, h2, h3, h4, h5, h6"));
    if (headings.length === 0) return "";
    const containerTop = viewMode === "split" ? wysiwygPane.getBoundingClientRect().top : 0;
    const threshold = containerTop + 72;
    let active = headings[0];
    for (const h of headings) {
      const top = h.getBoundingClientRect().top;
      if (top <= threshold) {
        active = h;
      } else {
        break;
      }
    }
    return active.dataset.headingId || "";
  }

  function computeActiveHeadingFromCursor() {
    if (viewMode === "source" || (viewMode === "split" && document.activeElement === sourceArea)) {
      const headings = extractSourceHeadings(sourceArea.value);
      if (headings.length === 0) return "";
      const pos = sourceArea.selectionStart || 0;
      const cursorLine = sourceArea.value.slice(0, pos).split("\n").length - 1;
      let active = headings[0];
      for (const h of headings) {
        if (h.line <= cursorLine) active = h;
        else break;
      }
      return viewMode === "source" ? `src-line-${active.line}` : `midad-h-${active.ordinal}`;
    }

    const block = getCurrentBlock();
    if (!block) return computeActiveHeadingFromScroll();
    let cur = block;
    while (cur) {
      if (/^H[1-6]$/.test(cur.tagName) && cur.dataset.headingId) {
        return cur.dataset.headingId;
      }
      cur = cur.previousElementSibling;
    }
    const firstH = editor.querySelector("h1, h2, h3, h4, h5, h6");
    return firstH?.dataset.headingId || "";
  }

  function scheduleActiveHeadingUpdate(source = "scroll") {
    if (source === "scroll" && Date.now() < headingScrollLockUntil) return;
    if (activeHeadingRaf) cancelAnimationFrame(activeHeadingRaf);
    activeHeadingRaf = requestAnimationFrame(() => {
      activeHeadingRaf = null;
      const id =
        source === "cursor"
          ? computeActiveHeadingFromCursor()
          : computeActiveHeadingFromScroll();
      if (id) emitActiveHeading(id);
    });
  }

  // --- Inline Diff Engine (LCS Line Diff + WYSIWYG Block Markers + Diff Drawer) ---
  function computeLineDiff(oldText, newText) {
    const a = String(oldText || "").replace(/\r\n/g, "\n").split("\n");
    const b = String(newText || "").replace(/\r\n/g, "\n").split("\n");
    if (a.length === 1 && a[0] === "" && b.length === 1 && b[0] === "") {
      return { ops: [], added: 0, removed: 0 };
    }

    // Trim common prefix & suffix for O(changed) speed
    let prefix = 0;
    while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) {
      prefix++;
    }
    let suffix = 0;
    while (
      suffix < a.length - prefix &&
      suffix < b.length - prefix &&
      a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
    ) {
      suffix++;
    }

    const aMid = a.slice(prefix, a.length - suffix);
    const bMid = b.slice(prefix, b.length - suffix);

    const ops = [];
    for (let i = 0; i < prefix; i++) {
      ops.push({ type: "equal", oldLine: i + 1, newLine: i + 1, text: a[i] });
    }

    let added = 0;
    let removed = 0;

    // Fallback to simple block diff if middle section is huge (> 1200 lines)
    if (aMid.length * bMid.length > 1440000) {
      aMid.forEach((line, idx) => {
        ops.push({ type: "del", oldLine: prefix + idx + 1, newLine: null, text: line });
        removed++;
      });
      bMid.forEach((line, idx) => {
        ops.push({ type: "add", oldLine: null, newLine: prefix + idx + 1, text: line });
        added++;
      });
    } else {
      const m = aMid.length;
      const n = bMid.length;
      const dp = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
      for (let i = m - 1; i >= 0; i--) {
        for (let j = n - 1; j >= 0; j--) {
          if (aMid[i] === bMid[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
          else dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
        }
      }
      let i = 0;
      let j = 0;
      while (i < m && j < n) {
        if (aMid[i] === bMid[j]) {
          ops.push({
            type: "equal",
            oldLine: prefix + i + 1,
            newLine: prefix + j + 1,
            text: aMid[i],
          });
          i++;
          j++;
        } else if (dp[i + 1][j] >= dp[i][j + 1]) {
          ops.push({ type: "del", oldLine: prefix + i + 1, newLine: null, text: aMid[i] });
          removed++;
          i++;
        } else {
          ops.push({ type: "add", oldLine: null, newLine: prefix + j + 1, text: bMid[j] });
          added++;
          j++;
        }
      }
      while (i < m) {
        ops.push({ type: "del", oldLine: prefix + i + 1, newLine: null, text: aMid[i] });
        removed++;
        i++;
      }
      while (j < n) {
        ops.push({ type: "add", oldLine: null, newLine: prefix + j + 1, text: bMid[j] });
        added++;
        j++;
      }
    }

    for (let k = 0; k < suffix; k++) {
      const ai = a.length - suffix + k;
      const bi = b.length - suffix + k;
      ops.push({ type: "equal", oldLine: ai + 1, newLine: bi + 1, text: a[ai] });
    }

    return { ops, added, removed };
  }

  function serializeSingleBlock(el) {
    const tmp = document.createElement("div");
    tmp.appendChild(el.cloneNode(true));
    return htmlToMarkdown(tmp).trim();
  }

  function serializeListItemOwnText(li) {
    if (li.classList.contains("task-item")) {
      const cb = li.querySelector(":scope > input.task-checkbox");
      const checked = cb ? cb.checked : li.getAttribute("data-checked") === "true";
      const txtEl = li.querySelector(":scope > .task-text") || li;
      return `task:${checked ? "x" : " "}:${serializeInline(txtEl).replace(/\s+/g, " ").trim()}`;
    }
    return `li:${serializeInline(li).replace(/\s+/g, " ").trim()}`;
  }

  function collectDiffUnits(rootEl) {
    const units = [];
    const walkList = (listEl) => {
      for (const li of Array.from(listEl.children)) {
        if (li.tagName !== "LI") continue;
        units.push({ el: li, key: serializeListItemOwnText(li) });
        for (const sub of Array.from(li.children)) {
          if (sub.tagName === "UL" || sub.tagName === "OL") {
            walkList(sub);
          }
        }
      }
    };

    for (const el of Array.from(rootEl.children)) {
      if (el.tagName === "UL" || el.tagName === "OL") {
        walkList(el);
      } else if (el.tagName === "BLOCKQUOTE" || el.classList.contains("gh-alert")) {
        const ps = Array.from(el.querySelectorAll(":scope > p"));
        if (ps.length > 0) {
          for (const p of ps) {
            units.push({ el: p, key: `q:${serializeInline(p).replace(/\s+/g, " ").trim()}` });
          }
        } else {
          units.push({ el, key: serializeSingleBlock(el) });
        }
      } else {
        units.push({ el, key: serializeSingleBlock(el) });
      }
    }
    return units;
  }

  function computeUnitDiffStatuses(baseKeys, curKeys) {
    const statuses = new Array(curKeys.length).fill(null);
    if (baseKeys.length === 0) {
      for (let i = 0; i < curKeys.length; i++) {
        if (curKeys[i]) statuses[i] = "added";
      }
      return statuses;
    }

    let prefix = 0;
    while (prefix < baseKeys.length && prefix < curKeys.length && baseKeys[prefix] === curKeys[prefix]) {
      prefix++;
    }
    let suffix = 0;
    while (
      suffix < baseKeys.length - prefix &&
      suffix < curKeys.length - prefix &&
      baseKeys[baseKeys.length - 1 - suffix] === curKeys[curKeys.length - 1 - suffix]
    ) {
      suffix++;
    }

    const aMid = baseKeys.slice(prefix, baseKeys.length - suffix);
    const bMid = curKeys.slice(prefix, curKeys.length - suffix);
    const m = aMid.length;
    const n = bMid.length;
    if (m === 0 && n === 0) return statuses;

    const ops = [];
    if (m * n > 900000) {
      for (let i = 0; i < m; i++) ops.push({ type: "del" });
      for (let j = 0; j < n; j++) ops.push({ type: "add", curIdx: prefix + j });
    } else {
      const dp = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
      for (let i = m - 1; i >= 0; i--) {
        for (let j = n - 1; j >= 0; j--) {
          if (aMid[i] === bMid[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
          else dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
        }
      }
      let i = 0;
      let j = 0;
      while (i < m && j < n) {
        if (aMid[i] === bMid[j]) {
          ops.push({ type: "equal" });
          i++;
          j++;
        } else if (dp[i + 1][j] >= dp[i][j + 1]) {
          ops.push({ type: "del" });
          i++;
        } else {
          ops.push({ type: "add", curIdx: prefix + j });
          j++;
        }
      }
      while (i < m) { ops.push({ type: "del" }); i++; }
      while (j < n) { ops.push({ type: "add", curIdx: prefix + j }); j++; }
    }

    // Group contiguous del/add hunks: paired replacements -> "modified", extra insertions -> "added"
    let k = 0;
    while (k < ops.length) {
      if (ops[k].type === "equal") {
        k++;
        continue;
      }
      let delCount = 0;
      const addIndices = [];
      while (k < ops.length && ops[k].type !== "equal") {
        if (ops[k].type === "del") delCount++;
        else if (ops[k].type === "add") addIndices.push(ops[k].curIdx);
        k++;
      }
      addIndices.forEach((curIdx, pos) => {
        if (!curKeys[curIdx]) return;
        statuses[curIdx] = pos < delCount ? "modified" : "added";
      });
    }
    return statuses;
  }

  function rebuildSavedBaselineUnits(md) {
    if (!md || !md.trim()) {
      savedBaselineUnits = [];
      return;
    }
    const tmp = document.createElement("div");
    tmp.innerHTML = markdownToHtml(md);
    savedBaselineUnits = collectDiffUnits(tmp).map((u) => u.key);
  }

  function updateInlineDiffMarkers() {
    editor.querySelectorAll("[data-diff]").forEach((el) => el.removeAttribute("data-diff"));
    if (!showDiffMarkers || viewMode === "source") {
      return;
    }
    const curUnits = collectDiffUnits(editor);
    const curKeys = curUnits.map((u) => u.key);
    const statuses = computeUnitDiffStatuses(savedBaselineUnits, curKeys);
    curUnits.forEach((u, idx) => {
      const st = statuses[idx];
      if (st) u.el.setAttribute("data-diff", st);
    });
  }

  function scheduleInlineDiffUpdate() {
    clearTimeout(diffTimer);
    diffTimer = setTimeout(() => {
      updateInlineDiffMarkers();
      if (!diffDrawer.classList.contains("hidden")) {
        renderDiffDrawer();
      }
    }, 260);
  }

  function updateDiffModeLabels() {
    const tabs = diffModeTabs.querySelectorAll(".diff-tab");
    tabs.forEach((btn) => {
      const m = btn.dataset.diffMode;
      if (m === "saved") btn.textContent = tr("diffTabSaved");
      else if (m === "previous") {
        btn.textContent = tr("diffTabPrev");
        btn.classList.toggle("hidden", previousVersion === null);
      } else if (m === "disk") {
        btn.textContent = tr("diffTabDisk");
        btn.classList.toggle("hidden", externalDiskContent === null);
      }
      btn.classList.toggle("active", m === diffDrawerMode);
    });
  }

  function renderDiffDrawer() {
    updateDiffModeLabels();
    const currentMd =
      viewMode === "source" || viewMode === "split"
        ? sourceArea.value
        : htmlToMarkdown(editor);

    let leftText = savedBaseline;
    let rightText = currentMd;
    let emptyMsg = tr("diffNoChanges");

    if (diffDrawerMode === "previous") {
      diffTitle.textContent = tr("diffTitlePrev");
      if (previousVersion === null) {
        diffStats.innerHTML = "";
        diffBody.innerHTML = `<div class="diff-empty">${escapeHtml(tr("diffNoPrev"))}</div>`;
        return;
      }
      leftText = previousVersion;
    } else if (diffDrawerMode === "disk") {
      diffTitle.textContent = tr("diffTitleDisk");
      if (externalDiskContent === null) {
        diffStats.innerHTML = "";
        diffBody.innerHTML = `<div class="diff-empty">${escapeHtml(tr("diffNoDisk"))}</div>`;
        return;
      }
      leftText = currentMd;
      rightText = externalDiskContent;
    } else {
      diffTitle.textContent = tr("diffTitleSaved");
    }

    const { ops, added, removed } = computeLineDiff(leftText, rightText);
    if (added === 0 && removed === 0) {
      diffStats.innerHTML = "";
      diffBody.innerHTML = `<div class="diff-empty">${escapeHtml(emptyMsg)}</div>`;
      return;
    }

    diffStats.innerHTML =
      `<span class="diff-badge diff-badge-add">+${added}</span>` +
      `<span class="diff-badge diff-badge-del">-${removed}</span>`;

    // Build hunks with 3 lines of context around changes
    const CONTEXT = 3;
    const changedIdx = new Set();
    ops.forEach((op, idx) => {
      if (op.type !== "equal") {
        for (let k = Math.max(0, idx - CONTEXT); k <= Math.min(ops.length - 1, idx + CONTEXT); k++) {
          changedIdx.add(k);
        }
      }
    });

    const html = [];
    let lastIncluded = -2;
    ops.forEach((op, idx) => {
      if (!changedIdx.has(idx)) return;
      if (idx > lastIncluded + 1) {
        const oLn = op.oldLine || 1;
        const nLn = op.newLine || 1;
        html.push(`<div class="diff-hunk">@@ -${oLn} +${nLn} @@</div>`);
      }
      lastIncluded = idx;
      const cls =
        op.type === "add"
          ? "diff-row diff-row-add"
          : op.type === "del"
          ? "diff-row diff-row-del"
          : "diff-row";
      const sign = op.type === "add" ? "+" : op.type === "del" ? "-" : " ";
      const ln = op.newLine != null ? op.newLine : op.oldLine != null ? op.oldLine : "";
      const dirAttrs = dirLangAttrs(op.text);
      html.push(
        `<div class="${cls}">` +
        `<span class="diff-ln">${ln}</span>` +
        `<span class="diff-sign">${sign}</span>` +
        `<span class="diff-text" ${dirAttrs}>${escapeHtml(op.text) || " "}</span>` +
        `</div>`
      );
    });

    diffBody.innerHTML = html.join("");
  }

  function openDiffDrawer(mode) {
    if (mode && ["saved", "previous", "disk"].includes(mode)) {
      diffDrawerMode = mode;
    }
    renderDiffDrawer();
    diffDrawer.classList.remove("hidden");
  }

  function closeDiffDrawer() {
    diffDrawer.classList.add("hidden");
  }

  diffClose.addEventListener("click", closeDiffDrawer);
  diffDrawer.addEventListener("click", (e) => {
    if (e.target === diffDrawer) closeDiffDrawer();
  });
  diffModeTabs.addEventListener("click", (e) => {
    const btn = e.target.closest?.(".diff-tab");
    if (btn && btn.dataset.diffMode) {
      diffDrawerMode = btn.dataset.diffMode;
      renderDiffDrawer();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !diffDrawer.classList.contains("hidden")) {
      e.preventDefault();
      closeDiffDrawer();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const active = document.activeElement;
      if (active && (active.tagName === "INPUT" || active.classList?.contains("frontmatter-text"))) {
        return;
      }
      const k = resolveShortcutKey(e);
      if (k === "z" && !e.shiftKey) {
        if (active !== editor && active !== sourceArea) {
          e.preventDefault();
          performUndo();
        }
      } else if ((k === "z" && e.shiftKey) || k === "y") {
        if (active !== editor && active !== sourceArea) {
          e.preventDefault();
          performRedo();
        }
      }
    }
  });

  // --- Slash Command Palette ---
  function openSlashMenu(block) {
    slashBlock = block;
    slashIndex = 0;
    slashOpen = true;
    renderSlashMenu();
    const rect = block.getBoundingClientRect();
    slashMenu.style.top = `${Math.min(window.innerHeight - 290, rect.bottom + 4)}px`;
    slashMenu.style.left = `${Math.max(16, Math.min(window.innerWidth - 250, rect.left))}px`;
    slashMenu.classList.remove("hidden");
  }

  function closeSlashMenu() {
    slashOpen = false;
    slashBlock = null;
    slashMenu.classList.add("hidden");
  }

  function renderSlashMenu() {
    const items = tr("slash");
    slashMenu.innerHTML = items
      .map(
        (it, i) =>
          `<div class="slash-item${i === slashIndex ? " active" : ""}" data-idx="${i}">` +
          `<span>${escapeHtml(it.label)}</span>` +
          `<span class="slash-hint">${escapeHtml(it.hint)}</span>` +
          `</div>`
      )
      .join("");
  }

  function executeSlashItem(idx) {
    const items = tr("slash");
    const chosen = items[idx];
    const blk = slashBlock;
    closeSlashMenu();
    if (!chosen || !blk) return;
    blk.innerHTML = "<br>";
    placeCaretAtStart(blk);
    window.MidadEditor.execCommand({ cmd: chosen.cmd });
  }

  slashMenu.addEventListener("mousedown", (e) => {
    const item = e.target.closest?.(".slash-item");
    if (item) {
      e.preventDefault();
      executeSlashItem(Number(item.dataset.idx));
    }
  });

  // --- Inline live triggers ---
  function tryInlineLiveConvert() {
    const sel = window.getSelection();
    if (!sel || !sel.isCollapsed || sel.rangeCount === 0) return;
    const node = sel.anchorNode;
    if (!node || node.nodeType !== Node.TEXT_NODE) return;
    if (node.parentElement?.closest("code, pre")) return;

    const offset = sel.anchorOffset;
    const before = (node.nodeValue || "").slice(0, offset);
    const after = (node.nodeValue || "").slice(offset);

    const patterns = [
      { re: /`([^`]+)`$/, tag: "code", dir: "ltr" },
      { re: /\*\*([^*]+)\*\*$/, tag: "strong" },
      { re: /~~([^~]+)~~$/, tag: "del" },
      { re: /==([^=]+)==$/, tag: "mark" },
    ];

    for (const pat of patterns) {
      const m = before.match(pat.re);
      if (m) {
        const prefix = before.slice(0, m.index);
        const content = m[1];
        const parent = node.parentNode;
        const el = document.createElement(pat.tag);
        if (pat.dir) el.setAttribute("dir", pat.dir);
        el.textContent = content;

        const beforeNode = document.createTextNode(prefix);
        const afterNode = document.createTextNode("\u200B" + after);

        parent.insertBefore(beforeNode, node);
        parent.insertBefore(el, node);
        parent.insertBefore(afterNode, node);
        parent.removeChild(node);

        const range = document.createRange();
        range.setStart(afterNode, 1);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        return;
      }
    }
  }

  // --- Modals ---
  function openModal(title, fieldsHtml, onConfirm) {
    const sel = window.getSelection();
    savedSelectionRange =
      sel && sel.rangeCount > 0 ? sel.getRangeAt(0).cloneRange() : null;
    modalTitle.textContent = title;
    modalBody.innerHTML = fieldsHtml;
    modalCancel.textContent = tr("cancel");
    modalConfirm.textContent = tr("insert");
    activeModalConfirm = onConfirm;
    modal.classList.remove("hidden");
    const firstInput = modalBody.querySelector("input");
    if (firstInput) {
      firstInput.focus();
      firstInput.select();
    }
  }

  function closeModal() {
    modal.classList.add("hidden");
    activeModalConfirm = null;
    if (savedSelectionRange) {
      editor.focus();
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(savedSelectionRange);
      savedSelectionRange = null;
    }
  }

  modalCancel.addEventListener("click", closeModal);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });
  modalConfirm.addEventListener("click", () => {
    if (activeModalConfirm) activeModalConfirm();
  });
  modal.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeModal();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (activeModalConfirm) activeModalConfirm();
    }
  });

  function openLinkModal() {
    const sel = window.getSelection();
    const selectedText = sel ? sel.toString() : "";
    openModal(
      tr("insertLink"),
      `<div class="modal-field">
        <label for="m-link-text">${escapeHtml(tr("linkText"))}</label>
        <input id="m-link-text" type="text" value="${escapeHtml(selectedText)}">
      </div>
      <div class="modal-field">
        <label for="m-link-url">${escapeHtml(tr("linkUrl"))}</label>
        <input id="m-link-url" type="url" dir="ltr" value="https://" placeholder="https://example.com">
      </div>`,
      () => {
        const text = (document.getElementById("m-link-text")?.value || "").trim();
        const url = (document.getElementById("m-link-url")?.value || "").trim();
        closeModal();
        if (!url || url === "https://") return;
        pushUndoSnapshot(true);
        const label = text || url;
        document.execCommand(
          "insertHTML",
          false,
          `<a href="${escapeHtml(url)}" title="${escapeHtml(tr("linkTip"))}">${escapeHtml(label)}</a>`
        );
        markDirty();
      }
    );
  }

  function openTableModal() {
    openModal(
      tr("insertTable"),
      `<div class="modal-field">
        <label for="m-tbl-rows">${escapeHtml(tr("rowsLabel"))}</label>
        <input id="m-tbl-rows" type="number" min="2" max="30" value="3">
      </div>
      <div class="modal-field">
        <label for="m-tbl-cols">${escapeHtml(tr("colsLabel"))}</label>
        <input id="m-tbl-cols" type="number" min="1" max="12" value="3">
      </div>`,
      () => {
        const rowsN = Math.max(2, Math.min(30, Number(document.getElementById("m-tbl-rows")?.value || 3)));
        const colsN = Math.max(1, Math.min(12, Number(document.getElementById("m-tbl-cols")?.value || 3)));
        closeModal();
        pushUndoSnapshot(true);
        const headers = Array.from({ length: colsN }, (_, idx) => `Col ${idx + 1}`);
        const alignments = Array.from({ length: colsN }, () => "");
        const bodyRows = Array.from({ length: rowsN - 1 }, () => Array.from({ length: colsN }, () => ""));
        const tmp = document.createElement("div");
        tmp.innerHTML = createTableHtml(headers, alignments, bodyRows);
        const tblWrap = tmp.firstElementChild;
        const block = getCurrentBlock();
        if (block) block.after(tblWrap);
        else editor.appendChild(tblWrap);
        const firstTh = tblWrap.querySelector("th");
        if (firstTh) placeCaretAtStart(firstTh);
        markDirty();
      }
    );
  }

  function handleTableCommand(wrap, cmd) {
    const table = wrap.querySelector("table");
    if (!table) return;
    const theadRow = table.querySelector("thead tr");
    const tbody = table.querySelector("tbody");
    if (!theadRow || !tbody) return;
    const colCount = theadRow.children.length;

    pushUndoSnapshot(true);
    if (cmd === "add-row") {
      const trEl = document.createElement("tr");
      for (let c = 0; c < colCount; c++) {
        const td = document.createElement("td");
        td.setAttribute("dir", "auto");
        td.innerHTML = "<br>";
        trEl.appendChild(td);
      }
      tbody.appendChild(trEl);
      placeCaretAtStart(trEl.firstElementChild);
    } else if (cmd === "del-row") {
      if (tbody.children.length > 1) tbody.lastElementChild.remove();
    } else if (cmd === "add-col") {
      const th = document.createElement("th");
      th.setAttribute("dir", "auto");
      th.textContent = `Col ${colCount + 1}`;
      theadRow.appendChild(th);
      for (const trEl of Array.from(tbody.children)) {
        const td = document.createElement("td");
        td.setAttribute("dir", "auto");
        td.innerHTML = "<br>";
        trEl.appendChild(td);
      }
    } else if (cmd === "del-col") {
      if (colCount > 1) {
        theadRow.lastElementChild.remove();
        for (const trEl of Array.from(tbody.children)) {
          if (trEl.lastElementChild) trEl.lastElementChild.remove();
        }
      }
    }
    markDirty();
  }

  // --- Find & Replace ---
  function clearFindHighlights() {
    for (const mark of Array.from(editor.querySelectorAll("mark.midad-find"))) {
      const parent = mark.parentNode;
      if (!parent) continue;
      while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
      parent.removeChild(mark);
      parent.normalize();
    }
    findMatches = [];
    findIndex = -1;
  }

  function highlightFindInWysiwyg(query, caseSensitive) {
    clearFindHighlights();
    if (!query) {
      postToHost({ type: "findResult", current: 0, total: 0 });
      return;
    }

    const flags = caseSensitive ? "g" : "gi";
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(escaped, flags);

    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_SKIP;
        if (node.parentElement?.closest(".code-toolbar, .table-toolbar, .frontmatter-header")) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    const textNodes = [];
    let n;
    while ((n = walker.nextNode())) textNodes.push(n);

    for (const textNode of textNodes) {
      const text = textNode.nodeValue;
      re.lastIndex = 0;
      let match;
      let lastIdx = 0;
      const frag = document.createDocumentFragment();
      let changed = false;

      while ((match = re.exec(text)) !== null) {
        changed = true;
        if (match.index > lastIdx) {
          frag.appendChild(document.createTextNode(text.slice(lastIdx, match.index)));
        }
        const mark = document.createElement("mark");
        mark.className = "midad-find";
        mark.textContent = match[0];
        frag.appendChild(mark);
        findMatches.push(mark);
        lastIdx = match.index + match[0].length;
        if (match[0].length === 0) break;
      }

      if (changed) {
        if (lastIdx < text.length) frag.appendChild(document.createTextNode(text.slice(lastIdx)));
        textNode.parentNode.replaceChild(frag, textNode);
      }
    }

    if (findMatches.length > 0) {
      findIndex = 0;
      activateFindMatch(0);
    } else {
      postToHost({ type: "findResult", current: 0, total: 0 });
    }
  }

  function activateFindMatch(idx) {
    if (findMatches.length === 0) {
      postToHost({ type: "findResult", current: 0, total: 0 });
      return;
    }
    findIndex = ((idx % findMatches.length) + findMatches.length) % findMatches.length;
    findMatches.forEach((m, i) => m.classList.toggle("active", i === findIndex));
    findMatches[findIndex].scrollIntoView({ behavior: "smooth", block: "center" });
    postToHost({ type: "findResult", current: findIndex + 1, total: findMatches.length });
  }

  function findInSource(query, caseSensitive, step = 0) {
    if (!query) {
      postToHost({ type: "findResult", current: 0, total: 0 });
      return;
    }
    const hay = caseSensitive ? sourceArea.value : sourceArea.value.toLowerCase();
    const needle = caseSensitive ? query : query.toLowerCase();
    const positions = [];
    let pos = hay.indexOf(needle);
    while (pos !== -1) {
      positions.push(pos);
      pos = hay.indexOf(needle, pos + needle.length);
    }
    if (positions.length === 0) {
      findIndex = -1;
      postToHost({ type: "findResult", current: 0, total: 0 });
      return;
    }
    findIndex = step === 0 ? 0 : ((findIndex + step) % positions.length + positions.length) % positions.length;
    const start = positions[findIndex];
    sourceArea.focus();
    sourceArea.setSelectionRange(start, start + query.length);
    postToHost({ type: "findResult", current: findIndex + 1, total: positions.length });
  }

  // --- Code block focus/blur highlighting (zero caret glitches) ---
  editor.addEventListener("focusin", (e) => {
    const codeEl = e.target?.closest?.(".code-block pre code");
    if (codeEl && codeEl.querySelector("span")) {
      const plain = codeEl.textContent || "";
      codeEl.textContent = plain;
    }
  });

  editor.addEventListener("focusout", (e) => {
    const cb = e.target?.closest?.(".code-block");
    if (cb) {
      setTimeout(() => applyHighlightToCodeBlock(cb), 10);
    }
  });


  function getEditableStops() {
    const stops = [];
    const walk = (container) => {
      for (const el of Array.from(container.children)) {
        if (el.getAttribute("contenteditable") === "false") continue;
        if (el.classList.contains("frontmatter-block") || el.classList.contains("toc-block")) continue;
        const tag = el.tagName;
        if (tag === "HR") continue;
        if (tag === "UL" || tag === "OL") {
          for (const li of Array.from(el.children)) {
            if (li.tagName !== "LI") continue;
            const taskTxt = li.querySelector(":scope > .task-text");
            stops.push(taskTxt || li);
            for (const sub of Array.from(li.children)) {
              if (sub.tagName === "UL" || sub.tagName === "OL") walk(sub);
            }
          }
        } else if (tag === "BLOCKQUOTE" || el.classList.contains("gh-alert")) {
          const ps = Array.from(el.querySelectorAll(":scope > p"));
          if (ps.length > 0) stops.push(...ps);
          else stops.push(el);
        } else if (el.classList.contains("code-block")) {
          const code = el.querySelector("pre code");
          if (code) stops.push(code);
        } else if (el.classList.contains("table-wrap") || tag === "TABLE") {
          const cells = Array.from(el.querySelectorAll("th, td"));
          stops.push(...cells);
        } else {
          stops.push(el);
        }
      }
    };
    walk(editor);
    return stops;
  }

  function findCurrentStopIndex(stops, node) {
    let cur = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
    while (cur && cur !== editor) {
      const idx = stops.indexOf(cur);
      if (idx !== -1) return idx;
      cur = cur.parentElement;
    }
    return -1;
  }

  // --- Keydown handling ---
  editor.addEventListener("keydown", (e) => {
    if (slashOpen) {
      const items = tr("slash");
      if (e.key === "ArrowDown") {
        e.preventDefault();
        slashIndex = (slashIndex + 1) % items.length;
        renderSlashMenu();
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        slashIndex = (slashIndex - 1 + items.length) % items.length;
        renderSlashMenu();
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        executeSlashItem(slashIndex);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        closeSlashMenu();
        return;
      }
      closeSlashMenu();
    }

    const sel = window.getSelection();
    const anchorEl =
      sel?.anchorNode?.nodeType === Node.ELEMENT_NODE
        ? sel.anchorNode
        : sel?.anchorNode?.parentElement;

    // WebKitGTK RTL Shift/Alt/Ctrl+ArrowLeft/ArrowRight fix:
    // Inside an LTR contenteditable host, WebKit flips visual left/right word movement
    // and selection extension in RTL blocks. Map visual arrows explicitly to logical forward/backward.
    if (
      (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) &&
      (e.key === "ArrowLeft" || e.key === "ArrowRight") &&
      viewMode === "wysiwyg" &&
      sel &&
      sel.rangeCount > 0 &&
      typeof sel.modify === "function"
    ) {
      const focusNode = sel.focusNode || sel.anchorNode;
      const focusEl =
        focusNode?.nodeType === Node.ELEMENT_NODE
          ? focusNode
          : focusNode?.parentElement;
      if (focusEl && !focusEl.closest?.(".code-block pre code")) {
        const computedDir = window.getComputedStyle(focusEl).direction;
        if (computedDir === "rtl") {
          e.preventDefault();
          const alter = e.shiftKey ? "extend" : "move";
          const granularity =
            e.ctrlKey || e.metaKey || e.altKey ? "word" : "character";
          const logicalDir = e.key === "ArrowLeft" ? "forward" : "backward";
          sel.modify(alter, logicalDir, granularity);
          scheduleActiveHeadingUpdate("cursor");
          return;
        }
      }
    }

    // WebKitGTK RTL/BiDi ArrowUp rescue: if native ArrowUp gets stuck, step cleanly to previous editable stop
    if (
      e.key === "ArrowUp" &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !e.shiftKey &&
      viewMode === "wysiwyg" &&
      sel &&
      sel.rangeCount > 0
    ) {
      const prevNode = sel.anchorNode;
      const prevOffset = sel.anchorOffset;
      const prevScrollY = window.scrollY;
      setTimeout(() => {
        const curSel = window.getSelection();
        if (!curSel || curSel.rangeCount === 0) return;
        const moved = curSel.anchorNode !== prevNode || curSel.anchorOffset !== prevOffset;
        if (!moved) {
          const stops = getEditableStops();
          const idx = findCurrentStopIndex(stops, prevNode);
          if (idx > 0) {
            const target = stops[idx - 1];
            placeCaretAtEnd(target);
            target.scrollIntoView({ block: "nearest" });
            scheduleActiveHeadingUpdate("cursor");
            return;
          }
          if (window.scrollY > 0 && window.scrollY === prevScrollY) {
            window.scrollBy(0, -64);
          }
        } else {
          const rect = curSel.getRangeAt(0).getBoundingClientRect();
          if (rect && rect.height > 0 && rect.top < 24) {
            window.scrollBy(0, rect.top - 56);
          }
        }
      }, 0);
    }

    if (e.ctrlKey || e.metaKey) {
      const k = resolveShortcutKey(e);
      if (k === "z" && !e.shiftKey) {
        e.preventDefault();
        performUndo();
        return;
      }
      if ((k === "z" && e.shiftKey) || k === "y") {
        e.preventDefault();
        performRedo();
        return;
      }
      if (k === "/" && !e.shiftKey) {
        e.preventDefault();
        window.MidadEditor.toggleSourceMode();
        return;
      }
      if ((k === "/" || k === "?") && e.shiftKey) {
        e.preventDefault();
        window.MidadEditor.toggleSplitMode();
        return;
      }
    }

    const inCode = anchorEl?.closest?.(".code-block pre code");
    if (inCode) {
      if (e.key === "Enter" && !e.ctrlKey) {
        e.preventDefault();
        document.execCommand("insertText", false, "\n");
        markDirty();
      } else if (e.key === "Enter" && e.ctrlKey) {
        e.preventDefault();
        pushUndoSnapshot(true);
        const block = inCode.closest(".code-block");
        const p = document.createElement("p");
        p.setAttribute("dir", "auto");
        p.innerHTML = "<br>";
        block.after(p);
        placeCaretAtStart(p);
        applyHighlightToCodeBlock(block);
        markDirty();
      } else if (e.key === "Backspace" && (inCode.textContent || "") === "") {
        e.preventDefault();
        pushUndoSnapshot(true);
        const block = inCode.closest(".code-block");
        const p = document.createElement("p");
        p.setAttribute("dir", "auto");
        p.innerHTML = "<br>";
        block.replaceWith(p);
        placeCaretAtStart(p);
        markDirty();
      } else if (e.key === "Tab") {
        e.preventDefault();
        document.execCommand("insertText", false, "    ");
        markDirty();
      }
      return;
    }

    const inCell = anchorEl?.closest?.("td, th");
    if (inCell && e.key === "Tab") {
      e.preventDefault();
      const table = inCell.closest("table");
      const cells = Array.from(table.querySelectorAll("th, td"));
      const idx = cells.indexOf(inCell);
      if (e.shiftKey) {
        if (idx > 0) placeCaretAtEnd(cells[idx - 1]);
      } else if (idx < cells.length - 1) {
        placeCaretAtStart(cells[idx + 1]);
      } else {
        handleTableCommand(inCell.closest(".table-wrap"), "add-row");
      }
      return;
    }

    if ((e.ctrlKey || e.metaKey) && !e.shiftKey) {
      const k = resolveShortcutKey(e);
      if (k === "b") { e.preventDefault(); window.MidadEditor.execCommand({ cmd: "bold" }); return; }
      if (k === "i") { e.preventDefault(); window.MidadEditor.execCommand({ cmd: "italic" }); return; }
      if (k === "e") { e.preventDefault(); window.MidadEditor.execCommand({ cmd: "inlinecode" }); return; }
      if (k === "k") { e.preventDefault(); openLinkModal(); return; }
      if (["1", "2", "3", "4"].includes(k)) {
        e.preventDefault();
        window.MidadEditor.execCommand({ cmd: `h${k}` });
        return;
      }
    }

    if ((e.ctrlKey || e.metaKey) && e.shiftKey) {
      const k = resolveShortcutKey(e);
      if (k === "x") { e.preventDefault(); window.MidadEditor.execCommand({ cmd: "strike" }); return; }
      if (k === "q") { e.preventDefault(); window.MidadEditor.execCommand({ cmd: "quote" }); return; }
      if (k === "l") { e.preventDefault(); window.MidadEditor.execCommand({ cmd: "checklist" }); return; }
    }

    const block = getCurrentBlock();
    if (!block) return;

    // Task item ergonomics
    const taskLi = anchorEl?.closest?.("li.task-item");
    if (taskLi) {
      const textSpan = taskLi.querySelector(".task-text");
      if (e.key === "Enter") {
        e.preventDefault();
        pushUndoSnapshot(true);
        const curText = (textSpan?.textContent || "").replace(/\u200B/g, "").trim();
        const ul = taskLi.parentElement;
        if (!curText) {
          const p = document.createElement("p");
          p.setAttribute("dir", "auto");
          p.innerHTML = "<br>";
          ul.after(p);
          taskLi.remove();
          if (ul.children.length === 0) ul.remove();
          placeCaretAtStart(p);
        } else {
          const tmp = document.createElement("ul");
          tmp.innerHTML = createTaskItemHtml(false, "", ul.getAttribute("dir") || "auto");
          const nextLi = tmp.firstElementChild;
          taskLi.after(nextLi);
          placeCaretAtStart(nextLi.querySelector(".task-text"));
        }
        markDirty();
        return;
      }
      if (
        e.key === "Backspace" &&
        textSpan &&
        isCaretAtStartOf(textSpan) &&
        (textSpan.textContent || "").replace(/\u200B/g, "").trim() === ""
      ) {
        e.preventDefault();
        pushUndoSnapshot(true);
        const ul = taskLi.parentElement;
        const p = document.createElement("p");
        p.setAttribute("dir", "auto");
        p.innerHTML = "<br>";
        ul.after(p);
        taskLi.remove();
        if (ul.children.length === 0) ul.remove();
        placeCaretAtStart(p);
        markDirty();
        return;
      }
    }

    // Regular bullet/numbered list item: Backspace at start cleanly unwraps to an RTL/LTR-aware <p>
    const regularLi = anchorEl?.closest?.("li:not(.task-item)");
    if (regularLi && e.key === "Backspace" && isCaretAtStartOf(regularLi)) {
      const parentList = regularLi.parentElement;
      if (parentList && parentList.parentElement === editor) {
        e.preventDefault();
        pushUndoSnapshot(true);
        const p = unwrapListItemToParagraph(regularLi);
        if (p) placeCaretAtStart(p);
        markDirty();
        return;
      }
    }

    if (/^H[1-6]$/.test(block.tagName)) {
      if (e.key === "Enter") {
        e.preventDefault();
        pushUndoSnapshot(true);
        const p = document.createElement("p");
        p.setAttribute("dir", "auto");
        p.innerHTML = "<br>";
        block.after(p);
        placeCaretAtStart(p);
        markDirty();
        return;
      }
      if (e.key === "Backspace" && isCaretAtStartOf(block)) {
        e.preventDefault();
        pushUndoSnapshot(true);
        const p = document.createElement("p");
        p.setAttribute("dir", block.getAttribute("dir") || "auto");
        p.innerHTML = block.innerHTML || "<br>";
        block.replaceWith(p);
        placeCaretAtStart(p);
        markDirty();
        return;
      }
    }

    if (block.tagName === "BLOCKQUOTE" && e.key === "Backspace" && isCaretAtStartOf(block)) {
      e.preventDefault();
      pushUndoSnapshot(true);
      const p = document.createElement("p");
      p.setAttribute("dir", block.getAttribute("dir") || "auto");
      p.textContent = block.textContent || "";
      if (!p.textContent) p.innerHTML = "<br>";
      block.replaceWith(p);
      placeCaretAtStart(p);
      markDirty();
      return;
    }

    // Live block triggers on Space
    if (e.key === " " && block.tagName === "P") {
      const raw = (block.textContent || "").replace(/\u200B/g, "");
      const hMatch = raw.match(/^(#{1,6})$/);
      if (hMatch) {
        e.preventDefault();
        pushUndoSnapshot(true);
        const h = document.createElement(`h${hMatch[1].length}`);
        h.setAttribute("dir", "auto");
        h.innerHTML = "<br>";
        block.replaceWith(h);
        placeCaretAtStart(h);
        markDirty();
        return;
      }
      if (raw === "[]" || raw === "[ ]" || raw === "- [ ]" || raw === "[x]" || raw === "- [x]") {
        e.preventDefault();
        pushUndoSnapshot(true);
        const ul = document.createElement("ul");
        ul.className = "task-list";
        ul.setAttribute("dir", "auto");
        ul.innerHTML = createTaskItemHtml(raw.includes("x"), "", "auto");
        block.replaceWith(ul);
        placeCaretAtStart(ul.querySelector(".task-text"));
        markDirty();
        return;
      }
      if (raw === "-" || raw === "*") {
        e.preventDefault();
        pushUndoSnapshot(true);
        const ul = document.createElement("ul");
        ul.setAttribute("dir", "auto");
        const li = document.createElement("li");
        li.setAttribute("dir", "auto");
        li.innerHTML = "<br>";
        ul.appendChild(li);
        block.replaceWith(ul);
        placeCaretAtStart(li);
        markDirty();
        return;
      }
      if (raw === "1.") {
        e.preventDefault();
        pushUndoSnapshot(true);
        const ol = document.createElement("ol");
        ol.setAttribute("dir", "auto");
        const li = document.createElement("li");
        li.setAttribute("dir", "auto");
        li.innerHTML = "<br>";
        ol.appendChild(li);
        block.replaceWith(ol);
        placeCaretAtStart(li);
        markDirty();
        return;
      }
      if (raw === ">") {
        e.preventDefault();
        pushUndoSnapshot(true);
        const bq = document.createElement("blockquote");
        bq.setAttribute("dir", "auto");
        const p = document.createElement("p");
        p.setAttribute("dir", "auto");
        p.innerHTML = "<br>";
        bq.appendChild(p);
        block.replaceWith(bq);
        placeCaretAtStart(p);
        markDirty();
        return;
      }
    }

    if (e.key === "Enter" && block.tagName === "P") {
      const raw = (block.textContent || "").replace(/\u200B/g, "").trim();
      const fence = raw.match(/^```([a-zA-Z0-9_+-]*)$/);
      if (fence) {
        e.preventDefault();
        pushUndoSnapshot(true);
        const tmp = document.createElement("div");
        tmp.innerHTML = createCodeBlockHtml(fence[1], "");
        const codeBlock = tmp.firstElementChild;
        block.replaceWith(codeBlock);
        placeCaretAtStart(codeBlock.querySelector("code"));
        markDirty();
        return;
      }
      if (/^---+$/.test(raw)) {
        e.preventDefault();
        pushUndoSnapshot(true);
        const hr = document.createElement("hr");
        const p = document.createElement("p");
        p.setAttribute("dir", "auto");
        p.innerHTML = "<br>";
        block.replaceWith(hr);
        hr.after(p);
        placeCaretAtStart(p);
        markDirty();
        return;
      }
    }
  });

  // Smart paste
  editor.addEventListener("paste", (e) => {
    const text = e.clipboardData?.getData("text/plain");
    if (text == null) return;
    e.preventDefault();

    const sel = window.getSelection();
    const anchorEl =
      sel?.anchorNode?.nodeType === Node.ELEMENT_NODE
        ? sel.anchorNode
        : sel?.anchorNode?.parentElement;

    if (anchorEl?.closest?.(".code-block pre code")) {
      document.execCommand("insertText", false, text);
      markDirty();
      return;
    }

    pushUndoSnapshot(true);
    const hasMarkdownBlocks =
      /^(#{1,6}\s|[-*+]\s|\d+\.\s|>\s|```|\|.+\|)/m.test(text) || text.includes("\n\n");
    if (hasMarkdownBlocks) {
      document.execCommand("insertHTML", false, markdownToHtml(text));
    } else {
      document.execCommand("insertText", false, text);
    }
    markDirty();
  });

  // Click delegation
  editor.addEventListener("click", (e) => {
    const copyBtn = e.target.closest?.(".copy-btn");
    if (copyBtn) {
      const code = copyBtn.closest(".code-block")?.querySelector("code")?.textContent || "";
      postToHost({ type: "copy", text: code });
      try { navigator.clipboard?.writeText(code); } catch (_) {}
      return;
    }

    const wrapBtn = e.target.closest?.(".wrap-btn");
    if (wrapBtn) {
      const cb = wrapBtn.closest(".code-block");
      if (cb) {
        const wrapped = cb.classList.toggle("wrapped");
        wrapBtn.classList.toggle("active", wrapped);
      }
      return;
    }

    const fmToggle = e.target.closest?.(".frontmatter-toggle");
    if (fmToggle) {
      fmToggle.closest(".frontmatter-block")?.classList.toggle("collapsed");
      return;
    }

    const tableBtn = e.target.closest?.(".table-btn");
    if (tableBtn) {
      const wrap = tableBtn.closest(".table-wrap");
      if (wrap) handleTableCommand(wrap, tableBtn.dataset.tcmd);
      return;
    }

    const tocRefresh = e.target.closest?.(".toc-refresh-btn");
    if (tocRefresh) {
      lastTocSignature = "";
      syncAutoTocIfPresent();
      postToHost({ type: "toast", text: tr("tocUpdated") });
      return;
    }

    const tocRemove = e.target.closest?.(".toc-remove-btn");
    if (tocRemove) {
      pushUndoSnapshot(true);
      tocRemove.closest(".toc-block")?.remove();
      markDirty();
      return;
    }

    const link = e.target.closest?.("a");
    if (link) {
      e.preventDefault();
      const href = link.getAttribute("href") || "";
      if (href.startsWith("#")) {
        const targetSlug = href.slice(1);
        const targetHeading = document.getElementById(targetSlug);
        if (targetHeading) {
          headingScrollLockUntil = Date.now() + 500;
          targetHeading.scrollIntoView({ behavior: "smooth", block: "start" });
          targetHeading.classList.remove("heading-flash");
          void targetHeading.offsetWidth;
          targetHeading.classList.add("heading-flash");
          if (targetHeading.dataset.headingId) {
            emitActiveHeading(targetHeading.dataset.headingId);
          }
        }
        return;
      }
      if (e.ctrlKey || e.metaKey) {
        if (href) postToHost({ type: "openLink", url: href });
      }
      return;
    }

    updateFocusBlock();
    scheduleActiveHeadingUpdate("cursor");
  });

  editor.addEventListener("change", (e) => {
    if (e.target.matches?.("input.task-checkbox")) {
      const li = e.target.closest("li.task-item");
      if (li) {
        li.setAttribute("data-checked", e.target.checked ? "true" : "false");
        markDirty();
      }
    } else if (e.target.matches?.("input.code-lang")) {
      const cb = e.target.closest(".code-block");
      if (cb) applyHighlightToCodeBlock(cb);
      markDirty();
    } else if (e.target.matches?.("textarea.frontmatter-text")) {
      markDirty();
    }
  });

  editor.addEventListener("input", () => {
    if (editor.innerHTML.trim() === "") {
      editor.innerHTML = '<p dir="auto"><br></p>';
      placeCaretAtStart(editor.firstElementChild);
    }
    tryInlineLiveConvert();

    const sel = window.getSelection();
    const anchorEl =
      sel?.anchorNode?.nodeType === Node.ELEMENT_NODE
        ? sel.anchorNode
        : sel?.anchorNode?.parentElement;
    const activeLi = anchorEl?.closest?.("li");
    const blk = getCurrentBlock();
    if (activeLi) syncBlockDir(activeLi);
    else if (blk) syncBlockDir(blk);
    normalizeEditorBlockDirs();

    // Open slash palette when typing "/" on an empty paragraph
    if (blk && blk.tagName === "P" && (blk.textContent || "").replace(/\u200B/g, "") === "/") {
      openSlashMenu(blk);
    } else if (slashOpen) {
      closeSlashMenu();
    }

    updateFocusBlock();
    markDirty();
  });

  document.addEventListener("selectionchange", () => {
    if (viewMode !== "source") updateFocusBlock();
    scheduleActiveHeadingUpdate("cursor");
  });

  editor.addEventListener("keyup", () => {
    scheduleActiveHeadingUpdate("cursor");
  });

  sourceArea.addEventListener("keyup", () => {
    scheduleActiveHeadingUpdate("cursor");
  });

  sourceArea.addEventListener("click", () => {
    scheduleActiveHeadingUpdate("cursor");
  });

  window.addEventListener(
    "scroll",
    () => {
      if (viewMode === "wysiwyg") scheduleActiveHeadingUpdate("scroll");
    },
    { passive: true }
  );

  function syncScroll(fromEl, toEl, origin) {
    if (!scrollSyncEnabled || viewMode !== "split") return;
    if (scrollSyncOrigin && scrollSyncOrigin !== origin) return;
    const fromMax = fromEl.scrollHeight - fromEl.clientHeight;
    const toMax = toEl.scrollHeight - toEl.clientHeight;
    if (fromMax <= 0 || toMax <= 0) return;
    scrollSyncOrigin = origin;
    const ratio = fromEl.scrollTop / fromMax;
    toEl.scrollTop = Math.round(ratio * toMax);
    clearTimeout(scrollSyncReleaseTimer);
    scrollSyncReleaseTimer = setTimeout(() => {
      scrollSyncOrigin = null;
    }, 60);
  }

  wysiwygPane.addEventListener(
    "scroll",
    () => {
      syncScroll(wysiwygPane, sourceArea, "wysiwyg");
      if (viewMode === "split") scheduleActiveHeadingUpdate("scroll");
    },
    { passive: true }
  );

  sourceArea.addEventListener(
    "scroll",
    () => {
      syncScroll(sourceArea, wysiwygPane, "source");
      if (viewMode === "source") scheduleActiveHeadingUpdate("scroll");
    },
    { passive: true }
  );

  sourceArea.addEventListener("input", () => {
    syncSourceLang();
    markDirty();
    if (viewMode === "split") {
      clearTimeout(splitSyncTimer);
      splitSyncTimer = setTimeout(() => {
        suppressDirty = true;
        editor.innerHTML = markdownToHtml(sourceArea.value);
        suppressDirty = false;
        if (scrollSyncEnabled) {
          syncScroll(sourceArea, wysiwygPane, "source");
        }
      }, 120);
    }
  });

  sourceArea.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "/" && !e.shiftKey) {
      e.preventDefault();
      window.MidadEditor.toggleSourceMode();
    } else if ((e.ctrlKey || e.metaKey) && (e.key === "/" || e.key === "?") && e.shiftKey) {
      e.preventDefault();
      window.MidadEditor.toggleSplitMode();
    } else if (e.key === "Tab") {
      e.preventDefault();
      const s = sourceArea.selectionStart;
      const end = sourceArea.selectionEnd;
      sourceArea.value = sourceArea.value.slice(0, s) + "    " + sourceArea.value.slice(end);
      sourceArea.selectionStart = sourceArea.selectionEnd = s + 4;
      markDirty();
    }
  });

  function setViewMode(nextMode) {
    if (!["wysiwyg", "split", "source"].includes(nextMode)) return;
    clearFindHighlights();
    closeSlashMenu();

    const prevMode = viewMode;
    let prevScrollRatio = 0;
    if (prevMode === "wysiwyg") {
      const docEl = document.scrollingElement || document.documentElement;
      const max = docEl.scrollHeight - docEl.clientHeight;
      if (max > 0) prevScrollRatio = docEl.scrollTop / max;
    } else {
      const max = sourceArea.scrollHeight - sourceArea.clientHeight;
      if (max > 0) prevScrollRatio = sourceArea.scrollTop / max;
    }

    // Sync content before switching
    if (viewMode === "wysiwyg" && (nextMode === "source" || nextMode === "split")) {
      sourceArea.value = htmlToMarkdown(editor);
      syncSourceLang();
    } else if ((viewMode === "source" || viewMode === "split") && nextMode === "wysiwyg") {
      suppressDirty = true;
      editor.innerHTML = markdownToHtml(sourceArea.value);
      undoStack.length = 0;
      undoIndex = -1;
      pushUndoSnapshot(true);
      suppressDirty = false;
    } else if (viewMode === "source" && nextMode === "split") {
      suppressDirty = true;
      editor.innerHTML = markdownToHtml(sourceArea.value);
      suppressDirty = false;
    }

    viewMode = nextMode;
    document.body.dataset.mode = viewMode;
    sourcePane.classList.toggle("hidden", viewMode === "wysiwyg");
    wysiwygPane.classList.toggle("hidden", viewMode === "source");
    editor.setAttribute("contenteditable", viewMode === "split" ? "false" : "true");

    if (viewMode === "wysiwyg") {
      editor.focus();
    } else if (viewMode === "split") {
      sourceArea.focus();
      requestAnimationFrame(() => {
        const sMax = sourceArea.scrollHeight - sourceArea.clientHeight;
        const wMax = wysiwygPane.scrollHeight - wysiwygPane.clientHeight;
        if (sMax > 0) sourceArea.scrollTop = Math.round(prevScrollRatio * sMax);
        if (wMax > 0) wysiwygPane.scrollTop = Math.round(prevScrollRatio * wMax);
      });
    } else {
      sourceArea.focus();
      sourceArea.setSelectionRange(0, 0);
      sourceArea.scrollTop = 0;
    }

    updateEmptyPlaceholder();
    postToHost({ type: "mode", mode: viewMode, sourceMode: viewMode === "source" });
    postToHost({ type: "meta", ...collectMeta() });
    updateInlineDiffMarkers();
    scheduleActiveHeadingUpdate("scroll");
  }


  function deleteHeadingSection(id, line) {
    if (viewMode === "source" || viewMode === "split") {
      const val = sourceArea.value;
      const headings = extractSourceHeadings(val);
      if (headings.length === 0) return false;

      let idx = -1;
      if (typeof line === "number") {
        idx = headings.findIndex((h) => h.line === line);
      }
      if (idx === -1 && id) {
        const m = String(id).match(/^midad-h-(\d+)$/);
        if (m) idx = Number(m[1]);
      }
      if (idx < 0 || idx >= headings.length) return false;

      const target = headings[idx];
      let endLine = null;
      for (let j = idx + 1; j < headings.length; j++) {
        if (headings[j].level <= target.level) {
          endLine = headings[j].line;
          break;
        }
      }

      const lines = val.split("\n");
      const stopLine = endLine !== null ? endLine : lines.length;
      let startChar = 0;
      for (let k = 0; k < target.line; k++) startChar += lines[k].length + 1;
      let endChar = 0;
      for (let k = 0; k < stopLine; k++) endChar += lines[k].length + 1;
      if (endChar > val.length) endChar = val.length;
      if (startChar > 0 && endChar === val.length && val[startChar - 1] === "\n") {
        startChar -= 1;
      }

      sourceArea.focus();
      sourceArea.setSelectionRange(startChar, endChar);
      const ok = document.execCommand("delete");
      if (!ok) {
        sourceArea.value = val.slice(0, startChar) + val.slice(endChar);
      }
      syncSourceLang();
      if (viewMode === "split") {
        suppressDirty = true;
        editor.innerHTML = markdownToHtml(sourceArea.value);
        suppressDirty = false;
      }
      updateEmptyPlaceholder();
      postToHost({ type: "meta", ...collectMeta() });
      markDirty();
      scheduleActiveHeadingUpdate("scroll");
      return true;
    }

    const targetEl = editor.querySelector(`[data-heading-id="${id}"]`);
    if (!targetEl) return false;
    const targetLevel = Number(targetEl.tagName[1]) || 1;

    pushUndoSnapshot(true);
    const toRemove = [targetEl];
    let cur = targetEl.nextElementSibling;
    while (cur) {
      if (/^H[1-6]$/.test(cur.tagName) && Number(cur.tagName[1]) <= targetLevel) {
        break;
      }
      toRemove.push(cur);
      cur = cur.nextElementSibling;
    }
    const nextFocus = cur || targetEl.previousElementSibling;
    for (const node of toRemove) {
      node.remove();
    }
    if (editor.children.length === 0) {
      const p = document.createElement("p");
      p.setAttribute("dir", "auto");
      p.innerHTML = "<br>";
      editor.appendChild(p);
      placeCaretAtStart(p);
    } else if (nextFocus) {
      placeCaretAtStart(nextFocus);
    }
    updateEmptyPlaceholder();
    postToHost({ type: "meta", ...collectMeta() });
    markDirty();
    scheduleActiveHeadingUpdate("scroll");
    return true;
  }

  // --- Public API ---
  window.MidadEditor = {
    markdownToHtml,
    htmlToMarkdown: () => htmlToMarkdown(editor),
    detectDir,
    slugifyHeading,
    extractSourceHeadings,
    buildTocMarkdown,
    computeLineDiff,
    computeUnitDiffStatuses,

    setUiLang(lang) {
      uiLang = lang === "ar" ? "ar" : "en";
      document.documentElement.lang = uiLang;
      editor.dataset.placeholder = tr("placeholder");
      sourceArea.placeholder = tr("sourcePlaceholder");
      editor.querySelectorAll(".toc-title").forEach((n) => (n.textContent = tr("tocTitle")));
      editor.querySelectorAll(".toc-refresh-btn").forEach((n) => (n.textContent = tr("tocRefresh")));
      editor.querySelectorAll(".toc-remove-btn").forEach((n) => (n.textContent = tr("tocRemove")));
      updateDiffModeLabels();
    },

    setBaseHref(uri) {
      const base = document.getElementById("midad-base");
      if (base && uri) base.setAttribute("href", uri);
    },

    setDarkMode(isDark) {
      const dark = Boolean(isDark);
      document.documentElement.classList.toggle("dark", dark);
      document.body.classList.toggle("dark", dark);
      document.documentElement.style.removeProperty("background-color");
      document.documentElement.style.removeProperty("color");
      document.body.style.removeProperty("background-color");
      document.body.style.removeProperty("color");
    },

    setDirection(dir) {
      const safe = ["auto", "rtl", "ltr"].includes(dir) ? dir : "auto";
      document.body.dataset.dir = safe;
    },

    setFocusMode(enabled) {
      document.body.classList.toggle("focus-mode", Boolean(enabled));
      if (enabled) updateFocusBlock();
    },

    setScrollSync(enabled) {
      scrollSyncEnabled = Boolean(enabled);
      if (scrollSyncEnabled && viewMode === "split") {
        syncScroll(wysiwygPane, sourceArea, "wysiwyg");
      }
    },

    setArabicFont(fontFamily, fontWeight = 0) {
      customArabicFont = String(fontFamily || "").trim();
      const w = Number(fontWeight) || 0;
      customArabicWeight = w >= 100 && w <= 900 ? Math.round(w) : 0;
      const rootStyle = document.documentElement.style;
      if (customArabicFont) {
        const quoted = JSON.stringify(customArabicFont);
        rootStyle.setProperty(
          "--font-arabic",
          `${quoted}, "Noto Sans Arabic", "IBM Plex Sans Arabic", "Cairo", "Tajawal", "Vazirmatn", "Noto Naskh Arabic", "Amiri", sans-serif`
        );
        rootStyle.setProperty(
          "--font-sans",
          `"Adwaita Sans", "Cantarell", ${quoted}, "Noto Sans Arabic", "Noto Naskh Arabic", "IBM Plex Sans Arabic", "Amiri", system-ui, sans-serif`
        );
        rootStyle.setProperty(
          "--font-mono",
          `"JetBrains Mono", "Adwaita Mono", ${quoted}, "Noto Sans Arabic", "Noto Naskh Arabic", "IBM Plex Sans Arabic", "Amiri", "DejaVu Sans Mono", monospace`
        );
      } else {
        rootStyle.removeProperty("--font-arabic");
        rootStyle.removeProperty("--font-sans");
        rootStyle.removeProperty("--font-mono");
      }
      if (customArabicWeight > 0) {
        rootStyle.setProperty("--font-arabic-weight", String(customArabicWeight));
      } else {
        rootStyle.removeProperty("--font-arabic-weight");
      }
    },

    setMarkdown(md) {
      clearFindHighlights();
      closeSlashMenu();
      suppressDirty = true;
      lastTocSignature = "";
      sourceArea.value = md || "";
      syncSourceLang();
      editor.innerHTML = markdownToHtml(md || "");
      undoStack.length = 0;
      undoIndex = -1;
      pushUndoSnapshot(true);
      suppressDirty = false;
      updateEmptyPlaceholder();
      postToHost({ type: "meta", ...collectMeta() });
      updateInlineDiffMarkers();
      scheduleActiveHeadingUpdate("scroll");
    },

    setSavedBaseline(md) {
      savedBaseline = md || "";
      rebuildSavedBaselineUnits(savedBaseline);
      updateInlineDiffMarkers();
      if (!diffDrawer.classList.contains("hidden")) renderDiffDrawer();
    },

    setPreviousVersion(md) {
      previousVersion = md == null ? null : String(md);
      if (!diffDrawer.classList.contains("hidden")) renderDiffDrawer();
    },

    setExternalDiskContent(md) {
      externalDiskContent = md == null ? null : String(md);
      if (!diffDrawer.classList.contains("hidden")) renderDiffDrawer();
    },

    setShowDiffMarkers(enabled) {
      showDiffMarkers = Boolean(enabled);
      document.body.classList.toggle("show-diff-markers", showDiffMarkers);
      updateInlineDiffMarkers();
    },

    openDiffDrawer,
    closeDiffDrawer,
    toggleDiffDrawer(mode) {
      if (!diffDrawer.classList.contains("hidden") && (!mode || mode === diffDrawerMode)) {
        closeDiffDrawer();
      } else {
        openDiffDrawer(mode || "saved");
      }
    },

    getMarkdown() {
      if (viewMode === "source" || viewMode === "split") {
        return sourceArea.value;
      }
      clearFindHighlights();
      return htmlToMarkdown(editor);
    },

    prepareForPrint() {
      if (viewMode === "source") {
        suppressDirty = true;
        editor.innerHTML = markdownToHtml(sourceArea.value);
        collectDomHeadings(editor);
        suppressDirty = false;
      }
      return true;
    },

    getExportHtml(docTitle) {
      clearFindHighlights();
      if (viewMode === "source" || viewMode === "split") {
        suppressDirty = true;
        editor.innerHTML = markdownToHtml(sourceArea.value);
        collectDomHeadings(editor);
        suppressDirty = false;
      } else {
        collectDomHeadings(editor);
      }
      const title = escapeHtml(docTitle || "Midad Document");
      const css = document.querySelector("style")?.textContent || "";
      const clone = editor.cloneNode(true);
      clone
        .querySelectorAll(".code-toolbar, .table-toolbar, .frontmatter-block, .toc-actions")
        .forEach((n) => n.remove());
      clone.querySelectorAll("[contenteditable]").forEach((n) => n.removeAttribute("contenteditable"));
      clone.querySelectorAll("[data-diff]").forEach((n) => n.removeAttribute("data-diff"));
      clone.querySelectorAll("[data-heading-id]").forEach((n) => n.removeAttribute("data-heading-id"));
      clone.querySelectorAll("[data-tight]").forEach((n) => n.removeAttribute("data-tight"));
      const bodyClass = document.body.classList.contains("dark") ? "dark" : "";
      const dir = document.body.dataset.dir || "auto";
      const extraFontCss =
        customArabicFont || customArabicWeight > 0
          ? `:root {${
              customArabicFont
                ? ` --font-arabic: ${JSON.stringify(customArabicFont)}, "Noto Sans Arabic", "Noto Naskh Arabic", "Amiri", sans-serif;`
                : ""
            }${customArabicWeight > 0 ? ` --font-arabic-weight: ${customArabicWeight};` : ""} }`
          : "";
      return `<!DOCTYPE html>
<html lang="${uiLang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <style>${css}
${extraFontCss}</style>
</head>
<body class="${bodyClass}" data-dir="${dir}" data-mode="wysiwyg">
  <main class="page-wrap">
    <article class="markdown-body">${clone.innerHTML}</article>
  </main>
</body>
</html>`;
    },

    getFragmentHtml() {
      clearFindHighlights();
      if (viewMode === "source" || viewMode === "split") {
        suppressDirty = true;
        editor.innerHTML = markdownToHtml(sourceArea.value);
        collectDomHeadings(editor);
        suppressDirty = false;
      }
      const clone = editor.cloneNode(true);
      clone
        .querySelectorAll(".code-toolbar, .table-toolbar, .frontmatter-block, .toc-actions")
        .forEach((n) => n.remove());
      clone.querySelectorAll("[contenteditable]").forEach((n) => n.removeAttribute("contenteditable"));
      clone.querySelectorAll("[data-diff]").forEach((n) => n.removeAttribute("data-diff"));
      return clone.innerHTML;
    },

    getRichCopyPayload() {
      clearFindHighlights();
      if (viewMode === "source" || viewMode === "split") {
        suppressDirty = true;
        editor.innerHTML = markdownToHtml(sourceArea.value);
        collectDomHeadings(editor);
        suppressDirty = false;
      }
      const clone = editor.cloneNode(true);
      clone
        .querySelectorAll(".code-toolbar, .table-toolbar, .frontmatter-block, .toc-actions")
        .forEach((n) => n.remove());
      clone.querySelectorAll("[contenteditable]").forEach((n) => n.removeAttribute("contenteditable"));
      clone.querySelectorAll("[data-diff]").forEach((n) => n.removeAttribute("data-diff"));

      const cs = window.getComputedStyle(document.documentElement);
      const arabicFont = (cs.getPropertyValue("--font-arabic") || "").trim() || '"Noto Sans Arabic", "Amiri", sans-serif';
      const arabicWeight = (cs.getPropertyValue("--font-arabic-weight") || "400").trim();
      const sansFont = (cs.getPropertyValue("--font-sans") || "").trim() || "system-ui, sans-serif";
      const monoFont = (cs.getPropertyValue("--font-mono") || "").trim() || "monospace";
      const globalDir = document.body.dataset.dir || "auto";

      clone.querySelectorAll("*").forEach((el) => {
        const tag = el.tagName;
        const dir = el.getAttribute("dir");
        if (dir === "rtl" || el.getAttribute("lang") === "ar" || globalDir === "rtl") {
          el.style.direction = "rtl";
          el.style.textAlign = "right";
          if (!el.closest("pre, code")) {
            el.style.fontFamily = arabicFont;
            if (!/^H[1-6]$/.test(tag) && tag !== "STRONG" && tag !== "B" && tag !== "TH") {
              el.style.fontWeight = arabicWeight;
            }
          }
        } else if (dir === "ltr" || globalDir === "ltr") {
          el.style.direction = "ltr";
          el.style.textAlign = "left";
        }
        if (tag === "CODE" || tag === "PRE") {
          el.style.fontFamily = monoFont;
          el.style.direction = "ltr";
          el.style.textAlign = "left";
        }
      });

      const wrapperDir = globalDir === "rtl" ? "rtl" : globalDir === "ltr" ? "ltr" : detectDir(clone.textContent || "");
      const wrapperFont = wrapperDir === "rtl" ? arabicFont : sansFont;
      const html = `<div dir="${wrapperDir}" style="font-family: ${escapeHtml(wrapperFont)}; line-height: 1.75;">${clone.innerHTML}</div>`;
      const plain = clone.innerText || clone.textContent || "";
      return JSON.stringify({ html, plain });
    },

    insertOrUpdateToc() {
      if (viewMode === "source" || viewMode === "split") {
        const val = sourceArea.value;
        const headings = extractSourceHeadings(val);
        const tocMd = buildTocMarkdown(headings);
        const tocRe = /<!--\s*TOC\s*-->[\s\S]*?<!--\s*\/TOC\s*-->/;
        if (tocRe.test(val)) {
          sourceArea.value = val.replace(tocRe, tocMd);
        } else {
          sourceArea.value = `${tocMd}\n\n${val}`;
        }
        if (viewMode === "split") {
          suppressDirty = true;
          editor.innerHTML = markdownToHtml(sourceArea.value);
          suppressDirty = false;
        }
        markDirty();
        postToHost({ type: "toast", text: tr("tocUpdated") });
        return;
      }

      pushUndoSnapshot(true);
      const headings = collectDomHeadings(editor);
      const existing = editor.querySelector('.toc-block[data-auto-toc="true"]');
      if (existing) {
        lastTocSignature = "";
        syncAutoTocIfPresent(headings);
        existing.scrollIntoView({ behavior: "smooth", block: "nearest" });
        existing.classList.remove("heading-flash");
        void existing.offsetWidth;
        existing.classList.add("heading-flash");
      } else {
        const tmp = document.createElement("div");
        tmp.innerHTML = createTocBlockHtml(headings);
        const tocEl = tmp.firstElementChild;
        const fm = editor.querySelector(":scope > .frontmatter-block");
        const firstH1 = editor.querySelector(":scope > h1");
        if (firstH1) firstH1.after(tocEl);
        else if (fm) fm.after(tocEl);
        else editor.prepend(tocEl);
        tocEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
      markDirty();
      postToHost({ type: "toast", text: tr("tocUpdated") });
    },

    setViewMode,
    toggleSourceMode() {
      setViewMode(viewMode === "source" ? "wysiwyg" : "source");
    },
    toggleSplitMode() {
      setViewMode(viewMode === "split" ? "wysiwyg" : "split");
    },

    deleteHeadingSection,

    scrollToHeading(id, line) {
      headingScrollLockUntil = Date.now() + 550;
      emitActiveHeading(id || "");
      if (viewMode === "source" && typeof line === "number") {
        const lines = sourceArea.value.split("\n");
        let offset = 0;
        for (let i = 0; i < Math.min(line, lines.length); i++) offset += lines[i].length + 1;
        sourceArea.focus();
        sourceArea.setSelectionRange(offset, offset);
        const cs = window.getComputedStyle(sourceArea);
        const lh = parseFloat(cs.lineHeight) || 25;
        sourceArea.scrollTop = Math.max(0, line * lh - 24);
        return;
      }
      const target = editor.querySelector(`[data-heading-id="${id}"]`);
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
        target.classList.remove("heading-flash");
        void target.offsetWidth;
        target.classList.add("heading-flash");
      }
    },

    find(query, caseSensitive = false) {
      lastFindQuery = query || "";
      lastFindCase = Boolean(caseSensitive);
      if (viewMode === "source" || viewMode === "split") findInSource(lastFindQuery, lastFindCase, 0);
      else highlightFindInWysiwyg(lastFindQuery, lastFindCase);
    },

    findNext() {
      if (!lastFindQuery) return;
      if (viewMode === "source" || viewMode === "split") findInSource(lastFindQuery, lastFindCase, 1);
      else activateFindMatch(findIndex + 1);
    },

    findPrev() {
      if (!lastFindQuery) return;
      if (viewMode === "source" || viewMode === "split") findInSource(lastFindQuery, lastFindCase, -1);
      else activateFindMatch(findIndex - 1);
    },

    replaceOne(replacement) {
      if (!lastFindQuery) return;
      if (viewMode === "source" || viewMode === "split") {
        const s = sourceArea.selectionStart;
        const end = sourceArea.selectionEnd;
        const selected = sourceArea.value.slice(s, end);
        const matchOk = lastFindCase
          ? selected === lastFindQuery
          : selected.toLowerCase() === lastFindQuery.toLowerCase();
        if (matchOk) {
          sourceArea.value = sourceArea.value.slice(0, s) + replacement + sourceArea.value.slice(end);
          if (viewMode === "split") editor.innerHTML = markdownToHtml(sourceArea.value);
          markDirty();
        }
        findInSource(lastFindQuery, lastFindCase, 0);
      } else if (findMatches.length > 0 && findIndex >= 0) {
        pushUndoSnapshot(true);
        findMatches[findIndex].replaceWith(document.createTextNode(replacement));
        markDirty();
        highlightFindInWysiwyg(lastFindQuery, lastFindCase);
      }
    },

    replaceAll(replacement) {
      if (!lastFindQuery) return;
      const flags = lastFindCase ? "g" : "gi";
      const escaped = lastFindQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(escaped, flags);
      if (viewMode === "source" || viewMode === "split") {
        sourceArea.value = sourceArea.value.replace(re, replacement);
        if (viewMode === "split") editor.innerHTML = markdownToHtml(sourceArea.value);
        markDirty();
        findInSource(lastFindQuery, lastFindCase, 0);
      } else if (findMatches.length > 0) {
        pushUndoSnapshot(true);
        for (const m of findMatches) m.replaceWith(document.createTextNode(replacement));
        findMatches = [];
        findIndex = -1;
        markDirty();
        postToHost({ type: "findResult", current: 0, total: 0 });
      }
    },

    clearFind() {
      lastFindQuery = "";
      clearFindHighlights();
      postToHost({ type: "findResult", current: 0, total: 0 });
    },

    undo: performUndo,
    redo: performRedo,

    execCommand({ cmd }) {
      if (viewMode !== "wysiwyg") return;
      editor.focus();
      pushUndoSnapshot(true);

      if (cmd === "bold") document.execCommand("bold");
      else if (cmd === "italic") document.execCommand("italic");
      else if (cmd === "strike") document.execCommand("strikeThrough");
      else if (cmd === "inlinecode") {
        const sel = window.getSelection();
        const text = sel ? sel.toString() : "";
        document.execCommand("insertHTML", false, `<code dir="ltr">${escapeHtml(text || "code")}</code>`);
      } else if (cmd === "ul") {
        document.execCommand("insertUnorderedList");
        normalizeEditorBlockDirs();
        const curBlk = getCurrentBlock();
        if (curBlk) syncBlockDir(curBlk);
      } else if (cmd === "ol") {
        document.execCommand("insertOrderedList");
        normalizeEditorBlockDirs();
        const curBlk = getCurrentBlock();
        if (curBlk) syncBlockDir(curBlk);
      } else if (cmd === "checklist") {
        const ul = document.createElement("ul");
        ul.className = "task-list";
        ul.setAttribute("dir", "auto");
        ul.innerHTML = createTaskItemHtml(false, "", "auto");
        const block = getCurrentBlock();
        if (block && block.tagName === "P" && !(block.textContent || "").trim()) block.replaceWith(ul);
        else if (block) block.after(ul);
        else editor.appendChild(ul);
        placeCaretAtStart(ul.querySelector(".task-text"));
      } else if (cmd.startsWith("alert-")) {
        const alertType = cmd.slice(6).toUpperCase();
        const tmp = document.createElement("div");
        tmp.innerHTML =
          `<div class="gh-alert" data-alert="${alertType}" dir="auto">` +
          `<div class="gh-alert-title" contenteditable="false">${alertType}</div>` +
          `<p dir="auto"><br></p></div>`;
        const alEl = tmp.firstElementChild;
        const block = getCurrentBlock();
        if (block && block.tagName === "P" && !(block.textContent || "").trim()) block.replaceWith(alEl);
        else if (block) block.after(alEl);
        else editor.appendChild(alEl);
        placeCaretAtStart(alEl.querySelector("p"));
      } else if (cmd === "toc") {
        window.MidadEditor.insertOrUpdateToc();
        return;
      } else if (cmd === "frontmatter") {
        if (!editor.querySelector(".frontmatter-block")) {
          const tmp = document.createElement("div");
          tmp.innerHTML = createFrontmatterHtml("title: \ndate: \ntags: []");
          editor.prepend(tmp.firstElementChild);
          editor.querySelector(".frontmatter-text")?.focus();
        }
      } else if (cmd === "quote") {
        const block = getCurrentBlock();
        const bq = document.createElement("blockquote");
        bq.setAttribute("dir", block?.getAttribute("dir") || "auto");
        const p = document.createElement("p");
        p.setAttribute("dir", block?.getAttribute("dir") || "auto");
        p.innerHTML = block && block.tagName === "P" ? block.innerHTML || "<br>" : "<br>";
        bq.appendChild(p);
        if (block && block.tagName === "P") block.replaceWith(bq);
        else if (block) block.after(bq);
        else editor.appendChild(bq);
        placeCaretAtStart(p);
      } else if (cmd === "hr") {
        const block = getCurrentBlock();
        const hr = document.createElement("hr");
        const p = document.createElement("p");
        p.setAttribute("dir", "auto");
        p.innerHTML = "<br>";
        if (block) { block.after(hr); hr.after(p); }
        else { editor.appendChild(hr); editor.appendChild(p); }
        placeCaretAtStart(p);
      } else if (/^h[1-6]$/.test(cmd) || cmd === "paragraph") {
        const tag = cmd === "paragraph" ? "p" : cmd;
        const block = getCurrentBlock();
        const el = document.createElement(tag);
        el.setAttribute("dir", block?.getAttribute("dir") || "auto");
        el.innerHTML = block ? block.innerHTML || "<br>" : "<br>";
        if (block) block.replaceWith(el);
        else editor.appendChild(el);
        placeCaretAtEnd(el);
      } else if (cmd === "link") {
        openLinkModal();
        return;
      } else if (cmd === "table") {
        openTableModal();
        return;
      } else if (cmd === "codeblock") {
        const tmp = document.createElement("div");
        tmp.innerHTML = createCodeBlockHtml("bash", "");
        const codeBlock = tmp.firstElementChild;
        const block = getCurrentBlock();
        if (block && block.tagName === "P" && !(block.textContent || "").trim()) block.replaceWith(codeBlock);
        else if (block) block.after(codeBlock);
        else editor.appendChild(codeBlock);
        placeCaretAtStart(codeBlock.querySelector("code"));
      }
      markDirty();
    },
  };

  postToHost({ type: "ready" });
})();
