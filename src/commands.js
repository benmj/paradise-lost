// The command menu (⌘K or Ctrl K) and the key help (?), for a keyboard. The page supplies the commands:
//   { group, label, run, key?, show?, words?, quiet? }
// key is bound here: "Mod+B" (⌘ on a Mac, Ctrl elsewhere) or a bare key ("g", "?"), the latter never while typing or with a dialog open.
// show is a label only, for a key the page handles itself (arrows, space). quiet commands list only once you type.
// The key help is drawn from the same list, so the two never disagree.
(function () {
  const plain = (s) => String(s).normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[’‘]/g, "'").toLowerCase();
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const mac = /Mac|iP(hone|ad)/.test(navigator.platform || "");
  const hint = (key) => (key.startsWith("Mod+") ? (mac ? `⌘${key.slice(4)}` : `Ctrl ${key.slice(4)}`) : key);
  const typing = (t) => !!(t && t.closest && t.closest("input, textarea, select, [contenteditable]"));

  function rank(commands, query, most = 40) {
    const q = plain(query).trim();
    if (!q) return commands.filter((c) => !c.quiet);
    const terms = q.split(/\s+/);
    return commands.map((c, n) => {
      const label = plain(c.label), words = label.split(/[^a-z0-9]+/), all = `${label} ${plain(c.words || "")} ${plain(c.group)}`;
      if (!terms.every((t) => all.includes(t))) return null;
      const score = label.startsWith(q) ? 0 : terms.every((t) => words.some((w) => w.startsWith(t))) ? 1 : terms.every((t) => label.includes(t)) ? 2 : 3;
      return { c, score, n };
    }).filter(Boolean).sort((a, b) => a.score - b.score || a.n - b.n).slice(0, most).map((x) => x.c);
  }
  function chord(e) {
    if (e.altKey || e.isComposing || e.key.length > 1) return null;
    const k = e.key.toLowerCase();
    if (e.metaKey || e.ctrlKey) return e.shiftKey ? null : `Mod+${k.toUpperCase()}`;
    return k;
  }

  let box, input, list, help, source = () => [], extra = null, all = [], found = [], at = 0;

  function build() {
    box = document.createElement("dialog");
    box.id = "palette"; box.className = "cmd"; box.setAttribute("aria-label", "Commands");
    box.innerHTML = `<input type="text" role="combobox" aria-expanded="true" aria-controls="palettelist" aria-autocomplete="list" aria-label="Command" placeholder="Type a command…" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="go">
<div id="palettelist" class="cmd-list" role="listbox" aria-label="Commands"></div>
<p class="cmd-foot"><span><kbd>↑</kbd><kbd>↓</kbd> choose</span><span><kbd>↵</kbd> go</span><span><kbd>esc</kbd> close</span><span><kbd>?</kbd> keys</span></p>`;
    document.body.append(box);
    input = box.querySelector("input"); list = box.querySelector("[role=listbox]");
    input.addEventListener("input", () => { at = 0; draw(); });
    input.addEventListener("keydown", (e) => {
      const step = e.key === "ArrowDown" || (e.ctrlKey && e.key === "n") ? 1 : e.key === "ArrowUp" || (e.ctrlKey && e.key === "p") ? -1 : 0;
      if (step && found.length) { e.preventDefault(); select((at + step + found.length) % found.length, true); }
      if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); choose(at); }
    });
    list.addEventListener("mousemove", (e) => { const o = e.target.closest("[data-n]"); if (o && Number(o.dataset.n) !== at) select(Number(o.dataset.n)); });
    list.addEventListener("mousedown", (e) => e.preventDefault()); // the caret stays in the box
    list.addEventListener("click", (e) => { const o = e.target.closest("[data-n]"); if (o) choose(Number(o.dataset.n)); });
    box.addEventListener("click", (e) => { if (e.target === box) box.close(); }); // the backdrop
  }
  function draw() {
    const q = input.value.trim();
    found = rank(all, q);
    const more = q && extra ? extra(q) : null;
    if (more) found = [more, ...found];
    let group = "";
    list.innerHTML = found.length ? found.map((c, n) => {
      const head = !q && c.group !== group ? `<h2 role="presentation">${esc(group = c.group)}</h2>` : "";
      return `${head}<div role="option" id="cmd${n}" data-n="${n}"><span>${esc(c.label)}</span>${q ? `<small>${esc(c.group)}</small>` : ""}${c.key || c.show ? `<kbd>${esc(hint(c.key || c.show))}</kbd>` : ""}</div>`;
    }).join("") : '<p class="none">Nothing matches.</p>';
    list.scrollTop = 0;
    select(Math.min(at, Math.max(found.length - 1, 0)));
  }
  function select(n, reveal) {
    at = n;
    for (const o of list.querySelectorAll("[role=option]")) o.setAttribute("aria-selected", String(Number(o.dataset.n) === n));
    input.setAttribute("aria-activedescendant", found.length ? `cmd${n}` : "");
    if (reveal) { if (n === 0) list.scrollTop = 0; else { const o = list.querySelector(`#cmd${n}`); if (o) o.scrollIntoView({ block: "nearest" }); } }
  }
  function choose(n) { const c = found[n]; if (!c) return; box.close(); c.run(); }

  function open() {
    if (!box) build();
    if (box.open) return;
    if (help && help.open) help.close();
    all = source(); at = 0; input.value = "";
    box.showModal(); draw(); input.focus();
  }

  // The key help: every command that has a key, by group, plus the two keys this file owns.
  function showHelp() {
    if (!help) {
      help = document.createElement("dialog");
      help.id = "keyhelp"; help.className = "cmd"; help.setAttribute("aria-label", "Keyboard shortcuts");
      document.body.append(help);
      help.addEventListener("click", (e) => { if (e.target === help || e.target.closest(".cmd-x")) help.close(); });
    }
    if (box && box.open) box.close();
    const rows = source().filter((c) => c.key || c.show);
    const groups = [];
    rows.forEach((c) => { let g = groups.find((x) => x.name === c.group); if (!g) groups.push(g = { name: c.group, rows: [] }); g.rows.push(c); });
    groups.push({ name: "Everywhere", rows: [{ label: "Command menu", key: "Mod+K" }, { label: "Close a card, a menu or a sheet", show: "esc" }] });
    help.innerHTML = `<div class="cmd-head"><h1>Keyboard shortcuts</h1><button type="button" class="cmd-x" aria-label="Close">esc</button></div>
<div class="cmd-list">${groups.map((g) => `<h2>${esc(g.name)}</h2><dl>${g.rows.map((c) => `<div><dt>${esc(c.label)}</dt><dd>${String(hint(c.key || c.show)).split(" or ").map((k) => `<kbd>${esc(k)}</kbd>`).join(" ")}</dd></div>`).join("")}</dl>`).join("")}</div>`;
    if (!help.open) help.showModal();
  }

  function init(commands, search) {
    source = commands; extra = search || null;
    addEventListener("keydown", (e) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "k") return;
      e.preventDefault();
      if (box && box.open) box.close(); else open();
    }, true);
    // The other shortcuts: the same commands, run from their keys. A bare key waits while you type or a dialog is open.
    addEventListener("keydown", (e) => {
      if (e.defaultPrevented || (box && box.open)) return;
      const k = chord(e);
      if (!k) return;
      const busy = !!document.querySelector("dialog[open]");
      if (k === "?" && help && help.open) { e.preventDefault(); help.close(); return; }
      if (!k.startsWith("Mod+") && (busy || typing(e.target))) return;
      const c = source().find((x) => x.key === k || (Array.isArray(x.keys) && x.keys.includes(k)));
      if (c) { e.preventDefault(); c.run(); }
    });
  }

  window.COMMANDS = { init, open, help: showHelp, typing };
})();
