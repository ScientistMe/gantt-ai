// Gantt AI — application core (ported from the Gantt_V3.html prototype)
//
// Rendering (3 stacked canvases), tree/rollup math, cascading filters and drag-to-edit
// are ported 1:1 from the proven prototype. What changed in the Neutralino port:
//  - persistence: localStorage → storage.js (Neutralino filesystem, spec §5)
//  - all ADO specifics live in ado.js (spec TODO 7 future-proofing)
//  - links open in the system browser via Neutralino.os.open
//  - theme is persisted (spec §6.6), sprint calendar is configurable via settings
//  - logging + debug shortcut (Ctrl+Shift+D) ported from DevOps Time

(() => {
'use strict';

// ── per-project sprint calendar (spec §4, generalized) ──────────────
// Azure DevOps has no org-wide sprint calendar: each project defines its own iterations
// (dates and names), fetched live via ado.js from the classification-nodes API. There is
// NO hardcoded fallback calendar anymore — a project with no iterations configured (or
// iterations without dates) simply contributes no sprint bands: you see plain days, never
// invented dates. See PROJECT_ITERATIONS / rebuildIterationsFlat() below.
//
// FUTURE (Jira, spec TODO 7): when a Jira provider is added, it must expose an equivalent
// per-project(-board) sprint calendar from Jira's own Sprint/Board API (e.g.
// `/rest/agile/1.0/board/{id}/sprint`, or the issue's Sprint custom field) through the
// same iterationsByProject shape — never a single global calendar there either.
let PROJECT_ITERATIONS = new Map(); // project -> [{name, path, start, finish}]
let ALL_ITERATIONS_FLAT = [];       // merged, dated-only, used for background bands
function rebuildIterationsFlat() {
  ALL_ITERATIONS_FLAT = [];
  PROJECT_ITERATIONS.forEach((list, project) => {
    list.forEach(it => { if (it.start && it.finish) ALL_ITERATIONS_FLAT.push({ ...it, project }); });
  });
  ALL_ITERATIONS_FLAT.sort((a, b) => a.start.localeCompare(b.start));
}
const TODAY = new Date().toISOString().slice(0, 10);

// ── generic helpers ─────────────────────────────────────────────────
const $ = id => document.getElementById(id);
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}

// Whitelist-based HTML sanitizer for the work item description (ADO rich-text field).
// SECURITY: this content is user-authored inside Azure DevOps, not app-controlled — if
// inserted via innerHTML unsanitized, an embedded <script> or onerror= handler would
// execute with full access to this app's Neutralino APIs (filesystem, os.execCommand,
// ...), which is a materially bigger blast radius than XSS in a normal browser tab.
// No sanitizer npm package is used (DevOps Time convention: vanilla JS, no frontend
// deps) — this is a manual whitelist walk: unknown tags are unwrapped (their TEXT stays,
// the tag doesn't — so a stripped <script>alert(1)</script> becomes the harmless visible
// text "alert(1)", never executes), disallowed attributes are dropped, and only
// http(s)/data:image links/sources survive.
const SANITIZE_ALLOWED_TAGS = new Set([
  'A', 'B', 'STRONG', 'I', 'EM', 'U', 'P', 'BR', 'UL', 'OL', 'LI', 'SPAN', 'DIV',
  'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  'BLOCKQUOTE', 'CODE', 'PRE', 'IMG', 'HR', 'SUB', 'SUP', 'S', 'STRIKE'
]);
const SANITIZE_ALLOWED_ATTRS = { A: ['href', 'title'], IMG: ['src', 'alt', 'width', 'height'] };
function sanitizeHtml(html) {
  if (!html) return '';
  let doc;
  try { doc = new DOMParser().parseFromString(html, 'text/html'); } catch { return escapeHtml(html); }
  // Recursive per-node processing (NOT a single pre-snapshotted forEach pass): when an
  // unknown tag is unwrapped, its promoted children are sanitized IMMEDIATELY via a
  // direct recursive call, not left for a later loop iteration to pick up — a
  // snapshot-then-iterate approach would silently skip them (e.g. `<foo><img
  // onerror=x></foo>` unwrapping <foo> would promote <img onerror=x> as a sibling
  // without ever stripping its onerror attribute, since it wasn't part of the original
  // iteration snapshot). This closes that bypass.
  function processNode(node) {
    if (node.nodeType === 8) { node.parentNode.removeChild(node); return; } // comment
    if (node.nodeType !== 1) return; // text node: safe as-is
    const tag = node.tagName;
    if (!SANITIZE_ALLOWED_TAGS.has(tag)) {
      const parent = node.parentNode;
      const kids = [...node.childNodes];
      kids.forEach(k => parent.insertBefore(k, node));
      parent.removeChild(node);
      kids.forEach(processNode); // sanitize promoted children right away
      return;
    }
    const allowed = SANITIZE_ALLOWED_ATTRS[tag] || [];
    [...node.attributes].forEach(attr => {
      if (!allowed.includes(attr.name)) node.removeAttribute(attr.name);
    });
    if (tag === 'A') {
      const href = node.getAttribute('href') || '';
      if (!/^https?:\/\//i.test(href)) node.removeAttribute('href');
      else { node.setAttribute('target', '_blank'); node.setAttribute('rel', 'noopener noreferrer'); }
    }
    if (tag === 'IMG') {
      const src = node.getAttribute('src') || '';
      if (!/^https?:\/\//i.test(src) && !/^data:image\//i.test(src)) node.removeAttribute('src');
    }
    [...node.childNodes].forEach(processNode);
  }
  [...doc.body.childNodes].forEach(processNode);
  return doc.body.innerHTML;
}

// ADO's System.Description is normally rich-text HTML from the web editor (always wraps
// content in at least one <div>/<p>), but plenty of teams type raw Markdown directly into
// the field instead. Parsed as HTML, plain Markdown text collapses: single newlines become
// nothing (HTML whitespace rules), "##"/"**"/backticks stay as literal characters — the
// whole description reads as one run-on paragraph with stray punctuation. Detect which
// case we're in and convert Markdown → HTML first when there's no real markup to begin
// with, so headers/lists/code/line breaks render as intended either way.
function looksLikeHtml(text) {
  return /<\/?(p|div|span|br|ul|ol|li|table|thead|tbody|tr|td|th|h[1-6]|strong|b|em|i|a|img|blockquote|pre|code)\b[^>]*>/i.test(text);
}
// Small hand-rolled Markdown→HTML converter (no npm deps, per DevOps Time convention):
// covers ATX headers, bold/italic, inline+fenced code, bullet/numbered lists, links, and
// paragraph/line-break structure — the patterns that actually show up in ADO descriptions.
// Not a full CommonMark implementation; output always still passes through sanitizeHtml().
function markdownToHtml(md) {
  const esc = escapeHtml(md).replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  const codeBlocks = [];
  // ```lang\ncode\n``` — the optional language tag on the fence line is dropped (no
  // syntax highlighting to apply it to anyway), only the code body is kept.
  const text = esc.replace(/```(?:\w*)\n?([\s\S]*?)```/g, (_, code) => {
    codeBlocks.push(code.replace(/\n$/, ''));
    return ` CB${codeBlocks.length - 1} `;
  });

  const applyInline = (s) => s
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_\n]+)__/g, '<strong>$1</strong>')
    .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>');

  const lines = text.split('\n');
  const out = [];
  let para = [];
  let list = null; // { type: 'ul'|'ol', items: [] }
  const flushPara = () => { if (para.length) { out.push(`<p>${para.join('<br>')}</p>`); para = []; } };
  const flushList = () => { if (list) { out.push(`<${list.type}>${list.items.map(li => `<li>${li}</li>`).join('')}</${list.type}>`); list = null; } };

  lines.forEach(line => {
    const trimmed = line.trim();
    if (!trimmed) { flushPara(); flushList(); return; }

    const cb = trimmed.match(/^CB(\d+)$/);
    if (cb) { flushPara(); flushList(); out.push(`<pre><code>${codeBlocks[Number(cb[1])]}</code></pre>`); return; }

    const h = trimmed.match(/^(#{1,6})\s+(.*)$/);
    if (h) { flushPara(); flushList(); const lvl = h[1].length; out.push(`<h${lvl}>${applyInline(h[2])}</h${lvl}>`); return; }

    const bullet = trimmed.match(/^[-*]\s+(.*)$/);
    if (bullet) { flushPara(); if (!list || list.type !== 'ul') { flushList(); list = { type: 'ul', items: [] }; } list.items.push(applyInline(bullet[1])); return; }

    const numbered = trimmed.match(/^\d+\.\s+(.*)$/);
    if (numbered) { flushPara(); if (!list || list.type !== 'ol') { flushList(); list = { type: 'ol', items: [] }; } list.items.push(applyInline(numbered[1])); return; }

    flushList();
    para.push(applyInline(trimmed));
  });
  flushPara(); flushList();

  return out.join('\n');
}

// ── inline description images (ADO requires the PAT to load them) ──────
// A plain <img src="https://dev.azure.com/.../_apis/wit/attachments/...">, as sanitizeHtml
// leaves it, would trigger an UNAUTHENTICATED browser-initiated request — <img> has no way
// to attach our Authorization header — which fails (401/403) for a private org. Fix:
// before insertion, replace any ADO-hosted <img src> with a harmless 1×1 placeholder +
// data-lazy-src holding the real URL; after insertion, fetch each one through our
// authenticated ado.fetchAsDataUrl() and swap the real src in once it resolves. Results
// are cached by URL so re-hovering the same item (or seeing the same image in an
// attachment preview) never re-fetches.
const TRANSPARENT_PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBTAA7';
const adoAssetCache = new Map(); // url -> dataURL string | Promise<string>
function deferAdoImages(html) {
  let doc;
  try { doc = new DOMParser().parseFromString(html, 'text/html'); } catch { return html; }
  doc.body.querySelectorAll('img[src]').forEach(img => {
    const src = img.getAttribute('src');
    if (src && providers.forUrl(src)) {
      img.setAttribute('data-lazy-src', src);
      img.setAttribute('src', TRANSPARENT_PIXEL);
      img.classList.add('tt-img-loading');
    }
  });
  return doc.body.innerHTML;
}
// Resolves an ADO asset URL to a data: URL, using/populating the shared cache. Safe to
// call repeatedly for the same URL — concurrent callers share the same in-flight Promise.
function resolveAdoAsset(url) {
  if (adoAssetCache.has(url)) {
    const cached = adoAssetCache.get(url);
    return typeof cached === 'string' ? Promise.resolve(cached) : cached;
  }
  const owner = providers.forUrl(url);
  const p = (owner ? owner.fetchAsDataUrl(url) : Promise.reject(new Error('no provider claims this URL')))
    .then(dataUrl => { adoAssetCache.set(url, dataUrl); return dataUrl; })
    .catch(err => { adoAssetCache.delete(url); throw err; });
  adoAssetCache.set(url, p);
  return p;
}
function hydrateAdoImages(container) {
  if (!getPat() || !container) return;
  container.querySelectorAll('img[data-lazy-src]').forEach(img => {
    const src = img.getAttribute('data-lazy-src');
    resolveAdoAsset(src)
      .then(dataUrl => { img.src = dataUrl; img.classList.remove('tt-img-loading'); })
      .catch(err => {
        img.classList.remove('tt-img-loading');
        img.classList.add('tt-img-error');
        logger.debug(`description image load failed: ${err.message}`, 'API_DEBUG');
      });
  });
}

function diffDays(a, b) { return Math.round((new Date(b) - new Date(a)) / 86400000); }
function addDays(dateStr, n) {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}
// Open links in the SYSTEM browser. window.open() inside the Neutralino webview does NOT
// spawn the OS default browser (it either no-ops or opens an in-app child webview), so it
// is only a last-resort fallback for the browser dev mode.
// Neutralino.os.open() is the documented API for this, but if it's rejected (older binary,
// missing permission, ...) we fall back to os.execCommand() with the platform "open"
// command, which is far more universally supported. Every failure is logged — this path
// used to fail silently, which is why the regression went unnoticed.
async function openExternal(url) {
  if (typeof Neutralino === 'undefined') { window.open(url, '_blank'); return; }
  try {
    await Neutralino.os.open(url);
    logger.debug(`opened externally via os.open: ${url}`, 'API_DEBUG');
    return;
  } catch (err) {
    logger.always(`os.open failed (${err && (err.message || err.code || JSON.stringify(err))}), falling back to execCommand`, 'WARN');
  }
  try {
    const platform = window.NL_OS || (await Neutralino.computer.getOSInfo().catch(() => ({})).then(i => i && i.name)) || '';
    const escaped = url.replace(/"/g, '\\"');
    const cmd = /darwin/i.test(platform) ? `open "${escaped}"`
      : /win/i.test(platform) ? `start "" "${escaped}"`
      : `xdg-open "${escaped}"`;
    await Neutralino.os.execCommand(cmd);
    logger.debug(`opened externally via execCommand (${platform}): ${url}`, 'API_DEBUG');
  } catch (err2) {
    logger.always(`execCommand fallback also failed: ${err2 && (err2.message || err2.code || JSON.stringify(err2))}`, 'ERROR');
    showToast(i18n.t('toast.browserOpenFailed'), true);
  }
}
function setLoading(show, msg, sub) {
  $('loadingOverlay').style.display = show ? 'flex' : 'none';
  if (msg) $('loadingMsg').textContent = msg;
  if (sub) $('loadingSub').textContent = sub;
}
let toastTimer = null;
function showToast(msg, isError) {
  const t = $('toast');
  const ic = isError ? 'fa-triangle-exclamation' : 'fa-circle-check';
  t.innerHTML = `<i class="fas ${ic} toast-ic"></i> ${escapeHtml(msg)}`;
  t.classList.toggle('error', !!isError);
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), isError ? 6000 : 3500);
}

// Font Awesome glyphs for canvas drawing (loaded async — fall back to no icon)
const FA_CANVAS = { 'Epic': '\uf521', 'Feature': '\uf091', warn: '\uf071' }; // crown, trophy, triangle-exclamation
let faCanvasReady = false;
function loadCanvasIconFont() {
  if (!document.fonts || !document.fonts.load) return;
  document.fonts.load('900 12px "Font Awesome 6 Free"').then(() => {
    faCanvasReady = document.fonts.check('900 12px "Font Awesome 6 Free"');
    if (faCanvasReady) invalidate();
  }).catch(() => {});
}

// ── PAT (storage-backed, never shown in clear after save) ──────────
function getPat() { return storage.getPat(); }
// `config` (TODO 12.1): {org, project} for ado — undefined preserves whatever was already
// stored (e.g. rotating just the token), matches storage.setPat's own semantics.
async function setPat(p, config) {
  await storage.setPat(p, 'ado', config);
  updatePatBadge();
  scheduleAutoRefresh(); // arms on save, no-ops (getPat() empty) on clear
}
function updatePatBadge() {
  const el = $('patBadge');
  if (getPat()) {
    const savedAt = storage.getPatSavedAt();
    const dstr = savedAt ? new Date(savedAt).toLocaleDateString(i18n.getLanguage()) : '—';
    el.style.display = 'inline-flex';
    el.title = i18n.t('settings.patBadgeTitle', { date: dstr });
  } else {
    el.style.display = 'none';
  }
}

// ── plan baseline (spec TODO 44) ──────────────────────────────────────
// baselineMap: null when no baseline is saved, else Map<"provider:id", {rawStart,rawFinish,
// rawTarget}> — rebuilt from storage.getBaseline() whenever it changes (see
// rebuildBaselineMap()), read from renderTracks() to draw drift "ghost" bars.
let baselineMap = null;
let baselineVisible = false;

// ── dependencies + critical path (spec TODO 44) ────────────────────────
let criticalPathVisible = false;
let criticalPathIds = null; // Set<"provider:id"> — recomputed on demand, see computeCriticalPath()

// ── data & tree state ───────────────────────────────────────────────
let ALL_NODES = [];
let TREE = { byId: new Map(), childrenOf: new Map(), taskChildrenOf: new Map() };
let rollupMemo = new Map();
let TASK_ROLLUP = new Map();   // parentId → {effort, completed, count} (direct Task children)
let taskAggMemo = new Map();   // deep cascade aggregation memo
let TIMELINE_START = addDays(TODAY, -30);
let TIMELINE_END = addDays(TODAY, 180);

function buildIndex(nodes) {
  // Tasks are look-up-able (byId) so an optional row for one can be rendered (spec TODO 50),
  // but deliberately excluded from `childrenOf` — the structure computeRollup()/
  // computeVisibility()/critical-path/etc. walk — so their dates/effort never feed a parent's
  // rollup and showing/hiding Task rows can never change any OTHER node's computed dates.
  // Their effort/completed IS still aggregated, separately, via TASK_ROLLUP/computeTaskAgg
  // (rebuildTaskRollup() below) regardless of whether Task rows are currently visible.
  // Task rows themselves are spliced in by flattenTree() from `taskChildrenOf`, one level
  // whenever maxTypeLevel includes them — never recursed into by the normal childrenOf walk.
  const byId = new Map();
  nodes.forEach(n => byId.set(n.id, n));
  const childrenOf = new Map();
  const taskChildrenOf = new Map();
  nodes.forEach(n => {
    if (n.parentId == null || !byId.has(n.parentId)) return;
    if (n.type === 'Task') {
      if (!taskChildrenOf.has(n.parentId)) taskChildrenOf.set(n.parentId, []);
      taskChildrenOf.get(n.parentId).push(n.id);
      return;
    }
    if (!childrenOf.has(n.parentId)) childrenOf.set(n.parentId, []);
    childrenOf.get(n.parentId).push(n.id);
  });
  return { byId, childrenOf, taskChildrenOf };
}
function recomputeTimeline() {
  // Range covers both work item dates AND every dated iteration across all loaded
  // projects, so sprint bands are never clipped even where no bar currently exists.
  const nodeDates = ALL_NODES.flatMap(n => [n.rawStart, n.rawFinish]).filter(Boolean);
  const iterDates = ALL_ITERATIONS_FLAT.flatMap(it => [it.start, it.finish]).filter(Boolean);
  const allDates = nodeDates.concat(iterDates);
  if (allDates.length) {
    TIMELINE_START = allDates.reduce((a, b) => a < b ? a : b);
    TIMELINE_END = allDates.reduce((a, b) => a > b ? a : b);
  } else {
    // No data at all yet (empty state, before first load): a sane rolling fallback window
    TIMELINE_START = addDays(TODAY, -30);
    TIMELINE_END = addDays(TODAY, 180);
  }
}
function rebuildIndexAndRollup() {
  TREE = buildIndex(ALL_NODES);
  rollupMemo = new Map();
  recomputeTimeline();
  rebuildTaskRollup();
  taskAggMemo = new Map();
  // NOTE: refreshSprintFilterOptions() is NOT called here on purpose — it depends on
  // getFilterCandidateNodes(), which needs epicSelection/projectFilterSet already synced
  // (syncEpicSelectionWithData/syncProjectFilterWithData run AFTER this function during a
  // fresh load). It's called alongside renderStateDropdown() instead, at every call site
  // that already follows that sync — same cascade triggers as State (spec §6.2).
}
// Sprint dropdown options cascade exactly like State (spec §6.2): derived from
// getFilterCandidateNodes() — the nodes reachable given the current Project + Epic
// selection — not the full ALL_NODES universe, and not scoped by State/Search/Sprint
// itself. Same call sites as renderStateDropdown(). Keeps the current selection if it's
// still a valid option, otherwise resets to "Tutti".
function refreshSprintFilterOptions() {
  const sf = $('sprintFilter');
  if (!sf) return;
  const names = [...new Set(getFilterCandidateNodes().map(n => iterationLeaf(n.iterPath)).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'it', { numeric: true }));
  const current = filterMode;
  sf.innerHTML = `<option value="all">${i18n.t('toolbar.sprintAll')}</option><option value="open">${i18n.t('toolbar.sprintOpen')}</option>` +
    names.map(n => `<option value="iter:${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('');
  filterMode = (current === 'all' || current === 'open' || names.some(n => `iter:${n}` === current)) ? current : 'all';
  sf.value = filterMode;
}
function rebuildTaskRollup() {
  TASK_ROLLUP = new Map();
  ALL_NODES.forEach(n => {
    if (n.type !== 'Task' || n.parentId == null) return;
    if (!TASK_ROLLUP.has(n.parentId)) TASK_ROLLUP.set(n.parentId, { effort: 0, completed: 0, count: 0 });
    const agg = TASK_ROLLUP.get(n.parentId);
    if (n.rawEffort != null) agg.effort += n.rawEffort;
    if (n.rawCompleted != null) agg.completed += n.rawCompleted;
    agg.count++;
  });
}
// Deep cascade: aggregates Tasks at ANY depth (Epic → Feature → US → Task), so the
// estimate/actuals comparison works on Epic/Feature bars too — not only direct children.
function computeTaskAgg(id) {
  if (taskAggMemo.has(id)) return taskAggMemo.get(id);
  const kids = TREE.childrenOf.get(id) || [];
  let effort = 0, completed = 0, count = 0;
  const direct = TASK_ROLLUP.get(id);
  if (direct) { effort += direct.effort; completed += direct.completed; count += direct.count; }
  kids.forEach(cid => {
    const ca = computeTaskAgg(cid);
    effort += ca.effort; completed += ca.completed; count += ca.count;
  });
  const r = { effort, completed, count };
  taskAggMemo.set(id, r);
  return r;
}
function getEffortProgress(node) {
  if (!node) return null;
  const agg = computeTaskAgg(node.id);
  if (!agg || agg.count === 0) return null;
  const r = computeRollup(node.id);
  const planned = (r.effort != null && r.effort > 0) ? r.effort : (agg.effort > 0 ? agg.effort : null);
  if (!planned) return null;
  return { completed: agg.completed, planned, taskEffort: agg.effort, taskCount: agg.count, ratio: agg.completed / planned };
}
// Container bars (Epic/Feature, or US without own dates) inherit min/max dates and the
// effort sum of their visible descendants.
function computeRollup(id) {
  if (rollupMemo.has(id)) return rollupMemo.get(id);
  const node = TREE.byId.get(id);
  const kids = TREE.childrenOf.get(id) || [];
  let starts = [], finishes = [], targets = [], effortSum = 0, anyEffort = false;
  kids.forEach(cid => {
    const cr = computeRollup(cid);
    if (cr.start) starts.push(cr.start);
    if (cr.finish) finishes.push(cr.finish);
    if (cr.target) targets.push(cr.target);
    if (cr.effort != null) { effortSum += cr.effort; anyEffort = true; }
  });
  const start = starts.length ? starts.reduce((a, b) => a < b ? a : b) : node.rawStart;
  const finish = finishes.length ? finishes.reduce((a, b) => a > b ? a : b) : node.rawFinish;
  const target = targets.length ? targets.reduce((a, b) => a > b ? a : b) : node.rawTarget;
  const effort = anyEffort ? effortSum : node.rawEffort;
  const r = { start, finish, target, effort };
  rollupMemo.set(id, r);
  return r;
}

// ── critical path (spec TODO 44) ────────────────────────────────────
// Longest duration-weighted chain through the predecessor DAG (standard CPM "longest path"
// definition) — keyed by bare `id`, matching TREE.byId/parentId's existing convention
// throughout this app (ids are treated as unique across whatever's currently loaded; ADO's
// numeric ids and e.g. Trello's alphanumeric short ids don't collide in practice). Only
// meaningful once at least some items have real predecessor links (spec TODO 44 dependency
// feature) — with none set, degrades gracefully to just the single longest-duration item.
function computeCriticalPath() {
  const byId = new Map(ALL_NODES.map(n => [n.id, n]));
  const durationDays = (n) => {
    const s = n.rawStart, f = n.rawFinish || n.rawTarget;
    if (!s || !f) return 0;
    return Math.max(1, diffDays(s, f) + 1);
  };
  const successors = new Map(); // predecessor id → [successor id, ...]
  ALL_NODES.forEach(n => {
    (n.predecessors || []).forEach(pid => {
      if (!byId.has(pid)) return; // dangling reference (predecessor not in current filter/load) — ignore
      if (!successors.has(pid)) successors.set(pid, []);
      successors.get(pid).push(n.id);
    });
  });
  const memo = new Map(); // id → { length, next }
  const visiting = new Set(); // cycle guard — bad/circular data must never infinite-loop this
  function longestFrom(nid) {
    if (memo.has(nid)) return memo.get(nid);
    if (visiting.has(nid)) return { length: 0, next: null };
    visiting.add(nid);
    const own = durationDays(byId.get(nid));
    let best = { length: own, next: null };
    (successors.get(nid) || []).forEach(sid => {
      const r = longestFrom(sid);
      if (own + r.length > best.length) best = { length: own + r.length, next: sid };
    });
    visiting.delete(nid);
    memo.set(nid, best);
    return best;
  }
  let overallBest = { length: 0, start: null };
  byId.forEach((_, nid) => {
    const r = longestFrom(nid);
    if (r.length > overallBest.length) overallBest = { length: r.length, start: nid };
  });
  const result = new Set();
  let cur = overallBest.start;
  while (cur != null) {
    result.add(cur);
    const entry = memo.get(cur);
    cur = entry ? entry.next : null;
  }
  return result;
}

// ── Epic selection (persisted) ──────────────────────────────────────
let epicSelection = [];   // [{id,title,project,selected}] in persisted order
let epicSearchQuery = '';
function saveEpicSelection() {
  storage.setSetting('epicSelection', epicSelection.map(e => ({ id: e.id, selected: e.selected })));
}
// Known epics keep persisted order/selection; newly discovered epics are appended
// and selected by default (visible).
function syncEpicSelectionWithData() {
  const stored = storage.getSetting('epicSelection', []);
  const epicsNow = ALL_NODES.filter(n => n.type === 'Epic');
  const result = [];
  stored.forEach(e => {
    const node = epicsNow.find(n => n.id === e.id);
    if (node) result.push({ id: node.id, title: node.title, project: node.project, selected: !!e.selected });
  });
  epicsNow.forEach(n => {
    if (!result.find(e => e.id === n.id)) result.push({ id: n.id, title: n.title, project: n.project, selected: true });
  });
  epicSelection = result;
  saveEpicSelection();
}
function getSelectedEpicIds() { return epicSelection.filter(e => e.selected).map(e => e.id); }

// ── State filter (persisted, multi-select) ─────────────────────────
let stateFilterList = [];
let stateFilterSet = null;
function saveStateFilter() {
  storage.setSetting('stateFilter', stateFilterList);
  stateFilterSet = new Set(stateFilterList.filter(s => s.selected).map(s => s.state));
}
// "Full universe" helper: used ONLY to sync/persist the selection when new data arrives —
// never filtered by the current cascade (spec §6.2 architectural distinction).
function getAllKnownStates() { return [...new Set(ALL_NODES.filter(n => n.type !== 'Task').map(n => n.state))].sort(); }
function syncStateFilterWithData() {
  const stored = storage.getSetting('stateFilter', []);
  const statesNow = getAllKnownStates();
  const result = [];
  stored.forEach(s => { if (statesNow.includes(s.state)) result.push({ state: s.state, selected: !!s.selected }); });
  statesNow.forEach(s => { if (!result.find(r => r.state === s)) result.push({ state: s, selected: true }); });
  stateFilterList = result;
  saveStateFilter();
}

// ── Project filter (persisted, multi-select) ───────────────────────
let projectFilterList = [];
let projectFilterSet = null;
function saveProjectFilter() {
  storage.setSetting('projectFilter', projectFilterList);
  projectFilterSet = new Set(projectFilterList.filter(p => p.selected).map(p => p.project));
}
// Defensive filter (spec TODO 17): a node with a falsy `.project` (missing/undefined) must
// never make it into this list — it would inject an entry with no `.project` string into
// projectFilterList, and the project dropdown crashes the moment it tries to build a
// checkbox id from it. The real fix is every adapter always setting a real project on every
// node it produces (see the create-modal fix above); this is just a last-resort guard so a
// future gap in some other provider degrades to "this one item is invisible" instead of
// crashing the whole project filter for everyone.
function getAllKnownProjects() { return [...new Set(ALL_NODES.filter(n => n.type !== 'Task' && n.project).map(n => n.project))].sort(); }
function syncProjectFilterWithData() {
  const stored = storage.getSetting('projectFilter', []);
  const projectsNow = getAllKnownProjects();
  const result = [];
  stored.forEach(p => { if (projectsNow.includes(p.project)) result.push({ project: p.project, selected: !!p.selected }); });
  projectsNow.forEach(p => { if (!result.find(r => r.project === p)) result.push({ project: p, selected: true }); });
  projectFilterList = result;
  saveProjectFilter();
}

// ── cascade Project → Epic → State ─────────────────────────────────
function getRootEpicId(id) {
  let cur = TREE.byId.get(id);
  let guard = 0;
  while (cur && guard++ < 30) {
    if (cur.type === 'Epic') return cur.id;
    if (cur.parentId == null || !TREE.byId.has(cur.parentId)) return null;
    cur = TREE.byId.get(cur.parentId);
  }
  return null;
}
// "Filtered candidates" helper: used ONLY for dropdown rendering/counters — never to
// mutate the persisted full lists (spec §6.2: mixing the two breaks filter relaxation).
function getFilterCandidateNodes() {
  const selectedEpics = new Set(getSelectedEpicIds());
  return ALL_NODES.filter(n => {
    if (n.type === 'Task') return false;
    if (projectFilterSet && !projectFilterSet.has(n.project)) return false;
    const rootEpic = getRootEpicId(n.id);
    return rootEpic != null && selectedEpics.has(rootEpic);
  });
}
function getAvailableStatesNow() { return new Set(getFilterCandidateNodes().map(n => n.state)); }

// ── collapse/expand (persisted) ─────────────────────────────────────
let collapsedIds = new Set();
function saveCollapsed() { storage.setSetting('collapsed', [...collapsedIds]); }
function toggleCollapse(id) {
  if (collapsedIds.has(id)) collapsedIds.delete(id); else collapsedIds.add(id);
  saveCollapsed();
  rebuildView();
}
function collapseAll() {
  ALL_NODES.forEach(n => { if ((TREE.childrenOf.get(n.id) || []).length > 0) collapsedIds.add(n.id); });
  saveCollapsed();
  rebuildView();
}
function expandAll() {
  collapsedIds.clear();
  saveCollapsed();
  rebuildView();
}
function updateCollapseAllBtn() {
  // Spec TODO 59: `fa-angles-*` è una Font Awesome vera, ma resa sottile e senza colore
  // sembrava un doppio segno di maggiore/minore tipografico invece di un'icona. Le icone
  // "quadrate" hanno una silhouette piena, riconoscibile a colpo d'occhio come il resto
  // delle icone dell'app; il colore accento lo dà `.tb-btn i` (vedi CSS).
  // Anche il testo passa dal literal italiano hardcoded alle chiavi i18n: era rimasto
  // l'unico bottone che non cambiava lingua.
  $('collapseAllBtn').innerHTML = collapsedIds.size > 0
    ? `<i class="fas fa-square-plus"></i> ${escapeHtml(i18n.t('sidebar.expandAll'))}`
    : `<i class="fas fa-square-minus"></i> ${escapeHtml(i18n.t('sidebar.collapseAll'))}`;
}

// ── view state ──────────────────────────────────────────────────────
// HEADER_H = the day/month/sprint ruler (72px, drawn by renderBg) + the sidebar search
// row (34px, --label-search-h in CSS) — both sides must stay pixel-aligned since the
// sidebar and the canvas rows sit side by side. The extra 34px below the ruler is simply
// left filled with the ruler background color (see renderBg), mirroring the search input
// strip on the sidebar.
const RULER_H = 72;
const SEARCH_ROW_H = 34;
const state = {
  offsetX: 0,
  zoom: 1.0,
  DAY_W: 28,
  TRACK_H: 36,
  HEADER_H: RULER_H + SEARCH_ROW_H,
  dirty: false,
  hover: null,
  vZoom: 1,
  fontScale: 1,
};
let visRows = [];
let filterMode = 'all';
// Work item type "depth" filter (toolbar "Livello"): how deep into the Epic → Feature →
// User Story hierarchy to draw rows/bars. Deliberately NOT folded into matchesFilter()
// (which also drives the toolbar effort stats and the Sprint dropdown scoping) — hiding
// User Story ROWS at "Solo Epic" should still let the Epic bar reflect the full rolled-up
// span/effort of its hidden children (computeRollup/computeTaskAgg are TREE-based and
// already filter-independent) and should still let the toolbar stats show the true
// total, not zero. This mirrors the same "row visibility vs. what am I tracking" split
// already used for sidebar collapse.
const TYPE_LEVEL = { 'Epic': 0, 'Feature': 1, 'User Story': 2, 'Task': 3 };
let maxTypeLevel = 2;
let scrollY = 0;

function dateToX(dateStr) {
  return diffDays(TIMELINE_START, dateStr) * state.DAY_W * state.zoom - state.offsetX;
}
function xToDate(x) {
  const days = Math.floor((x + state.offsetX) / (state.DAY_W * state.zoom));
  const d = new Date(TIMELINE_START);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

// ── colors ──────────────────────────────────────────────────────────
// Provider tint (spec TODO 15): one fixed, distinct hue per provider id, used ONLY as a very
// low-alpha row background wash when multiple providers are loaded together (see renderBg())
// — completely unrelated to PASTELS/usColor() below, which color the bars themselves. Picked
// to be visually distinct from each other AND to avoid the semantic reds/greens used
// elsewhere for progress state (danger/success), since a faint provider tint sitting behind
// a red progress bar shouldn't read as "this row has a problem".
const PROVIDER_TINTS = {
  ado: '#3b82f6', jira: '#8b5cf6', trello: '#f59e0b', gitlab: '#fb7185', linear: '#14b8a6',
  github: '#64748b', youtrack: '#84cc16', clickup: '#ec4899', shortcut: '#06b6d4',
};

const PASTELS = ['#7ec8e3','#a8d8ea','#b5ead7','#c7f2a4','#ffd6a5','#ffadad','#d4a5f5','#f7c8e0','#bde0fe','#caffbf','#9bf6ff','#ffd6ff','#ffffb5','#fdffb6','#e8d5b7'];
// This palette is tuned to pop against a DARK background. In light theme, a pale pastel
// used as small TEXT (sidebar #id badge, tooltip #id chip) loses almost all contrast
// ("si perdono un po'") — but the SAME pastel used as a bar FILL is fine, even preferred,
// as a soft fill rather than a loud one ("le barre... troppo accese" — v1.8.0 made bar
// fills theme-aware too, which over-corrected). Hence two accessors: usColor() (always
// pure PASTELS, for fills — bar body, target overlay, container dashed fill) and
// usAccentColor() (theme-aware PASTELS_LIGHT-in-light-mode, for small text/badges only —
// sidebar #id, tooltip #id chip). Don't use usAccentColor() for anything fill-sized.
function hexToHsl(hex) {
  const r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h, s; const l = (max + min) / 2;
  if (max === min) { h = s = 0; }
  else {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      default: h = (r - g) / d + 4;
    }
    h /= 6;
  }
  return [h * 360, s * 100, l * 100];
}
function hslToHex(h, s, l) {
  h /= 360; s /= 100; l /= 100;
  let r, g, b;
  if (s === 0) { r = g = b = l; }
  else {
    const hue2rgb = (p, q, t) => {
      if (t < 0) t += 1; if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3); g = hue2rgb(p, q, h); b = hue2rgb(p, q, h - 1 / 3);
  }
  const toHex = x => Math.round(x * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}
// Plain HSL-lightness subtraction alone isn't enough: yellow/lime hues read as "light" to
// the eye at a much higher HSL-L than blue/red do at the same value (human luminance
// perception is hue-dependent), so a flat "-22 lightness" left #ffffb5/#caffbf still
// looking pale. Target WCAG relative luminance directly instead (capped low enough for
// small 10-11px badge text on a light surface), stepping lightness down further per-hue
// until each color actually clears the bar, not just its raw L number.
function relLuminance(hex) {
  const c = [1, 3, 5].map(i => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
// Estratta a funzione in TODO 52: la stessa correzione va applicata a QUALSIASI palette
// scelta dall'utente (e a quella derivata dal tema), non solo ai pastelli storici.
function darkenForBadgeText(hex) {
  const [h, s, l] = hexToHsl(hex);
  const sat = Math.min(100, s * 1.15);
  let targetL = Math.max(0, l - 26);
  let dark = hslToHex(h, sat, targetL);
  for (let i = 0; i < 12 && relLuminance(dark) > 0.32; i++) {
    targetL = Math.max(0, targetL - 4);
    dark = hslToHex(h, sat, targetL);
  }
  return dark;
}
const PASTELS_LIGHT = PASTELS.map(darkenForBadgeText);
// The pastel FILL itself (bar body, target overlay, container dashed fill) stays the
// original soft pastel in BOTH themes — v1.8.0 made this theme-aware too and it came out
// too saturated/loud for the bars specifically ("troppo accese"). Only TEXT/label/border
// uses (sidebar #id badge, canvas badge+title text on bars, container outline) need the
// higher-contrast accent — see usAccentColor().
// Bug found live (spec TODO 16, real Trello data): `id % length` silently returns NaN for
// any non-numeric id — ADO/Jira/GitLab use numeric ids so this went unnoticed, but Trello's
// card ids are 24-char hex strings (Mongo ObjectIds), which made `PASTELS[NaN]` return
// `undefined` and CRASH the whole render (`hex.replace` on undefined) the moment a real
// Trello board loaded. Numeric ids still take the exact same `id % length` path as before
// (zero behavior change for the one provider actually verified live) — only non-numeric ids
// fall back to a small string hash so they still get a stable, valid index instead of NaN.
function colorIndexForId(id, len) {
  if (typeof id === 'number') return id % len;
  let h = 0;
  const s = String(id);
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h) % len;
}
// Configurable bar coloring (spec TODO 44): both accessors take the FULL node (not just its
// id) so they can hash by whichever dimension the user picked in Settings instead of always
// the item's own id — 'item' (default, unchanged behavior: each work item its own stable
// pastel) / 'assignee' / 'tag' (first tag only — a bar has one color, not one per tag) /
// 'custom:<refName>' (a specific custom field's value). Falls back to the item's own id
// whenever the chosen dimension has no value for that particular node (unassigned, no tags,
// empty custom field, ...), so nothing ever loses its color entirely.
let colorMode = 'item';
function colorKeyForNode(node) {
  if (colorMode === 'assignee') return (node.assignee && node.assignee !== '—') ? node.assignee : node.id;
  if (colorMode === 'tag') return (node.tags && node.tags.length) ? node.tags[0] : node.id;
  if (colorMode.startsWith('custom:')) {
    const rn = colorMode.slice(7);
    const v = node.custom && node.custom[rn];
    return (v != null && v !== '') ? String(v) : node.id;
  }
  return node.id;
}
// ── palette delle barre (spec TODO 52) ──────────────────────────────
// Fino alla v1.17.36 le barre usavano SEMPRE la stessa quindicina di pastelli, identici su
// tutti e 26 i temi: un tema "Neubrutalism" giallo/nero e un tema "Notion" grigio caldo
// mostravano esattamente gli stessi azzurrini. Ora la palette è una scelta esplicita.
//
// 'theme' è quella interessante: nessun colore hardcoded, i toni vengono LETTI dalle
// variabili del tema attivo (--blue/--green/--purple/--yellow/--orange/--red/--cyan, che
// ogni blocco tema definisce già) e normalizzati alla luminosità che serve a un riempimento
// di barra — le stesse tinte del tema, ma mai troppo accese (vedi il commento su PASTELS:
// v1.8.0 aveva reso i fill theme-aware in modo troppo saturo e fu un passo indietro).
// Il default resta 'classic': cambiare i colori delle barre a tutti gli utenti esistenti al
// primo aggiornamento sarebbe una modifica non richiesta.
const BAR_PALETTES = {
  classic: null, // = PASTELS, riempito sotto (evita di duplicare la lista storica)
  theme:   'derived',
  vivid:   ['#60a5fa','#34d399','#fbbf24','#f472b6','#a78bfa','#fb923c','#22d3ee','#a3e635','#f87171','#818cf8','#2dd4bf','#e879f9','#facc15','#4ade80','#38bdf8'],
  muted:   ['#94a3b8','#a8b5c4','#b9c6bd','#c9c3b2','#c0b3c6','#adbfc9','#c6bab0','#b3c2b8','#bfb8c9','#a9bcc4','#c4c0ae','#b6bec9','#c9bfc0','#aec4bb','#bdb9c2'],
  ocean:   ['#7dd3fc','#67e8f9','#5eead4','#93c5fd','#a5b4fc','#38bdf8','#22d3ee','#2dd4bf','#60a5fa','#818cf8','#bae6fd','#a5f3fc','#99f6e4','#bfdbfe','#c7d2fe'],
  sunset:  ['#fca5a5','#fdba74','#fcd34d','#f9a8d4','#fda4af','#f87171','#fb923c','#fbbf24','#f472b6','#fb7185','#fecaca','#fed7aa','#fde68a','#fbcfe8','#fecdd3'],
  forest:  ['#86efac','#bef264','#a7f3d0','#d9f99d','#6ee7b7','#4ade80','#a3e635','#5eead4','#bbf7d0','#ecfccb','#99f6e4','#d1fae5','#84cc16','#34d399','#c7f9cc'],
  mono:    ['#cbd5e1','#e2e8f0','#94a3b8','#f1f5f9','#b4c0cd','#a3aebc','#d8e0e8','#8f9bab','#c2cdd9','#eef2f6','#9daabb','#b9c4d1','#dde4ec','#aab6c4','#ccd6e1'],
};
BAR_PALETTES.classic = PASTELS;
let barPaletteId = 'classic';
// La palette 'theme' dipende dal tema attivo: memoizzata sulla coppia famiglia+modo, così
// non si rilegge il computed style ad ogni singola barra disegnata.
let derivedPaletteCache = { key: null, base: null, light: null };
function derivePaletteFromTheme() {
  const key = `${currentThemeFamily}:${currentThemeMode}`;
  if (derivedPaletteCache.key === key) return derivedPaletteCache;
  const cs = getComputedStyle(document.documentElement);
  const hues = ['--blue', '--green', '--purple', '--yellow', '--orange', '--red', '--cyan']
    .map(v => cs.getPropertyValue(v).trim())
    .filter(v => /^#[0-9a-f]{6}$/i.test(v));
  // Un tema che non esponesse tinte utilizzabili (o le esponesse in un formato diverso da
  // #rrggbb) non deve lasciare le barre senza colore: si torna ai pastelli storici.
  if (hues.length < 3) {
    derivedPaletteCache = { key, base: PASTELS, light: PASTELS_LIGHT };
    return derivedPaletteCache;
  }
  const base = [];
  [0, 1].forEach(step => {
    hues.forEach(hex => {
      const [h, s] = hexToHsl(hex);
      base.push(hslToHex(h, Math.max(35, Math.min(78, s)), step === 0 ? 74 : 64));
    });
  });
  derivedPaletteCache = { key, base, light: base.map(darkenForBadgeText) };
  return derivedPaletteCache;
}
function activeBarPalette() {
  if (barPaletteId === 'theme') return derivePaletteFromTheme().base;
  return BAR_PALETTES[barPaletteId] || PASTELS;
}
function activeBarPaletteLight() {
  if (barPaletteId === 'theme') return derivePaletteFromTheme().light;
  if (barPaletteId === 'classic') return PASTELS_LIGHT;
  return (BAR_PALETTES[barPaletteId] || PASTELS).map(darkenForBadgeText);
}
function setBarPalette(id) {
  barPaletteId = BAR_PALETTES[id] !== undefined ? id : 'classic';
  storage.setSetting('barPalette', barPaletteId);
  buildLabels();
  invalidate();
}
function usColor(node) {
  const p = activeBarPalette();
  return p[colorIndexForId(colorKeyForNode(node), p.length)];
}
function usAccentColor(node) {
  // currentThemeMode (spec TODO 22), not the raw data-theme attribute: with design-system
  // families the attribute is a composite like "stripe-light", never the bare string 'light'.
  const palette = currentThemeMode === 'light' ? activeBarPaletteLight() : activeBarPalette();
  return palette[colorIndexForId(colorKeyForNode(node), palette.length)];
}
function stateColor(s) {
  if (s === 'Closed') return '#22c55e';
  if (s === 'Ready for test') return '#6366f1';
  if (s === 'Active') return '#3b82f6';
  if (s === 'Resolved') return '#8b5cf6';
  return '#94a3b8';
}

// ── filter + tree visibility ────────────────────────────────────────
// Sprint names are no longer numeric/hardcoded (spec §4 generalization): the filter
// matches the LEAF segment of the work item's own IterationPath (last backslash-separated
// component) against the selected iteration name — works for any naming convention
// (e.g. "Sprint 3", "PI2-Sprint1", ...), scoped by whatever project is already selected
// via the Project filter (leaf names can collide across unrelated projects).
function iterationLeaf(iterPath) {
  const segs = String(iterPath || '').split('\\').filter(Boolean);
  return segs.length ? segs[segs.length - 1] : '';
}
// Live search (sidebar): matches title, assignee or #id — NOT persisted, resets on
// reload like a normal "live" search box. Cascades exactly like the other filters: a
// parent row stays visible if ANY descendant matches (handled by computeVisibility's
// OR-of-children logic, since this is folded into matchesFilter).
let searchQuery = '';
function matchesSearch(node) {
  if (!searchQuery) return true;
  return (node.title || '').toLowerCase().includes(searchQuery)
    || (node.assignee || '').toLowerCase().includes(searchQuery)
    || String(node.id).includes(searchQuery)
    || (node.tags || []).some(t => t.toLowerCase().includes(searchQuery));
}
function matchesFilter(node, fm) {
  if (stateFilterSet && !stateFilterSet.has(node.state)) return false;
  if (projectFilterSet && !projectFilterSet.has(node.project)) return false;
  if (!matchesSearch(node)) return false;
  if (fm === 'all') return true;
  if (fm === 'open') return !['Closed', 'Removed'].includes(node.state);
  if (fm.startsWith('iter:')) return iterationLeaf(node.iterPath) === fm.slice(5);
  return true;
}
function computeVisibility(id, fm, memo) {
  if (memo.has(id)) return memo.get(id);
  const node = TREE.byId.get(id);
  const kids = TREE.childrenOf.get(id) || [];
  let vis = matchesFilter(node, fm);
  kids.forEach(cid => { if (computeVisibility(cid, fm, memo)) vis = true; });
  memo.set(id, vis);
  return vis;
}
function flattenTree(rootIds, fm) {
  const memo = new Map();
  const rows = [];
  function dfs(id, depth) {
    if (!computeVisibility(id, fm, memo)) return;
    const node = TREE.byId.get(id);
    // Beyond the selected "Livello": don't draw a row for this node. Descendant types are
    // always deeper (Epic→Feature→User Story is a strict hierarchy in this domain), so if
    // THIS node already exceeds maxTypeLevel, nothing further down can be within it either
    // — stop here rather than recursing into children that would also be excluded.
    if (TYPE_LEVEL[node.type] > maxTypeLevel) return;
    // Only children that will actually produce a row count toward hasChildren/expansion —
    // otherwise a container whose only children are beyond maxTypeLevel would show an
    // expand caret that visibly does nothing when clicked.
    const kids = (TREE.childrenOf.get(id) || []).filter(cid => {
      if (!computeVisibility(cid, fm, memo)) return false;
      const cnode = TREE.byId.get(cid);
      return TYPE_LEVEL[cnode.type] <= maxTypeLevel;
    });
    kids.sort((a, b) => {
      const ra = computeRollup(a), rb = computeRollup(b);
      return (ra.start || '9999').localeCompare(rb.start || '9999') || (a - b);
    });
    // Task children (spec TODO 50): spliced in from taskChildrenOf, never from childrenOf —
    // deliberately NOT part of the recursive dfs/computeVisibility walk above, so showing or
    // hiding them can never change a parent's rollup-computed dates (see buildIndex's own
    // comment). Only considered at all when the "Livello" filter includes Task
    // (maxTypeLevel >= TYPE_LEVEL.Task); a plain filter-match (state/project/search) decides
    // whether an individual task row shows, same as any other row, but a task matching the
    // search does NOT by itself force an otherwise-hidden parent to appear (unlike the normal
    // cascade) — a deliberately simpler rule than the full computeVisibility cascade.
    const taskKids = maxTypeLevel >= TYPE_LEVEL.Task
      ? (TREE.taskChildrenOf.get(id) || []).filter(tid => matchesFilter(TREE.byId.get(tid), fm))
      : [];
    taskKids.sort((a, b) => {
      const na = TREE.byId.get(a), nb = TREE.byId.get(b);
      return (na.rawStart || '9999').localeCompare(nb.rawStart || '9999') || (a - b);
    });
    const collapsed = collapsedIds.has(id);
    rows.push({ id, depth, hasChildren: kids.length > 0 || taskKids.length > 0, collapsed });
    if (!collapsed) {
      kids.forEach(cid => dfs(cid, depth + 1));
      taskKids.forEach(tid => rows.push({ id: tid, depth: depth + 1, hasChildren: false, collapsed: false }));
    }
  }
  rootIds.forEach(id => dfs(id, 0));
  return rows;
}
function rebuildView() {
  const rootIds = getSelectedEpicIds().filter(id => TREE.byId.has(id));
  visRows = flattenTree(rootIds, filterMode);
  buildLabels();
  invalidate();
  const totalUS = ALL_NODES.filter(n => n.type === 'User Story').length;
  const visibleUS = visRows.filter(r => (TREE.byId.get(r.id) || {}).type === 'User Story').length;
  $('sbCount').textContent = `${visibleUS} User Stories`;
  updateStatsPanel();
  updateEpicCountLabel();
  updateEmptyState();
  updateCollapseAllBtn();
  renderPinnedWidgets(); // spec TODO 52: i widget agganciati seguono filtri e dati, non solo l'apertura
  logger.debug(`view rebuilt: ${visRows.length} rows, ${visibleUS}/${totalUS} US visible`, 'RENDER_DEBUG');
}
// Toolbar stats panel: effort estimato/consuntivato aggregated over User Stories matching
// the CURRENT filters (Project/Epic/State/Sprint/Search) — independent of sidebar
// collapse state, since collapsing a row is a display convenience, not a filtering
// action, and the user cares about the total for their current selection either way.
// Reuses the same planned/completed logic as getEffortProgress() (own rawEffort if set,
// else direct Task children via TASK_ROLLUP) but summed across the whole filtered set.
function computeVisibleEffortSummary() {
  const selectedEpics = new Set(getSelectedEpicIds());
  let planned = 0, completed = 0, matched = 0;
  ALL_NODES.forEach(n => {
    if (n.type !== 'User Story') return;
    const rootEpic = getRootEpicId(n.id);
    if (rootEpic == null || !selectedEpics.has(rootEpic)) return;
    if (!matchesFilter(n, filterMode)) return;
    matched++;
    const agg = TASK_ROLLUP.get(n.id);
    const taskEffort = agg ? agg.effort : 0;
    const taskCompleted = agg ? agg.completed : 0;
    planned += (n.rawEffort != null && n.rawEffort > 0) ? n.rawEffort : taskEffort;
    completed += taskCompleted;
  });
  return { matched, planned, completed };
}
function updateStatsPanel() {
  const totalUS = ALL_NODES.filter(n => n.type === 'User Story').length;
  const { matched, planned, completed } = computeVisibleEffortSummary();
  $('statUsCount').textContent = `${matched}/${totalUS}`;
  $('statEffortPlanned').textContent = planned > 0 ? `${Math.round(planned * 10) / 10}h` : '—';
  $('statEffortCompleted').textContent = completed > 0 ? `${Math.round(completed * 10) / 10}h` : '—';
  const ratio = planned > 0 ? completed / planned : null;
  const chip = $('statRatioChip');
  if (ratio != null) {
    $('statRatio').textContent = `${Math.round(ratio * 100)}%`;
    chip.style.setProperty('--ratio-color', ratio > 1 ? '#ef4444' : ratio >= 0.75 ? '#f59e0b' : '#22c55e');
    chip.classList.add('has-ratio');
  } else {
    $('statRatio').textContent = '—';
    chip.classList.remove('has-ratio');
    chip.style.removeProperty('--ratio-color');
  }
}
function updateEmptyState() {
  $('emptyState').style.display = ALL_NODES.length === 0 ? 'flex' : 'none';
}

// ── canvases ────────────────────────────────────────────────────────
const area = $('canvasArea');
const bgC = $('bg');
const trC = $('tracks');
const uiC = $('ui');

// TODO 42: canvases were sized 1:1 with CSS pixels, with no regard for the display's actual
// device pixel ratio — on any HiDPI/Retina screen the browser then has to upscale the
// backing bitmap to fill physical pixels, which is exactly what produces soft, "rendered at
// low-res and blown up" edges on every shape AND every piece of text drawn on these canvases,
// not just the title font. Fix: make the backing store `dpr` times bigger than the CSS size,
// pin the CSS (on-screen) size explicitly via .style (canvas defaults to matching its
// width/height attributes otherwise), and scale the drawing context so all existing drawing
// code keeps working in CSS-pixel coordinates unchanged.
function applyCanvasDpr(c, cssW, cssH) {
  const dpr = window.devicePixelRatio || 1;
  c.width = Math.round(cssW * dpr);
  c.height = Math.round(cssH * dpr);
  c.style.width = cssW + 'px';
  c.style.height = cssH + 'px';
  c.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
}
function resize() {
  const w = area.clientWidth, h = area.clientHeight;
  [bgC, trC, uiC].forEach(c => applyCanvasDpr(c, w, h));
  invalidate();
}

// ── resizable sidebar ───────────────────────────────────────────────
// Spec TODO 54: il vecchio tetto fisso di 640px era una decisione dello sviluppatore, non
// dell'utente — con titoli lunghi (o schermi molto larghi) 640px restano stretti. Ora il
// limite è relativo alla finestra: si può arrivare all'85% della larghezza, lasciando
// comunque una fetta di timeline visibile perché una sidebar a tutto schermo nasconderebbe
// il Gantt senza dare modo di riafferrare la maniglia (che vive sul bordo destro della
// sidebar: se questa copre tutto, la maniglia esce di fatto dalla portata utile).
const LABEL_W_MIN = 180;
function labelWMax() { return Math.max(LABEL_W_MIN + 120, Math.round(window.innerWidth * 0.85)); }
function initLabelWidth() {
  let saved = parseInt(storage.getSetting('labelW', 240), 10);
  if (isNaN(saved)) saved = 240;
  saved = Math.max(LABEL_W_MIN, Math.min(labelWMax(), saved));
  document.documentElement.style.setProperty('--label-w', saved + 'px');
}
// Ridimensionamento del dock dei widget (spec TODO 54) — stesso schema della sidebar di
// sinistra, con due differenze: la maniglia sta sul bordo SINISTRO del dock (è lì che
// confina col Gantt) e quindi il delta del mouse va sottratto, non sommato.
const DOCK_W_MIN = 220;
function dockWMax() { return Math.max(DOCK_W_MIN + 120, Math.round(window.innerWidth * 0.7)); }
function applyDockWidth(w) {
  const clamped = Math.max(DOCK_W_MIN, Math.min(dockWMax(), Math.round(w)));
  document.documentElement.style.setProperty('--dock-w', clamped + 'px');
  return clamped;
}
function setupDockResize() {
  const handle = $('dockResizeHandle');
  const dock = $('widgetDock');
  applyDockWidth(parseInt(storage.getSetting('dockW', 340), 10) || 340);
  let dragging = false, startX = 0, startW = 0;
  handle.addEventListener('mousedown', (e) => {
    dragging = true;
    startX = e.clientX;
    startW = dock.getBoundingClientRect().width;
    handle.classList.add('dragging');
    document.body.style.cursor = 'col-resize';
    e.preventDefault();
  });
  document.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    applyDockWidth(startW - (e.clientX - startX));
    resize();
  });
  document.addEventListener('mouseup', () => {
    if (!dragging) return;
    dragging = false;
    handle.classList.remove('dragging');
    document.body.style.cursor = '';
    storage.setSetting('dockW', Math.round(dock.getBoundingClientRect().width));
    renderPinnedWidgets(); // la tabella ha più (o meno) spazio: ridisegnala alla nuova larghezza
  });
}

// ── collasso dei pannelli laterali (spec TODO 55) ────────────────────
// Ridurre "al minimo" e non a zero: sia il bottone di riapertura sia la maniglia di
// ridimensionamento vivono DENTRO il pannello, quindi un pannello largo 0 non si potrebbe
// più riaprire col mouse. La larghezza precedente viene ricordata e ripristinata alla
// riapertura, così il collasso è davvero un interruttore e non una perdita di impostazione.
let labelPaneCollapsed = false, dockPaneCollapsed = false;
function setPaneCollapsed(which, collapsed) {
  const isLabel = which === 'label';
  const el = isLabel ? $('trackLabels') : $('widgetDock');
  const btn = isLabel ? $('labelPaneToggle') : $('dockPaneToggle');
  if (isLabel) labelPaneCollapsed = collapsed; else dockPaneCollapsed = collapsed;
  el.classList.toggle('pane-collapsed', collapsed);
  // La freccia indica sempre la direzione in cui il pannello si muoverà al prossimo click.
  // Icone piene invece delle doppie freccette sottili (spec TODO 59): stessa ragione del
  // bottone collassa/espandi, la silhouette di un chevron dentro un quadrato si legge come
  // icona dell'app e non come carattere « ».
  const open = isLabel ? 'fa-square-caret-left' : 'fa-square-caret-right';
  const shut = isLabel ? 'fa-square-caret-right' : 'fa-square-caret-left';
  const ic = btn.querySelector('i');
  if (ic) ic.className = `fas ${collapsed ? shut : open}`;
  btn.title = i18n.t(collapsed ? 'pane.expand' : 'pane.collapse');
  storage.setSetting(isLabel ? 'labelPaneCollapsed' : 'dockPaneCollapsed', collapsed);
  resize();
  if (!isLabel) renderPinnedWidgets(); // riaprendolo, la tabella va ridisegnata sulla larghezza vera
  invalidate();
}
function setupPaneCollapse() {
  $('labelPaneToggle').addEventListener('click', () => setPaneCollapsed('label', !labelPaneCollapsed));
  $('dockPaneToggle').addEventListener('click', () => setPaneCollapsed('dock', !dockPaneCollapsed));
  setPaneCollapsed('label', !!storage.getSetting('labelPaneCollapsed', false));
  setPaneCollapsed('dock', !!storage.getSetting('dockPaneCollapsed', false));
}

function setupLabelResize() {
  const handle = $('labelResizeHandle');
  const trackLabels = $('trackLabels');
  let dragging = false, startX = 0, startW = 0;
  handle.addEventListener('mousedown', (e) => {
    dragging = true;
    startX = e.clientX;
    startW = trackLabels.getBoundingClientRect().width;
    handle.classList.add('dragging');
    document.body.style.cursor = 'col-resize';
    e.preventDefault();
  });
  document.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    const w = Math.max(LABEL_W_MIN, Math.min(labelWMax(), startW + (e.clientX - startX)));
    document.documentElement.style.setProperty('--label-w', w + 'px');
    resize();
  });
  document.addEventListener('mouseup', () => {
    if (!dragging) return;
    dragging = false;
    handle.classList.remove('dragging');
    document.body.style.cursor = '';
    storage.setSetting('labelW', Math.round(trackLabels.getBoundingClientRect().width));
  });
}

// ── sidebar live search ──────────────────────────────────────────────
function setupWorkItemSearch() {
  const input = $('workItemSearchInput');
  const clearBtn = $('workItemSearchClear');
  let debounceTimer = null;
  const apply = () => {
    searchQuery = input.value.trim().toLowerCase();
    clearBtn.style.display = searchQuery ? 'inline-flex' : 'none';
    scrollY = 0;
    rebuildView();
  };
  input.addEventListener('input', () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(apply, 120);
  });
  input.addEventListener('keydown', e => {
    e.stopPropagation(); // don't let Ctrl+Shift+D / Esc-modal shortcuts eat search keystrokes
    if (e.key === 'Escape') { input.value = ''; apply(); input.blur(); }
  });
  clearBtn.addEventListener('click', () => { input.value = ''; apply(); input.focus(); });
}

// ── vertical zoom (rows + fonts) ────────────────────────────────────
function applyVerticalZoom() {
  state.TRACK_H = Math.round(36 * state.vZoom);
  state.fontScale = Math.max(0.85, Math.min(1.8, state.vZoom));
  document.documentElement.style.setProperty('--row-h', state.TRACK_H + 'px');
  document.documentElement.style.setProperty('--row-font', Math.round(11 * state.fontScale) + 'px');
  document.documentElement.style.setProperty('--row-font-badge', Math.round(10 * state.fontScale) + 'px');
  storage.setSetting('vzoom', state.vZoom);
  $('sbVZoom').innerHTML = `${i18n.t('statusbar.rows')}: <b>${state.vZoom.toFixed(1)}x</b>`;
  invalidate();
}

// ── horizontal viewport persistence (zoom + scroll position) ───────
// Stored as a CALENDAR DATE at the left edge, not raw offsetX pixels: TIMELINE_START is
// dynamic (derived live from ADO data + per-project iterations, spec v1.6.0), so a saved
// pixel offset would silently point at a different date once it shifts between sessions.
// A date is timeline-independent and gets re-projected to pixels at restore time, once
// the current session's TIMELINE_START is known.
function saveViewportPosition() {
  storage.setSetting('viewZoom', state.zoom);
  storage.setSetting('viewDate', xToDate(0));
}
function restoreViewportPosition() {
  const savedZoom = parseFloat(storage.getSetting('viewZoom', null));
  if (savedZoom > 0) {
    state.zoom = Math.max(0.1, Math.min(5, savedZoom));
    $('zoomSlider').value = Math.round(state.zoom * 100);
    $('zoomLabel').textContent = state.zoom.toFixed(1) + 'x';
  }
  const savedDate = storage.getSetting('viewDate', null);
  state.offsetX = savedDate
    ? Math.max(0, diffDays(TIMELINE_START, savedDate) * state.DAY_W * state.zoom)
    : Math.max(0, diffDays(TIMELINE_START, TODAY) * state.DAY_W * state.zoom - area.clientWidth / 3);
  logger.debug(`viewport restored: zoom=${state.zoom} ${savedDate ? `savedDate=${savedDate}` : '(no saved date, defaulted to today)'}`, 'RENDER_DEBUG');
  invalidate();
}

// ── bulk multi-select (spec TODO 44) ─────────────────────────────────
// Leaf User Story rows only (containers are read-only rollups, bulk-shifting their dates
// wouldn't write anywhere real) — plain click selects just that row, Ctrl/Cmd+click toggles
// it into/out of the selection, Shift+click selects the range between the last-clicked row
// and this one (among currently visible leaf rows only, matching what's actually on screen).
let bulkSelectedIds = new Set();
let bulkLastClickedId = null;
function updateBulkActionBar() {
  const bar = $('bulkActionBar');
  if (bulkSelectedIds.size > 0) {
    bar.style.display = 'flex';
    $('bulkActionCount').textContent = i18n.t('bulk.countLabel', { count: bulkSelectedIds.size });
  } else {
    bar.style.display = 'none';
  }
}
function handleRowSelectClick(node, e) {
  if (e.metaKey || e.ctrlKey) {
    if (bulkSelectedIds.has(node.id)) bulkSelectedIds.delete(node.id); else bulkSelectedIds.add(node.id);
    bulkLastClickedId = node.id;
  } else if (e.shiftKey && bulkLastClickedId != null) {
    const leafIds = visRows.map(r => r.id).filter(id => { const n = TREE.byId.get(id); return n && n.type === 'User Story'; });
    const a = leafIds.indexOf(bulkLastClickedId), b = leafIds.indexOf(node.id);
    if (a !== -1 && b !== -1) {
      const [lo, hi] = a < b ? [a, b] : [b, a];
      for (let k = lo; k <= hi; k++) bulkSelectedIds.add(leafIds[k]);
    } else {
      bulkSelectedIds.add(node.id);
    }
  } else {
    bulkSelectedIds = new Set([node.id]);
    bulkLastClickedId = node.id;
  }
  buildLabels();
  updateBulkActionBar();
}
async function applyBulkDateShift() {
  const days = parseInt($('bulkShiftDays').value, 10);
  if (!Number.isFinite(days) || days === 0) return;
  const btn = $('bulkShiftApplyBtn');
  const original = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
  const ids = [...bulkSelectedIds];
  let okCount = 0, failCount = 0;
  const applied = []; // {node, before, after} for every item actually written — feeds the single combined undo entry below
  for (const id of ids) {
    const node = ALL_NODES.find(n => n.type === 'User Story' && n.id === id);
    if (!node) continue;
    const p = providers.forNode(node);
    if (!p) continue;
    const fields = {};
    const before = {};
    if (node.rawStart) { fields.start = addDays(node.rawStart, days); before.start = node.rawStart; }
    if (node.rawFinish) { fields.finish = addDays(node.rawFinish, days); before.finish = node.rawFinish; }
    if (node.rawTarget) { fields.target = addDays(node.rawTarget, days); before.target = node.rawTarget; }
    if (!Object.keys(fields).length) continue;
    try {
      await p.patchDates(node.project, node.id, fields);
      if (fields.start !== undefined) node.rawStart = fields.start;
      if (fields.finish !== undefined) node.rawFinish = fields.finish;
      if (fields.target !== undefined) node.rawTarget = fields.target;
      applied.push({ node, before, after: fields });
      okCount++;
    } catch (err) {
      failCount++;
      logger.always(`bulk date shift failed for #${id}: ${err.message}`, 'ERROR');
    }
  }
  rollupMemo.clear(); taskAggMemo.clear();
  storage.touchCache(ALL_NODES);
  if (criticalPathVisible) criticalPathIds = computeCriticalPath();
  bulkSelectedIds.clear();
  buildLabels();
  updateBulkActionBar();
  invalidate();
  btn.disabled = false; btn.innerHTML = original;
  showToast(failCount
    ? i18n.t('bulk.partialToast', { ok: okCount, fail: failCount })
    : i18n.t('bulk.doneToast', { count: okCount }));
  // Pull back the authoritative post-write state for every item actually changed, same as
  // every other single-item write path — a bulk shift shouldn't be the one write path stuck
  // waiting for the next background poll to reflect any provider-side side effect.
  applied.forEach(a => refreshNodeFromAdo(a.node.id));
  // One combined undo entry for the WHOLE bulk operation — a single Ctrl+Z reverses every
  // item that was actually changed, not one undo step per item (which would take N presses
  // to fully reverse a single bulk action the user thinks of as one step).
  if (applied.length) {
    pushUndo({
      label: i18n.t('undo.bulkShift', { count: applied.length }),
      undo: async () => {
        for (const a of applied) {
          await providers.forNode(a.node).patchDates(a.node.project, a.node.id, a.before);
          if (a.before.start !== undefined) a.node.rawStart = a.before.start;
          if (a.before.finish !== undefined) a.node.rawFinish = a.before.finish;
          if (a.before.target !== undefined) a.node.rawTarget = a.before.target;
        }
        rollupMemo.clear(); taskAggMemo.clear(); invalidate();
        applied.forEach(a => refreshNodeFromAdo(a.node.id));
      },
      redo: async () => {
        for (const a of applied) {
          await providers.forNode(a.node).patchDates(a.node.project, a.node.id, a.after);
          if (a.after.start !== undefined) a.node.rawStart = a.after.start;
          if (a.after.finish !== undefined) a.node.rawFinish = a.after.finish;
          if (a.after.target !== undefined) a.node.rawTarget = a.after.target;
        }
        rollupMemo.clear(); taskAggMemo.clear(); invalidate();
        applied.forEach(a => refreshNodeFromAdo(a.node.id));
      }
    });
  }
}
function setupBulkActionBar() {
  $('bulkShiftApplyBtn').addEventListener('click', applyBulkDateShift);
  $('bulkClearSelectionBtn').addEventListener('click', () => {
    bulkSelectedIds.clear();
    buildLabels();
    updateBulkActionBar();
  });
}

// ── sidebar labels ──────────────────────────────────────────────────
function buildLabels() {
  const el = $('labelsInner');
  el.innerHTML = '';
  visRows.forEach((row) => {
    const node = TREE.byId.get(row.id);
    if (!node) return;
    const d = document.createElement('div');
    d.className = 'track-label';
    if (node.type === 'User Story' && bulkSelectedIds.has(node.id)) d.classList.add('lbl-selected');
    d.style.paddingLeft = (10 + row.depth * 16) + 'px';
    // TODO 42: prefer the provider's own human-facing key (e.g. Jira "PROJ-1234", the
    // thing that's actually in the URL) over the internal numeric id — most providers other
    // than ADO expose one via node.externalKey; ADO nodes have none, so they keep "#12345".
    const idLabel = node.externalKey || `#${node.id}`;
    d.title = `${idLabel} — ${node.title} [${node.project}] · Stato: ${node.state} · Doppio click per aprire su Azure DevOps`;
    const c = usAccentColor(node); // sidebar id badge: needs contrast, not pastel
    const isContainer = node.type !== 'User Story' && node.type !== 'Task';
    // Icona di tipo su OGNI riga (spec TODO 52): prima erano solo Epic e Feature, così
    // User Story e Task — le righe più numerose — restavano le uniche non riconoscibili
    // a colpo d'occhio. TYPE_ICONS le prevedeva già entrambe.
    const icon = typeIconHtml(node.type) ? typeIconHtml(node.type) + ' ' : '';
    const caretHtml = row.hasChildren
      ? `<span class="lbl-caret" data-id="${node.id}"><i class="fas ${row.collapsed ? 'fa-caret-right' : 'fa-caret-down'}"></i></span>`
      : `<span class="lbl-caret lbl-caret-spacer"></span>`;
    d.innerHTML = `${caretHtml}<span class="lbl-badge" style="background:${c}22;color:${c}">${escapeHtml(idLabel)}</span><span class="lbl-title"${isContainer ? ' style="font-weight:700"' : ''}>${icon}${escapeHtml(node.title)}</span><span class="lbl-state" title="Stato: ${escapeHtml(node.state)}" style="background:${stateColor(node.state)}"></span>`;

    // Hover actions: ＋ create child (TODO 1), ✏️ inline rename (TODO 4)
    const actions = document.createElement('span');
    actions.className = 'lbl-actions';
    if (CHILD_TYPES[node.type]) {
      const plus = document.createElement('button');
      plus.className = 'lbl-action-btn';
      plus.innerHTML = '<i class="fas fa-plus"></i>';
      plus.title = `Crea ${CHILD_TYPES[node.type].join(' / ')} sotto #${node.id}`;
      plus.addEventListener('click', (e) => { e.stopPropagation(); showTypeMenu(e.clientX, e.clientY, node); });
      plus.addEventListener('dblclick', (e) => e.stopPropagation());
      actions.appendChild(plus);
    }
    const pencil = document.createElement('button');
    pencil.className = 'lbl-action-btn';
    pencil.innerHTML = '<i class="fas fa-pen"></i>';
    pencil.title = `Rinomina #${node.id}`;
    pencil.addEventListener('click', (e) => { e.stopPropagation(); startInlineRename(d, node); });
    pencil.addEventListener('dblclick', (e) => e.stopPropagation());
    actions.appendChild(pencil);
    d.insertBefore(actions, d.querySelector('.lbl-state'));

    // Single click: collapse/expand (rows with children only). Double click: open the
    // work item on Azure DevOps regardless of children (spec §6.3). Ctrl/Cmd/Shift+click on
    // a User Story instead drives bulk multi-select (spec TODO 44) — checked FIRST so it
    // takes priority over collapse-toggle on a User Story row that also happens to have
    // visible Task children underneath it.
    if (row.hasChildren) {
      d.addEventListener('click', (e) => {
        if (rowDragJustEnded) return;
        if (node.type === 'User Story' && (e.metaKey || e.ctrlKey || e.shiftKey)) { handleRowSelectClick(node, e); return; }
        toggleCollapse(node.id);
      });
    } else {
      d.style.cursor = node.type === 'User Story' ? 'pointer' : 'default';
      if (node.type === 'User Story') {
        d.addEventListener('click', (e) => { if (rowDragJustEnded) return; handleRowSelectClick(node, e); });
      }
    }
    d.addEventListener('dblclick', () => { if (rowDragJustEnded) return; openExternal(providers.forNode(node).workItemUrl(node)); });

    // Vertical drag of User Story rows re-assigns the parent on ADO (TODO 2)
    if (node.type === 'User Story') {
      d.addEventListener('mousedown', (e) => beginRowDrag(e, node, d));
    }
    el.appendChild(d);
  });
}

// ── render loop ─────────────────────────────────────────────────────
function invalidate() { state.dirty = true; }
(function loop() {
  if (state.dirty) { renderAll(); state.dirty = false; }
  requestAnimationFrame(loop);
})();
function renderAll() { renderBg(); renderTracks(); }

function getThemeVars() {
  const s = getComputedStyle(document.documentElement);
  return {
    bg: s.getPropertyValue('--bg').trim(),
    rulerBg: s.getPropertyValue('--ruler-bg').trim(),
    rulerText: s.getPropertyValue('--ruler-text').trim(),
    border: s.getPropertyValue('--border').trim(),
    trackBg: s.getPropertyValue('--track-bg').trim(),
    text: s.getPropertyValue('--text').trim(),
    muted: s.getPropertyValue('--muted').trim(),
    todayLine: s.getPropertyValue('--today-line').trim(),
    sprintLine: s.getPropertyValue('--sprint-line').trim(),
    blue: s.getPropertyValue('--blue').trim(),
    surface: s.getPropertyValue('--surface').trim(),
  };
}

function renderBg() {
  const ctx = bgC.getContext('2d');
  const W = bgC.width, H = bgC.height;
  const tv = getThemeVars();
  ctx.clearRect(0, 0, W, H);

  ctx.fillStyle = tv.rulerBg;
  ctx.fillRect(0, 0, W, state.HEADER_H);
  ctx.strokeStyle = tv.border;
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, state.HEADER_H); ctx.lineTo(W, state.HEADER_H); ctx.stroke();

  // Provider tint (spec TODO 15): when rows from more than one provider are visible
  // together, wash a very faint per-provider color behind each row so it's obvious at a
  // glance which backlog a row came from — deliberately subtle (low alpha, background only,
  // never touching bar fills/text) since this is a "just enough to notice" cue, not a
  // primary encoding. Skipped entirely for the (overwhelmingly common) single-provider case:
  // a uniform tint on every row would be pure noise, not signal.
  const showProviderTint = (() => {
    const seen = new Set();
    for (const row of visRows) {
      const n = TREE.byId.get(row.id);
      if (n && n.provider) seen.add(n.provider);
      if (seen.size > 1) return true;
    }
    return false;
  })();

  visRows.forEach((row, i) => {
    const y = state.HEADER_H + i * state.TRACK_H - scrollY;
    if (y + state.TRACK_H < 0 || y > H) return;
    ctx.fillStyle = i % 2 === 0 ? tv.trackBg : tv.surface + 'ee';
    ctx.fillRect(0, y, W, state.TRACK_H);
    if (showProviderTint) {
      const node = TREE.byId.get(row.id);
      const tint = node && PROVIDER_TINTS[node.provider];
      if (tint) { ctx.fillStyle = tint + '12'; ctx.fillRect(0, y, W, state.TRACK_H); }
    }
    ctx.strokeStyle = tv.border;
    ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.moveTo(0, y + state.TRACK_H); ctx.lineTo(W, y + state.TRACK_H); ctx.stroke();
  });

  // Sprint bands come from each project's OWN iteration calendar (fetched live from ADO —
  // see PROJECT_ITERATIONS/rebuildIterationsFlat). Projects without configured iterations,
  // or iterations without dates, simply contribute no band here: that area of the timeline
  // shows plain days below, by design. When multiple projects are mixed, the project name
  // is prefixed to disambiguate same-named sprints with different dates.
  // TODO 11 fix: ALL_ITERATIONS_FLAT holds EVERY loaded project's calendar, not just the
  // one(s) currently selected in the Project filter — without this filter, switching to a
  // project with no iterations of its own still showed a previously-viewed project's bands
  // (they happened to overlap in date range), instead of falling back to plain days.
  const visibleIterations = projectFilterSet ? ALL_ITERATIONS_FLAT.filter(it => projectFilterSet.has(it.project)) : ALL_ITERATIONS_FLAT;
  const multiProject = new Set(visibleIterations.map(it => it.project)).size > 1;
  visibleIterations.forEach((sp, si) => {
    const x0 = dateToX(sp.start);
    const x1 = dateToX(sp.finish) + state.DAY_W * state.zoom;
    if (x1 < 0 || x0 > W) return;
    const clipped0 = Math.max(0, x0), clipped1 = Math.min(W, x1);
    ctx.fillStyle = si % 2 === 0 ? tv.rulerBg : tv.surface + 'aa';
    ctx.fillRect(clipped0, 0, clipped1 - clipped0, 32);
    ctx.save();
    ctx.fillStyle = tv.blue;
    ctx.font = '600 11px -apple-system,Inter,sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const cx = Math.max(clipped0 + 4, Math.min(clipped1 - 4, (x0 + x1) / 2));
    const label = multiProject ? `${sp.project} · ${sp.name}` : sp.name;
    ctx.fillText(truncateToWidth(ctx, label, Math.max(0, clipped1 - clipped0 - 8)), cx, 16);
    ctx.restore();
    if (x0 >= 0 && x0 <= W) {
      ctx.strokeStyle = tv.blue + '66';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x0, 0); ctx.lineTo(x0, 32); ctx.stroke();
    }
    if (x0 >= 0) {
      ctx.strokeStyle = tv.sprintLine;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(x0, state.HEADER_H); ctx.lineTo(x0, H); ctx.stroke();
      ctx.setLineDash([]);
    }
  });

  const totalDays = diffDays(TIMELINE_START, TIMELINE_END) + 14;
  const dayW = state.DAY_W * state.zoom;
  ctx.fillStyle = tv.rulerBg;
  ctx.fillRect(0, 32, W, 40);
  ctx.strokeStyle = tv.border; ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.moveTo(0, 72); ctx.lineTo(W, 72); ctx.stroke();

  for (let d = 0; d <= totalDays; d++) {
    const ds = addDays(TIMELINE_START, d);
    const x = dateToX(ds);
    if (x < -dayW || x > W) continue;
    const dt = new Date(ds);
    const dow = dt.getDay();
    const dayNum = dt.getDate();
    const isWeekend = dow === 0 || dow === 6;
    const isToday = ds === TODAY;

    ctx.strokeStyle = tv.border + '88';
    ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.moveTo(x, 32); ctx.lineTo(x, 72); ctx.stroke();
    if (isToday) {
      ctx.strokeStyle = tv.todayLine + '44';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, 72); ctx.lineTo(x, H); ctx.stroke();
    }

    if (dayW > 12) {
      ctx.save();
      ctx.fillStyle = isToday ? tv.blue : isWeekend ? tv.muted : tv.rulerText;
      ctx.font = isToday ? '700 11px ui-monospace,monospace' : '400 10px ui-monospace,monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (isToday) {
        ctx.fillStyle = tv.blue;
        ctx.beginPath(); ctx.arc(x + dayW / 2, 52, 9, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#000';
      }
      ctx.fillText(String(dayNum).padStart(2, '0'), x + dayW / 2, 52);
      ctx.restore();
    }

    if (dayNum === 1 || d === 0) {
      ctx.save();
      const months = ['Gen','Feb','Mar','Apr','Mag','Giu','Lug','Ago','Set','Ott','Nov','Dic'];
      ctx.fillStyle = tv.text;
      ctx.font = '600 10px -apple-system,Inter,sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(months[dt.getMonth()] + ' ' + dt.getFullYear(), x + 2, 38);
      ctx.restore();
    }
  }

  const todayX = dateToX(TODAY);
  if (todayX >= 0 && todayX <= W) {
    ctx.save();
    ctx.strokeStyle = tv.todayLine;
    ctx.lineWidth = 2;
    ctx.shadowColor = tv.todayLine;
    ctx.shadowBlur = 6;
    ctx.beginPath(); ctx.moveTo(todayX, 32); ctx.lineTo(todayX, H); ctx.stroke();
    ctx.restore();
  }
}

// ── target marker: faceted gem with soft glow ───────────────────────
// Replaces the old flat 4-point diamond: rounded silhouette (quadratic curves between
// the four points), vertical light→color gradient, crisp outline, inner facet lines and
// a specular highlight so it reads as a "gem" at any zoom level.
function hexToRgb(hex) {
  const m = hex.replace('#', '');
  return [parseInt(m.slice(0, 2), 16), parseInt(m.slice(2, 4), 16), parseInt(m.slice(4, 6), 16)];
}
function mixColor(hex, target, ratio) {
  const [r, g, b] = hexToRgb(hex);
  const mix = (ch, t) => Math.round(ch + (t - ch) * ratio);
  return `rgb(${mix(r, target[0])},${mix(g, target[1])},${mix(b, target[2])})`;
}
function drawTargetMarker(ctx, cx, cy, bh, color, hovered) {
  const R = Math.max(7, Math.min(13, bh * 0.42));   // vertical radius
  const W = R * 0.82;                                // horizontal radius
  const k = 0.38;                                    // corner rounding factor
  ctx.save();

  const gemPath = () => {
    ctx.beginPath();
    ctx.moveTo(cx, cy - R);
    ctx.quadraticCurveTo(cx + W * k, cy - R * k, cx + W, cy);
    ctx.quadraticCurveTo(cx + W * k, cy + R * k, cx, cy + R);
    ctx.quadraticCurveTo(cx - W * k, cy + R * k, cx - W, cy);
    ctx.quadraticCurveTo(cx - W * k, cy - R * k, cx, cy - R);
    ctx.closePath();
  };

  // soft glow
  ctx.shadowColor = color;
  ctx.shadowBlur = hovered ? 14 : 8;

  // body: vertical gradient light → deep
  const grad = ctx.createLinearGradient(cx, cy - R, cx, cy + R);
  grad.addColorStop(0, mixColor(color, [255, 255, 255], 0.55));
  grad.addColorStop(0.5, color);
  grad.addColorStop(1, mixColor(color, [15, 23, 42], 0.35));
  gemPath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.shadowBlur = 0;

  // crisp outline
  gemPath();
  ctx.strokeStyle = mixColor(color, [15, 23, 42], 0.45);
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // facet lines (horizontal girdle + upper facets)
  ctx.strokeStyle = 'rgba(255,255,255,.45)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(cx - W * 0.72, cy - R * 0.18);
  ctx.lineTo(cx + W * 0.72, cy - R * 0.18);
  ctx.moveTo(cx - W * 0.72, cy - R * 0.18);
  ctx.lineTo(cx, cy - R);
  ctx.moveTo(cx + W * 0.72, cy - R * 0.18);
  ctx.lineTo(cx, cy - R);
  ctx.moveTo(cx - W * 0.72, cy - R * 0.18);
  ctx.lineTo(cx, cy + R);
  ctx.moveTo(cx + W * 0.72, cy - R * 0.18);
  ctx.lineTo(cx, cy + R);
  ctx.stroke();

  // specular highlight
  ctx.beginPath();
  ctx.ellipse(cx - W * 0.28, cy - R * 0.5, W * 0.18, R * 0.13, -0.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,.75)';
  ctx.fill();

  ctx.restore();
}

// Truncate text to fit maxWidth, appending an ellipsis — canvas has no CSS text-overflow,
// so this mirrors the sidebar's ellipsis behavior for bar labels.
function truncateToWidth(ctx, text, maxWidth) {
  if (maxWidth <= 0 || !text) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ell = '…';
  const ellFits = ctx.measureText(ell).width <= maxWidth;
  if (ellFits) {
    let lo = 0, hi = text.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (ctx.measureText(text.slice(0, mid) + ell).width <= maxWidth) lo = mid; else hi = mid - 1;
    }
    if (lo > 0) return text.slice(0, lo) + ell;
  }
  // TODO 42: even "1 char + ellipsis" (or the bare ellipsis) doesn't fit — a very narrow bar
  // at low zoom used to just render NOTHING here. Show the first real character alone
  // instead whenever there's any room for it at all; a single visible letter beats an empty
  // label every time.
  return ctx.measureText(text[0]).width <= maxWidth ? text[0] : (ellFits ? ell : '');
}

function roundRect(ctx, x, y, w, h, r) {
  if (w < 0) { x += w; w = -w; } if (h < 0) { y += h; h = -h; }
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r); ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h); ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

function renderTracks() {
  const ctx = trC.getContext('2d');
  const W = trC.width, H = trC.height;
  ctx.clearRect(0, 0, W, H);
  const dayW = state.DAY_W * state.zoom;

  // Clip below the header: without this, bars scrolled above HEADER_H would paint
  // over the calendar/sprint ruler (canvas #tracks is stacked above #bg).
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, state.HEADER_H, W, Math.max(0, H - state.HEADER_H));
  ctx.clip();

  visRows.forEach((row, i) => {
    const y = state.HEADER_H + i * state.TRACK_H - scrollY;
    if (y + state.TRACK_H < state.HEADER_H || y > H) return;

    const node = TREE.byId.get(row.id);
    if (!node) return;
    const r = computeRollup(row.id);
    if (!r.start) return;
    // TODO 42: a known start with no known finish used to mean NO bar at all — a work item
    // missing its end date effectively vanished from the Gantt with no indication anything
    // was wrong. Now: fall back to the target date if one is set (a real date the user
    // actually configured, more meaningful than a guess), or otherwise a minimum 7-day
    // placeholder span — rendered in a distinct faded/dashed style (below) so it reads as
    // "duration unknown," not as a real end date.
    let effFinish = r.finish;
    let isFallbackFinish = false;
    if (!effFinish) {
      if (r.target) { effFinish = r.target; }
      else { effFinish = addDays(r.start, 7); isFallbackFinish = true; }
    }
    if (!effFinish) return;

    const x0 = dateToX(r.start);
    const x1 = dateToX(effFinish) + dayW;
    const bw = Math.max(x1 - x0, 2);
    const bh = state.TRACK_H - 8;
    const by = y + 4;
    const c = usColor(node);
    const isHovered = state.hover === i;
    const isContainer = node.type !== 'User Story' && node.type !== 'Task';

    // Milestone (spec TODO 44): a leaf item whose start and finish fall on the SAME single
    // day (never true for a fallback finish, which is always start+7 at minimum) renders as
    // a diamond marker instead of a rectangular bar — the standard Gantt convention for a
    // zero-duration point-in-time event. Drawn and handled entirely separately from every
    // other bar style (own early `return`) since a diamond has no meaningful "width" to lay
    // out a two-line tag+title inside the way a normal bar does.
    if (!isContainer && !isFallbackFinish && r.start === r.finish) {
      const cx = x0 + dayW / 2, cy = by + bh / 2;
      const R = Math.max(6, Math.min(bh, dayW) * 0.42);
      const isHov = state.hover === i;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx, cy - R); ctx.lineTo(cx + R, cy); ctx.lineTo(cx, cy + R); ctx.lineTo(cx - R, cy);
      ctx.closePath();
      ctx.fillStyle = c + 'dd';
      ctx.fill();
      const isCritical = criticalPathVisible && criticalPathIds && criticalPathIds.has(node.id);
      ctx.strokeStyle = isCritical ? '#f97316' : (isHov ? '#ffffff' : c);
      ctx.lineWidth = isCritical ? 2.5 : 1.5;
      ctx.stroke();
      const labelX = cx + R + 8;
      const tv = getThemeVars();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.save();
      ctx.beginPath();
      ctx.rect(labelX, by, Math.max(0, W - labelX), bh);
      ctx.clip();
      ctx.font = `700 ${Math.round(9 * state.fontScale)}px ui-monospace,"JetBrains Mono",monospace`;
      ctx.fillStyle = c;
      const idText = node.externalKey || `#${node.id}`;
      ctx.fillText(idText, labelX, cy - 7);
      if (node.title) {
        ctx.font = `500 ${Math.round(10 * state.fontScale)}px -apple-system,Inter,sans-serif`;
        ctx.fillStyle = tv.text || '#0b1220';
        ctx.fillText(truncateToWidth(ctx, node.title, Math.max(0, W - labelX - 4)), labelX, cy + 7);
      }
      ctx.restore();
      ctx.restore();
      return;
    }

    // Baseline drift ghost (spec TODO 44): drawn BEHIND the real bar (before it, in z-order)
    // at the saved baseline's own date range, in a neutral gray never used for real bars —
    // wherever the live dates match the baseline, the real bar drawn on top fully covers it;
    // wherever they've drifted, the ghost peeks out on whichever side the plan moved,
    // without needing any extra row height for a separate strip.
    if (baselineVisible && baselineMap) {
      const bl = baselineMap.get(`${node.provider}:${node.id}`);
      const blFinish = bl && (bl.rawFinish || bl.rawTarget);
      if (bl && bl.rawStart && blFinish) {
        const bx0 = dateToX(bl.rawStart);
        const bx1 = dateToX(blFinish) + dayW;
        const bbw = Math.max(bx1 - bx0, 2);
        ctx.save();
        ctx.fillStyle = '#94a3b833';
        roundRect(ctx, bx0, by, bbw, bh, 6); ctx.fill();
        ctx.setLineDash([3, 2]);
        ctx.strokeStyle = '#94a3b8aa';
        ctx.lineWidth = 1.5;
        roundRect(ctx, bx0, by, bbw, bh, 6); ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    }

    // Target overlay: dashed range + gem marker
    if (r.target) {
      const xt = dateToX(r.target) + dayW;
      const tw = Math.max(xt - x0, 2);
      ctx.save();
      ctx.fillStyle = c + '18';
      ctx.strokeStyle = c + '66';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      roundRect(ctx, x0, by, tw, bh, 4);
      ctx.fill(); ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
      drawTargetMarker(ctx, xt, by + bh / 2, bh, c, isHovered);
    }

    // Overrun hatch only for leaf User Stories (containers reflect children state) — never
    // for a fallback placeholder span, which isn't a real deadline to be "overrun" at all.
    if (!isContainer && !isFallbackFinish) {
      const isOverrun = effFinish < TODAY && node.state !== 'Closed' && node.state !== 'Removed';
      if (isOverrun) {
        const xOver0 = dateToX(effFinish) + dayW;
        const xOver1 = dateToX(TODAY);
        const overW = xOver1 - xOver0;
        if (overW > 0) {
          ctx.save();
          ctx.fillStyle = '#ef444426';
          ctx.strokeStyle = '#ef444488';
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 3]);
          roundRect(ctx, xOver0, by, overW, bh, 4);
          ctx.fill(); ctx.stroke();
          ctx.setLineDash([]);
          if (overW > 20) {
            ctx.fillStyle = '#ef4444cc';
            ctx.font = faCanvasReady ? '900 9px "Font Awesome 6 Free"' : '600 10px -apple-system,Inter,sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(faCanvasReady ? FA_CANVAS.warn : '!', xOver0 + Math.min(overW / 2, 12), by + bh / 2);
          }
          ctx.restore();
        }
      }
    }

    ctx.save();
    // Hover feedback: a lit BORDER, not an outer shadow-blur glow — the glow read as
    // dated/old-style (spec TODO 20). Same hue as the bar (`c`), just far more opaque than
    // the bar's own semi-transparent fill (spec TODO 21 — blending toward white instead made
    // every bar's hover border converge on a similar pale tint, which read as "always the
    // same color"; same-hue-higher-alpha keeps each bar's own hue fully visible instead).
    const hoverBorder = isHovered ? c + 'e6' : null;
    if (isFallbackFinish) {
      // Placeholder span (spec TODO 42): a fabricated 7-day width, not a real end date —
      // styled to read as "duration unknown" rather than a normal committed bar. Fill fades
      // out left-to-right (full color near the known start, fully transparent by the far
      // edge) instead of a flat tint, on top of a dashed border — a normal bar's solid fill
      // never fades like this, so the two are never visually confusable.
      const grad = ctx.createLinearGradient(x0, 0, x0 + bw, 0);
      grad.addColorStop(0, c + 'b3');
      grad.addColorStop(1, c + '05');
      ctx.fillStyle = grad;
      roundRect(ctx, x0, by, bw, bh, 6); ctx.fill();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = hoverBorder || (c + '99');
      ctx.lineWidth = isHovered ? 2.5 : 1.5;
      roundRect(ctx, x0, by, bw, bh, 6); ctx.stroke();
      ctx.setLineDash([]);
    } else if (isContainer) {
      // Aggregated bar (Epic/Feature): dashed, light fill, read-only
      ctx.setLineDash([5, 3]);
      ctx.fillStyle = c + '33';
      roundRect(ctx, x0, by, bw, bh, 6); ctx.fill();
      ctx.strokeStyle = hoverBorder || (c + 'cc');
      ctx.lineWidth = isHovered ? 2.5 : 1.5;
      roundRect(ctx, x0, by, bw, bh, 6); ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.fillStyle = c + (isHovered ? 'e6' : 'b3');
      roundRect(ctx, x0, by, bw, bh, 6);
      ctx.fill();
      ctx.fillStyle = stateColor(node.state) + '28';
      roundRect(ctx, x0, by, bw, bh, 6);
      ctx.fill();
      const stripW = Math.min(10, bw);
      ctx.fillStyle = stateColor(node.state);
      ctx.beginPath();
      ctx.roundRect(x0, by, stripW, bh, [6, 0, 0, 6]);
      ctx.fill();
      if (hoverBorder) {
        ctx.strokeStyle = hoverBorder;
        ctx.lineWidth = 2;
        roundRect(ctx, x0, by, bw, bh, 6);
        ctx.stroke();
      }
    }

    // Critical path (spec TODO 44): a persistent orange border (NOT tied to hover, unlike
    // the lit-border feedback above) on every bar that's part of the longest duration chain
    // through the dependency graph — drawn last among the border layers so it's never hidden
    // underneath the hover border when both happen to apply to the same bar at once.
    if (criticalPathVisible && criticalPathIds && criticalPathIds.has(node.id)) {
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 2.5;
      roundRect(ctx, x0, by, bw, bh, 6);
      ctx.stroke();
    }

    // Mini progress bar (cascaded actuals vs estimate): green within estimate,
    // orange 75-100%, red past 100%. Shown on containers too (deep computeTaskAgg).
    const prog = getEffortProgress(node);
    if (prog) {
      const miniH = Math.max(2, Math.round(5 * state.vZoom));
      if (miniH < bh) {
        const miniY = by + bh - miniH;
        const fillColor = prog.ratio > 1 ? '#ef4444' : prog.ratio >= 0.75 ? '#f59e0b' : '#22c55e';
        ctx.beginPath();
        ctx.roundRect(x0, miniY, bw, miniH, [0, 0, 6, 6]);
        ctx.fillStyle = '#00000055';
        ctx.fill();
        const fillW = Math.max(2, Math.min(bw, bw * Math.min(prog.ratio, 1)));
        const fullWidth = fillW >= bw - 0.5;
        ctx.beginPath();
        ctx.roundRect(x0, miniY, fillW, miniH, [0, 0, fullWidth ? 6 : 0, fullWidth ? 6 : 0]);
        ctx.fillStyle = fillColor;
        ctx.fill();
      }
    }

    // Label (spec TODO 42): two-line layout when the bar is tall enough — an ID tag on its
    // own line, the title on the line below, instead of cramming both side by side. The tag
    // is outline-only (no separate fill, so the bar's own color shows through underneath —
    // only its border+text are drawn) with modestly-rounded corners (a fixed small radius,
    // not a full pill/capsule like before). ID prefers the provider's own human-facing key
    // (e.g. Jira "PROJ-1234", the thing that's actually in the URL) over the internal
    // numeric id, which is what most providers other than ADO expose via `externalKey`.
    // Falls back to the old single-line side-by-side layout when the bar is too short for
    // two lines to stay readable.
    if (bw > 26 && dayW > 4) {
      const fontPx = Math.round(10 * state.fontScale);
      const badgeFontPx = Math.round(9 * state.fontScale);
      const padL = isContainer ? 8 : 12;
      const availW = bw - padL - 4;
      if (availW > 6) {
        ctx.save();
        ctx.rect(x0 + padL, by, availW, bh);
        ctx.clip();
        ctx.textAlign = 'left';
        const rightEdge = x0 + padL + availW;
        const idText = node.externalKey || `#${node.id}`;
        const tagColor = isContainer ? c : '#0b1220';
        const glyph = FA_CANVAS[node.type];
        const twoLine = bh >= 24; // enough room for a tag line + a title line, legibly

        const drawIdTag = (tx, cy) => {
          ctx.font = `700 ${badgeFontPx}px ui-monospace,"JetBrains Mono",monospace`;
          const badgePadX = 5;
          const badgeH = Math.min(twoLine ? bh / 2 - 2 : bh - 4, Math.round(badgeFontPx * 1.9));
          const idClipped = truncateToWidth(ctx, idText, Math.max(0, rightEdge - tx - badgePadX * 2));
          if (!idClipped) return tx;
          const badgeW = ctx.measureText(idClipped).width + badgePadX * 2;
          roundRect(ctx, tx, cy - badgeH / 2, badgeW, badgeH, 4);
          ctx.strokeStyle = tagColor;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = tagColor;
          ctx.textBaseline = 'middle';
          ctx.fillText(idClipped, tx + badgePadX, cy + 0.5);
          return tx + badgeW + 6;
        };

        if (twoLine) {
          const line1Y = by + bh * 0.28, line2Y = by + bh * 0.72;
          let tx = drawIdTag(x0 + padL, line1Y);
          if (glyph && faCanvasReady && tx + 14 <= rightEdge) {
            ctx.font = `900 ${fontPx}px "Font Awesome 6 Free"`;
            ctx.fillStyle = c;
            ctx.textBaseline = 'middle';
            ctx.fillText(glyph, tx, line1Y);
          }
          if (node.title) {
            ctx.font = (isContainer ? '600 ' : '500 ') + fontPx + 'px -apple-system,Inter,sans-serif';
            ctx.fillStyle = isContainer ? c : '#0b1220';
            ctx.textBaseline = 'middle';
            const title = truncateToWidth(ctx, node.title, rightEdge - (x0 + padL));
            ctx.fillText(title, x0 + padL, line2Y + 0.5);
          }
        } else {
          let tx = drawIdTag(x0 + padL, by + bh / 2);
          if (glyph && faCanvasReady && tx + 14 < rightEdge) {
            ctx.font = `900 ${fontPx}px "Font Awesome 6 Free"`;
            ctx.fillStyle = c;
            ctx.textBaseline = 'middle';
            ctx.fillText(glyph, tx, by + bh / 2);
            tx += ctx.measureText(glyph).width + 5;
          }
          if (tx + 10 < rightEdge && node.title) {
            ctx.font = (isContainer ? '600 ' : '500 ') + fontPx + 'px -apple-system,Inter,sans-serif';
            ctx.fillStyle = isContainer ? c : '#0b1220';
            ctx.textBaseline = 'middle';
            const title = truncateToWidth(ctx, node.title, rightEdge - tx);
            ctx.fillText(title, tx, by + bh / 2 + 0.5);
          }
        }
        ctx.restore();
      }
    }
    ctx.restore();
  });

  // Dependency connector lines (spec TODO 44) — a separate pass AFTER every bar in view has
  // its geometry settled, since a connector spans between two different rows. Only drawn
  // between two rows BOTH currently visible (predecessor hidden under a collapsed ancestor,
  // for instance, just means no line — same "don't draw what isn't shown" rule bars already
  // follow) — no separate on/off toggle: with no dependencies set (today's common case for
  // any provider other than ado/jira, and even there until the user starts adding them) this
  // pass draws nothing at all, zero visual change for anyone not using the feature yet.
  // Le geometrie disegnate qui vengono anche MEMORIZZATE (spec TODO 52): con più
  // dipendenze che si incrociano, i tratti si sovrappongono e diventa impossibile capire
  // quale linea collega quali due elementi. Salvando i punti di ogni spezzata, il puntatore
  // può poi ritrovare quella sotto il cursore (hitTestDependency) ed evidenziarla.
  depConnectors = [];
  const rowIndexById = new Map();
  visRows.forEach((row, i) => rowIndexById.set(row.id, i));
  visRows.forEach((row, i) => {
    const node = TREE.byId.get(row.id);
    if (!node || !node.predecessors || !node.predecessors.length) return;
    const r = computeRollup(row.id);
    if (!r.start) return;
    const succX0 = dateToX(r.start);
    const succY = state.HEADER_H + i * state.TRACK_H - scrollY + state.TRACK_H / 2;
    node.predecessors.forEach(pid => {
      const pi = rowIndexById.get(pid);
      if (pi == null) return;
      const pr = computeRollup(pid);
      if (!pr.start) return;
      const predFinish = pr.finish || pr.target || addDays(pr.start, 7);
      const predX1 = dateToX(predFinish) + dayW;
      const predY = state.HEADER_H + pi * state.TRACK_H - scrollY + state.TRACK_H / 2;
      const midX = predX1 + Math.max(10, (succX0 - predX1) / 2);
      const pts = [[predX1, predY], [midX, predY], [midX, succY], [succX0, succY]];
      depConnectors.push({ predId: pid, succId: node.id, pts });
      const isHov = hoveredDep && hoveredDep.predId === pid && hoveredDep.succId === node.id;
      ctx.save();
      ctx.strokeStyle = isHov ? '#f59e0b' : '#94a3b8';
      ctx.fillStyle = isHov ? '#f59e0b' : '#94a3b8';
      ctx.lineWidth = isHov ? 3 : 1.5;
      if (isHov) {
        // Un semplice cambio di colore si perde in mezzo alle altre linee: l'alone rende
        // inequivocabile QUALE spezzata si sta seguendo anche dove passa sotto le altre.
        ctx.shadowColor = '#f59e0bcc';
        ctx.shadowBlur = 6;
      }
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
      ctx.stroke();
      const ah = isHov ? 6 : 4; // small triangular arrowhead pointing INTO the successor's start edge
      ctx.beginPath();
      ctx.moveTo(succX0, succY);
      ctx.lineTo(succX0 - ah * 1.6, succY - ah);
      ctx.lineTo(succX0 - ah * 1.6, succY + ah);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    });
  });

  ctx.restore();
}

// ── export: Gantt snapshot (PNG/JPG) + Excel (TODO 13) ─────────────────────
// Both exports use the CURRENTLY VISIBLE horizontal date window (current zoom/scroll —
// "visibile in quel momento" per the spec) but ALL currently filtered rows regardless of
// vertical scroll, so nothing gets cut off just because it happened to be scrolled out of
// view when the user triggered the export.
const EXPORT_MAX_H = 16000; // stay well under the ~32767px canvas height ceiling
const EXPORT_MAX_W = 16000; // same ceiling, applied to the full-calendar export width
const EXPORT_MAX_DAY_COLS = 1000; // sane ceiling for the Excel day-column count

function dataUrlToArrayBuffer(dataUrl) {
  const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const bin = atob(b64);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  return buf.buffer;
}

// HH-MM-SS — appended to export filenames so multiple exports on the same day don't
// silently overwrite each other.
function exportTimestamp() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`;
}

// Export must cover the full calendar of the CURRENT filter — from the earliest start to
// the latest finish among the rows actually visible with today's Progetto/Epic/Stato/Sprint
// filters — not just whatever date range happens to be scrolled into view on screen (spec
// clarified after a bug report: image export was silently limited to the on-screen
// viewport). Uses the same rollup dates the bars themselves are drawn from, so an Epic's
// full rolled-up span is included even if some of its children are individually visible too.
function computeExportDateRange() {
  let start = null, finish = null;
  visRows.forEach(row => {
    const r = computeRollup(row.id);
    if (r.start && (!start || r.start < start)) start = r.start;
    if (r.finish && (!finish || r.finish > finish)) finish = r.finish;
  });
  if (!start || !finish) return null;
  return { start, finish };
}

function exportDaysForRange(start, finish) {
  const totalDays = diffDays(start, finish);
  const days = [];
  for (let d = 0; d <= totalDays; d++) {
    const ds = addDays(start, d);
    const dt = new Date(ds);
    const dow = dt.getDay();
    days.push({ ds, dayNum: dt.getDate(), month: dt.getMonth(), year: dt.getFullYear(), isWeekend: dow === 0 || dow === 6, isToday: ds === TODAY });
  }
  return days;
}

// Draws a canvas replica of the #trackLabels sidebar — it's an HTML/DOM element, which
// can't be rasterized onto a <canvas> without an external library, so the exported image
// carries the same id/title/hierarchy context visible on screen via hand-drawn text
// instead of just bare, unlabeled bars.
function drawExportSidebar(ctx, sidebarW, fullH, tv) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, sidebarW, fullH);
  ctx.clip();
  ctx.fillStyle = tv.rulerBg;
  ctx.fillRect(0, 0, sidebarW, state.HEADER_H);
  visRows.forEach((row, i) => {
    const node = TREE.byId.get(row.id);
    if (!node) return;
    const y = state.HEADER_H + i * state.TRACK_H;
    if (y > fullH) return;
    ctx.fillStyle = i % 2 === 0 ? tv.trackBg : tv.surface + 'ee';
    ctx.fillRect(0, y, sidebarW, state.TRACK_H);
    const c = usAccentColor(node);
    const isContainer = node.type !== 'User Story' && node.type !== 'Task';
    const midY = y + state.TRACK_H / 2;
    let tx = 10 + row.depth * 16;

    ctx.font = '700 10px ui-monospace,"JetBrains Mono",monospace';
    const idText = node.externalKey || `#${node.id}`;
    const idW = ctx.measureText(idText).width;
    const badgeH = 16, badgeW = idW + 10;
    roundRect(ctx, tx, midY - badgeH / 2, badgeW, badgeH, badgeH / 2);
    ctx.fillStyle = c + '22';
    ctx.fill();
    ctx.fillStyle = c;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(idText, tx + 5, midY + 0.5);
    tx += badgeW + 6;

    const glyph = FA_CANVAS[node.type];
    if (glyph && faCanvasReady) {
      ctx.font = '900 11px "Font Awesome 6 Free"';
      ctx.fillStyle = c;
      ctx.fillText(glyph, tx, midY);
      tx += ctx.measureText(glyph).width + 5;
    }

    ctx.font = (isContainer ? '700 ' : '400 ') + '11px -apple-system,Inter,sans-serif';
    ctx.fillStyle = tv.text;
    const title = truncateToWidth(ctx, node.title || '', sidebarW - tx - 16);
    ctx.fillText(title, tx, midY + 0.5);

    ctx.beginPath();
    ctx.arc(sidebarW - 10, midY, 3, 0, Math.PI * 2);
    ctx.fillStyle = stateColor(node.state);
    ctx.fill();
  });
  ctx.strokeStyle = tv.border;
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, state.HEADER_H); ctx.lineTo(sidebarW, state.HEADER_H); ctx.stroke();
  ctx.restore();
}

// Saves an export directly to a predictable folder instead of asking the user where via
// Neutralino.os.showSaveDialog() — that native picker was tried first (see git history) but
// verified live to never actually show a dialog in this environment: the call resolves after
// ~1.5s with an empty path and no window ever appears on screen, so every export silently did
// nothing with zero feedback (spec TODO 13.1 bug report). Saving straight to
// "<Downloads>/Gantt AI Exports/" sidesteps the broken picker entirely and is also just less
// friction — the confirmation modal (see below) is what gives the user control afterward via
// "Apri file"/"Apri cartella", rather than a picker beforehand.
async function saveExportFile(fileName, content, isBinary) {
  const downloads = await Neutralino.os.getPath('downloads');
  const dir = `${downloads}/Gantt AI Exports`;
  await Neutralino.filesystem.createDirectory(dir).catch(() => {});
  const path = `${dir}/${fileName}`;
  if (isBinary) await Neutralino.filesystem.writeBinaryFile(path, content);
  else await Neutralino.filesystem.writeFile(path, content);
  return path;
}

function showExportSavedModal(path, truncated) {
  $('exportSavedBody').textContent = i18n.t(truncated ? 'export.savedTruncated' : 'export.savedBody');
  $('exportSavedPath').textContent = path;
  $('exportSavedModal').style.display = 'flex';
  $('exportSavedModal').dataset.path = path;
}

function setupExportSavedModal() {
  $('exportSavedCloseBtn').addEventListener('click', () => { $('exportSavedModal').style.display = 'none'; });
  $('exportSavedModal').addEventListener('click', e => { if (e.target === $('exportSavedModal')) $('exportSavedModal').style.display = 'none'; });
  $('exportOpenFileBtn').addEventListener('click', () => { openExternal($('exportSavedModal').dataset.path); });
  $('exportOpenFolderBtn').addEventListener('click', () => {
    const path = $('exportSavedModal').dataset.path;
    openExternal(path.slice(0, path.lastIndexOf('/')));
  });
}

async function exportGanttImage(format) {
  if (visRows.length === 0) { showToast(i18n.t('export.noRows'), true); return; }
  const range = computeExportDateRange();
  if (!range) { showToast(i18n.t('export.noRows'), true); return; }
  const tv = getThemeVars();
  const sidebarW = $('trackLabels').clientWidth;
  let truncated = false;
  let ganttW = (diffDays(range.start, range.finish) + 1) * state.DAY_W * state.zoom;
  if (ganttW > EXPORT_MAX_W) { ganttW = EXPORT_MAX_W; truncated = true; }
  let fullH = state.HEADER_H + visRows.length * state.TRACK_H;
  if (fullH > EXPORT_MAX_H) { fullH = EXPORT_MAX_H; truncated = true; }
  const totalW = sidebarW + ganttW;

  // Temporarily re-render the LIVE bg/tracks canvases at full content height AND at the
  // full filter's calendar width (scrollY=0, offsetX shifted so the range's earliest date
  // sits at x=0, no hover highlight) so the export reuses the exact same drawing code as
  // the on-screen view instead of duplicating bar-rendering logic — the export used to just
  // reuse bgC's current on-screen width/offsetX, which meant it only ever captured whatever
  // date range happened to be scrolled into view, not the full calendar of the filter.
  const savedScrollY = scrollY, savedHover = state.hover, savedOffsetX = state.offsetX;
  const savedCanvasW = bgC.width, savedCanvasH = bgC.height;
  scrollY = 0;
  state.hover = null;
  state.offsetX = diffDays(TIMELINE_START, range.start) * state.DAY_W * state.zoom;
  bgC.width = ganttW; bgC.height = fullH;
  trC.width = ganttW; trC.height = fullH;
  renderBg();
  renderTracks();

  const out = document.createElement('canvas');
  out.width = totalW;
  out.height = fullH;
  const octx = out.getContext('2d');
  octx.fillStyle = tv.surface;
  octx.fillRect(0, 0, totalW, fullH);
  drawExportSidebar(octx, sidebarW, fullH, tv);
  octx.strokeStyle = tv.border;
  octx.beginPath(); octx.moveTo(sidebarW, 0); octx.lineTo(sidebarW, fullH); octx.stroke();
  octx.drawImage(bgC, sidebarW, 0);
  octx.drawImage(trC, sidebarW, 0);

  scrollY = savedScrollY;
  state.hover = savedHover;
  state.offsetX = savedOffsetX;
  // Setting .width/.height (both here and for the temporary export-size resize above) always
  // resets the 2D context to its default state, dropping any transform — harmless for the
  // export render itself (it wants exact 1:1 pixel output, no DPR scaling), but the DPR scale
  // applied in resize()/applyCanvasDpr() needs re-establishing now that we're back to
  // rendering the normal on-screen view, or it would go blurry again until the next resize.
  bgC.width = savedCanvasW; bgC.height = savedCanvasH;
  trC.width = savedCanvasW; trC.height = savedCanvasH;
  const dpr = window.devicePixelRatio || 1;
  bgC.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
  trC.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
  invalidate();

  const mime = format === 'jpg' ? 'image/jpeg' : 'image/png';
  const ext = format === 'jpg' ? 'jpg' : 'png';
  // toDataURL (synchronous) rather than toBlob: toBlob's async PNG encoding path was
  // observed to silently resolve with an empty/zero-byte blob in this Neutralino webview,
  // while toDataURL for the exact same canvas produced correct output for both formats.
  const dataUrl = out.toDataURL(mime, 0.92);
  const buf = dataUrlToArrayBuffer(dataUrl);
  if (!buf || buf.byteLength === 0) { showToast(i18n.t('export.failed'), true); return; }
  try {
    const path = await saveExportFile(`gantt-${TODAY}-${exportTimestamp()}.${ext}`, buf, true);
    showExportSavedModal(path, truncated);
  } catch (e) {
    logger.error(`export image failed: ${e && e.message || e}`, 'EXPORT');
    showToast(i18n.t('export.failed'), true);
  }
}

// ── Excel export: hand-rolled "SpreadsheetML 2003 XML" workbook (plain XML text, no
// ZIP/DEFLATE needed) — this app has a strict no-npm-frontend-deps rule, so a real .xlsx
// (a ZIP of XML parts) would require writing a ZIP encoder from scratch; SpreadsheetML is a
// single XML file that Excel opens natively (2003 through 365, Mac and Windows) and still
// supports per-cell fill colors, merges, indentation and column widths — everything needed
// to reproduce the calendar-plus-colored-bars look. Saved with a .xls extension, which is
// the standard trick for this format: Excel shows a one-time "different format" warning,
// then opens it correctly.
function excelColor(hex) { return hex.replace('#', '').toUpperCase(); }
function xlXmlEscape(s) { return escapeHtml(String(s == null ? '' : s)); }
const EXCEL_MONTHS = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];

function buildGanttSpreadsheetXml(days) {
  const LABEL_COLS = 4; // ID, Titolo, Tipo, Stato
  const styles = [];
  styles.push(`<Style ss:ID="Default" ss:Name="Normal"><Font ss:FontName="Calibri" ss:Size="10"/></Style>`);
  styles.push(`<Style ss:ID="sMonth"><Font ss:Bold="1" ss:Color="#FFFFFF" ss:Size="9"/><Interior ss:Color="#1E2F45" ss:Pattern="Solid"/><Alignment ss:Horizontal="Center" ss:Vertical="Center"/></Style>`);
  styles.push(`<Style ss:ID="sDayNormal"><Font ss:Size="8"/><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Interior ss:Color="#F0F4FA" ss:Pattern="Solid"/></Style>`);
  styles.push(`<Style ss:ID="sDayWeekend"><Font ss:Size="8" ss:Color="#94A3B8"/><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Interior ss:Color="#E2E8F0" ss:Pattern="Solid"/></Style>`);
  styles.push(`<Style ss:ID="sDayToday"><Font ss:Size="8" ss:Bold="1" ss:Color="#FFFFFF"/><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Interior ss:Color="#3B82F6" ss:Pattern="Solid"/></Style>`);
  styles.push(`<Style ss:ID="sHeaderLabel"><Font ss:Bold="1" ss:Size="9"/><Interior ss:Color="#CBD5E1" ss:Pattern="Solid"/></Style>`);
  styles.push(`<Style ss:ID="sId"><Font ss:Size="9"/></Style>`);
  styles.push(`<Style ss:ID="sType"><Font ss:Size="9" ss:Italic="1"/></Style>`);
  styles.push(`<Style ss:ID="sState"><Font ss:Size="9"/></Style>`);
  for (let depth = 0; depth < 8; depth++) {
    styles.push(`<Style ss:ID="sTitleD${depth}"><Font ss:Size="9" ss:Bold="${depth < 2 ? 1 : 0}"/><Alignment ss:Indent="${depth}" ss:Vertical="Center"/></Style>`);
  }
  PASTELS.forEach((hex, i) => {
    styles.push(`<Style ss:ID="sBar${i}"><Interior ss:Color="#${excelColor(hex)}" ss:Pattern="Solid"/></Style>`);
  });

  const cols = [];
  cols.push(`<Column ss:Width="34"/>`);   // ID
  cols.push(`<Column ss:Width="220"/>`);  // Titolo
  cols.push(`<Column ss:Width="70"/>`);   // Tipo
  cols.push(`<Column ss:Width="70"/>`);   // Stato
  days.forEach(d => cols.push(`<Column ss:StyleID="${d.isToday ? 'sDayToday' : d.isWeekend ? 'sDayWeekend' : 'sDayNormal'}" ss:Width="16"/>`));

  const rows = [];
  // Row 1: month band, merged across each month's consecutive visible days
  const monthCells = [];
  let i = 0;
  while (i < days.length) {
    let j = i;
    while (j + 1 < days.length && days[j + 1].month === days[i].month && days[j + 1].year === days[i].year) j++;
    const span = j - i;
    monthCells.push(`<Cell ss:Index="${LABEL_COLS + i + 1}"${span > 0 ? ` ss:MergeAcross="${span}"` : ''} ss:StyleID="sMonth"><Data ss:Type="String">${xlXmlEscape(EXCEL_MONTHS[days[i].month])} ${days[i].year}</Data></Cell>`);
    i = j + 1;
  }
  rows.push(`<Row ss:Height="16"><Cell ss:StyleID="sHeaderLabel"><Data ss:Type="String">ID</Data></Cell><Cell ss:StyleID="sHeaderLabel"><Data ss:Type="String">Titolo</Data></Cell><Cell ss:StyleID="sHeaderLabel"><Data ss:Type="String">Tipo</Data></Cell><Cell ss:StyleID="sHeaderLabel"><Data ss:Type="String">Stato</Data></Cell>${monthCells.join('')}</Row>`);

  // Row 2: day-of-month
  const dayCells = days.map((d, di) => `<Cell ss:Index="${LABEL_COLS + di + 1}" ss:StyleID="${d.isToday ? 'sDayToday' : d.isWeekend ? 'sDayWeekend' : 'sDayNormal'}"><Data ss:Type="Number">${d.dayNum}</Data></Cell>`).join('');
  rows.push(`<Row ss:Height="14"><Cell/><Cell/><Cell/><Cell/>${dayCells}</Row>`);

  // Body: one row per currently visible (filtered) work item, in the same order as the sidebar
  visRows.forEach(row => {
    const node = TREE.byId.get(row.id);
    if (!node) return;
    const r = computeRollup(row.id);
    const cells = [];
    cells.push(`<Cell ss:StyleID="sId"><Data ss:Type="String">#${xlXmlEscape(node.id)}</Data></Cell>`);
    cells.push(`<Cell ss:StyleID="sTitleD${Math.min(row.depth, 7)}"><Data ss:Type="String">${xlXmlEscape(node.title)}</Data></Cell>`);
    cells.push(`<Cell ss:StyleID="sType"><Data ss:Type="String">${xlXmlEscape(node.type)}</Data></Cell>`);
    cells.push(`<Cell ss:StyleID="sState"><Data ss:Type="String">${xlXmlEscape(node.state)}</Data></Cell>`);
    if (r.start && r.finish) {
      // Same color the bar shows on the canvas (usColor) — keeps the two export formats
      // visually consistent for the same work item.
      const barStyle = `sBar${PASTELS.indexOf(usColor(node))}`;
      days.forEach((d, di) => {
        if (d.ds >= r.start && d.ds <= r.finish) {
          cells.push(`<Cell ss:Index="${LABEL_COLS + di + 1}" ss:StyleID="${barStyle}"/>`);
        }
      });
    }
    rows.push(`<Row ss:Height="15">${cells.join('')}</Row>`);
  });

  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>${styles.join('')}</Styles>
 <Worksheet ss:Name="Gantt">
  <Table>${cols.join('')}${rows.join('')}</Table>
  <WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel">
   <FreezePanes/><FrozenNoSplit/>
   <SplitHorizontal>2</SplitHorizontal><TopRowBottomPane>2</TopRowBottomPane>
   <SplitVertical>${LABEL_COLS}</SplitVertical><LeftColumnRightPane>${LABEL_COLS}</LeftColumnRightPane>
   <ActivePane>3</ActivePane>
  </WorksheetOptions>
 </Worksheet>
</Workbook>`;
}

async function exportGanttExcel() {
  if (visRows.length === 0) { showToast(i18n.t('export.noRows'), true); return; }
  const range = computeExportDateRange();
  if (!range) { showToast(i18n.t('export.noRows'), true); return; }
  const allDays = exportDaysForRange(range.start, range.finish);
  const days = allDays.slice(0, EXPORT_MAX_DAY_COLS);
  const truncated = allDays.length > days.length;
  const xml = buildGanttSpreadsheetXml(days);
  try {
    const path = await saveExportFile(`gantt-${TODAY}-${exportTimestamp()}.xls`, xml, false);
    showExportSavedModal(path, truncated);
  } catch (e) {
    logger.error(`export excel failed: ${e && e.message || e}`, 'EXPORT');
    showToast(i18n.t('export.failed'), true);
  }
}

function setupExportMenu() {
  const btn = $('exportDropdownBtn'), panel = $('exportDropdownPanel'), wrap = $('exportDropdownWrap');
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const opening = panel.style.display !== 'flex';
    document.querySelectorAll('.epic-dropdown-panel').forEach(p => { if (p !== panel) p.style.display = 'none'; });
    panel.style.display = opening ? 'flex' : 'none';
  });
  panel.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', (e) => { if (wrap && !wrap.contains(e.target)) panel.style.display = 'none'; });
  $('exportPngBtn').addEventListener('click', () => { panel.style.display = 'none'; exportGanttImage('png'); });
  $('exportJpgBtn').addEventListener('click', () => { panel.style.display = 'none'; exportGanttImage('jpg'); });
  $('exportExcelBtn').addEventListener('click', () => { panel.style.display = 'none'; exportGanttExcel(); });
}

// ── plan baseline (spec TODO 44) ──────────────────────────────────────
// Rebuilds baselineMap from whatever storage.getBaseline() currently holds — called once at
// boot and again right after a save/clear, never touched by the live-data refresh path (a
// baseline is a deliberate snapshot, refreshing the live plan must never silently move it).
function rebuildBaselineMap() {
  const b = storage.getBaseline();
  if (!b || !b.nodes || !b.nodes.length) { baselineMap = null; return; }
  baselineMap = new Map(b.nodes.map(n => [`${n.provider}:${n.id}`, n]));
}
function updateBaselineUI() {
  const b = storage.getBaseline();
  const statusEl = $('baselineStatus');
  const toggleBtn = $('baselineToggleBtn');
  const clearBtn = $('baselineClearBtn');
  const toggleLabel = $('baselineToggleLabel');
  if (!b || !b.nodes || !b.nodes.length) {
    statusEl.textContent = i18n.t('baseline.none');
    toggleBtn.style.display = 'none';
    clearBtn.style.display = 'none';
    $('baselineDropdownBtn').classList.remove('on');
    return;
  }
  statusEl.textContent = i18n.t('baseline.savedOn', { date: new Date(b.ts).toLocaleString(i18n.getLanguage()) });
  toggleBtn.style.display = 'flex';
  clearBtn.style.display = 'flex';
  toggleBtn.classList.toggle('on', baselineVisible);
  toggleLabel.textContent = i18n.t(baselineVisible ? 'baseline.hide' : 'baseline.show');
  $('baselineDropdownBtn').classList.toggle('on', baselineVisible);
}
async function saveBaselineNow() {
  await storage.setBaseline(ALL_NODES);
  rebuildBaselineMap();
  baselineVisible = true;
  storage.setSetting('baselineVisible', true);
  updateBaselineUI();
  invalidate();
  showToast(i18n.t('baseline.savedToast'));
}
async function clearBaselineNow() {
  await storage.clearBaseline();
  baselineMap = null;
  baselineVisible = false;
  storage.setSetting('baselineVisible', false);
  updateBaselineUI();
  invalidate();
  showToast(i18n.t('baseline.clearedToast'));
}
function setupBaselineMenu() {
  rebuildBaselineMap();
  baselineVisible = !!storage.getSetting('baselineVisible', false) && !!baselineMap;
  const btn = $('baselineDropdownBtn'), panel = $('baselineDropdownPanel'), wrap = $('baselineDropdownWrap');
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const opening = panel.style.display !== 'flex';
    document.querySelectorAll('.epic-dropdown-panel').forEach(p => { if (p !== panel) p.style.display = 'none'; });
    panel.style.display = opening ? 'flex' : 'none';
  });
  panel.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', (e) => { if (wrap && !wrap.contains(e.target)) panel.style.display = 'none'; });
  $('baselineSaveBtn').addEventListener('click', () => { panel.style.display = 'none'; saveBaselineNow(); });
  $('baselineToggleBtn').addEventListener('click', () => {
    baselineVisible = !baselineVisible;
    storage.setSetting('baselineVisible', baselineVisible);
    updateBaselineUI();
    invalidate();
  });
  $('baselineClearBtn').addEventListener('click', () => { panel.style.display = 'none'; clearBaselineNow(); });
  updateBaselineUI();
}

// ── critical path toggle (spec TODO 44; feedback in TODO 52) ────────
// Il bottone si limitava ad accendere un bordo arancione su una catena di barre che, quasi
// sempre, non era nemmeno nella porzione di timeline inquadrata — e senza dipendenze
// impostate `computeCriticalPath()` degrada a UN solo elemento (il più lungo). Dal punto di
// vista di chi clicca: "non succede niente". Ora ogni attivazione dice cosa ha trovato e,
// quando ha senso, porta la vista sulla catena.
function criticalPathHasDependencies() {
  return ALL_NODES.some(n => n.predecessors && n.predecessors.length);
}
function reportCriticalPath() {
  if (!criticalPathVisible) { showToast(i18n.t('criticalPath.off')); return; }
  if (!criticalPathIds || criticalPathIds.size === 0) {
    showToast(i18n.t('criticalPath.empty'), true);
    return;
  }
  // Un "percorso" di un solo elemento non è un percorso: è ciò che l'algoritmo restituisce
  // quando non trova nessuna catena collegata (il singolo elemento più lungo). Verificato
  // dal vivo che è esattamente questo il caso che faceva sembrare il bottone inerte. Due
  // messaggi distinti perché le due cause si correggono in modo diverso: nessuna dipendenza
  // in assoluto, oppure dipendenze presenti ma nessuna che formi una catena fra le attività
  // attualmente caricate.
  if (criticalPathIds.size < 2) {
    showToast(i18n.t(criticalPathHasDependencies() ? 'criticalPath.noChain' : 'criticalPath.noDeps'), true);
    return;
  }
  // Prima riga visibile della catena: se è fuori campo, la vista si sposta lì — altrimenti
  // l'evidenziazione resta invisibile e il click sembra un no-op.
  const rowIdx = visRows.findIndex(r => criticalPathIds.has(r.id));
  let days = 0;
  criticalPathIds.forEach(id => {
    const n = TREE.byId.get(id);
    if (n && n.rawStart && (n.rawFinish || n.rawTarget)) days += Math.max(1, diffDays(n.rawStart, n.rawFinish || n.rawTarget) + 1);
  });
  showToast(i18n.t('criticalPath.found', { count: criticalPathIds.size, days }));
  if (rowIdx >= 0) {
    const r = computeRollup(visRows[rowIdx].id);
    if (r.start) {
      state.offsetX = Math.max(0, diffDays(TIMELINE_START, r.start) * state.DAY_W * state.zoom - area.clientWidth / 3);
      saveViewportPosition();
    }
    scrollY = Math.max(0, rowIdx * state.TRACK_H - (trC.height - state.HEADER_H) / 3);
    $('labelsInner').scrollTop = scrollY;
  }
}
function setupCriticalPathButton() {
  const btn = $('criticalPathBtn');
  criticalPathVisible = !!storage.getSetting('criticalPathVisible', false);
  btn.classList.toggle('on', criticalPathVisible);
  if (criticalPathVisible) criticalPathIds = computeCriticalPath();
  btn.addEventListener('click', () => {
    criticalPathVisible = !criticalPathVisible;
    storage.setSetting('criticalPathVisible', criticalPathVisible);
    btn.classList.toggle('on', criticalPathVisible);
    if (criticalPathVisible) criticalPathIds = computeCriticalPath();
    invalidate();
    reportCriticalPath();
  });
}

// ── hit test + tooltip ──────────────────────────────────────────────
function hitTest(mouseX, mouseY) {
  const dayW = state.DAY_W * state.zoom;
  for (let i = 0; i < visRows.length; i++) {
    const node = TREE.byId.get(visRows[i].id);
    if (!node) continue;
    const y = state.HEADER_H + i * state.TRACK_H - scrollY;
    if (mouseY < y + 4 || mouseY > y + state.TRACK_H - 4) continue;
    const r = computeRollup(visRows[i].id);
    if (!r.start) continue;
    // Mirrors the same fallback used to draw the bar in renderTracks() (spec TODO 42) — a
    // placeholder span still needs to be hoverable for its tooltip, same as a real bar.
    const effFinish = r.finish || r.target || addDays(r.start, 7);
    const x0 = dateToX(r.start);
    const x1 = dateToX(effFinish) + dayW;
    if (mouseX >= x0 && mouseX <= x1) return i;
  }
  return null;
}

// ── bar annotations: every "extra" mark on a bar, explained (spec TODO 51) ──────────
// A Gantt bar carries far more than start→finish: a red hatch running to today, a warning
// triangle, a faded placeholder span, a gray ghost, a dashed target range, an orange
// border, a progress sliver. Each of those was drawn without ever being named anywhere in
// the UI, so the only way to learn one was to guess. `barVisualState` recomputes — from the
// same inputs renderTracks() uses — WHICH of those marks a given bar actually has, and
// `barAnnotations` turns that into plain-language rows shown in the tooltip (and, for the
// marks drawn OUTSIDE the bar body, in a hover hint of their own — see hitTestAnnotation).
//
// This function must stay in sync with the drawing conditions in renderTracks(): if a mark
// is added/changed there, mirror it here or the explanation silently drifts from reality.
function barVisualState(node, r) {
  const isContainer = node.type !== 'User Story' && node.type !== 'Task';
  let effFinish = r.finish;
  let isFallbackFinish = false;   // fabricated 7-day span: no finish AND no target
  let finishFromTarget = false;   // bar ends on the target date because no finish is set
  if (!effFinish) {
    if (r.target) { effFinish = r.target; finishFromTarget = true; }
    else { effFinish = addDays(r.start, 7); isFallbackFinish = true; }
  }
  const isMilestone = !isContainer && !isFallbackFinish && r.start === r.finish;
  const isOverrun = !isContainer && !isFallbackFinish && effFinish < TODAY
    && node.state !== 'Closed' && node.state !== 'Removed';
  const baseline = (baselineVisible && baselineMap) ? baselineMap.get(`${node.provider}:${node.id}`) : null;
  const baselineFinish = baseline && (baseline.rawFinish || baseline.rawTarget);
  const baselineDrifted = !!(baseline && baseline.rawStart && baselineFinish
    && (baseline.rawStart !== r.start || baselineFinish !== r.finish));
  const isCritical = !!(criticalPathVisible && criticalPathIds && criticalPathIds.has(node.id));
  return {
    isContainer, effFinish, isFallbackFinish, finishFromTarget, isMilestone, isOverrun,
    baseline: (baseline && baseline.rawStart && baselineFinish) ? baseline : null,
    baselineFinish, baselineDrifted, isCritical
  };
}

// Explanations for every mark present on this bar, most-alarming first (the red hatch is
// what people ask about). Each entry: { icon, color, title, body }.
function barAnnotations(node, r, v) {
  v = v || barVisualState(node, r);
  const out = [];
  if (v.isOverrun) {
    out.push({
      key: 'overrun', icon: 'fa-triangle-exclamation', color: '#ef4444',
      title: i18n.t('ann.overrun.title'),
      body: i18n.t('ann.overrun.body', { finish: v.effFinish, days: diffDays(v.effFinish, TODAY), state: escapeHtml(node.state) })
    });
  }
  if (v.isFallbackFinish) {
    out.push({
      key: 'placeholder', icon: 'fa-hourglass-half', color: '#f59e0b',
      title: i18n.t('ann.placeholder.title'),
      body: i18n.t('ann.placeholder.body', { start: r.start })
    });
  }
  if (v.finishFromTarget) {
    out.push({
      key: 'targetFinish', icon: 'fa-gem', color: '#38bdf8',
      title: i18n.t('ann.targetFinish.title'),
      body: i18n.t('ann.targetFinish.body', { target: r.target })
    });
  }
  if (v.isMilestone) {
    out.push({
      key: 'milestone', icon: 'fa-diamond', color: '#a78bfa',
      title: i18n.t('ann.milestone.title'),
      body: i18n.t('ann.milestone.body', { date: r.start })
    });
  }
  if (v.isContainer) {
    out.push({
      key: 'aggregated', icon: 'fa-layer-group', color: '#94a3b8',
      title: i18n.t('ann.aggregated.title'),
      body: i18n.t('ann.aggregated.body')
    });
  }
  if (node.type === 'Task') {
    out.push({
      key: 'task', icon: 'fa-list-check', color: '#94a3b8',
      title: i18n.t('ann.task.title'),
      body: i18n.t('ann.task.body')
    });
  }
  if (r.target && !v.finishFromTarget) {
    out.push({
      key: 'target', icon: 'fa-gem', color: '#38bdf8',
      title: i18n.t('ann.target.title'),
      body: i18n.t('ann.target.body', { target: r.target })
    });
  }
  if (v.baselineDrifted) {
    const dStart = diffDays(v.baseline.rawStart, r.start);
    const dFinish = r.finish ? diffDays(v.baselineFinish, r.finish) : 0;
    out.push({
      key: 'baseline', icon: 'fa-clone', color: '#94a3b8',
      title: i18n.t('ann.baseline.title'),
      body: i18n.t('ann.baseline.body', {
        start: v.baseline.rawStart, finish: v.baselineFinish,
        days: (dFinish || dStart) > 0 ? `+${dFinish || dStart}` : String(dFinish || dStart)
      })
    });
  }
  if (v.isCritical) {
    out.push({
      key: 'critical', icon: 'fa-route', color: '#f97316',
      title: i18n.t('ann.critical.title'),
      body: i18n.t('ann.critical.body')
    });
  }
  const prog = getEffortProgress(node);
  if (prog) {
    const pct = Math.round(prog.ratio * 100);
    out.push({
      key: 'progress', icon: 'fa-battery-half', color: prog.ratio > 1 ? '#ef4444' : prog.ratio >= 0.75 ? '#f59e0b' : '#22c55e',
      title: i18n.t('ann.progress.title'),
      body: i18n.t('ann.progress.body', { pct, completed: Math.round(prog.completed * 10) / 10, planned: Math.round(prog.planned * 10) / 10 })
    });
  }
  return out;
}

// ── riassegnazione dal tooltip (spec TODO 52) ───────────────────────
// Elenco delle persone già presenti nei dati caricati dello STESSO provider: nessuna
// chiamata aggiuntiva alle API di ricerca identità (che ogni provider espone in modo
// diverso, e ado richiederebbe uno scope diverso dal PAT attuale), e nella pratica chi
// riassegna un elemento lo assegna quasi sempre a qualcuno che è già nel backlog.
function assigneeCandidates(node) {
  const map = new Map(); // display name → chiave univoca (può essere '' su provider che non la espongono)
  ALL_NODES.forEach(n => {
    if (n.provider !== node.provider) return;
    if (!n.assignee || n.assignee === '—') return;
    if (!map.has(n.assignee) || (!map.get(n.assignee) && n.assigneeKey)) map.set(n.assignee, n.assigneeKey || '');
  });
  return [...map.entries()]
    .map(([display, key]) => ({ display, key }))
    .sort((a, b) => a.display.localeCompare(b.display));
}
async function applyAssigneeChange(node, cand) {
  const adapter = providers.forNode(node);
  if (typeof adapter.patchAssignee !== 'function') return;
  const before = { assignee: node.assignee, assigneeKey: node.assigneeKey };
  const after = { assignee: cand ? cand.display : '—', assigneeKey: cand ? cand.key : '' };
  // Scrittura ottimistica come per il drag delle date: la UI si aggiorna subito e torna
  // indietro se il provider rifiuta (stesso schema di commitBarDrag).
  const write = async (target) => {
    node.assignee = target.assignee;
    node.assigneeKey = target.assigneeKey;
    buildLabels();
    invalidate();
    renderPinnedWidgets(); // il widget Capacità deve riflettere subito la riassegnazione
    await adapter.patchAssignee(node.project, node.id, target.assigneeKey || (target.assignee !== '—' ? target.assignee : ''));
    refreshNodeFromAdo(node.id); // refresh mirato: rilegge lo stato autoritativo dell'item (TODO 10.3/48)
  };
  try {
    await write(after);
    showToast(i18n.t('assignee.done', { id: node.externalKey || `#${node.id}`, name: after.assignee }));
    pushUndo({
      label: i18n.t('assignee.undoLabel', { id: node.externalKey || `#${node.id}` }),
      undo: () => write(before),
      redo: () => write(after),
    });
  } catch (err) {
    node.assignee = before.assignee;
    node.assigneeKey = before.assigneeKey;
    buildLabels();
    invalidate();
    renderPinnedWidgets();
    logger.always(`assignee PATCH failed for #${node.id}: ${err.message}`, 'ERROR');
    showToast(i18n.t('assignee.failed', { err: err.message }), true);
  }
}
// Trasforma la riga "Assegnatario" del tooltip in un piccolo editor: campo di ricerca con
// filtro in tempo reale sui nomi, lista cliccabile e bottone di conferma.
function wireAssigneeEditor(tip, node) {
  const row = tip.querySelector('#ttAssigneeEdit');
  if (!row) return;
  row.addEventListener('click', (e) => {
    e.stopPropagation();
    if (row.dataset.open === '1') return;
    row.dataset.open = '1';
    const all = assigneeCandidates(node);
    row.innerHTML = `
      <div class="tt-assignee-box">
        <div class="tt-assignee-input-row">
          <input type="text" class="tt-assignee-input" id="ttAssigneeInput" autocomplete="off" placeholder="${escapeHtml(i18n.t('assignee.searchPlaceholder'))}">
          <button class="tt-assignee-ok" id="ttAssigneeOk" title="${escapeHtml(i18n.t('assignee.confirm'))}"><i class="fas fa-check"></i></button>
        </div>
        <div class="tt-assignee-list" id="ttAssigneeList"></div>
      </div>`;
    const input = row.querySelector('#ttAssigneeInput');
    const list = row.querySelector('#ttAssigneeList');
    let chosen = null;
    const render = () => {
      const q = input.value.trim().toLowerCase();
      const items = all.filter(c => !q || c.display.toLowerCase().includes(q)).slice(0, 40);
      list.innerHTML = `<div class="tt-assignee-item${chosen === null ? ' sel' : ''}" data-idx="-1"><i class="fas fa-user-slash"></i> ${escapeHtml(i18n.t('assignee.none'))}</div>`
        + items.map((c, i) => `<div class="tt-assignee-item${chosen && chosen.display === c.display ? ' sel' : ''}" data-idx="${i}"><i class="fas fa-user"></i> ${escapeHtml(c.display)}</div>`).join('');
      list.querySelectorAll('.tt-assignee-item').forEach(el => {
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const idx = parseInt(el.dataset.idx, 10);
          chosen = idx < 0 ? null : items[idx];
          input.value = chosen ? chosen.display : '';
          render();
        });
      });
    };
    render();
    input.addEventListener('input', () => { chosen = null; render(); });
    input.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Enter') { ev.preventDefault(); row.querySelector('#ttAssigneeOk').click(); }
      if (ev.key === 'Escape') { ev.preventDefault(); hideTooltip(); }
    });
    row.querySelector('#ttAssigneeOk').addEventListener('click', (ev) => {
      ev.stopPropagation();
      // Un nome scritto a mano e mai scelto dalla lista viene risolto sul primo che combacia
      // esattamente: evita di inviare al provider una stringa che non corrisponde a nessuno.
      const typed = input.value.trim();
      const target = chosen || (typed ? all.find(c => c.display.toLowerCase() === typed.toLowerCase()) || null : null);
      if (typed && !target) { showToast(i18n.t('assignee.notFound', { name: escapeHtml(typed) }), true); return; }
      hideTooltip();
      applyAssigneeChange(node, target);
    });
    input.focus();
  });
}

// ── cambio sprint dal tooltip (spec TODO 56) ────────────────────────
// I candidati sono le iterazioni del CALENDARIO DEL SUO PROGETTO, già scaricate per le bande
// del righello: mai un elenco globale, perché lo stesso "Sprint 1" esiste in progetti diversi
// con date diverse (stessa regola di findIterationForNode in ado.js).
function iterationCandidates(node) {
  const list = PROJECT_ITERATIONS.get(node.project) || [];
  return list.filter(it => it && it.path);
}
function canEditIteration(node) {
  return typeof providers.forNode(node).patchIteration === 'function' && iterationCandidates(node).length > 0;
}
async function applyIterationChange(node, iteration) {
  const adapter = providers.forNode(node);
  if (typeof adapter.patchIteration !== 'function') return;
  const before = node.iterPath;
  // Il percorso salvato sul nodo è quello COMPLETO del work item (progetto + path relativo),
  // che è la forma in cui i provider lo restituiscono e su cui lavora il filtro Sprint.
  const after = iteration ? `${node.project}\\${iteration.path}` : node.project;
  const write = async (target, iterForWrite) => {
    node.iterPath = target;
    rollupMemo = new Map();
    rebuildView(); // non solo buildLabels: cambiando sprint la riga può entrare/uscire dal filtro Sprint attivo
    await adapter.patchIteration(node.project, node.id, iterForWrite);
    // Il refresh mirato rilegge l'item con il calendario iterazioni: per una User Story senza
    // date proprie, start/finish DERIVANO dallo sprint — quindi la barra si sposta da sola,
    // che è la parte "deve aggiornarsi per mostrare da subito la modifica" della richiesta.
    refreshNodeFromAdo(node.id);
  };
  try {
    await write(after, iteration);
    showToast(iteration
      ? i18n.t('iteration.done', { id: escapeHtml(node.externalKey || `#${node.id}`), sprint: escapeHtml(iteration.name) })
      : i18n.t('iteration.cleared', { id: escapeHtml(node.externalKey || `#${node.id}`) }));
    const beforeIt = iterationCandidates(node).find(it => `${node.project}\\${it.path}` === before) || null;
    pushUndo({
      label: i18n.t('iteration.undoLabel', { id: node.externalKey || `#${node.id}` }),
      undo: () => write(before, beforeIt),
      redo: () => write(after, iteration),
    });
  } catch (err) {
    node.iterPath = before;
    rollupMemo = new Map();
    rebuildView();
    logger.always(`iteration PATCH failed for #${node.id}: ${err.message}`, 'ERROR');
    showToast(i18n.t('iteration.failed', { err: err.message }), true);
  }
}
function wireIterationEditor(tip, node) {
  const row = tip.querySelector('#ttIterationEdit');
  if (!row) return;
  row.addEventListener('click', (e) => {
    e.stopPropagation();
    if (row.dataset.open === '1') return;
    row.dataset.open = '1';
    const all = iterationCandidates(node);
    row.innerHTML = `
      <div class="tt-assignee-box">
        <div class="tt-assignee-input-row">
          <input type="text" class="tt-assignee-input" id="ttIterationInput" autocomplete="off" placeholder="${escapeHtml(i18n.t('iteration.searchPlaceholder'))}">
          <button class="tt-assignee-ok" id="ttIterationOk" title="${escapeHtml(i18n.t('assignee.confirm'))}"><i class="fas fa-check"></i></button>
        </div>
        <div class="tt-assignee-list" id="ttIterationList"></div>
      </div>`;
    const input = row.querySelector('#ttIterationInput');
    const list = row.querySelector('#ttIterationList');
    let chosen = null;
    const render = () => {
      const q = input.value.trim().toLowerCase();
      const items = all.filter(it => !q || it.path.toLowerCase().includes(q)).slice(0, 60);
      list.innerHTML = `<div class="tt-assignee-item${chosen === null ? ' sel' : ''}" data-idx="-1"><i class="fas fa-ban"></i> ${escapeHtml(i18n.t('iteration.none'))}</div>`
        + items.map((it, i) => {
          // Le date accanto al nome sono l'unico modo per distinguere sprint omonimi in
          // sotto-alberi diversi, e per capire se si sta spostando l'item nel passato.
          const dates = it.start && it.finish ? ` <span class="tt-it-dates">${it.start} → ${it.finish}</span>` : '';
          return `<div class="tt-assignee-item${chosen && chosen.path === it.path ? ' sel' : ''}" data-idx="${i}" title="${escapeHtml(it.path)}"><i class="fas fa-calendar-week"></i> ${escapeHtml(it.path)}${dates}</div>`;
        }).join('');
      list.querySelectorAll('.tt-assignee-item').forEach(el => {
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const idx = parseInt(el.dataset.idx, 10);
          chosen = idx < 0 ? null : items[idx];
          input.value = chosen ? chosen.path : '';
          render();
        });
      });
    };
    render();
    input.addEventListener('input', () => { chosen = null; render(); });
    input.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Enter') { ev.preventDefault(); row.querySelector('#ttIterationOk').click(); }
      if (ev.key === 'Escape') { ev.preventDefault(); hideTooltip(); }
    });
    row.querySelector('#ttIterationOk').addEventListener('click', (ev) => {
      ev.stopPropagation();
      const typed = input.value.trim();
      const target = chosen || (typed ? all.find(it => it.path.toLowerCase() === typed.toLowerCase()) || null : null);
      if (typed && !target) { showToast(i18n.t('iteration.notFound', { name: escapeHtml(typed) }), true); return; }
      hideTooltip();
      applyIterationChange(node, target);
    });
    input.focus();
  });
}

// ── cambio stato dal tooltip (spec TODO 57) ─────────────────────────
// Gli stati ammessi arrivano dal provider (dipendono dal processo del progetto e dal tipo di
// work item), non dai dati già caricati. La lista viene richiesta alla prima apertura
// dell'editor e memoizzata; se la chiamata fallisce si ripiega sugli stati osservati nei dati
// dello stesso tipo — meglio una lista imperfetta che nessuna scelta.
const statesCacheByKey = new Map(); // "project::type" → Promise<[{name,color?}]>
function statesForNode(node) {
  const adapter = providers.forNode(node);
  const key = `${node.provider}::${node.project}::${node.type}`;
  if (!statesCacheByKey.has(key)) {
    const fallback = () => [...new Set(ALL_NODES.filter(n => n.provider === node.provider && n.type === node.type && n.state).map(n => n.state))]
      .sort().map(name => ({ name }));
    const p = (typeof adapter.fetchStates === 'function'
      ? adapter.fetchStates(node.project, node.type, node.id).then(list => (list && list.length ? list : fallback()))
      : Promise.resolve(fallback())
    ).catch(err => { logger.debug(`fetchStates failed for ${key}: ${err.message}`, 'API_DEBUG'); return fallback(); });
    statesCacheByKey.set(key, p);
  }
  return statesCacheByKey.get(key);
}
async function applyStateChange(node, state) {
  const adapter = providers.forNode(node);
  if (typeof adapter.patchState !== 'function' || !state || state === node.state) return;
  const before = node.state;
  const write = async (target) => {
    node.state = target;
    rollupMemo = new Map();
    // buildLabels + invalidate sono dentro rebuildView: aggiornano insieme la pastiglia di
    // stato nella sidebar e la striscia colorata sulla barra (entrambe da stateColor()).
    // Serve rebuildView e non il solo ridisegno perché con un filtro Stato attivo la riga
    // può uscire dalla vista.
    rebuildView();
    await adapter.patchState(node.project, node.id, target);
    refreshNodeFromAdo(node.id);
  };
  try {
    await write(state);
    showToast(i18n.t('state.done', { id: escapeHtml(node.externalKey || `#${node.id}`), state: escapeHtml(state) }));
    pushUndo({
      label: i18n.t('state.undoLabel', { id: node.externalKey || `#${node.id}` }),
      undo: () => write(before),
      redo: () => write(state),
    });
  } catch (err) {
    node.state = before;
    rollupMemo = new Map();
    rebuildView();
    logger.always(`state PATCH failed for #${node.id}: ${err.message}`, 'ERROR');
    showToast(i18n.t('state.failed', { err: err.message }), true);
  }
}
function wireStateEditor(tip, node) {
  const row = tip.querySelector('#ttStateEdit');
  if (!row) return;
  row.addEventListener('click', (e) => {
    e.stopPropagation();
    if (row.dataset.open === '1') return;
    row.dataset.open = '1';
    row.innerHTML = `
      <div class="tt-assignee-box">
        <div class="tt-assignee-input-row">
          <input type="text" class="tt-assignee-input" id="ttStateInput" autocomplete="off" placeholder="${escapeHtml(i18n.t('state.searchPlaceholder'))}">
          <button class="tt-assignee-ok" id="ttStateOk" title="${escapeHtml(i18n.t('assignee.confirm'))}"><i class="fas fa-check"></i></button>
        </div>
        <div class="tt-assignee-list" id="ttStateList"><div class="tt-assignee-item"><i class="fas fa-spinner fa-spin"></i> ${escapeHtml(i18n.t('state.loading'))}</div></div>
      </div>`;
    const input = row.querySelector('#ttStateInput');
    const list = row.querySelector('#ttStateList');
    let all = [], chosen = null;
    const render = () => {
      const q = input.value.trim().toLowerCase();
      const items = all.filter(st => !q || st.name.toLowerCase().includes(q));
      list.innerHTML = items.map((st, i) => {
        const col = st.color || stateColor(st.name);
        const current = st.name === node.state ? ' <span class="tt-it-dates">•</span>' : '';
        return `<div class="tt-assignee-item${chosen && chosen.name === st.name ? ' sel' : ''}" data-idx="${i}"><span class="tt-state-dot" style="background:${col}"></span> ${escapeHtml(st.name)}${current}</div>`;
      }).join('') || `<div class="tt-assignee-item">${escapeHtml(i18n.t('state.empty'))}</div>`;
      list.querySelectorAll('.tt-assignee-item[data-idx]').forEach(el => {
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          chosen = items[parseInt(el.dataset.idx, 10)];
          input.value = chosen ? chosen.name : '';
          render();
        });
      });
    };
    statesForNode(node).then(list2 => { all = list2 || []; render(); });
    input.addEventListener('input', () => { chosen = null; render(); });
    input.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Enter') { ev.preventDefault(); row.querySelector('#ttStateOk').click(); }
      if (ev.key === 'Escape') { ev.preventDefault(); hideTooltip(); }
    });
    row.querySelector('#ttStateOk').addEventListener('click', (ev) => {
      ev.stopPropagation();
      const typed = input.value.trim();
      const target = chosen || (typed ? all.find(st => st.name.toLowerCase() === typed.toLowerCase()) || null : null);
      if (!target) { showToast(i18n.t('state.notFound', { name: escapeHtml(typed) }), true); return; }
      hideTooltip();
      applyStateChange(node, target.name);
    });
    input.focus();
  });
}

function annotationsHtml(list) {
  if (!list.length) return '';
  const rows = list.map(a => `
    <div class="tt-note">
      <i class="fas ${a.icon}" style="color:${a.color}"></i>
      <div><b>${a.title}</b> ${a.body}</div>
    </div>`).join('');
  return `<div class="tt-notes">
    <div class="tt-notes-label"><i class="fas fa-circle-info"></i> ${i18n.t('tt.notesLabel')}</div>
    ${rows}
  </div>`;
}

// Marks drawn OUTSIDE the bar body (the red overrun hatch and its warning triangle, the
// dashed target range past the finish, the baseline ghost peeking out on either side) sit
// beyond hitTest()'s x-range, so hovering them used to hit nothing at all — precisely the
// spots the user could not identify. Returns the single annotation under the cursor, or
// null. Only ever consulted when hitTest() itself found no bar, so the main tooltip always
// wins where the two could overlap.
function hitTestAnnotation(mouseX, mouseY) {
  const dayW = state.DAY_W * state.zoom;
  for (let i = 0; i < visRows.length; i++) {
    const y = state.HEADER_H + i * state.TRACK_H - scrollY;
    if (mouseY < y + 4 || mouseY > y + state.TRACK_H - 4) continue;
    const node = TREE.byId.get(visRows[i].id);
    if (!node) return null;
    const r = computeRollup(visRows[i].id);
    if (!r.start) return null;
    const v = barVisualState(node, r);
    const anns = barAnnotations(node, r, v);
    const pick = key => anns.find(a => a.key === key) || null;
    const barEnd = dateToX(v.effFinish) + dayW;

    if (v.isOverrun && mouseX >= barEnd && mouseX <= dateToX(TODAY)) return pick('overrun');
    if (r.target && !v.finishFromTarget && mouseX >= barEnd && mouseX <= dateToX(r.target) + dayW) return pick('target');
    if (v.baseline) {
      const bx0 = dateToX(v.baseline.rawStart), bx1 = dateToX(v.baselineFinish) + dayW;
      if (mouseX >= bx0 && mouseX <= bx1) return pick('baseline');
    }
    return null; // the row under the cursor has no annotation at this x
  }
  return null;
}

// ── dipendenze: quale freccia sta sotto il cursore (spec TODO 52) ───
// Popolato ad ogni renderTracks(); ogni voce è {predId, succId, pts:[[x,y],...]} in
// coordinate canvas correnti — quindi già valido per il confronto col puntatore, senza
// ricalcolare nulla.
let depConnectors = [];
let hoveredDep = null;
function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = x1 + t * dx, cy = y1 + t * dy;
  return Math.hypot(px - cx, py - cy);
}
const DEP_HIT_PX = 6; // tolleranza: una linea da 1,5px va presa senza dover essere chirurgici
function hitTestDependency(mouseX, mouseY) {
  let best = null, bestD = DEP_HIT_PX;
  depConnectors.forEach(c => {
    for (let k = 1; k < c.pts.length; k++) {
      const d = distToSegment(mouseX, mouseY, c.pts[k - 1][0], c.pts[k - 1][1], c.pts[k][0], c.pts[k][1]);
      if (d < bestD) { bestD = d; best = c; }
    }
  });
  return best;
}
// La spiegazione mostrata al passaggio sulla freccia: chi deve finire prima di chi, con i
// titoli veri dei due elementi (l'informazione che la linea da sola non può dare).
function dependencyHint(conn) {
  const pred = TREE.byId.get(conn.predId), succ = TREE.byId.get(conn.succId);
  const label = n => n ? `${escapeHtml(n.externalKey || '#' + n.id)} ${escapeHtml(n.title || '')}` : '—';
  // Il tipo (spec TODO 53). Oggi è sempre e solo finish-to-start: è l'unico che l'app crea
  // ed è la semantica dei link nativi su cui si appoggia (Predecessore/Successore su Azure
  // DevOps, "Blocks" su Jira). Va detto esplicitamente invece di lasciarlo intuire dalla
  // forma della freccia — se un giorno se ne supporterà un altro, questo è il punto in cui
  // leggere il tipo reale dal link invece di darlo per scontato.
  const providerName = pred ? (providers.forNode(pred).displayName || pred.provider) : '';
  return {
    key: `dep:${conn.predId}:${conn.succId}`,
    icon: 'fa-diagram-project', color: '#f59e0b',
    title: i18n.t('dep.hintTitle'),
    body: i18n.t('dep.hintBody', { pred: label(pred), succ: label(succ) })
      + `<div class="ah-meta"><i class="fas fa-link"></i> ${i18n.t('dep.typeFs')}${providerName ? ` · ${escapeHtml(providerName)}` : ''}</div>`
      + `<div class="ah-meta"><i class="fas fa-arrows-left-right-to-line"></i> ${i18n.t('dep.clickToJump')}</div>`
  };
}

// ── salto animato tra i due capi di una dipendenza (spec TODO 53) ───
// Cliccando una freccia la vista si sposta sull'ALTRO elemento collegato; ricliccando torna
// indietro. Serve a leggere una catena di dipendenze senza cercare a mano dove sia finito il
// predecessore, che tipicamente è fuori schermo (è il motivo per cui la freccia esce dal
// bordo e sembra non portare da nessuna parte).
let depJump = null;      // { predId, succId, at: 'pred'|'succ' } — su quale capo siamo ora
let viewportAnim = null; // handle dell'animazione in corso (una sola alla volta)
// easeOutBack: supera leggermente il bersaglio e rientra — è il "rimbalzo" chiesto, e serve
// anche a far capire che la vista si è spostata invece di essere semplicemente cambiata.
function easeOutBack(t) {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}
function animateViewportTo(targetOffsetX, targetScrollY, duration = 520) {
  if (viewportAnim) cancelAnimationFrame(viewportAnim);
  const fromX = state.offsetX, fromY = scrollY;
  const maxScroll = Math.max(0, visRows.length * state.TRACK_H - (trC.height - state.HEADER_H));
  const toX = Math.max(0, targetOffsetX);
  const toY = Math.max(0, Math.min(targetScrollY, maxScroll));
  if (Math.abs(toX - fromX) < 1 && Math.abs(toY - fromY) < 1) return;
  const t0 = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - t0) / duration);
    const e = easeOutBack(t);
    state.offsetX = Math.max(0, fromX + (toX - fromX) * e);
    scrollY = Math.max(0, fromY + (toY - fromY) * e);
    $('labelsInner').scrollTop = scrollY;
    invalidate();
    if (t < 1) { viewportAnim = requestAnimationFrame(step); }
    else { viewportAnim = null; saveViewportPosition(); }
  };
  viewportAnim = requestAnimationFrame(step);
}
// Porta in vista la barra di un elemento: centrata in orizzontale, a un terzo dall'alto in
// verticale (più leggibile di "esattamente al centro", che nasconde il contesto sopra).
function focusNodeInViewport(id) {
  const idx = visRows.findIndex(r => r.id === id);
  if (idx < 0) return false;
  const r = computeRollup(id);
  if (!r.start) return false;
  const dayW = state.DAY_W * state.zoom;
  const startX = diffDays(TIMELINE_START, r.start) * dayW;
  animateViewportTo(startX - area.clientWidth / 2, idx * state.TRACK_H - (trC.height - state.HEADER_H) / 3);
  return true;
}
function jumpAlongDependency(conn) {
  const sameLink = depJump && depJump.predId === conn.predId && depJump.succId === conn.succId;
  // Primo click: si va sul capo OPPOSTO a quello da cui si è partiti. La freccia entra nel
  // successore, quindi cliccandola si vuole quasi sempre vedere il predecessore.
  const goTo = (sameLink && depJump.at === 'pred') ? conn.succId : conn.predId;
  if (!focusNodeInViewport(goTo)) {
    // L'altro capo esiste ma non è tra le righe visibili (nascosto da un filtro o da un
    // genitore collassato): dirlo, invece di non far succedere nulla al click.
    showToast(i18n.t('dep.jumpNotVisible'), true);
    return;
  }
  depJump = { predId: conn.predId, succId: conn.succId, at: goTo === conn.predId ? 'pred' : 'succ' };
  const n = TREE.byId.get(goTo);
  if (n) showToast(i18n.t('dep.jumped', { id: escapeHtml(n.externalKey || `#${n.id}`), title: escapeHtml((n.title || '').slice(0, 60)) }));
}

let annHintTimer = null;
function showAnnotationHint(ann, clientX, clientY) {
  if (!ann) { hideAnnotationHint(); return; }
  const el = $('annHint');
  // Rebuild only when the hint actually changes content — mousemove fires per pixel and
  // reassigning innerHTML every time would make the text visibly flicker as it follows the
  // cursor (same reasoning as the main tooltip's hitChanged guard).
  const sig = ann.key + '|' + ann.body;
  if (el.dataset.sig !== sig || el.style.display === 'none') {
    el.dataset.sig = sig;
    el.innerHTML = `<div class="ah-title"><i class="fas ${ann.icon}" style="color:${ann.color}"></i> ${ann.title}</div><div class="ah-body">${ann.body}</div>`;
  }
  el.style.cssText = 'display:block;left:-9999px;top:-9999px;';
  const w = el.offsetWidth, h = el.offsetHeight;
  const vw = window.innerWidth, vh = window.innerHeight;
  el.style.left = Math.max(8, Math.min(clientX + 16, vw - w - 12)) + 'px';
  el.style.top = (clientY + h + 24 > vh ? Math.max(8, clientY - h - 14) : clientY + 18) + 'px';
}
function hideAnnotationHint() {
  clearTimeout(annHintTimer);
  const el = $('annHint');
  if (el) el.style.display = 'none';
}

// One label/value pair in the tabular info block — returns '' (renders nothing) when the
// value is empty, so absent fields (no Target, no assignee, ...) don't leave a stray row.
function ttRow(icon, label, value, color) {
  if (value == null || value === '') return '';
  return `<div class="tk"><i class="fas ${icon}"></i> ${label}</div><div class="tv"${color ? ` style="color:${color}"` : ''}>${value}</div>`;
}

// ── attachments (lazy per-item fetch, spec v1.7.2) ──────────────────
const attachmentsCache = new Map(); // id -> attachment[] | Promise<attachment[]>
function getAttachments(node) {
  const id = node.id;
  if (attachmentsCache.has(id)) {
    const cached = attachmentsCache.get(id);
    return Array.isArray(cached) ? Promise.resolve(cached) : cached;
  }
  const p = providers.forNode(node).fetchAttachments(id)
    .then(list => { attachmentsCache.set(id, list); return list; })
    .catch(err => { attachmentsCache.delete(id); throw err; });
  attachmentsCache.set(id, p);
  return p;
}
function renderAttachmentsHtml(list) {
  if (!list || !list.length) return '';
  const items = list.map(a => {
    const icon = a.isImage ? 'fa-file-image' : 'fa-file';
    const cls = a.isImage ? 'tt-attachment tt-attachment-img' : 'tt-attachment';
    return `<span class="${cls}" data-url="${escapeHtml(a.url)}" title="${escapeHtml(a.name)}"><i class="fas ${icon}"></i><span class="tt-attachment-name">${escapeHtml(a.name)}</span></span>`;
  }).join('');
  return `<div class="tt-attachments"><div class="tt-attachments-label"><i class="fas fa-paperclip"></i> ${i18n.t('tt.attachments')} (${list.length})</div><div class="tt-attachments-list">${items}</div></div>`;
}
// Hover-preview popup for image attachments: fetches (and caches, sharing the same
// authenticated-asset cache as description images) the file and shows it near the
// filename chip. Non-interactive (pointer-events:none) — it's a glance-and-go preview,
// not something to scroll/click into like the main tooltip.
let attachmentPreviewHideTimer = null;
function wireAttachmentHovers(container) {
  const preview = $('attachmentPreview');
  container.querySelectorAll('.tt-attachment-img').forEach(el => {
    el.addEventListener('mouseenter', () => {
      clearTimeout(attachmentPreviewHideTimer);
      const url = el.getAttribute('data-url');
      preview.innerHTML = '<div class="ap-status"><i class="fas fa-spinner fa-spin"></i> Caricamento...</div>';
      const rect = el.getBoundingClientRect();
      preview.style.cssText = 'display:block;left:-9999px;top:-9999px;';
      const vw = window.innerWidth, vh = window.innerHeight;
      resolveAdoAsset(url).then(dataUrl => {
        preview.innerHTML = `<img src="${dataUrl}" alt="">`;
        const pw = preview.offsetWidth, ph = preview.offsetHeight;
        let px2 = Math.min(rect.left, vw - pw - 12);
        let py2 = rect.top - ph - 10;
        if (py2 < 8) py2 = Math.min(rect.bottom + 10, vh - ph - 12);
        preview.style.left = Math.max(8, px2) + 'px';
        preview.style.top = Math.max(8, py2) + 'px';
      }).catch(err => {
        preview.innerHTML = '<div class="ap-status"><i class="fas fa-triangle-exclamation"></i> Anteprima non disponibile</div>';
        logger.debug(`attachment preview failed: ${err.message}`, 'API_DEBUG');
      });
      const pw0 = preview.offsetWidth || 220, ph0 = preview.offsetHeight || 60;
      preview.style.left = Math.max(8, Math.min(rect.left, vw - pw0 - 12)) + 'px';
      preview.style.top = Math.max(8, rect.top - ph0 - 10) + 'px';
    });
    el.addEventListener('mouseleave', () => {
      attachmentPreviewHideTimer = setTimeout(() => { preview.style.display = 'none'; }, 150);
    });
  });
}
// One-time setup for the shared preview popup itself (called once from init(), NOT from
// wireAttachmentHovers — that runs on every tooltip render and would otherwise stack
// duplicate listeners on this single persistent element).
function setupAttachmentPreview() {
  const preview = $('attachmentPreview');
  preview.addEventListener('mouseenter', () => clearTimeout(attachmentPreviewHideTimer));
  preview.addEventListener('mouseleave', () => { preview.style.display = 'none'; });
}
function showTooltip(i, px, py) {
  const node = TREE.byId.get(visRows[i].id);
  const r = computeRollup(visRows[i].id);
  const tip = $('tooltip');
  const c = usAccentColor(node); // #id badge chip: same contrast treatment as the sidebar
  const sc = stateColor(node.state);
  const isContainer = node.type !== 'User Story' && node.type !== 'Task';
  const sprintStr = iterationLeaf(node.iterPath) || node.iterPath || '';
  const agg = computeTaskAgg(node.id);
  const prog = getEffortProgress(node);

  const canEditAssignee = typeof providers.forNode(node).patchAssignee === 'function';
  const canEditIter = canEditIteration(node);
  const canEditState = typeof providers.forNode(node).patchState === 'function';
  const rows = [
    ttRow('fa-calendar-day', i18n.t('tt.start'), r.start),
    ttRow('fa-flag-checkered', i18n.t('tt.finish'), r.finish),
    ttRow('fa-gem', i18n.t('tt.target'), r.target),
    // Riga stato (spec TODO 57): compare come riga modificabile solo dove il provider sa
    // scriverla; il badge colorato in testa resta comunque il riassunto visivo.
    canEditState
      ? `<div class="tk"><i class="fas fa-bullseye"></i> ${i18n.t('tt.state')}</div><div class="tv tt-assignee-cell" id="ttStateEdit" title="${escapeHtml(i18n.t('state.editTitle'))}"><span class="tt-state-dot" style="background:${sc}"></span> ${escapeHtml(node.state)} <i class="fas fa-pen tt-assignee-pen"></i></div>`
      : '',
    // Riga sprint: editor se il provider sa scriverla E il progetto ha un calendario
    // iterazioni da cui scegliere (spec TODO 56).
    canEditIter
      ? `<div class="tk"><i class="fas fa-calendar-week"></i> ${i18n.t('tt.sprint')}</div><div class="tv tt-assignee-cell" id="ttIterationEdit" title="${escapeHtml(i18n.t('iteration.editTitle'))}">${sprintStr ? escapeHtml(sprintStr) : `<span class="tt-unassigned">${escapeHtml(i18n.t('iteration.none'))}</span>`} <i class="fas fa-pen tt-assignee-pen"></i></div>`
      : ttRow('fa-calendar-week', i18n.t('tt.sprint'), escapeHtml(sprintStr)),
    // Riga assegnatario: cliccabile solo se il provider di QUESTO nodo sa scriverla
    // (feature detection come per setDependency), altrimenti resta la riga informativa.
    canEditAssignee
      ? `<div class="tk"><i class="fas fa-user"></i> ${i18n.t('tt.assignee')}</div><div class="tv tt-assignee-cell" id="ttAssigneeEdit" title="${escapeHtml(i18n.t('assignee.editTitle'))}">${node.assignee && node.assignee !== '—' ? escapeHtml(node.assignee) : `<span class="tt-unassigned">${escapeHtml(i18n.t('assignee.none'))}</span>`} <i class="fas fa-pen tt-assignee-pen"></i></div>`
      : ttRow('fa-user', i18n.t('tt.assignee'), node.assignee && node.assignee !== '—' ? escapeHtml(node.assignee) : ''),
    ttRow('fa-clock', i18n.t('tt.effort'), r.effort ? `${r.effort}h` : ''),
  ];
  if (agg && agg.count > 0) {
    const completedColor = prog ? (prog.ratio > 1 ? '#ef4444' : prog.ratio >= 0.75 ? '#f59e0b' : '#22c55e') : null;
    rows.push(ttRow('fa-ruler-combined', i18n.t('tt.taskEffortCascade'), `${agg.effort ? Math.round(agg.effort * 10) / 10 + 'h' : '—'} · ${agg.count} task`));
    rows.push(ttRow('fa-receipt', i18n.t('tt.completed'), `${Math.round(agg.completed * 10) / 10}h`, completedColor));
  }
  Object.entries(node.custom || {}).forEach(([rn, val]) => {
    rows.push(ttRow('fa-puzzle-piece', escapeHtml(customFieldsMeta[rn] || rn), escapeHtml(val)));
  });

  let descHtml = node.description
    ? sanitizeHtml(looksLikeHtml(node.description) ? node.description : markdownToHtml(node.description))
    : '';
  // ADO-hosted <img> need an authenticated fetch — defer their src so the browser never
  // fires an unauthenticated request first (see deferAdoImages/hydrateAdoImages above).
  if (descHtml) descHtml = deferAdoImages(descHtml);

  // Tags this render with the node it belongs to, so the async attachments fetch below
  // can tell whether its result is still relevant by the time it resolves (the user may
  // have moved on to a different bar in the meantime).
  tip.dataset.nodeId = String(node.id);

  tip.innerHTML = `
    <div class="tt-head">
      <div class="tt-badges">
        <span class="tt-badge" style="background:${c}22;color:${c}">${escapeHtml(node.externalKey || `#${node.id}`)}</span>
        <span class="tt-badge" style="background:${sc}22;color:${sc}">${escapeHtml(node.state)}</span>
        <span class="tt-badge" style="background:var(--border);color:var(--muted)">${typeIconHtml(node.type)} ${escapeHtml(node.type)}</span>
      </div>
      <div class="tt-title">${escapeHtml(node.title)}</div>
      <div class="tt-project"><i class="fas fa-folder"></i> ${escapeHtml(node.project)}</div>
      ${isContainer ? `<div class="tt-agg-note"><i class="fas fa-chart-gantt"></i> ${i18n.t('tt.aggregatedBar')}</div>` : ''}
    </div>
    ${descHtml ? `<div class="tt-desc-wrap"><div class="tt-desc">${descHtml}</div></div>` : ''}
    <div class="tt-table">${rows.join('')}</div>
    ${annotationsHtml(barAnnotations(node, r))}
    <div class="tt-attachments-slot"></div>
    <div class="tt-deps-row" style="padding:6px 14px 10px;font-size:12px;color:var(--muted);cursor:pointer" id="ttDepsRow">
      <i class="fas fa-diagram-project"></i>
      ${(node.predecessors || []).length
        ? i18n.t('dep.countSummary', { count: node.predecessors.length })
        : i18n.t('dep.noneSummary')}
      <span style="color:var(--blue);margin-left:4px">${i18n.t('dep.manage')}</span>
    </div>
  `;
  tip.querySelector('#ttDepsRow').addEventListener('click', (e) => { e.stopPropagation(); openDependencyModal(node); });
  wireAssigneeEditor(tip, node); // spec TODO 52
  wireIterationEditor(tip, node); // spec TODO 56
  wireStateEditor(tip, node); // spec TODO 57

  // Links surviving sanitizeHtml still shouldn't navigate the webview itself — route them
  // through the same system-browser opener as every other link in the app.
  tip.querySelectorAll('.tt-desc a[href]').forEach(a => {
    a.addEventListener('click', (e) => { e.preventDefault(); openExternal(a.getAttribute('href')); });
  });

  hydrateAdoImages(tip.querySelector('.tt-desc'));

  const nodeIdAtRender = node.id;
  getAttachments(node).then(list => {
    if (tip.dataset.nodeId !== String(nodeIdAtRender)) return; // hovered elsewhere meanwhile
    const slot = tip.querySelector('.tt-attachments-slot');
    if (!slot || !list.length) return;
    slot.innerHTML = renderAttachmentsHtml(list);
    wireAttachmentHovers(slot);
  }).catch(err => logger.debug(`attachments fetch failed for #${nodeIdAtRender}: ${err.message}`, 'API_DEBUG'));

  tip.style.cssText = 'display:block;left:-9999px;top:-9999px;';
  const tw = tip.offsetWidth, th = tip.offsetHeight;

  const areaRect = area.getBoundingClientRect();
  const dayW = state.DAY_W * state.zoom;
  // La fine EFFETTIVA, con lo stesso fallback di renderTracks()/hitTest() (spec TODO 42).
  // Prima si usava `r.finish` grezzo: per una barra senza data di fine (segnaposto di 7
  // giorni, o barra che arriva alla target) `dateToX(null)` non produce NaN ma un x
  // enormemente negativo — `new Date(null)` è il 1970, non una data non valida — quindi il
  // tooltip veniva posizionato centinaia di migliaia di pixel a sinistra della finestra:
  // aperto, ma invisibile. Erano 1.577 elementi su 12.246 nel dataset reale dell'utente.
  const ttFinish = r.finish || r.target || addDays(r.start, 7);
  const barLeft = areaRect.left + Math.max(0, dateToX(r.start));
  const barRight = areaRect.left + Math.min(areaRect.width, dateToX(ttFinish) + dayW);
  const barCenterY = areaRect.top + state.HEADER_H + i * state.TRACK_H - scrollY + state.TRACK_H / 2;
  const vw = window.innerWidth, vh = window.innerHeight;

  let tx;
  if (vw - barRight >= tw + 20) tx = barRight + 12;
  else if (barLeft >= tw + 20) tx = barLeft - tw - 12;
  else tx = vw - tw - 16;

  // Spec TODO 59: il limite inferiore era 56px, quindi un tooltip più alto della finestra
  // partiva comunque da lì e sfondava il bordo inferiore, con le ultime righe irraggiungibili.
  // Ora il riquadro non supera mai l'altezza utile (max-height in CSS + scroll interno) e la
  // posizione viene comunque bloccata dentro la finestra.
  let ty = barCenterY - th / 2;
  ty = Math.max(8, Math.min(vh - th - 12, ty));

  tip.style.left = tx + 'px';
  tip.style.top = ty + 'px';
}
function hideTooltip() { clearTimeout(tooltipHideTimer); $('tooltip').style.display = 'none'; }
// The tooltip is interactive (pointer-events:auto, spec v1.7.2) so the user can scroll a
// long description or click a link — but the mouse has to cross a real gap of empty
// canvas between the bar and the tooltip's rendered position to get there, and a naive
// "hide the instant hitTest comes back empty" would close it mid-crossing before the
// cursor ever arrives. A short grace timer bridges that gap: hiding is scheduled, not
// immediate, and cancelled if the cursor lands back on a bar OR enters the tooltip itself.
let tooltipHideTimer = null;
function scheduleHideTooltip() {
  clearTimeout(tooltipHideTimer);
  tooltipHideTimer = setTimeout(hideTooltip, 300);
}
function cancelHideTooltip() { clearTimeout(tooltipHideTimer); }
function setupTooltipInteractivity() {
  const tip = $('tooltip');
  tip.addEventListener('mouseenter', cancelHideTooltip);
  tip.addEventListener('mouseleave', scheduleHideTooltip);
  // Click outside the (now-interactive) tooltip closes it — same pattern as the dropdown
  // click-outside handlers elsewhere in the app.
  document.addEventListener('click', (e) => {
    if (tip.style.display !== 'none' && !tip.contains(e.target)) hideTooltip();
  });
}

// ── drag-to-edit (start/finish/target) on leaf User Story bars ─────
// Container bars are read-only roll-ups: edits would be lost at the next recompute.
const EDGE_PX = 7, TARGET_HIT_PX = 10;
function getBarGeom(i) {
  const row = visRows[i];
  const node = TREE.byId.get(row.id);
  if (!node) return null;
  const r = computeRollup(row.id);
  // Spec TODO 58: prima si usciva quando mancava la data di fine, quindi una barra
  // segnaposto (solo start, disegnata tratteggiata su 7 giorni) non aveva NESSUNA regione di
  // trascinamento: non si poteva né spostare né chiudere. Ora la geometria usa la stessa
  // fine effettiva con cui la barra viene disegnata (renderTracks/hitTest), e chi la usa
  // sa dal flag se quella fine è reale o fabbricata.
  if (!r.start) return null;
  const isFallbackFinish = !r.finish && !r.target;
  const effFinish = r.finish || r.target || addDays(r.start, 7);
  const dayW = state.DAY_W * state.zoom;
  const x0 = dateToX(r.start);
  const x1 = dateToX(effFinish) + dayW;
  const y = state.HEADER_H + i * state.TRACK_H - scrollY;
  return { node, r, x0, x1, y, dayW, effFinish, isFallbackFinish, isContainer: node.type !== 'User Story' && node.type !== 'Task' };
}
function getBarRegionAt(mx, my) {
  for (let i = 0; i < visRows.length; i++) {
    const g = getBarGeom(i);
    if (!g) continue;
    const { node, r, x0, x1, y, dayW, isContainer } = g;
    if (my < y + 4 || my > y + state.TRACK_H - 4) continue;
    if (isContainer) {
      if (mx >= x0 && mx <= x1) return { i, node, r, region: 'readonly' };
      continue;
    }
    // Target diamond wins the hit test: narrower and may sit on top of the bar itself
    if (r.target) {
      const xt = dateToX(r.target) + dayW;
      if (mx >= xt - TARGET_HIT_PX && mx <= xt + TARGET_HIT_PX) return { i, node, r, region: 'target' };
    }
    if (mx < x0 - EDGE_PX || mx > x1 + EDGE_PX) continue;
    if (mx <= x0 + EDGE_PX) return { i, node, r, region: 'resize-start', g };
    if (mx >= x1 - EDGE_PX) return { i, node, r, region: 'resize-finish', g };
    return { i, node, r, region: 'move', g };
  }
  return null;
}
// ── undo/redo (spec TODO 44) ──────────────────────────────────────────
// A generic stack of {label, undo, redo} entries, each pair of closures capturing whatever
// before/after values THAT specific write needs to reverse/reapply itself — deliberately not
// a single generic "field diff" mechanism, since different write kinds (dates, title, bulk
// shift, dependency link) have different shapes and some (bulk shift) need to touch several
// nodes as one atomic undo step, not one entry per node.
const UNDO_STACK_MAX = 30;
let undoStack = [];
let redoStack = [];
function pushUndo(entry) {
  undoStack.push(entry);
  if (undoStack.length > UNDO_STACK_MAX) undoStack.shift();
  redoStack = []; // a fresh action invalidates whatever could have been redone — standard editor convention
}
async function performUndo() {
  const entry = undoStack.pop();
  if (!entry) { showToast(i18n.t('undo.nothing')); return; }
  try {
    await entry.undo();
    redoStack.push(entry);
    showToast(i18n.t('undo.doneToast', { label: entry.label }));
  } catch (err) {
    logger.always(`undo failed (${entry.label}): ${err.message}`, 'ERROR');
    showToast(i18n.t('undo.failedToast', { err: err.message }), true);
  }
}
async function performRedo() {
  const entry = redoStack.pop();
  if (!entry) { showToast(i18n.t('undo.nothingRedo')); return; }
  try {
    await entry.redo();
    undoStack.push(entry);
    showToast(i18n.t('undo.redoneToast', { label: entry.label }));
  } catch (err) {
    logger.always(`redo failed (${entry.label}): ${err.message}`, 'ERROR');
    showToast(i18n.t('undo.failedToast', { err: err.message }), true);
  }
}

async function commitBarDrag(drag) {
  const node = TREE.byId.get(drag.id);
  if (!node) return;
  // Un rilascio senza spostamento è un no-op OVUNQUE tranne che sul bordo destro di una
  // barra segnaposto, dove significa "confermo questa data come fine" (spec TODO 58).
  const confirmsFallbackFinish = drag.isFallback && drag.region === 'resize-finish';
  if (!drag.moved && !confirmsFallbackFinish) return;
  if (confirmsFallbackFinish && !node.rawFinish) {
    // Nessun movimento: la fine da scrivere è quella fabbricata su cui la barra era disegnata.
    node.rawFinish = drag.origFinish;
    rollupMemo = new Map();
    invalidate();
  }
  // PATCH only the fields the drag region actually changed (spec §6.4)
  const fields = {};
  // Su una barra senza data di fine, spostare significa spostare la SOLA data di inizio:
  // includere `finish: null` non sposterebbe niente e rischierebbe di scrivere un campo
  // vuoto sul provider.
  if (drag.region === 'move') { fields.start = node.rawStart; if (node.rawFinish) fields.finish = node.rawFinish; }
  else if (drag.region === 'resize-start') fields.start = node.rawStart;
  else if (drag.region === 'resize-finish') fields.finish = node.rawFinish;
  else if (drag.region === 'target') fields.target = node.rawTarget;
  if (!Object.keys(fields).length) return;
  const before = {};
  if (fields.start !== undefined) before.start = drag.origStart;
  if (fields.finish !== undefined) before.finish = drag.origFinish;
  if (fields.target !== undefined) before.target = drag.origTarget;
  try {
    await providers.forNode(node).patchDates(node.project, node.id, fields);
    storage.touchCache(ALL_NODES);
    showToast(i18n.t('toast.itemUpdated', { id: node.id, provider: providers.forNode(node).displayName }));
    logger.always(`work item #${node.id} dates updated (${drag.region})`);
    refreshNodeFromAdo(node.id);
    pushUndo({
      label: i18n.t('undo.dateChange', { id: node.id }),
      undo: async () => {
        await providers.forNode(node).patchDates(node.project, node.id, before);
        if (before.start !== undefined) node.rawStart = before.start;
        if (before.finish !== undefined) node.rawFinish = before.finish;
        if (before.target !== undefined) node.rawTarget = before.target;
        rollupMemo = new Map(); invalidate();
        refreshNodeFromAdo(node.id);
      },
      redo: async () => {
        await providers.forNode(node).patchDates(node.project, node.id, fields);
        if (fields.start !== undefined) node.rawStart = fields.start;
        if (fields.finish !== undefined) node.rawFinish = fields.finish;
        if (fields.target !== undefined) node.rawTarget = fields.target;
        rollupMemo = new Map(); invalidate();
        refreshNodeFromAdo(node.id);
      }
    });
  } catch (err) {
    // optimistic rollback: write failed (e.g. PAT without Read & Write scope)
    node.rawStart = drag.origStart;
    node.rawFinish = drag.origFinish;
    node.rawTarget = drag.origTarget;
    rollupMemo = new Map();
    invalidate();
    logger.always(`PATCH failed for #${node.id}: ${err.message}`, 'ERROR');
    showToast(i18n.t('toast.dragFailed', { id: node.id, err: err.message }), true);
  }
}

// ── mouse interactions ──────────────────────────────────────────────
let isPanning = false, panStartX = 0, panOffsetStart = 0;
let scrollPanStart = 0, scrollYStart = 0, isScrollPanning = false;
let barDrag = null;

function scrollTracksBy(deltaY) {
  hideTooltip(); // spec TODO 8.4 — covers both the canvas and the sidebar's own wheel listener
  hideAnnotationHint();
  scrollY = Math.max(0, scrollY + deltaY);
  const maxScroll = Math.max(0, visRows.length * state.TRACK_H - (trC.height - state.HEADER_H));
  scrollY = Math.min(scrollY, maxScroll);
  $('labelsInner').scrollTop = scrollY;
  invalidate();
}

function setupCanvasEvents() {
  uiC.addEventListener('mousemove', e => {
    const rect = uiC.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    $('sbDate').innerHTML = `<b>${xToDate(mx)}</b>`;

    if (barDrag) {
      const dayW = state.DAY_W * state.zoom;
      const deltaDays = Math.round((e.clientX - barDrag.startClientX) / dayW);
      const node = TREE.byId.get(barDrag.id);
      if (node) {
        if (barDrag.region === 'move') {
          node.rawStart = addDays(barDrag.origStart, deltaDays);
          // Solo se una fine reale esiste: su una barra segnaposto si sposta la sola start
          // (spec TODO 58) — la larghezza di 7 giorni la ridisegna renderTracks da sola.
          if (barDrag.origFinish) node.rawFinish = addDays(barDrag.origFinish, deltaDays);
        } else if (barDrag.region === 'resize-start') {
          let ns = addDays(barDrag.origStart, deltaDays);
          if (node.rawFinish && ns > node.rawFinish) ns = node.rawFinish; // nessun clamp se la fine non esiste ancora
          node.rawStart = ns;
        } else if (barDrag.region === 'resize-finish') {
          let nf = addDays(barDrag.origFinish, deltaDays);
          if (nf < node.rawStart) nf = node.rawStart;
          node.rawFinish = nf;
        } else if (barDrag.region === 'target') {
          node.rawTarget = addDays(barDrag.origTarget, deltaDays);
        }
        barDrag.moved = deltaDays !== 0;
        rollupMemo = new Map();
        invalidate();
      }
      return;
    }
    if (isPanning) {
      state.offsetX = panOffsetStart - (e.clientX - panStartX);
      if (state.offsetX < 0) state.offsetX = 0;
      saveViewportPosition();
      invalidate();
      return;
    }
    if (isScrollPanning) {
      scrollY = Math.max(0, scrollYStart - (e.clientY - scrollPanStart));
      $('labelsInner').scrollTop = scrollY;
      invalidate();
      return;
    }

    const hit = hitTest(mx, my);
    const hitChanged = hit !== state.hover;
    if (hitChanged) {
      state.hover = hit;
      invalidate();
    }
    // Freccia di dipendenza sotto il cursore (spec TODO 52): calcolata sempre, anche quando
    // si è sopra una barra, perché il cambio di evidenziazione richiede un ridisegno e va
    // spento appena il puntatore lascia la linea.
    const depHit = hit === null ? hitTestDependency(mx, my) : null;
    const depChanged = (depHit && depHit.predId) !== (hoveredDep && hoveredDep.predId)
      || (depHit && depHit.succId) !== (hoveredDep && hoveredDep.succId);
    if (depChanged) { hoveredDep = depHit; invalidate(); }

    if (hit !== null) {
      cancelHideTooltip();
      hideAnnotationHint();
      // Only rebuild the tooltip when the hovered bar actually changes (or it wasn't
      // showing yet) — rebuilding on every pixel of mousemove within the SAME bar would
      // re-render async description images/attachments repeatedly, flickering them.
      if (hitChanged || $('tooltip').style.display === 'none') showTooltip(hit, mx, my);
    } else {
      scheduleHideTooltip();
      // Off any bar: the cursor may still be over one of the marks drawn beyond a bar's
      // ends (red overrun hatch + its warning triangle, dashed target range, baseline
      // ghost) — those get their own small hint instead of the full tooltip (spec TODO 51).
      // La freccia di dipendenza (spec TODO 52) riusa lo stesso hint e ha la PRECEDENZA
      // sugli indicatori della riga: una linea è un bersaglio largo 6px scelto con
      // precisione, la fascia di ritardo copre invece mezza timeline — verificato dal vivo
      // che con l'ordine opposto, passando su una freccia dentro una fascia di ritardo,
      // compariva la spiegazione del ritardo mentre si stava evidenziando la dipendenza.
      showAnnotationHint(depHit ? dependencyHint(depHit) : hitTestAnnotation(mx, my), e.clientX, e.clientY);
    }

    const region = getBarRegionAt(mx, my);
    if (region && region.region !== 'readonly') {
      uiC.style.cursor = region.region === 'move' ? 'grab' : 'ew-resize';
    } else if (hit !== null || depHit) {
      uiC.style.cursor = 'pointer';
    } else {
      uiC.style.cursor = (e.ctrlKey || e.metaKey) ? 'grab' : 'default';
    }
  });

  // Native context menu (spec TODO 51). In a desktop app the webview's default menu only
  // ever offers Reload/Back — reloading throws away the whole loaded backlog, and on macOS
  // the menu is triggered by the very Ctrl+click used to pan. Suppressed over the app
  // chrome, kept exactly where it earns its place: text fields (copy/paste) and debug mode
  // (the webview inspector, when enabled, is opened from this menu — see the F12 hint).
  document.addEventListener('contextmenu', e => {
    if (logger.isDebugMode()) return;
    const el = e.target;
    if (el && typeof el.closest === 'function' && el.closest('input, textarea, [contenteditable="true"]')) return;
    e.preventDefault();
  });

  uiC.addEventListener('mousedown', e => {
    // Horizontal pan (spec TODO 51): Ctrl+drag has always been the documented gesture, but
    // on macOS Ctrl+click IS the system secondary click — the drag did start, yet the
    // webview's native context menu ("Reload") popped open on top of the Gantt and ate it.
    // Two extra bindings make the gesture usable on a Mac without any modifier collision:
    // Cmd+drag (metaKey is free here — it's only bound to WHEEL for vertical zoom) and a
    // plain right-button drag. The native menu itself is suppressed further down.
    if (e.ctrlKey || e.metaKey || e.button === 2) {
      hideTooltip(); // (spec TODO 8.4 — same reasoning as the wheel handler)
      hideAnnotationHint();
      isPanning = true;
      panStartX = e.clientX;
      panOffsetStart = state.offsetX;
      uiC.style.cursor = 'grabbing';
      e.preventDefault();
    } else if (e.button === 1 || (e.button === 0 && e.altKey)) {
      isScrollPanning = true;
      scrollPanStart = e.clientY;
      scrollYStart = scrollY;
    } else if (e.button === 0) {
      const rect = uiC.getBoundingClientRect();
      const mx = e.clientX - rect.left, my = e.clientY - rect.top;
      const hit = getBarRegionAt(mx, my);
      if (hit && hit.region !== 'readonly') {
        barDrag = {
          i: hit.i, id: hit.node.id, project: hit.node.project, region: hit.region,
          startClientX: e.clientX,
          origStart: hit.node.rawStart, origFinish: hit.node.rawFinish, origTarget: hit.node.rawTarget,
          moved: false,
          // Spec TODO 58: su una barra segnaposto la fine non esiste ancora. Il trascinamento
          // del bordo destro parte quindi dalla fine FABBRICATA (start+7, quella disegnata),
          // altrimenti addDays(null, n) partirebbe dal 1970. E un rilascio senza spostamento
          // NON è un no-op: conferma quella data come fine reale, che è il modo più diretto
          // di "chiudere" una barra tratteggiata lasciandola dov'è.
          isFallback: !!(hit.g && hit.g.isFallbackFinish),
          fallbackFinish: hit.g ? hit.g.effFinish : null
        };
        if (barDrag.isFallback && barDrag.region === 'resize-finish') barDrag.origFinish = barDrag.fallbackFinish;
        hideTooltip();
        uiC.style.cursor = hit.region === 'move' ? 'grabbing' : 'ew-resize';
        e.preventDefault();
      }
    }
  });

  document.addEventListener('mouseup', () => {
    isPanning = false; isScrollPanning = false;
    if (barDrag) {
      commitBarDrag(barDrag);
      barDrag = null;
    }
    uiC.style.cursor = 'default';
  });

  // Click su una freccia di dipendenza: salta all'altro capo (spec TODO 53). Non entra in
  // conflitto con nient'altro: sul canvas il click singolo non ha mai fatto niente (aprire
  // l'item è un DOPPIO click, spec v1.8.2) e una linea sta sempre su area vuota, mai su una
  // barra. Il click che chiude un trascinamento viene ignorato tramite hitTestDependency
  // stesso, che a fine pan non trova più la linea sotto il cursore.
  uiC.addEventListener('click', e => {
    if (barDrag || isPanning || isScrollPanning) return;
    const rect = uiC.getBoundingClientRect();
    const conn = hitTestDependency(e.clientX - rect.left, e.clientY - rect.top);
    if (conn) jumpAlongDependency(conn);
  });

  uiC.addEventListener('mouseleave', () => {
    scheduleHideTooltip();
    hideAnnotationHint();
    state.hover = null;
    hoveredDep = null; // spec TODO 52: l'evidenziazione della freccia non deve restare accesa
    invalidate();
  });

  // Ctrl+scroll = horizontal timeline zoom (cursor-centered); Alt/Cmd+scroll = vertical
  // rows zoom; Shift+scroll or trackpad horizontal = pan; plain scroll = vertical rows
  // scroll. Cmd (metaKey) is accepted alongside Alt/Option for vertical zoom because on
  // macOS trackpads, Option+wheel is frequently intercepted by WebKit as a "smart
  // magnify" gesture instead of reaching this handler as a normal wheel event with
  // altKey set — Cmd+scroll has no such conflict and is a reliable fallback.
  uiC.addEventListener('wheel', e => {
    e.preventDefault();
    // Any scroll/pan/zoom moves bars out from under a currently-open tooltip (spec TODO
    // 8.4) — its fixed screen position would otherwise point at empty space or a
    // different bar entirely. Hide immediately rather than leaving it stale.
    hideTooltip();
    hideAnnotationHint();
    if (e.altKey || e.metaKey) {
      // Factor is proportional to |deltaY|, not a flat per-EVENT multiplier (spec TODO
      // 8.3: "troppo avanti o troppo indietro"). A flat factor applied to every wheel
      // EVENT compounds badly on a trackpad, which fires many small-deltaY events per
      // gesture — each one used to get the FULL fixed multiplier, so a short swipe could
      // blow past the intended zoom level. Scaling by the actual delta keeps a single
      // mouse-wheel click feeling about the same as before while making trackpad zoom
      // proportional to how far you actually scrolled.
      // Clamp the per-event delta too: momentum-scroll bursts can report one huge deltaY
      // spike, which would otherwise blow past the intended zoom level in a single event.
      const factor = Math.pow(1.0012, -Math.max(-120, Math.min(120, e.deltaY)));
      state.vZoom = Math.max(0.6, Math.min(2.2, state.vZoom * factor));
      applyVerticalZoom();
      return;
    }
    if (e.ctrlKey) {
      const rect = uiC.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const dateAtCursor = xToDate(mx);
      // Ctrl+scroll (spec TODO 41, reversed from TODO 11's original mapping): plain
      // Ctrl+scroll is now the FAST zoom (for quickly covering a wide date range), and
      // holding Shift too switches to the finer/slower base for precise adjustments —
      // the opposite of TODO 11's original "Shift = faster" mapping, per explicit user
      // feedback that the reverse felt more natural: fast by default, precise on demand.
      const base = e.shiftKey ? 1.0015 : 1.003;
      const factor = Math.pow(base, -Math.max(-120, Math.min(120, e.deltaY))); // see vZoom branch above for why, and for the clamp
      const newZoom = Math.max(0.1, Math.min(5, state.zoom * factor));
      const oldDays = diffDays(TIMELINE_START, dateAtCursor);
      state.zoom = newZoom;
      state.offsetX = Math.max(0, oldDays * state.DAY_W * state.zoom - mx);
      $('zoomSlider').value = Math.round(state.zoom * 100);
      $('zoomLabel').textContent = state.zoom.toFixed(1) + 'x';
      saveViewportPosition();
    } else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      const dx = Math.abs(e.deltaX) > 0 ? e.deltaX : e.deltaY;
      state.offsetX = Math.max(0, state.offsetX + dx);
      saveViewportPosition();
    } else {
      scrollTracksBy(e.deltaY);
    }
    invalidate();
  }, { passive: false });

  // Wheel over the left sidebar scrolls the rows (synced with the canvas area)
  $('trackLabels').addEventListener('wheel', e => {
    e.preventDefault();
    scrollTracksBy(e.deltaY);
  }, { passive: false });
}

// ── toolbar controls ────────────────────────────────────────────────
// Theme = family (design system, spec TODO 20) x mode (dark/light, spec TODO 22) — picked
// with two separate selects in Settings, instead of one dropdown listing every combination.
// 'default' is the app's own original (non-design-system) look; every other family has a
// real dark AND light CSS block (`<family>-dark`/`<family>-light`), so the composite string
// written to `data-theme` is just the mode for 'default' (unchanged from pre-TODO20) or
// `${family}-${mode}` otherwise — see main.css.
const THEME_FAMILIES = [
  { id: 'default', name: 'Predefinito' },
  { id: 'linear', name: 'Linear' }, { id: 'vercel', name: 'Vercel' }, { id: 'stripe', name: 'Stripe' },
  { id: 'figma', name: 'Figma' }, { id: 'claude', name: 'Claude' }, { id: 'notion', name: 'Notion' },
  { id: 'supabase', name: 'Supabase' }, { id: 'apple', name: 'Apple' }, { id: 'helios', name: 'Helios (HashiCorp)' },
  { id: 'bento', name: 'Bento Grid' }, { id: 'swiss', name: 'Swiss Minimalism' }, { id: 'aurora', name: 'Aurora UI' },
  { id: 'grunge', name: 'Grunge 90s' }, { id: 'artnouveau', name: 'Art Nouveau' }, { id: 'corporate', name: 'Flat Corporate' },
  { id: 'steampunk', name: 'Steampunk' }, { id: 'destijl', name: 'De Stijl' }, { id: 'cybertribal', name: 'Cyber-Tribal' },
  { id: 'rococo', name: 'Rococò' }, { id: 'swissgrafico', name: 'Swiss Grafico' }, { id: 'retrofuture', name: 'Retro-Futurism' },
  { id: 'neubrutalism', name: 'Neubrutalism' }, { id: 'liquidglass', name: 'Liquid Glass' }, { id: 'neumorphism', name: 'Neumorphism' },
  { id: 'bossanova', name: 'Bossa Nova' },
];
// Migration only: pre-TODO22 installs stored a single string (either plain 'dark'/'light',
// or one of the 10 families that back then only had ONE hardcoded mode each) under the old
// 'theme' setting key. Used once at boot to derive an equivalent family+mode pair the first
// time an install upgrades — never written again afterwards.
const LEGACY_THEME_MODE = {
  dark: 'dark', light: 'light',
  linear: 'dark', vercel: 'dark', supabase: 'dark', apple: 'dark',
  stripe: 'light', figma: 'light', claude: 'light', notion: 'light', helios: 'light', bento: 'light'
};
let currentThemeFamily = 'default';
let currentThemeMode = 'dark';
function applyTheme(family, mode) {
  currentThemeFamily = family;
  currentThemeMode = mode;
  derivedPaletteCache = { key: null, base: null, light: null }; // spec TODO 52: la palette 'theme' si ricalcola dal nuovo tema
  document.documentElement.setAttribute('data-theme', family === 'default' ? mode : `${family}-${mode}`);
  // Solo l'icona, non l'intero innerHTML: dal ribbon (spec TODO 52) il bottone contiene
  // anche la propria etichetta testuale, che una riscrittura completa cancellerebbe.
  const themeIcon = $('themeBtn').querySelector('i');
  if (themeIcon) themeIcon.className = mode === 'dark' ? 'fas fa-moon' : 'fas fa-sun';
  if ($('themeFamilySelect')) $('themeFamilySelect').value = family;
  if ($('themeModeSelect')) $('themeModeSelect').value = mode;
  invalidate();
}
// ── ribbon: schede + collasso (spec TODO 52) ────────────────────────
// La vecchia toolbar era una fila unica di ~20 controlli senza gerarchia. Qui i comandi
// vivono in 4 schede; il DOM è statico (index.html), questa funzione gestisce solo quale
// pannello è visibile e lo stato collassato — entrambi persistiti.
//
// Nota importante per chi aggiunge comandi: un bottone su una scheda NON attiva ha
// `offsetParent === null` (display:none sul pannello). Qualsiasi codice che ne misuri la
// posizione — il tour guidato è l'unico caso oggi — deve prima attivare la sua scheda con
// `activateRibbonTab()`, altrimenti misura un rettangolo a zero.
let ribbonTab = 'home';
let ribbonCollapsed = false;
function activateRibbonTab(tab) {
  ribbonTab = tab;
  document.querySelectorAll('.ribbon-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === tab));
  document.querySelectorAll('.ribbon-panel').forEach(p => p.classList.toggle('active', p.dataset.tab === tab));
  storage.setSetting('ribbonTab', tab);
}
// Quale scheda ospita un dato controllo — usato dal tour (e da chiunque debba portare in
// vista un comando che l'utente non sta guardando).
function ribbonTabOf(selector) {
  const el = document.querySelector(selector);
  const panel = el && el.closest ? el.closest('.ribbon-panel') : null;
  return panel ? panel.dataset.tab : null;
}
function setRibbonCollapsed(collapsed) {
  ribbonCollapsed = collapsed;
  const rb = $('ribbon');
  rb.classList.toggle('collapsed', collapsed);
  rb.classList.remove('peek');
  $('ribbonCollapseBtn').title = i18n.t(collapsed ? 'ribbon.expandTitle' : 'ribbon.collapseTitle');
  storage.setSetting('ribbonCollapsed', collapsed);
  // La fascia comandi occupa spazio reale nel layout: il canvas va rimisurato, altrimenti
  // resta alto quanto prima e le ultime righe finiscono sotto il bordo della finestra.
  resize();
  invalidate();
}
function setupRibbon() {
  const rb = $('ribbon');
  document.querySelectorAll('.ribbon-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      // Da collassata, un click su una scheda la mostra in overlay temporaneo (come Office):
      // se si riclicca la scheda già attiva, l'overlay si chiude.
      if (ribbonCollapsed) {
        const sameTab = tab.dataset.tab === ribbonTab;
        activateRibbonTab(tab.dataset.tab);
        rb.classList.toggle('peek', !(sameTab && rb.classList.contains('peek')));
        return;
      }
      activateRibbonTab(tab.dataset.tab);
    });
    // Doppio click su una scheda = collassa/espandi, esattamente come in Office.
    tab.addEventListener('dblclick', () => setRibbonCollapsed(!ribbonCollapsed));
  });
  $('ribbonCollapseBtn').addEventListener('click', () => setRibbonCollapsed(!ribbonCollapsed));
  // L'overlay temporaneo si chiude al primo click fuori: un pannello a comparsa che resta
  // aperto mentre si lavora sul Gantt sarebbe peggio del ribbon fisso che si è appena chiuso.
  document.addEventListener('mousedown', e => {
    if (!rb.classList.contains('peek')) return;
    if (rb.contains(e.target)) return;
    rb.classList.remove('peek');
  });
  activateRibbonTab(storage.getSetting('ribbonTab', 'home'));
  setRibbonCollapsed(!!storage.getSetting('ribbonCollapsed', false));
}

function setupToolbar() {
  $('zoomSlider').addEventListener('input', e => {
    const z = parseInt(e.target.value) / 100;
    state.zoom = z;
    $('zoomLabel').textContent = z.toFixed(1) + 'x';
    saveViewportPosition();
    invalidate();
  });

  $('todayBtn').addEventListener('click', () => {
    state.offsetX = Math.max(0, diffDays(TIMELINE_START, TODAY) * state.DAY_W * state.zoom - area.clientWidth / 2);
    saveViewportPosition();
    invalidate();
  });

  $('themeBtn').addEventListener('click', () => {
    // Flips just the mode, keeping whichever family (design system) is currently active —
    // e.g. from "Linear dark" this goes to "Linear light", not back to the plain default.
    const next = currentThemeMode === 'dark' ? 'light' : 'dark';
    applyTheme(currentThemeFamily, next);
    storage.setSetting('themeFamily', currentThemeFamily);
    storage.setSetting('themeMode', next); // persisted — spec §6.6 near-zero-cost improvement
    trackAppEvent('theme-changed', { family: currentThemeFamily, mode: next }); // spec TODO 24
  });

  $('sprintFilter').addEventListener('change', e => {
    filterMode = e.target.value;
    scrollY = 0;
    rebuildView();
  });

  $('typeLevelFilter').addEventListener('change', e => {
    maxTypeLevel = parseInt(e.target.value, 10);
    storage.setSetting('maxTypeLevel', maxTypeLevel);
    scrollY = 0;
    rebuildView();
  });

  $('collapseAllBtn').addEventListener('click', () => {
    if (collapsedIds.size > 0) expandAll(); else collapseAll();
  });

  $('refreshBtn').addEventListener('click', async () => {
    if (!getPat()) { $('patModal').style.display = 'flex'; updatePatModalStatus(); return; }
    try {
      await loadFromADO();
      renderEpicDropdown();
      renderStateDropdown();
      refreshSprintFilterOptions();
      renderProjectDropdown();
      rebuildView();
    } catch (e) {
      setLoading(false);
      reportLoadError(e);
    }
  });
}

// ── Epic dropdown ───────────────────────────────────────────────────
function renderEpicDropdown() {
  const list = $('epicCheckboxList');
  const noResults = $('epicNoResults');
  list.innerHTML = '';
  const q = (epicSearchQuery || '').trim().toLowerCase();
  const matches = e => {
    if (projectFilterSet && !projectFilterSet.has(e.project)) return false;
    return !q || e.title.toLowerCase().includes(q) || String(e.id).includes(q);
  };
  // Group epics by ADO project: the org-level fetch can return epics from several projects
  const groups = new Map();
  epicSelection.filter(matches).forEach(e => {
    const proj = e.project || ado.projectFallback;
    if (!groups.has(proj)) groups.set(proj, []);
    groups.get(proj).push(e);
  });
  noResults.style.display = groups.size > 0 ? 'none' : 'block';
  [...groups.keys()].sort().forEach(proj => {
    const header = document.createElement('div');
    header.className = 'epic-group-header';
    header.textContent = proj;
    list.appendChild(header);
    groups.get(proj).forEach(e => {
      const row = document.createElement('div');
      row.className = 'epic-checkbox-row';
      const cbId = 'epic-cb-' + e.id;
      row.innerHTML = `<input type="checkbox" id="${cbId}" ${e.selected ? 'checked' : ''}><label for="${cbId}">#${e.id} ${escapeHtml(e.title)}</label>`;
      row.querySelector('input').addEventListener('change', ev => {
        e.selected = ev.target.checked;
        saveEpicSelection();
        renderStateDropdown(); // cascade: Epic selection narrows available States
        refreshSprintFilterOptions();
        rebuildView();
      });
      list.appendChild(row);
    });
  });
  updateEpicCountLabel();
}
function updateEpicCountLabel() {
  const scoped = epicSelection.filter(e => !projectFilterSet || projectFilterSet.has(e.project));
  $('epicCountLabel').textContent = `(${scoped.filter(e => e.selected).length}/${scoped.length})`;
}

// ── State dropdown ──────────────────────────────────────────────────
function renderStateDropdown() {
  const list = $('stateCheckboxList');
  if (!list) return;
  list.innerHTML = '';
  const availableNow = getAvailableStatesNow();
  const visible = stateFilterList.filter(s => availableNow.has(s.state));
  if (!visible.length) {
    list.innerHTML = '<div class="epic-no-results">Nessuno stato disponibile con i filtri Progetto/Epic correnti</div>';
    updateStateCountLabel();
    return;
  }
  visible.forEach(s => {
    const row = document.createElement('div');
    row.className = 'epic-checkbox-row';
    const cbId = 'state-cb-' + s.state.replace(/[^a-zA-Z0-9]/g, '_');
    const sc = stateColor(s.state);
    row.innerHTML = `<input type="checkbox" id="${cbId}" ${s.selected ? 'checked' : ''}><label for="${cbId}"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${sc};margin-right:4px"></span>${escapeHtml(s.state)}</label>`;
    row.querySelector('input').addEventListener('change', e => {
      s.selected = e.target.checked;
      saveStateFilter();
      updateStateCountLabel();
      rebuildView();
    });
    list.appendChild(row);
  });
  updateStateCountLabel();
}
function updateStateCountLabel() {
  const availableNow = getAvailableStatesNow();
  const visible = stateFilterList.filter(s => availableNow.has(s.state));
  $('stateCountLabel').textContent = `(${visible.filter(s => s.selected).length}/${visible.length})`;
}

// ── Project dropdown ────────────────────────────────────────────────
function renderProjectDropdown() {
  const list = $('projectCheckboxList');
  if (!list) return;
  list.innerHTML = '';
  projectFilterList.forEach(p => {
    const row = document.createElement('div');
    row.className = 'epic-checkbox-row';
    const cbId = 'project-cb-' + p.project.replace(/[^a-zA-Z0-9]/g, '_');
    row.innerHTML = `<input type="checkbox" id="${cbId}" ${p.selected ? 'checked' : ''}><label for="${cbId}">${escapeHtml(p.project)}</label>`;
    row.querySelector('input').addEventListener('change', e => {
      p.selected = e.target.checked;
      saveProjectFilter();
      updateProjectCountLabel();
      renderEpicDropdown();  // cascade: Project narrows Epics and States
      renderStateDropdown();
      refreshSprintFilterOptions();
      rebuildView();
    });
    list.appendChild(row);
  });
  updateProjectCountLabel();
}
function updateProjectCountLabel() {
  $('projectCountLabel').textContent = `(${projectFilterList.filter(p => p.selected).length}/${projectFilterList.length})`;
}

function setupDropdowns() {
  function wireCheckDropdown(btnId, panelId, wrapId, onOpen) {
    const btn = $(btnId), panel = $(panelId), wrap = $(wrapId);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const opening = panel.style.display !== 'block';
      document.querySelectorAll('.epic-dropdown-panel').forEach(p => { if (p !== panel) p.style.display = 'none'; });
      panel.style.display = opening ? 'block' : 'none';
      if (opening && onOpen) onOpen();
    });
    panel.addEventListener('click', (e) => e.stopPropagation());
    document.addEventListener('click', (e) => {
      if (wrap && !wrap.contains(e.target)) panel.style.display = 'none';
    });
  }
  wireCheckDropdown('epicDropdownBtn', 'epicDropdownPanel', 'epicDropdownWrap', () => {
    renderEpicDropdown();
    setTimeout(() => $('epicSearchInput').focus(), 30);
  });
  wireCheckDropdown('stateDropdownBtn', 'stateDropdownPanel', 'stateDropdownWrap', renderStateDropdown);
  wireCheckDropdown('projectDropdownBtn', 'projectDropdownPanel', 'projectDropdownWrap', renderProjectDropdown);

  $('epicSearchInput').addEventListener('input', (e) => {
    epicSearchQuery = e.target.value;
    renderEpicDropdown();
  });
  // Select all/none operate ONLY on the currently available (filtered) subset — spec §6.2
  $('epicSelectAllBtn').addEventListener('click', () => {
    const q = (epicSearchQuery || '').trim().toLowerCase();
    epicSelection.forEach(e => {
      if (projectFilterSet && !projectFilterSet.has(e.project)) return;
      if (!q || e.title.toLowerCase().includes(q) || String(e.id).includes(q)) e.selected = true;
    });
    saveEpicSelection(); renderEpicDropdown(); renderStateDropdown(); refreshSprintFilterOptions(); rebuildView();
  });
  $('epicSelectNoneBtn').addEventListener('click', () => {
    const q = (epicSearchQuery || '').trim().toLowerCase();
    epicSelection.forEach(e => {
      if (projectFilterSet && !projectFilterSet.has(e.project)) return;
      if (!q || e.title.toLowerCase().includes(q) || String(e.id).includes(q)) e.selected = false;
    });
    saveEpicSelection(); renderEpicDropdown(); renderStateDropdown(); refreshSprintFilterOptions(); rebuildView();
  });
  $('stateSelectAllBtn').addEventListener('click', () => {
    const availableNow = getAvailableStatesNow();
    stateFilterList.forEach(s => { if (availableNow.has(s.state)) s.selected = true; });
    saveStateFilter(); renderStateDropdown(); rebuildView();
  });
  $('stateSelectNoneBtn').addEventListener('click', () => {
    const availableNow = getAvailableStatesNow();
    stateFilterList.forEach(s => { if (availableNow.has(s.state)) s.selected = false; });
    saveStateFilter(); renderStateDropdown(); rebuildView();
  });
  $('projectSelectAllBtn').addEventListener('click', () => {
    projectFilterList.forEach(p => p.selected = true);
    saveProjectFilter(); renderProjectDropdown(); renderEpicDropdown(); renderStateDropdown(); refreshSprintFilterOptions(); rebuildView();
  });
  $('projectSelectNoneBtn').addEventListener('click', () => {
    projectFilterList.forEach(p => p.selected = false);
    saveProjectFilter(); renderProjectDropdown(); renderEpicDropdown(); renderStateDropdown(); refreshSprintFilterOptions(); rebuildView();
  });
}

// ── custom fields (settings modal) ──────────────────────────────────
let customFieldsMeta = {};
let customFieldsSelected = new Set();
let availableCustomFields = [];
function loadCustomFieldsFromSettings() {
  customFieldsMeta = storage.getSetting('customFieldsMeta', {});
  // Self-heal empty names persisted by older sessions
  Object.keys(customFieldsMeta).forEach(rn => {
    if (!customFieldsMeta[rn] || !String(customFieldsMeta[rn]).trim()) customFieldsMeta[rn] = ado.humanizeFieldRefName(rn) || rn;
  });
  customFieldsSelected = new Set(storage.getSetting('customFieldsSel', []));
  availableCustomFields = Object.entries(customFieldsMeta).map(([refName, name]) => ({ refName, name })).sort((a, b) => a.name.localeCompare(b.name));
}
function saveCustomFieldsSelection() {
  storage.setSetting('customFieldsSel', [...customFieldsSelected]);
  storage.setSetting('customFieldsMeta', customFieldsMeta);
}
function renderCustomFieldsList() {
  const list = $('customFieldsList');
  const searchInput = $('customFieldsSearchInput');
  const countEl = $('customFieldsCount');
  searchInput.style.display = availableCustomFields.length ? 'block' : 'none';
  const q = (searchInput.value || '').trim().toLowerCase();
  list.innerHTML = '';
  const filtered = availableCustomFields.filter(f => !q || f.name.toLowerCase().includes(q) || f.refName.toLowerCase().includes(q));
  const cfCountHtml = () => q
    ? i18n.t('settings.customFieldsFiltered', { filtered: filtered.length, total: availableCustomFields.length, sel: customFieldsSelected.size })
    : i18n.t('settings.customFieldsAvailable', { n: availableCustomFields.length, sel: customFieldsSelected.size });
  // Explicit count so it's immediately obvious the fetch actually returned something —
  // the list box alone can look empty-at-a-glance when it's just scrolled to the top of
  // a couple hundred entries (spec TODO 8.1: "non vengono mostrati").
  if (availableCustomFields.length) {
    countEl.style.display = 'block';
    countEl.innerHTML = cfCountHtml();
  } else {
    countEl.style.display = 'none';
  }
  if (!filtered.length) {
    list.innerHTML = `<div class="epic-no-results">${availableCustomFields.length ? i18n.t('settings.customFieldsNoMatch') : i18n.t('settings.customFieldsNone')}</div>`;
    return;
  }
  filtered.forEach(f => {
    const row = document.createElement('div');
    row.className = 'epic-checkbox-row';
    const cbId = 'cf-cb-' + f.refName.replace(/[^a-zA-Z0-9]/g, '_');
    const displayName = (f.name && f.name.trim()) ? f.name.trim() : (ado.humanizeFieldRefName(f.refName) || f.refName);
    row.innerHTML = `<input type="checkbox" id="${cbId}" ${customFieldsSelected.has(f.refName) ? 'checked' : ''}><label for="${cbId}" title="${escapeHtml(f.refName)}">${escapeHtml(displayName)}</label>`;
    row.querySelector('input').addEventListener('change', e => {
      if (e.target.checked) customFieldsSelected.add(f.refName); else customFieldsSelected.delete(f.refName);
      customFieldsMeta[f.refName] = displayName;
      saveCustomFieldsSelection();
      countEl.innerHTML = cfCountHtml();
    });
    list.appendChild(row);
  });
}

// ── settings modal (PAT + custom fields) ────────────────────────────
function updatePatModalStatus() {
  const input = $('patInput');
  const hint = $('patStatusHint');
  const p = getPat();
  if (p) {
    // Never re-show the PAT: dotted placeholder proportional to its length hints
    // "something is already in here" (spec §6.5)
    input.placeholder = '•'.repeat(Math.min(32, Math.max(16, p.length)));
    const savedAt = storage.getPatSavedAt();
    const dstr = savedAt ? new Date(savedAt).toLocaleDateString(i18n.getLanguage()) : '—';
    hint.innerHTML = `<i class="fas fa-circle-check" style="color:var(--green)"></i> <span style="color:var(--green)">${i18n.t('settings.patConfiguredOn', { date: dstr })}</span>`;
  } else {
    input.placeholder = i18n.t('settings.patPlaceholder');
    hint.innerHTML = `<i class="far fa-circle"></i> ${i18n.t('settings.patNotConfigured')}`;
  }
}
function setupSettingsTabs() {
  const tabs = [
    ['settingsTabGeneralBtn', 'settingsPanelGeneral'],
    ['settingsTabProvidersBtn', 'settingsPanelProviders'],
    ['settingsTabCustomFieldsBtn', 'settingsPanelCustomFields'],
  ];
  tabs.forEach(([btnId]) => {
    $(btnId).addEventListener('click', () => {
      tabs.forEach(([b, p]) => {
        $(b).classList.toggle('active', b === btnId);
        $(p).style.display = (b === btnId) ? 'block' : 'none';
      });
    });
  });
}
function setupGeneralSettingsTab() {
  const sel = $('langSelect');
  sel.innerHTML = Object.entries(i18n.languages).map(([code, name]) => `<option value="${code}">${escapeHtml(name)}</option>`).join('');
  sel.value = i18n.getLanguage();
  sel.addEventListener('change', () => {
    storage.setSetting('lang', sel.value);
    i18n.setLanguage(sel.value);
    // Re-render the parts of the UI built with innerHTML strings at runtime (not covered
    // by the static data-i18n pass), so a language switch is reflected everywhere at once —
    // not just on the next page reload.
    renderCustomFieldsList();
    updatePatModalStatus();
    updatePatBadge();
    renderOtherProvidersList();
    refreshSprintFilterOptions();
    // Spec TODO 55: la tabella Capacità è HTML generato, comprese le intestazioni di
    // settimana ora formattate secondo la lingua — senza questo ridisegno restava nella
    // lingua precedente finché non la si riapriva (visto dal vivo passando a inglese).
    renderPinnedWidgets();
    if ($('capacityModal').style.display !== 'none') renderCapacityTable();
    buildLabels();
    invalidate();
  });
  const famSel = $('themeFamilySelect');
  famSel.innerHTML = THEME_FAMILIES.map(f => `<option value="${f.id}">${escapeHtml(f.name)}</option>`).join('');
  famSel.value = currentThemeFamily;
  famSel.addEventListener('change', () => {
    applyTheme(famSel.value, currentThemeMode);
    storage.setSetting('themeFamily', famSel.value);
    trackAppEvent('theme-changed', { family: famSel.value, mode: currentThemeMode }); // spec TODO 24
  });
  $('themeModeSelect').addEventListener('change', () => {
    applyTheme(currentThemeFamily, $('themeModeSelect').value);
    storage.setSetting('themeMode', $('themeModeSelect').value);
    trackAppEvent('theme-changed', { family: currentThemeFamily, mode: $('themeModeSelect').value }); // spec TODO 24
  });
  $('updateUrlInput').value = storage.getSetting('updateCheckUrl', DEFAULT_UPDATE_CHECK_URL);
  $('updateUrlInput').addEventListener('change', () => {
    storage.setSetting('updateCheckUrl', $('updateUrlInput').value.trim());
  });

  // Configurable bar coloring (spec TODO 44)
  const savedColorMode = storage.getSetting('colorMode', 'item');
  const isCustom = savedColorMode.startsWith('custom:');
  $('colorModeSelect').value = isCustom ? 'custom' : savedColorMode;
  colorMode = savedColorMode;
  const refreshColorModeCustomFieldOptions = () => {
    const fieldSel = $('colorModeCustomFieldSelect');
    fieldSel.innerHTML = availableCustomFields.map(f => `<option value="${escapeHtml(f.refName)}">${escapeHtml(f.name)}</option>`).join('');
    if (isCustom) fieldSel.value = savedColorMode.slice(7);
  };
  refreshColorModeCustomFieldOptions();
  $('colorModeCustomFieldWrap').style.display = isCustom ? '' : 'none';
  $('colorModeSelect').addEventListener('change', () => {
    const v = $('colorModeSelect').value;
    if (v === 'custom') {
      refreshColorModeCustomFieldOptions();
      $('colorModeCustomFieldWrap').style.display = '';
      colorMode = $('colorModeCustomFieldSelect').value ? `custom:${$('colorModeCustomFieldSelect').value}` : 'item';
    } else {
      $('colorModeCustomFieldWrap').style.display = 'none';
      colorMode = v;
    }
    storage.setSetting('colorMode', colorMode);
    buildLabels();
    invalidate();
  });
  $('colorModeCustomFieldSelect').addEventListener('change', () => {
    colorMode = `custom:${$('colorModeCustomFieldSelect').value}`;
    storage.setSetting('colorMode', colorMode);
    buildLabels();
    invalidate();
  });

  // Palette delle barre (spec TODO 52). L'anteprima mostra i colori REALI della palette
  // selezionata — inclusa quella derivata dal tema, che quindi si aggiorna da sola quando
  // si cambia tema mentre le impostazioni sono aperte.
  const renderPalettePreview = () => {
    const colors = $('barPaletteSelect').value === 'theme'
      ? derivePaletteFromTheme().base
      : (BAR_PALETTES[$('barPaletteSelect').value] || PASTELS);
    $('barPalettePreview').innerHTML = colors.slice(0, 15)
      .map(c => `<span class="palette-swatch" style="background:${c}"></span>`).join('');
  };
  // Letta qui, insieme a colorMode: è lo stesso punto del boot in cui le preferenze di
  // colorazione vengono applicate, prima del primo disegno del Gantt.
  const savedPalette = storage.getSetting('barPalette', 'classic');
  barPaletteId = BAR_PALETTES[savedPalette] !== undefined ? savedPalette : 'classic';
  $('barPaletteSelect').value = barPaletteId;
  renderPalettePreview();
  $('barPaletteSelect').addEventListener('change', () => {
    setBarPalette($('barPaletteSelect').value);
    renderPalettePreview();
  });
  $('themeFamilySelect').addEventListener('change', renderPalettePreview);
  $('themeModeSelect').addEventListener('change', renderPalettePreview);
}

// Re-creates every cloned provider instance persisted from a previous session (spec TODO
// 12.3) — see the call site in init() for why this has to run before anything reads
// providers.list()/configured() for real. Skips anything already registered (a base
// adapter, or an id with no '__' separator — not a clone-shaped id at all) and anything
// whose base type isn't registered or doesn't support cloning (orphaned/stale data is
// left alone rather than guessed at).
function restoreProviderInstances() {
  storage.listProviders().forEach(id => {
    if (providers.get(id)) return;
    const sep = id.indexOf('__');
    if (sep < 0) return;
    const baseId = id.slice(0, sep);
    const base = providers.get(baseId);
    if (!base || typeof base.clone !== 'function') return;
    const label = storage.getInstanceLabel(id) || id.slice(sep + 2);
    try {
      providers.createInstance(baseId, label, id);
      logger.always(`restored provider instance: ${id}`);
    } catch (e) {
      logger.always(`failed to restore provider instance ${id}: ${e.message}`, 'WARN');
    }
  });
}

// ── other providers (spec TODO 7 real-provider phase) ──────────────
// ADO keeps its own hand-tuned, translated PAT section (setupSettingsModal below); every
// OTHER registered provider gets a generic collapsible card here, generated from its
// `configFields`/`patLabel`/`authHint` contract fields — no per-provider UI code needed
// when a new adapter file registers itself.
// TODO 12.3: one card per registered INSTANCE (base adapter + any clones). The base
// instance (`!p.baseId`) gets a "+" button to spin up another instance of the same
// provider TYPE (e.g. a client's own Jira server, separate from the company's own) —
// clones get a "Remove instance" button instead of just "Clear PAT" (clearing a clone's
// PAT would leave a dangling, unusable, unremovable registry entry otherwise).
function renderOtherProvidersList() {
  const wrap = $('otherProvidersList');
  const others = providers.list().filter(p => p.id !== 'ado');
  if (!others.length) { wrap.innerHTML = ''; return; }
  wrap.innerHTML = others.map(p => {
    const cfg = storage.getConfig(p.id);
    // `queryList` (TODO 19): a repeatable set of text rows. `select` (TODO 27): a fixed set
    // of options (e.g. Jira's Cloud vs Server/Data Center auth mode) — pairs with `showWhen`
    // on another field to hide/show it based on the select's current value (e.g. Jira's
    // email field only makes sense in Cloud mode; Server/Data Center auth is PAT-only).
    const fieldsHtml = (p.configFields || []).map(f => {
      let html;
      if (f.type === 'queryList') {
        const values = Array.isArray(cfg[f.key]) && cfg[f.key].length ? cfg[f.key] : [''];
        const rows = values.map(v => `
          <div class="query-row">
            <input type="text" class="query-list-input" placeholder="${escapeHtml(f.placeholder || '')}" value="${escapeHtml(v || '')}" autocomplete="off">
            <button type="button" class="tb-btn query-row-remove" title="${escapeHtml(i18n.t('settings.removeQuery'))}"><i class="fas fa-xmark"></i></button>
          </div>`).join('');
        html = `
          <label>${escapeHtml(f.label)}</label>
          <div class="query-list" id="pv-${p.id}-${f.key}" data-placeholder="${escapeHtml(f.placeholder || '')}">${rows}</div>
          <button type="button" class="tb-btn query-list-add" data-field="${f.key}"><i class="fas fa-plus"></i> <span data-i18n="settings.addQuery">Aggiungi query</span></button>
        `;
      } else if (f.type === 'select') {
        const current = cfg[f.key] || f.default || (f.options && f.options[0] && f.options[0].value);
        const options = (f.options || []).map(o => `<option value="${escapeHtml(o.value)}" ${o.value === current ? 'selected' : ''}>${escapeHtml(o.label)}</option>`).join('');
        html = `
          <label for="pv-${p.id}-${f.key}">${escapeHtml(f.label)}</label>
          <select class="tb-select" id="pv-${p.id}-${f.key}" data-field-key="${f.key}" style="width:100%;margin-bottom:10px">${options}</select>
        `;
      } else {
        html = `
      <label for="pv-${p.id}-${f.key}">${escapeHtml(f.label)}</label>
      <input type="${f.type === 'email' ? 'email' : 'text'}" id="pv-${p.id}-${f.key}" placeholder="${escapeHtml(f.placeholder || '')}" value="${escapeHtml(cfg[f.key] || '')}" autocomplete="off">
    `;
      }
      if (f.showWhen) html = `<div class="cf-conditional" data-show-when-key="${f.showWhen.key}" data-show-when-value="${escapeHtml(f.showWhen.value)}">${html}</div>`;
      return html;
    }).join('');
    const canClone = typeof p.clone === 'function' && !p.baseId;
    return `
      <div class="provider-card" data-provider="${p.id}">
        <div class="provider-card-head">
          <span class="provider-card-dot" id="pv-${p.id}-dot"></span>
          <span class="provider-card-name">${escapeHtml(p.displayName)}</span>
          ${canClone ? `<button class="tb-btn provider-card-add" data-action="add-instance" type="button" title="${escapeHtml(i18n.t('settings.addProviderInstance'))}"><i class="fas fa-plus"></i></button>` : ''}
          <i class="fas fa-chevron-down provider-card-chevron"></i>
        </div>
        <div class="provider-card-body">
          <p>${p.authHint || ''}</p>
          ${fieldsHtml}
          <label for="pv-${p.id}-token">${escapeHtml(p.patLabel || 'Token')}</label>
          <input type="password" id="pv-${p.id}-token" placeholder="${'•'.repeat(20)}" autocomplete="off">
          <div class="provider-card-status" id="pv-${p.id}-status"></div>
          <div class="modal-btns" style="justify-content:flex-start">
            ${p.baseId
              ? `<button class="tb-btn danger" data-action="remove-instance"><i class="fas fa-trash"></i> <span data-i18n="settings.removeProviderInstance">Rimuovi istanza</span></button>`
              : `<button class="tb-btn danger" data-action="clear"><i class="fas fa-trash"></i> <span data-i18n="settings.patClear">Rimuovi PAT</span></button>`}
            <button class="tb-btn primary" data-action="save"><i class="fas fa-floppy-disk"></i> <span data-i18n="settings.patSave">Salva &amp; Carica</span></button>
          </div>
        </div>
      </div>`;
  }).join('');
  i18n.apply(wrap);
  others.forEach(p => updateProviderCardStatus(p.id));
  wrap.querySelectorAll('.provider-card').forEach(card => {
    const id = card.dataset.provider;
    const p = providers.get(id);
    card.querySelector('.provider-card-head').addEventListener('click', (e) => {
      if (e.target.closest('[data-action="add-instance"]')) return;
      card.classList.toggle('open');
    });
    const addBtn = card.querySelector('[data-action="add-instance"]');
    if (addBtn) addBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const label = (window.prompt(i18n.t('settings.addProviderInstancePrompt', { provider: p.displayName })) || '').trim();
      if (!label) return;
      const clone = providers.createInstance(id, label);
      await storage.setInstanceLabel(clone.id, label); // survives the registry reset on next boot — see restoreProviderInstances()
      renderOtherProvidersList();
    });
    card.querySelector('[data-action="clear"]')?.addEventListener('click', async () => {
      await storage.setPat(null, id); // preserves config/label, only clears the token — see storage.js
      card.querySelector(`#pv-${id}-token`).value = '';
      updateProviderCardStatus(id);
      showToast(i18n.t('toast.patRemoved'));
    });
    card.querySelector('[data-action="remove-instance"]')?.addEventListener('click', async () => {
      await storage.removeProvider(id); // full delete (PAT + config + label) — this instance is gone for good
      providers.removeInstance(id);
      renderOtherProvidersList();
      showToast(i18n.t('toast.patRemoved'));
    });
    card.querySelectorAll('.query-row-remove').forEach(btn => {
      btn.addEventListener('click', () => btn.closest('.query-row').remove());
    });
    card.querySelectorAll('.query-list-add').forEach(btn => {
      btn.addEventListener('click', () => {
        const list = card.querySelector(`#pv-${id}-${btn.dataset.field}`);
        const row = document.createElement('div');
        row.className = 'query-row';
        row.innerHTML = `<input type="text" class="query-list-input" placeholder="${escapeHtml(list.dataset.placeholder || '')}" autocomplete="off"><button type="button" class="tb-btn query-row-remove"><i class="fas fa-xmark"></i></button>`;
        list.appendChild(row);
        row.querySelector('.query-row-remove').addEventListener('click', () => row.remove());
        row.querySelector('input').focus();
      });
    });
    // `showWhen` conditional fields (TODO 27, e.g. Jira's email only applies in Cloud auth
    // mode): re-evaluate visibility for every `select` field on change, and once up front
    // for the value already selected on render.
    const applyConditionalVisibility = () => {
      card.querySelectorAll('.cf-conditional').forEach(box => {
        const key = box.dataset.showWhenKey, val = box.dataset.showWhenValue;
        const source = card.querySelector(`[data-field-key="${key}"]`);
        box.style.display = (!source || source.value === val) ? '' : 'none';
      });
    };
    card.querySelectorAll('select[data-field-key]').forEach(sel => sel.addEventListener('change', applyConditionalVisibility));
    applyConditionalVisibility();
    card.querySelector('[data-action="save"]').addEventListener('click', async () => {
      const token = card.querySelector(`#pv-${id}-token`).value.trim();
      if (!token) return; // empty field + Save is a no-op, same convention as the ADO PAT field
      const config = {};
      (p.configFields || []).forEach(f => {
        if (f.type === 'queryList') {
          config[f.key] = [...card.querySelectorAll(`#pv-${id}-${f.key} .query-list-input`)].map(inp => inp.value.trim()).filter(Boolean);
        } else {
          config[f.key] = card.querySelector(`#pv-${id}-${f.key}`).value.trim();
        }
      });
      await storage.setPat(token, id, config);
      // `p.baseId || id`, never the raw instance id/label (spec TODO 12.3 clones are named
      // by free-text user input, e.g. "Cliente ACME" — never send that to analytics; the
      // base provider TYPE, e.g. 'jira', is the only thing tracked, spec TODO 24).
      trackAppEvent('provider-configured', { provider: p.baseId || id });
      p.setPatProvider(() => storage.getPat(id)); // wire this instance's PAT lookup — the generic init() loop only covers providers already registered at boot
      card.querySelector(`#pv-${id}-token`).value = '';
      updateProviderCardStatus(id);
      try {
        await loadFromADO();
        renderEpicDropdown(); renderStateDropdown(); refreshSprintFilterOptions(); renderProjectDropdown(); rebuildView();
      } catch (e) {
        setLoading(false);
        reportLoadError(e);
      }
    });
  });
}
function updateProviderCardStatus(id) {
  const dot = $(`pv-${id}-dot`);
  const status = $(`pv-${id}-status`);
  if (!dot || !status) return;
  const configured = !!storage.getPat(id);
  dot.classList.toggle('on', configured);
  if (configured) {
    const dstr = new Date(storage.getPatSavedAt(id)).toLocaleDateString(i18n.getLanguage());
    status.innerHTML = `<i class="fas fa-circle-check" style="color:var(--green)"></i> <span style="color:var(--green)">${i18n.t('settings.providerConfigured', { date: dstr })}</span>`;
  } else {
    status.innerHTML = `<i class="far fa-circle"></i> ${i18n.t('settings.providerNotConfigured')}`;
  }
}

function setupSettingsModal() {
  setupSettingsTabs();
  setupGeneralSettingsTab();
  renderOtherProvidersList();
  $('settingsBtn').addEventListener('click', async () => {
    $('patInput').value = '';
    const adoCfg = storage.getConfig('ado');
    $('adoOrgInput').value = adoCfg.org || '';
    $('adoProjectInput').value = adoCfg.project || '';
    updatePatModalStatus();
    $('patModal').style.display = 'flex';
    renderCustomFieldsList();
    setTimeout(() => $('patInput').focus(), 50);
    // Auto-load custom fields catalogue if a PAT is present
    if (getPat()) {
      const list = $('customFieldsList');
      list.innerHTML = `<div class="epic-no-results"><i class="fas fa-spinner fa-spin"></i> ${i18n.t('settings.customFieldsLoading')}</div>`;
      try {
        availableCustomFields = await ado.fetchAvailableCustomFields();
        // Always logged (not gated by debugMode): a silent failure here used to leave the
        // user staring at an empty list with zero trace in their logs (spec TODO 8.1).
        logger.always(`custom fields auto-load: ${availableCustomFields.length} fields returned`, 'INFO');
        renderCustomFieldsList();
      } catch (err) {
        logger.always('custom fields auto-load FAILED: ' + err.message, 'ERROR');
        list.innerHTML = `<div class="epic-no-results"><i class="fas fa-triangle-exclamation warn-ic"></i> ${i18n.t('settings.customFieldsLoadFailed', { err: escapeHtml(err.message) })}</div>`;
      }
    }
  });
  $('patCancelBtn').addEventListener('click', () => { $('patModal').style.display = 'none'; });
  $('patClearBtn').addEventListener('click', async () => {
    await setPat(null);
    storage.clearCache();
    ALL_NODES = [];
    rebuildIndexAndRollup();
    syncEpicSelectionWithData();
    syncStateFilterWithData();
    syncProjectFilterWithData();
    renderEpicDropdown();
    renderStateDropdown();
    refreshSprintFilterOptions();
    renderProjectDropdown();
    $('patModal').style.display = 'none';
    updateLastUpdated();
    rebuildView();
    logger.always('PAT removed, local cache cleared');
    showToast(i18n.t('toast.patRemoved'));
  });
  $('patSaveBtn').addEventListener('click', async () => {
    const p = $('patInput').value.trim();
    const orgVal = $('adoOrgInput').value.trim();
    const projectVal = $('adoProjectInput').value.trim();
    const config = { org: orgVal, project: projectVal };
    // Org/project can be changed even without rotating the token (e.g. fixing a typo, or
    // pointing the same PAT at a different org the account also has access to) — but
    // there must be an existing PAT to attach the config to; with no PAT at all yet, an
    // empty token field is still a no-op, same convention as before this field existed.
    if (!p && !getPat()) { $('patModal').style.display = 'none'; return; }
    await setPat(p || getPat(), config);
    trackAppEvent('provider-configured', { provider: 'ado' }); // spec TODO 24 — provider TYPE only, never org/project/token
    $('patModal').style.display = 'none';
    try {
      await loadFromADO();
      renderEpicDropdown();
      renderStateDropdown();
      refreshSprintFilterOptions();
      renderProjectDropdown();
      rebuildView();
    } catch (e) {
      setLoading(false);
      reportLoadError(e);
    }
  });
  $('patModal').addEventListener('click', e => {
    if (e.target === $('patModal')) $('patModal').style.display = 'none';
  });
  $('customFieldsSearchInput').addEventListener('input', renderCustomFieldsList);
  $('loadCustomFieldsBtn').addEventListener('click', async () => {
    if (!getPat()) { showToast(i18n.t('toast.configurePat'), true); return; }
    const btn = $('loadCustomFieldsBtn');
    const original = btn.innerHTML;
    btn.disabled = true; btn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> ${i18n.t('settings.customFieldsLoading')}`;
    try {
      availableCustomFields = await ado.fetchAvailableCustomFields();
      logger.always(`custom fields manual load: ${availableCustomFields.length} fields returned`, 'INFO');
      renderCustomFieldsList();
    } catch (err) {
      logger.always('custom fields manual load FAILED: ' + err.message, 'ERROR');
      showToast(i18n.t('toast.customFieldsLoadError', { err: err.message }), true);
    } finally {
      btn.disabled = false; btn.innerHTML = original;
    }
  });
}

// ── first-run wizard (spec TODO 9.1) ─────────────────────────────────
// Shown INSTEAD of the Gantt view (full-screen overlay, same z-index tier as modals) the
// first time the app boots with no PAT configured, walking a non-expert user through
// creating one. Skippable — declining just leaves the normal empty-state Gantt behind it.
function showWizard() {
  // Prefilled from any already-saved config (e.g. PAT was cleared but org was kept), NOT
  // from ado.org's own fallback default — that fallback exists for THIS app's original
  // deployment only (spec TODO 12.1) and would be actively wrong to suggest to a brand
  // new user pointing Gantt AI at their own organization for the first time.
  $('wizardOrgInput').value = storage.getConfig('ado').org || '';
  $('wizardPatInput').value = '';
  $('wizardStatusHint').textContent = '';
  $('wizardOverlay').style.display = 'flex';
}
function hideWizard() { $('wizardOverlay').style.display = 'none'; }
function setupWizard() {
  $('wizardOpenPatPageBtn').addEventListener('click', () => {
    const org = $('wizardOrgInput').value.trim() || ado.org;
    openExternal(`https://dev.azure.com/${org}/_usersSettingsSecurity`);
  });
  $('wizardSkipBtn').addEventListener('click', () => { hideWizard(); maybeStartTour(); });
  $('wizardSaveBtn').addEventListener('click', async () => {
    const p = $('wizardPatInput').value.trim();
    const org = $('wizardOrgInput').value.trim();
    if (!org) { $('wizardOrgInput').focus(); return; }
    if (!p) { $('wizardPatInput').focus(); return; }
    await setPat(p, { org, project: '' });
    trackAppEvent('provider-configured', { provider: 'ado' }); // spec TODO 24
    hideWizard();
    maybeStartTour();
    try {
      await loadFromADO();
      renderEpicDropdown();
      renderStateDropdown();
      refreshSprintFilterOptions();
      renderProjectDropdown();
      rebuildView();
    } catch (e) {
      setLoading(false);
      reportLoadError(e);
    }
  });
}

// ── first-run guided tour (spec TODO 11) ────────────────────────────
// Vanilla JS spotlight overlay (no tour library — this app takes no frontend
// frameworks/npm packages, see agent doc Technology Stack). Shown once; "once" is tracked
// in settings.json (`tourCompleted`), not sessionStorage, so it survives restarts as
// requested ("salvi... all'interno... del config.json").
const TOUR_STEPS = [
  { el: '#projectDropdownWrap', titleKey: 'tour.step1.title', bodyKey: 'tour.step1.body' },
  { el: '#trackLabels', titleKey: 'tour.step2.title', bodyKey: 'tour.step2.body' },
  { el: '#canvasArea', titleKey: 'tour.step3.title', bodyKey: 'tour.step3.body' },
  { el: '#statsPanel', titleKey: 'tour.step4.title', bodyKey: 'tour.step4.body' },
  { el: '#settingsBtn', titleKey: 'tour.step5.title', bodyKey: 'tour.step5.body' },
  { el: '#criticalPathBtn', titleKey: 'tour.stepTools.title', bodyKey: 'tour.stepTools.body' },
  { el: '#helpBtn', titleKey: 'tour.step6.title', bodyKey: 'tour.step6.body' },
];
let tourStepIndex = 0;
function positionTourStep() {
  const step = TOUR_STEPS[tourStepIndex];
  const target = document.querySelector(step.el);
  if (!target) { nextTourStep(); return; } // defensive: element missing, skip to next step
  // Spec TODO 52: da quando i comandi vivono su schede del ribbon, il bersaglio di uno step
  // può stare su una scheda non attiva (display:none → rettangolo a zero, riflettore su un
  // punto vuoto). Porta in vista la scheda giusta prima di misurare.
  const stepTab = ribbonTabOf(step.el);
  if (stepTab) {
    if (ribbonCollapsed) setRibbonCollapsed(false);
    if (stepTab !== ribbonTab) activateRibbonTab(stepTab);
  }
  const rect = target.getBoundingClientRect();
  const pad = 6;
  const spot = $('tourSpotlight');
  spot.style.top = (rect.top - pad) + 'px';
  spot.style.left = (rect.left - pad) + 'px';
  spot.style.width = (rect.width + pad * 2) + 'px';
  spot.style.height = (rect.height + pad * 2) + 'px';

  $('tourStepCount').textContent = i18n.t('tour.stepCount', { n: tourStepIndex + 1, total: TOUR_STEPS.length });
  $('tourStepTitle').textContent = i18n.t(step.titleKey);
  $('tourStepBody').textContent = i18n.t(step.bodyKey);
  $('tourNextBtn').textContent = (tourStepIndex === TOUR_STEPS.length - 1) ? i18n.t('tour.done') : i18n.t('tour.next');

  const popup = $('tourPopup');
  popup.style.visibility = 'hidden';
  const popupRect = popup.getBoundingClientRect();
  let top = rect.bottom + 14;
  let left = rect.left;
  if (top + popupRect.height > window.innerHeight - 10) top = Math.max(10, rect.top - popupRect.height - 14);
  if (left + popupRect.width > window.innerWidth - 10) left = window.innerWidth - popupRect.width - 10;
  if (left < 10) left = 10;
  popup.style.top = top + 'px';
  popup.style.left = left + 'px';
  popup.style.visibility = 'visible';
}
function nextTourStep() {
  tourStepIndex++;
  if (tourStepIndex >= TOUR_STEPS.length) { endTour(); return; }
  positionTourStep();
}
function endTour() {
  $('tourOverlay').style.display = 'none';
  storage.setSetting('tourCompleted', true);
}
function startTour() {
  tourStepIndex = 0;
  $('tourOverlay').style.display = 'block';
  positionTourStep();
}
function maybeStartTour() {
  if (!storage.getSetting('tourCompleted', false)) startTour();
}
function setupTour() {
  $('tourNextBtn').addEventListener('click', () => {
    if (tourStepIndex >= TOUR_STEPS.length - 1) endTour(); else nextTourStep();
  });
  $('tourSkipBtn').addEventListener('click', endTour);
}

// ── in-app help (spec TODO 11) ──────────────────────────────────────
// A single scrollable modal, not a separate window/page — content is static translated
// HTML (data-i18n). Most sections carry a real screenshot (resources/icons/help/*.png,
// captured against the real ADO org this app has been developed against throughout);
// a few sections
// (tooltip, providers, language, refresh, shortcuts) are icon-only, either because the
// state is hard to capture reliably (tooltip needs a live hover) or because a static
// screenshot wouldn't add much over the icon + text.
//
// TODO 51 redesign: the index on the left and the search box are built HERE, from the
// sections already in the DOM — never a second hand-maintained list of section names that
// could drift from the markup. Rebuilt on every open so it always reflects the current
// language (i18n.apply() has already rewritten the h4 texts by then).
function buildHelpNav() {
  const nav = $('helpNav');
  const sections = Array.from($('helpModalBody').querySelectorAll('.help-section'));
  nav.innerHTML = '';
  sections.forEach((sec, idx) => {
    if (!sec.id) sec.id = `helpSec${idx}`;
    const h4 = sec.querySelector('h4');
    const iconEl = sec.querySelector('.help-section-icon i');
    const btn = document.createElement('button');
    btn.className = 'help-nav-item';
    btn.dataset.target = sec.id;
    btn.innerHTML = `<i class="${iconEl ? iconEl.className : 'fas fa-circle'}"></i><span></span>`;
    btn.querySelector('span').textContent = h4 ? h4.textContent : '';
    btn.addEventListener('click', () => {
      sec.scrollIntoView({ block: 'start' });
      setActiveHelpNav(sec.id);
    });
    nav.appendChild(btn);
  });
  setActiveHelpNav(sections.length ? sections[0].id : null);
}
function setActiveHelpNav(id) {
  $('helpNav').querySelectorAll('.help-nav-item').forEach(b => b.classList.toggle('active', b.dataset.target === id));
}
// Scroll-spy: the section whose top is closest to (but not past) the reading column's top
// edge is the one being read. Runs off the body's own scroll, not the window's.
function syncHelpNavToScroll() {
  const body = $('helpModalBody');
  const sections = Array.from(body.querySelectorAll('.help-section')).filter(s => s.style.display !== 'none');
  if (!sections.length) return;
  const top = body.scrollTop + 40;
  let current = sections[0];
  sections.forEach(s => { if (s.offsetTop - body.offsetTop <= top) current = s; });
  setActiveHelpNav(current.id);
}
// Live filter over title + body text of every section. Matching is accent-insensitive-ish
// (plain lowercase) and substring-based — the guide is short enough that anything cleverer
// would only add ways to miss a section.
function filterHelpSections(query) {
  const q = (query || '').trim().toLowerCase();
  const body = $('helpModalBody');
  const sections = Array.from(body.querySelectorAll('.help-section'));
  let visible = 0;
  sections.forEach(sec => {
    const match = !q || sec.textContent.toLowerCase().includes(q);
    sec.style.display = match ? '' : 'none';
    const navItem = $('helpNav').querySelector(`.help-nav-item[data-target="${sec.id}"]`);
    if (navItem) navItem.style.display = match ? '' : 'none';
    if (match) visible++;
  });
  $('helpNoResults').style.display = visible ? 'none' : 'flex';
  $('helpSearchClear').style.display = q ? 'block' : 'none';
  if (visible) syncHelpNavToScroll();
}
function openHelpModal(sectionId) {
  $('helpModal').style.display = 'flex';
  buildHelpNav();
  const input = $('helpSearchInput');
  input.value = '';
  filterHelpSections('');
  $('helpModalBody').scrollTop = 0;
  if (sectionId) {
    const sec = $(sectionId);
    if (sec) { sec.scrollIntoView({ block: 'start' }); setActiveHelpNav(sectionId); }
  }
}
function setupHelpModal() {
  $('helpBtn').addEventListener('click', () => openHelpModal());
  $('helpCloseBtn').addEventListener('click', () => { $('helpModal').style.display = 'none'; });
  $('helpModal').addEventListener('click', e => { if (e.target === $('helpModal')) $('helpModal').style.display = 'none'; });
  $('helpModalBody').addEventListener('scroll', syncHelpNavToScroll);
  $('helpSearchInput').addEventListener('input', e => filterHelpSections(e.target.value));
  $('helpSearchClear').addEventListener('click', () => { $('helpSearchInput').value = ''; filterHelpSections(''); $('helpSearchInput').focus(); });
}

// ── donations (spec TODO 11) — PayPal.Me, no SDK/API keys ──────────
// A deep link with the amount baked into the URL path (https://paypal.me/<user>/<amount>
// EUR) — PayPal's own documented format, no app registration or client id needed. The
// username is hardcoded per the user's own request ("metti hardcoded la configurazione
// dell'account paypal").
const PAYPAL_ME_USERNAME = 'upper81';
function openDonationLink(amount) {
  const url = amount ? `https://paypal.me/${PAYPAL_ME_USERNAME}/${amount}EUR` : `https://paypal.me/${PAYPAL_ME_USERNAME}`;
  openExternal(url);
}
function showDonationModal() { $('donationModal').style.display = 'flex'; }
function hideDonationModal() {
  $('donationModal').style.display = 'none';
  storage.setSetting('donationPromptShown', true);
}
function setupDonationModal() {
  $('donateBtn').addEventListener('click', showDonationModal);
  $('donationCloseBtn').addEventListener('click', hideDonationModal);
  $('donationCustomBtn').addEventListener('click', () => { openDonationLink(null); hideDonationModal(); });
  $('donationAmounts').querySelectorAll('.donation-amount').forEach(btn => {
    btn.addEventListener('click', () => { openDonationLink(btn.dataset.amount); hideDonationModal(); });
  });
  $('donationModal').addEventListener('click', e => { if (e.target === $('donationModal')) hideDonationModal(); });
}
// Shown once, at the SECOND app launch (spec: "al secondo avvio... compaia la modale che
// ricorda di poter fare una donazione") — never auto-shown again afterward regardless of
// how many more times the app is opened; the toolbar heart button (setupDonationModal
// above) stays available any time after for someone who wants to donate later.
function maybeShowDonationPrompt() {
  const launchCount = (storage.getSetting('launchCount', 0) || 0) + 1;
  storage.setSetting('launchCount', launchCount);
  if (launchCount === 2 && !storage.getSetting('donationPromptShown', false)) {
    setTimeout(showDonationModal, 600); // let the main window settle first, avoid popping in mid-boot
  }
}

// ── live update (spec TODO 11.8) — see docs/LIVE_UPDATE_PATTERN.md for the full design ─────
// The manifest URL is a user setting (storage 'updateCheckUrl'), not a hardcoded constant:
// the feature is deliberately inert until someone configures it, since no hosting for it
// exists yet — see the pattern doc's "Where the manifest lives" section.
function compareVersions(a, b) {
  const pa = String(a).split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b).split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x - y;
  }
  return 0;
}

// Neutralino has no direct "get my own PID" API — os.execCommand() shells out as a DIRECT
// CHILD of the app's own native process, so $PPID inside that shell IS the app's own pid
// (verified empirically against `ps aux` during development — see agent doc §48; don't
// assume this indirection holds without checking if the underlying shell-out mechanism ever
// changes). `$PPID` is bash/sh syntax — real bug found live on Windows (spec TODO 30): the
// live-update download would stage the zip successfully and then hang forever right here,
// because `echo $PPID`/`pwd` are POSIX-only and execCommand() on Windows runs via cmd.exe,
// which doesn't understand either (no error was ever surfaced — it just never completed).
// cmd.exe has no `$PPID`-equivalent built in at all; walking up the process tree BY NAME
// (via PowerShell's CIM cmdlets) until we find the actual "Gantt AI.exe" ancestor is robust
// regardless of exactly how many shell layers execCommand's own Windows implementation adds
// (unlike trying to guess/hardcode a fixed nesting depth). Written to a temp .ps1 file and
// run with `-File` (same pattern already used to invoke the updater script itself) rather
// than passed inline, to avoid PowerShell's own quoting rules colliding with execCommand's
// shell-wrapping — the same "don't hand-interpolate untrusted/complex content into a shell
// command string" principle as nativefetch.js's curl config file.
// Windows-only: resolves BOTH this app's own PID and its OWN executable's directory in a
// single PowerShell call, by walking up the process tree to find "Gantt AI" (installDir used
// to come from a separate `cd`-based call — see the removed getInstallDir win32 branch below
// this comment used to live in — which broke in a dangerous way once TODO 34 started
// relaunching via `explorer.exe <path>`: launching a GUI app that way does NOT set the new
// process's working directory to the exe's own folder, it can default to
// C:\Windows\System32 instead. A real production run hit exactly this — installDir resolved
// to System32, and the update was only saved from actually landing there by Windows denying
// the write for lacking admin rights, not by anything this app itself checked). Reading
// Win32_Process.ExecutablePath instead is immune to this: it's the OS's own record of the
// running process's binary location, unaffected by how the process was launched.
async function getWinProcessInfo() {
  const script = [
    '$p = Get-CimInstance Win32_Process -Filter "ProcessId=$PID"',
    "while ($p -and $p.Name -notlike 'Gantt AI*') {",
    '  $parentId = $p.ParentProcessId',
    '  if (-not $parentId) { $p = $null; break }',
    '  $p = Get-CimInstance Win32_Process -Filter "ProcessId=$parentId"',
    '}',
    'if ($p) { Write-Output $p.ProcessId; Write-Output $p.ExecutablePath }',
  ].join("\n");
  const dir = `${storage.getDataDir()}/update-staging`;
  await Neutralino.filesystem.createDirectory(dir).catch(() => {});
  const scriptPath = `${dir}/getpid.ps1`;
  await Neutralino.filesystem.writeFile(scriptPath, script);
  try {
    const r = await Neutralino.os.execCommand(`powershell -NoProfile -ExecutionPolicy Bypass -File "${scriptPath}"`);
    logger.debug(`getWinProcessInfo: stdout="${(r.stdOut || '').trim()}" stderr="${(r.stdErr || '').trim()}"`, 'UPDATE');
    const lines = (r.stdOut || '').trim().split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const pid = parseInt(lines[0], 10);
    const exePath = lines[1] || '';
    // Strip the filename ("...\Gantt AI.exe" → "..."), same result `cd` was supposed to give.
    const installDir = exePath ? exePath.replace(/\\[^\\]*$/, '') : '';
    return { pid, installDir };
  } finally {
    Neutralino.filesystem.removeFile(scriptPath).catch(() => {});
  }
}

// POSIX only now (win32 uses getWinProcessInfo() above — see its header comment for why the
// two platforms can no longer share this approach).
async function getOwnPid() {
  const r = await Neutralino.os.execCommand('echo $PPID');
  return parseInt(r.stdOut.trim(), 10);
}

// The process's own working directory IS the install directory to update in place (verified
// empirically: on macOS this equals <App>.app/Contents/Resources — see agent doc §48). POSIX
// only now — see getWinProcessInfo() above for why win32 needed a fundamentally different,
// launch-method-independent approach instead of this `pwd`-based one.
async function getInstallDir() {
  const r = await Neutralino.os.execCommand('pwd');
  return r.stdOut.trim();
}

async function getPlatformKey() {
  const info = await Neutralino.computer.getOSInfo();
  if (info.name === 'Darwin') return 'darwin';
  if (info.name === 'Linux') return 'linux';
  return 'win32';
}

function updaterScriptFileName(platform) { return platform === 'win32' ? 'gantt-ai-updater.ps1' : 'gantt-ai-updater.sh'; }
function updaterScriptPath(platform) { return `${storage.getDataDir()}/updater/${updaterScriptFileName(platform)}`; }

// Copies the bundled default updater script onto REAL disk — resources.neu (where this file
// ships from) isn't directly executable as a standalone OS process, only a real filesystem
// path is. A no-op once already installed; maybeSelfUpdateUpdater() below is what refreshes
// it later, from a remote source, when a newer one is published.
async function ensureUpdaterInstalled(platform) {
  const path = updaterScriptPath(platform);
  const exists = await Neutralino.filesystem.getStats(path).then(() => true).catch(() => false);
  if (!exists) {
    await Neutralino.filesystem.createDirectory(`${storage.getDataDir()}/updater`).catch(() => {});
    const text = await fetchWithTimeout(`updater/${updaterScriptFileName(platform)}`, {}, 20000).then(r => r.text());
    await Neutralino.filesystem.writeFile(path, text);
    if (platform !== 'win32') await Neutralino.os.execCommand(`chmod +x "${path}"`);
  }
  return path;
}

// Fetches a newer updater script as plain TEXT (no zip — a script is inert when not actively
// running an update, so the idle main app can safely overwrite it any time; see the pattern
// doc's "Self-updating the updater" section for why this doesn't have the same "can't
// overwrite a running binary" problem the rest of this feature exists to solve).
async function maybeSelfUpdateUpdater(manifest, platform) {
  if (!manifest.updater || !manifest.updater.version) return;
  const installed = storage.getSetting('updaterInstalledVersion', '0.0.0');
  if (compareVersions(manifest.updater.version, installed) <= 0) return;
  const scriptUrl = manifest.updater.scripts && manifest.updater.scripts[platform];
  if (!scriptUrl) return;
  try {
    const text = await fetchWithTimeout(scriptUrl, {}, 20000).then(r => r.text());
    await Neutralino.filesystem.createDirectory(`${storage.getDataDir()}/updater`).catch(() => {});
    const path = updaterScriptPath(platform);
    await Neutralino.filesystem.writeFile(path, text);
    if (platform !== 'win32') await Neutralino.os.execCommand(`chmod +x "${path}"`);
    storage.setSetting('updaterInstalledVersion', manifest.updater.version);
    logger.always(`updater script self-updated to v${manifest.updater.version}`, 'INFO');
  } catch (e) {
    logger.always(`updater self-update failed: ${e.message}`, 'WARN');
  }
}

let pendingUpdateManifest = null;

// Official manifest, now that the site + /updates/ folder are actually deployed (TODO 13.3)
// — used as the fallback when the user hasn't overridden it in Settings, so live-update
// works out of the box instead of being a silent opt-in nobody discovers.
const DEFAULT_UPDATE_CHECK_URL = 'https://gantt-ai.fly.dev/updates/manifest.json';

// Anonymous usage ping (spec TODO 15) — self-hosted Umami (https://gantt-ai-analytics.fly.dev,
// own instance, own data, never a third party), on a SEPARATE tracked "website" from the
// marketing site so app pings never mix with page-view stats. Sends ONLY the app version and
// OS platform — no user id, no machine identifiers, nothing else. Disclosed in
// website/README.md and the site itself; see docs/BACKLOG.md TODO 15 for why this exists
// (distinct from the live-update check, which only ever fires when the user is offered/checks
// for an update — this fires once per launch, unconditionally, purely for a usage count).
const ANALYTICS_WEBSITE_ID = 'edf4edf8-e14d-42a8-8d37-8aaa1863671e';
// Generic anonymous event sender (spec TODO 24) — every call site below adds ONLY
// non-identifying data (a provider TYPE like 'jira', a theme id, a version number), never
// anything that could identify the user, their org, or their data. `pingAnonymousUsage()`
// (spec TODO 15) was the first and only event before this; now one of several distinct
// named events so "app was launched" can be told apart from "a live update completed",
// "a provider was configured", "a theme was changed" in the aggregate stats.
async function trackAppEvent(name, data) {
  try {
    const version = (typeof NL_APPVERSION !== 'undefined' ? NL_APPVERSION : '1.0.0');
    const platform = await getPlatformKey();
    await fetch('https://gantt-ai-analytics.fly.dev/api/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'event',
        payload: {
          website: ANALYTICS_WEBSITE_ID,
          hostname: 'app',
          url: `/${name}`,
          title: name,
          name,
          data: { version, platform, ...data },
        },
      }),
    });
  } catch (e) {
    logger.debug(`analytics event '${name}' failed (non-fatal): ${e.message || e}`, 'INFO');
  }
}
function pingAnonymousUsage() { return trackAppEvent('app-launch'); }

async function checkForUpdates(manual) {
  const url = storage.getSetting('updateCheckUrl', DEFAULT_UPDATE_CHECK_URL);
  if (!url) {
    if (manual) showToast(i18n.t('update.notConfigured'), true);
    return;
  }
  if (manual) $('updateCheckStatus').textContent = i18n.t('update.checking');
  try {
    // Bug found live (spec TODO 18): "check now" reported "up to date" right after a real
    // new version was deployed — the webview's HTTP cache served a stale manifest.json.
    // Server-side now sends Cache-Control: no-store for /updates/ (see website/nginx.conf),
    // but a cache-busting query param here too means this never regresses even if a future
    // host in front of the manifest ignores that header.
    const bustUrl = url + (url.includes('?') ? '&' : '?') + '_=' + Date.now();
    const manifest = await fetchWithTimeout(bustUrl, { cache: 'no-store' }, 20000).then(r => r.json());
    const platform = await getPlatformKey();
    maybeSelfUpdateUpdater(manifest, platform); // independent of the app-version check below, fire-and-forget
    const cfg = await Neutralino.app.getConfig();
    if (manifest.app && compareVersions(manifest.app.version, cfg.version) > 0) {
      pendingUpdateManifest = manifest;
      let notesHtml = '';
      if (manifest.app.notesUrl) {
        const notesUrl = manifest.app.notesUrl.replace('[LANG]', i18n.getLanguage());
        try {
          const raw = await fetchWithTimeout(notesUrl, {}, 20000).then(r => r.text());
          notesHtml = looksLikeHtml(raw) ? sanitizeHtml(raw) : sanitizeHtml(markdownToHtml(raw));
        } catch (e) { logger.debug('update notes fetch failed: ' + e.message, 'UPDATE'); }
      }
      showUpdateModal(manifest.app.version, notesHtml);
      if (manual) $('updateCheckStatus').textContent = '';
    } else if (manual) {
      $('updateCheckStatus').textContent = i18n.t('update.upToDate');
    }
  } catch (e) {
    logger.debug('update check failed: ' + e.message, 'UPDATE');
    if (manual) $('updateCheckStatus').textContent = i18n.t('update.checkFailed');
  }
}

function showUpdateModal(version, notesHtml) {
  $('updateVersionLine').textContent = i18n.t('update.versionLine', { version });
  $('updateNotesBody').innerHTML = notesHtml || `<p>${i18n.t('update.noNotes')}</p>`;
  $('updateModal').style.display = 'flex';
}

function setupUpdateModal() {
  $('updateCloseBtn').addEventListener('click', () => { $('updateModal').style.display = 'none'; });
  $('updateLaterBtn').addEventListener('click', () => { $('updateModal').style.display = 'none'; });
  $('updateModal').addEventListener('click', e => { if (e.target === $('updateModal')) $('updateModal').style.display = 'none'; });
  $('updateNowBtn').addEventListener('click', () => { if (pendingUpdateManifest) performUpdate(pendingUpdateManifest); });
  $('checkUpdateNowBtn').addEventListener('click', () => checkForUpdates(true));
}

// The actual download → stage → handoff → exit flow — the "Update flow" section of
// docs/LIVE_UPDATE_PATTERN.md, implemented. Hands off to a SEPARATE detached process (the
// updater script) because this running process cannot safely overwrite its own binary.
// A stalled connection (packets accepted, no data ever arrives) leaves a bare `fetch()`
// pending forever — no error, no timeout, just a spinner that never resolves (the exact
// symptom hit live on a real Windows machine testing this for the first time, TODO 28).
// AbortController turns that into a clear, catchable error instead of an infinite wait.
// Used by every live-update network call (manifest check, release notes, updater script,
// package download) — any of them could stall the same way, not just the package download.
async function fetchWithTimeout(url, options, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(`timed out after ${ms}ms fetching ${url}`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function performUpdate(manifest) {
  const btn = $('updateNowBtn');
  const original = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> ${i18n.t('update.downloading')}`;
  try {
    const platform = await getPlatformKey();
    const packageUrl = manifest.app.packages && manifest.app.packages[platform];
    if (!packageUrl) throw new Error(`no package for platform ${platform}`);

    logger.debug(`update: installing updater script for ${platform}`, 'UPDATE');
    const updaterPath = await ensureUpdaterInstalled(platform);
    const stagingDir = `${storage.getDataDir()}/update-staging`;
    await Neutralino.filesystem.createDirectory(stagingDir).catch(() => {});
    const zipPath = `${stagingDir}/update.zip`;
    logger.debug(`update: downloading ${packageUrl}`, 'UPDATE');
    const dlStart = Date.now();
    const buf = await fetchWithTimeout(packageUrl, {}, 90000).then(r => r.arrayBuffer());
    logger.debug(`update: downloaded ${buf.byteLength} bytes in ${Date.now() - dlStart}ms`, 'UPDATE');
    await Neutralino.filesystem.writeBinaryFile(zipPath, buf);
    logger.debug(`update: wrote staged zip to ${zipPath}`, 'UPDATE');

    let installDir, pid;
    if (platform === 'win32') {
      ({ installDir, pid } = await getWinProcessInfo());
    } else {
      installDir = await getInstallDir();
      pid = await getOwnPid();
    }
    logger.debug(`update: installDir=${installDir} pid=${pid}`, 'UPDATE');
    // The updater waits for THIS pid to exit before extracting over installDir — proceeding
    // with a bad one (0, negative, NaN) risks the updater seeing "already gone" immediately
    // and extracting while this app is still running and possibly still writing files. Fail
    // loudly here instead (safe: no files touched yet) rather than silently risking that.
    if (!Number.isFinite(pid) || pid <= 0) throw new Error(`could not determine own process id (got ${pid}) — aborting update for safety`);
    if (!installDir) throw new Error('could not determine install directory — aborting update for safety');
    // Extra guard specific to the System32 incident: installDir MUST be inside the app's own
    // data/known layout, never a bare OS system folder — belt-and-suspenders on top of the
    // getWinProcessInfo() fix itself, in case some other future launch path reintroduces a
    // wrong-directory bug. Better a loud, safe abort here than a silent write attempt there.
    if (platform === 'win32' && /^[a-zA-Z]:\\windows(\\|$)/i.test(installDir)) {
      throw new Error(`install directory resolved to a Windows system folder (${installDir}) — refusing to update for safety`);
    }
    const logPath = `${storage.getDataDir()}/logs/updater.log`;

    // macOS: installDir is <App>.app/Contents/Resources, two levels up is the bundle itself
    // (see agent doc §48). Linux/Windows: flat install dir, binary sits alongside
    // resources.neu — same "launcher cd's into the install dir first" convention this
    // project's own .desktop entries / unlock .command script already rely on.
    // POSIX (darwin/linux): the updater script `eval`s $RELAUNCH as raw shell syntax (see
    // gantt-ai-updater.sh), so `relaunch` must carry its OWN internal quoting to survive that
    // eval — darwin's is a full `open "..."` command, linux's is a bare quoted path (needed
    // for the space in "Gantt AI_linux_x64"). Windows is different: gantt-ai-updater.ps1
    // passes $RelaunchCommand straight to `Start-Process -ArgumentList`, which builds the
    // actual process argument vector itself — it must NOT already contain its own quote
    // characters, or the SEPARATE quoting added below (`-RelaunchCommand "${relaunch}"`)
    // doubles up into `""...""`, which cmd.exe parses inconsistently (real bug, TODO 32 — the
    // live-update got as far as staging+spawning on a real Windows run, then neither
    // extracted nor relaunched, consistent with the updater's mandatory -RelaunchCommand
    // parameter failing to bind on a malformed value before the script body ever ran).
    let relaunch;
    if (platform === 'darwin') relaunch = `open "${installDir}/../.."`;
    else if (platform === 'win32') relaunch = `${installDir}\\Gantt AI.exe`;
    else relaunch = `"${installDir}/Gantt AI_linux_x64"`;

    let spawnCmd;
    if (platform === 'win32') {
      // `start ""` (TODO 34): the POSIX branch below explicitly detaches via nohup+disown
      // so the updater survives this process exiting, not just the JS await — the Windows
      // branch had NO equivalent, it just ran `powershell ...` directly and relied entirely
      // on execCommand's own `{background:true}` to background it. Unconfirmed whether that
      // alone guarantees the child survives this app calling exit() ~400ms later (Windows
      // has no POSIX-style "child dies with parent" default, but a process spawned in a way
      // that's still tied to the caller's console/job could still go down with it) — `start`
      // is cmd.exe's own builtin for launching a genuinely independent process, the standard
      // idiom for exactly this. The empty `""` first argument is `start`'s own title
      // parameter — required so it doesn't mistake the following quoted path for the title
      // (a well-known `start` quoting gotcha; our command doesn't actually start with a
      // quoted token, but supplying it costs nothing and removes the ambiguity outright).
      // `-WindowStyle Hidden` additionally suppresses the console window PowerShell would
      // otherwise flash on screen for the few seconds the updater runs.
      spawnCmd = `start "" powershell -WindowStyle Hidden -ExecutionPolicy Bypass -File "${updaterPath}" -ZipPath "${zipPath}" -InstallDir "${installDir}" -RelaunchCommand "${relaunch}" -WatchPid ${pid} -LogPath "${logPath}"`;
    } else {
      // nohup + disown so the updater survives this process exiting, not just the JS await.
      spawnCmd = `nohup bash "${updaterPath}" "${zipPath}" "${installDir}" '${relaunch}' ${pid} "${logPath}" > /dev/null 2>&1 & disown`;
    }
    // Recorded now, checked on the NEXT boot (see init()) — that's the only point that can
    // confirm the update actually succeeded (this process is about to exit and hand off to
    // a separate updater process; nothing after this point in THIS process can know the
    // outcome). setSetting() debounces its write by 250ms — explicitly flushed so it's
    // actually on disk before exit, not lost to the debounce timer never firing again.
    storage.setSetting('pendingUpdateTo', manifest.app.version);
    await storage.flush();

    logger.always(`spawning updater: ${spawnCmd}`, 'INFO');
    await Neutralino.os.execCommand(spawnCmd, { background: true });

    await new Promise(r => setTimeout(r, 400)); // let the detached process register before we exit
    await Neutralino.app.exit();
  } catch (e) {
    logger.always(`update failed: ${e.message}`, 'ERROR');
    showToast(i18n.t('update.failed', { err: e.message }), true);
    btn.disabled = false;
    btn.innerHTML = original;
  }
}

// Targeted single-item refresh (spec TODO 10.3): called after every successful local
// write (drag/rename/reparent/create) to pull back the AUTHORITATIVE post-write state for
// just that one item — not a full reload — so any ADO-side side effect (workflow rule,
// computed field) is reflected immediately instead of waiting for the next background
// poll (§ AUTO_REFRESH_INTERVAL_MS). Fire-and-forget from call sites: the write itself
// already succeeded and is already reflected optimistically, so a failure here is quiet
// (debug-only) — worst case the optimistic local value stands until the next poll.
async function refreshNodeFromAdo(id) {
  try {
    const idx = ALL_NODES.findIndex(n => n.id === id);
    const adapter = providers.forNode(idx >= 0 ? ALL_NODES[idx] : null);
    const fresh = await adapter.fetchOneWorkItem(id, { customFields: customFieldsSelected, iterationsByProject: PROJECT_ITERATIONS });
    if (idx >= 0) ALL_NODES[idx] = fresh; else ALL_NODES.push(fresh);
    rebuildIndexAndRollup();
    storage.touchCache(ALL_NODES);
    rebuildView();
    logger.debug(`targeted refresh OK for #${id}`, 'API_DEBUG');
  } catch (err) {
    logger.debug(`targeted refresh failed for #${id}: ${err.message}`, 'API_DEBUG');
  }
}

// ── data loading ────────────────────────────────────────────────────
// `silent`: used by the auto-refresh timer (spec TODO 8.2) — skips the blocking
// full-screen loading overlay (which would be intrusive every few minutes) in favor of a
// small spin on the refresh button icon, and skips per-phase progress text updates too.
// Loops over every CONFIGURED provider (spec TODO 7 — "multi-provider simultaneo nella
// stessa timeline") and merges their nodes into one ALL_NODES array; each node already
// carries its own `provider` tag from its adapter's parseNode, so later writes route back
// correctly via providers.forNode(). Only `ado` is verified live; several other providers
// were added without a real account to test against (spec TODO 7 real-provider phase) —
// Promise.allSettled (not Promise.all) so ONE broken/misconfigured provider can never take
// down the others, most importantly never break the user's working ADO connection. Failed
// providers are logged loudly and toasted by name; only fulfilled results are merged.
// TODO 40: Promise.allSettled alone does NOT protect against a provider that never
// resolves/rejects at all (e.g. some adapter-internal hang not caught by that provider's own
// per-request timeouts) — allSettled only settles once every promise in it settles, so one
// stuck provider would still block the loading overlay forever for every provider, silent
// background refreshes included. This caps how long any ONE provider gets before its result
// is treated as a failure — generous enough for a slow/large real instance, but never
// infinite. The underlying call isn't truly cancelled (no AbortController reaches into an
// arbitrary adapter), it's just no longer waited on — acceptable since the alternative was an
// unrecoverable stuck spinner the user had to force-quit the app to escape.
const PROVIDER_LOAD_TIMEOUT_MS = 3 * 60 * 1000;
function withLoadTimeout(promise, providerId) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(
      () => reject(new Error(`provider "${providerId}" didn't finish loading within ${PROVIDER_LOAD_TIMEOUT_MS / 1000}s`)),
      PROVIDER_LOAD_TIMEOUT_MS
    ))
  ]);
}

// TODO 42/46: ESC during a visible (non-silent) load calls cancelLoad() below, which just
// bumps loadGeneration and hides the overlay — not a true network abort (no AbortSignal
// reaches into any adapter's internals), so the abandoned providers keep fetching in the
// background regardless. loadFromADO checks loadGeneration/lastAppliedGeneration AFTER
// Promise.allSettled resolves: it only discards its own results if something NEWER has
// already applied since (see the check below) — a merely-cancelled load whose fetch simply
// finished late still gets applied once it's done, so cancelling an in-progress load "stops
// blocking the UI immediately" without also throwing away whatever it actually managed to
// fetch (spec: user report — ESC on a large Jira/ADO load was showing nothing at all,
// instead of at least the epics/features/stories it had already loaded by the time it
// finished in the background).
let loadGeneration = 0;
// Generation of the last load whose results were actually applied to ALL_NODES — distinct
// from loadGeneration (which bumps on every new load AND on every cancel). Used below to
// tell "cancelled, but nothing more relevant has landed since" (still worth applying once it
// finishes) apart from "genuinely superseded by a newer load that already applied" (safe to
// drop). See the comment at the discard check for why this isn't just loadGeneration again.
let lastAppliedGeneration = 0;
function cancelLoad() {
  loadGeneration++;
  setLoading(false);
  showToast(i18n.t('toast.loadCancelled'));
}

async function loadFromADO(silent = false) {
  const active = providers.configured();
  if (!active.length) throw new Error('NO_PAT');
  const myGeneration = ++loadGeneration;
  if (silent) $('refreshBtn').querySelector('i').classList.add('fa-spin');
  else setLoading(true, i18n.t('loading.title'), i18n.t('loading.sub'));
  const t = logger.time(`full load${silent ? ' (background)' : ''} [${active.map(p => p.id).join(',')}]`);
  // TODO 43: the abandoned provider(s) keep running in the background after cancelLoad()
  // (see withLoadTimeout's own comment — there's no true network abort), and their
  // onProgress callback kept firing regardless, calling setLoading(true, ...) again and
  // making the just-dismissed overlay pop back up on the very next progress tick — exactly
  // the "ESC hides it, then the next bulk's progress brings it back" bug reported live.
  // Guard the callback itself against a generation that's already moved on.
  const settled = await Promise.allSettled(active.map(p => withLoadTimeout(p.loadAllNodes({
    customFields: customFieldsSelected,
    onProgress: silent ? null : (msg) => { if (myGeneration === loadGeneration) setLoading(true, msg, p.displayName); }
  }), p.id)));
  if (myGeneration < lastAppliedGeneration) {
    // Genuinely stale: a NEWER load has already applied its (more relevant) results while
    // this one was still fetching. Applying this one now would overwrite fresher data with
    // older leftovers — drop it. This is NOT the same as "was cancelled" — a cancelled load
    // (ESC) still bumps loadGeneration, but nothing newer may have actually landed yet, in
    // which case its results are still the best available and ARE applied below (spec: user
    // report — pressing ESC on a big Jira/ADO load discarded everything instead of showing
    // whatever had actually finished fetching by the time it completed in the background).
    logger.always(`load [${active.map(p => p.id).join(',')}] finished after a newer load already applied — discarding its results`, 'INFO');
    if (silent) $('refreshBtn').querySelector('i').classList.remove('fa-spin');
    return;
  }
  const results = [];
  const failedProviderIds = new Set();
  settled.forEach((s, i) => {
    const p = active[i];
    if (s.status === 'fulfilled') { results.push(s.value); return; }
    failedProviderIds.add(p.id);
    logger.always(`load failed for provider ${p.id}: ${s.reason && (s.reason.message || s.reason)}`, 'ERROR');
    if (!silent) showToast(i18n.t('toast.providerLoadFailed', { provider: p.displayName, err: s.reason && s.reason.message }), true);
  });
  const freshNodes = results.flatMap(r => r.nodes);
  // A provider that failed or was abandoned THIS round keeps showing its last-known-good
  // nodes instead of vanishing from the Gantt — a transient failure (network blip, timeout,
  // a temporarily over-scoped PAT) shouldn't silently wipe out data that loaded fine before
  // (spec: user report — ADO bars disappearing after an intermittent background refresh
  // failure, even though an earlier load in the same session had succeeded).
  const keptNodes = failedProviderIds.size ? ALL_NODES.filter(n => failedProviderIds.has(n.provider)) : [];
  if (keptNodes.length) logger.always(`kept ${keptNodes.length} previously-loaded node(s) for failed provider(s) ${[...failedProviderIds].join(',')}`, 'WARN');
  const nodes = freshNodes.concat(keptNodes);
  // Merge per-project iteration calendars from every provider. Project names are assumed
  // unique across providers (true for ado today, the only configured one); a future
  // second provider sharing a project name would need this namespaced by provider id.
  const iterationsByProject = new Map();
  results.forEach(r => r.iterationsByProject.forEach((v, k) => iterationsByProject.set(k, v)));
  for (const [k, v] of PROJECT_ITERATIONS) { if (!iterationsByProject.has(k)) iterationsByProject.set(k, v); }
  ALL_NODES = nodes;
  PROJECT_ITERATIONS = iterationsByProject;
  lastAppliedGeneration = myGeneration;
  rebuildIterationsFlat();
  rebuildIndexAndRollup();
  syncEpicSelectionWithData();
  syncStateFilterWithData();
  syncProjectFilterWithData();
  // Predecessor links change with every fresh load — a stale critical path (computed
  // against the previous ALL_NODES) would highlight bars that may no longer even exist.
  if (criticalPathVisible) criticalPathIds = computeCriticalPath();
  storage.setCache(ALL_NODES, PROJECT_ITERATIONS);
  const okProviders = active.filter((p, i) => settled[i].status === 'fulfilled');
  t.end(`(${nodes.length} nodes, ${ALL_ITERATIONS_FLAT.length} dated iterations across ${iterationsByProject.size} projects)`);
  logger.always(`loaded ${nodes.length} nodes from ${okProviders.map(p => p.displayName).join(' + ') || 'no provider (all failed)'}${silent ? ' (background auto-refresh)' : ''}`);
  if (silent) $('refreshBtn').querySelector('i').classList.remove('fa-spin');
  else setLoading(false);
  updateLastUpdated();
}

// ── background auto-refresh (spec TODO 8.2) ─────────────────────────
// The prototype's "live" behavior only ever meant "ADO is queried fresh, not baked into a
// static file" — there was never a polling/push mechanism, in the old python-http-server
// build or in this port: data only updated on an explicit 🔄 Live click. This adds an
// actual background poll so changes made in ADO by others show up without the user having
// to remember to refresh. ADO has no push/webhook channel a desktop app can subscribe to
// without standing up a server, so polling is the only realistic option.
// 2 minutes (spec TODO 10.3, reduced from 5): now a SAFETY NET for changes made by others
// directly in ADO — the app's own writes get an immediate targeted refresh instead
// (refreshNodeFromAdo, called right after every drag/rename/reparent/quick-bar-create), so
// this interval no longer has to double as the primary "did MY change land" signal.
const AUTO_REFRESH_INTERVAL_MS = 2 * 60 * 1000;
let autoRefreshTimer = null;
let backgroundLoadInFlight = false;
function scheduleAutoRefresh() {
  clearTimeout(autoRefreshTimer);
  if (!getPat()) return; // re-armed from setPat()/patClearBtn once a PAT exists again
  autoRefreshTimer = setTimeout(async () => {
    // Mid-drag or another load already running: don't fight it — just try again next tick.
    if (backgroundLoadInFlight || barDrag || !getPat()) { scheduleAutoRefresh(); return; }
    backgroundLoadInFlight = true;
    try {
      await loadFromADO(true);
      renderEpicDropdown(); renderStateDropdown(); renderProjectDropdown(); refreshSprintFilterOptions(); rebuildView();
    } catch (e) {
      // Quiet on failure (logged, not toasted) — a stale/expired PAT would otherwise pop
      // an error toast every 5 minutes until the user notices; they'll get the loud
      // version of this error the next time they act on something that needs a write.
      logger.always('auto-refresh failed: ' + e.message, 'WARN');
    } finally {
      backgroundLoadInFlight = false;
      scheduleAutoRefresh();
    }
  }, AUTO_REFRESH_INTERVAL_MS);
}
function updateLastUpdated() {
  const el = $('lastUpdated');
  const ts = storage.getCache().ts;
  if (ts) {
    const d = new Date(ts);
    el.innerHTML = `<span class="live-dot"></span>${d.toLocaleTimeString(i18n.getLanguage(), { hour: '2-digit', minute: '2-digit' })}`;
  } else {
    el.innerHTML = '<span style="color:var(--muted)">nessun dato</span>';
  }
}
function reportLoadError(e) {
  logger.always(`load error: ${e.message}`, 'ERROR');
  if (/401/.test(e.message)) {
    showToast(i18n.t('toast.patExpired'), true);
  } else {
    showToast(i18n.t('toast.loadError', { err: e.message }), true);
  }
}

// ── TODO 1: quick work item creation from the sidebar ──────────────
// Child types follow the ADO hierarchy. Feature and User Story can also nest under
// themselves (Feature → Feature, US → US); Task/Bug/Epic never self-nest.
const CHILD_TYPES = {
  'Epic': ['Feature'],
  'Feature': ['Feature', 'User Story'],
  'User Story': ['User Story', 'Task']
};
// Flat Font Awesome icons (DevOps Time family requirement), ADO-like colors via CSS
const TYPE_ICONS = { 'Epic': 'fa-crown', 'Feature': 'fa-trophy', 'User Story': 'fa-book-open', 'Task': 'fa-list-check' };
const TYPE_ICON_CLASS = { 'Epic': 'wi-epic', 'Feature': 'wi-feature', 'User Story': 'wi-us', 'Task': 'wi-task' };
function typeIconHtml(type) {
  return TYPE_ICONS[type] ? `<i class="fas ${TYPE_ICONS[type]} ${TYPE_ICON_CLASS[type] || ''}"></i>` : '';
}
let createCtx = null; // { parentNode, type }

function closeTypeMenu() {
  const m = $('typeMenu');
  if (m) m.remove();
}
function showTypeMenu(x, y, parentNode) {
  closeTypeMenu();
  const types = CHILD_TYPES[parentNode.type] || [];
  if (!types.length) return;
  const menu = document.createElement('div');
  menu.className = 'type-menu';
  menu.id = 'typeMenu';
  types.forEach(t => {
    const item = document.createElement('div');
    item.className = 'type-menu-item';
    item.innerHTML = `${typeIconHtml(t)} Nuovo <b>${escapeHtml(t)}</b> figlio`;
    item.addEventListener('click', (e) => {
      e.stopPropagation();
      closeTypeMenu();
      openCreateModal(parentNode, t);
    });
    menu.appendChild(item);
  });
  menu.style.left = Math.min(x, window.innerWidth - 200) + 'px';
  menu.style.top = Math.min(y + 4, window.innerHeight - 60) + 'px';
  document.body.appendChild(menu);
  setTimeout(() => document.addEventListener('click', closeTypeMenu, { once: true }), 0);
}

// Default Target = end of the CURRENT iteration in the parent's OWN project calendar,
// else the next future one; if that project has no configured iterations at all, falls
// back to a generic +14 days (spec §4 generalization — no more shared global calendar).
function suggestedTargetDate(project) {
  const dated = (PROJECT_ITERATIONS.get(project) || []).filter(it => it.start && it.finish);
  const current = dated.find(it => it.start <= TODAY && TODAY <= it.finish);
  if (current) return { date: current.finish, name: current.name };
  const future = dated.filter(it => it.start > TODAY).sort((a, b) => a.start.localeCompare(b.start))[0];
  if (future) return { date: future.finish, name: future.name };
  return { date: addDays(TODAY, 14), name: null };
}
function openCreateModal(parentNode, type) {
  if (!getPat()) { showToast(i18n.t('toast.configurePatSettings'), true); return; }
  createCtx = { parentNode, type };
  $('createModalTitle').innerHTML = `${typeIconHtml(type)} ${i18n.t('createModal.newItem')} — ${escapeHtml(type)}`;
  // Bug found live (spec TODO 16): this button's label used to be a hardcoded "Crea su Azure
  // DevOps" regardless of which provider parentNode actually belongs to — the ACTUAL create
  // call below already correctly routes through providers.forNode(parentNode) to the right
  // adapter (Jira/GitLab/etc. never silently got routed to ADO), but the misleading label
  // alone was enough to make a user believe (reasonably) that clicking it would write to
  // Azure DevOps no matter what. Fixed by naming the real target adapter explicitly.
  const createAdapter = providers.forNode(parentNode);
  $('createSaveBtn').innerHTML = `<i class="fas fa-plus"></i> ${i18n.t('createModal.create', { provider: createAdapter.displayName })}`;
  const target = suggestedTargetDate(parentNode.project);
  $('createModalContext').innerHTML =
    `${i18n.t('createModal.childOf')} <b>#${parentNode.id} ${escapeHtml(parentNode.title)}</b>` +
    ` ${i18n.t('createModal.inProject')} <b>${escapeHtml(parentNode.project)}</b>.` +
    (target.name
      ? ` ${i18n.t('createModal.targetSuggested', { sprint: `<b>${escapeHtml(target.name)}</b>` })}`
      : ` <span style="color:var(--muted)">${i18n.t('createModal.targetNoCalendar')}</span>`);
  $('createTitle').value = '';
  $('createDescription').value = '';
  $('createStart').value = TODAY;         // default: oggi
  $('createFinish').value = '';           // default: vuoto
  $('createTarget').value = target.date;
  $('createEffort').value = '';
  renderCreateCustomFields(parentNode);
  $('createModal').style.display = 'flex';
  setTimeout(() => $('createTitle').focus(), 50);
}
// TODO 11: the create modal never had inputs for the custom fields the user picked in
// Settings — they were configured to APPEAR (tooltip) but not to be SET at creation time.
// ADO-only for now (customFieldsSelected/customFieldsMeta are a single flat list, not yet
// per-provider — same scope boundary as the rest of the custom-fields flow, spec TODO 9).
function renderCreateCustomFields(parentNode) {
  const wrap = $('createCustomFieldsWrap');
  const adapter = providers.forNode(parentNode);
  if (adapter.id !== 'ado' || !customFieldsSelected.size) { wrap.innerHTML = ''; return; }
  wrap.innerHTML = [...customFieldsSelected].sort((a, b) => (customFieldsMeta[a] || a).localeCompare(customFieldsMeta[b] || b)).map(rn => {
    const inputId = 'cf-create-' + rn.replace(/[^a-zA-Z0-9]/g, '_');
    return `<div class="form-row"><div class="form-field">
      <label for="${inputId}">${escapeHtml(customFieldsMeta[rn] || rn)}</label>
      <input type="text" id="${inputId}" data-refname="${escapeHtml(rn)}" autocomplete="off">
    </div></div>`;
  }).join('');
}
function collectCreateCustomFields() {
  const values = {};
  $('createCustomFieldsWrap').querySelectorAll('input[data-refname]').forEach(input => {
    const v = input.value.trim();
    if (v) values[input.dataset.refname] = v;
  });
  return values;
}
async function submitCreateModal() {
  if (!createCtx) return;
  const title = $('createTitle').value.trim();
  if (!title) { showToast(i18n.t('toast.titleRequired'), true); $('createTitle').focus(); return; }
  const btn = $('createSaveBtn');
  const original = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Creo...';
  try {
    const adapter = providers.forNode(createCtx.parentNode);
    const wi = await adapter.createWorkItem(createCtx.parentNode.project, createCtx.type, {
      title,
      description: $('createDescription').value.trim(),
      start: $('createStart').value || undefined,
      finish: $('createFinish').value || undefined,
      target: $('createTarget').value || undefined,
      effort: $('createEffort').value || undefined,
      parentId: createCtx.parentNode.id,
      customFields: collectCreateCustomFields()
    });
    // ADO is the source of truth (spec TODO 5): the node comes from the POST response,
    // normalized exactly like a fetched one, then merged into the local model.
    // `project` here is a fallback the adapter MAY use — ADO derives it from the raw
    // response's own fields and ignores this, but Trello's cardToNode() (and potentially
    // other non-ADO adapters) take `project` from opts with no other source, so omitting it
    // left every newly-created Trello card with `project: undefined`. That in turn poisoned
    // getAllKnownProjects()'s project Set with an `undefined` entry, which crashed the
    // project filter dropdown (`p.project.replace()` on an entry with no `.project`) on the
    // very next render — found live (spec TODO 17) right after creating a real Trello card.
    // The new item's project is always its parent's, same as parentId below.
    const node = adapter.parseWorkItem(wi, { iterationsByProject: PROJECT_ITERATIONS, customFields: customFieldsSelected, project: createCtx.parentNode.project });
    ALL_NODES.push(node);
    rebuildIndexAndRollup();
    storage.touchCache(ALL_NODES);
    rebuildView();
    $('createModal').style.display = 'none';
    createCtx = null;
    showToast(i18n.t('toast.itemCreated', { type: node.type, id: node.id, provider: adapter.displayName }));
  } catch (err) {
    logger.always(`create failed: ${err.message}`, 'ERROR');
    showToast(i18n.t('toast.createFailed', { err: err.message }), true);
  } finally {
    btn.disabled = false; btn.innerHTML = original;
  }
}
// ── dependency (predecessor) editor (spec TODO 44) ──────────────────
function openDependencyModal(node) {
  const modal = $('depModal');
  modal.dataset.nodeId = String(node.id);
  modal.dataset.provider = node.provider;
  $('depModalContext').innerHTML = `${i18n.t('dep.for')} <b>${escapeHtml(node.externalKey || '#' + node.id)} ${escapeHtml(node.title)}</b>`;
  renderDepCurrentList(node);
  $('depSearchInput').value = '';
  $('depSearchResults').innerHTML = '';
  hideTooltip();
  modal.style.display = 'flex';
}
function renderDepCurrentList(node) {
  const list = $('depCurrentList');
  const preds = node.predecessors || [];
  if (!preds.length) { list.innerHTML = `<span style="color:var(--muted);font-size:12px">${i18n.t('dep.noneYet')}</span>`; return; }
  list.innerHTML = preds.map(pid => {
    const pnode = ALL_NODES.find(n => n.provider === node.provider && n.id === pid);
    const label = pnode ? `${pnode.externalKey || '#' + pnode.id} ${pnode.title}` : `#${pid}`;
    return `<span class="dep-chip" style="max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${escapeHtml(label)}">${escapeHtml(label)}<button data-remove="${escapeHtml(String(pid))}" title="${i18n.t('dep.remove')}">✕</button></span>`;
  }).join('');
  list.querySelectorAll('button[data-remove]').forEach(btn => {
    btn.addEventListener('click', () => {
      const raw = btn.dataset.remove;
      const pid = preds.find(p => String(p) === raw); // preserve original type (number/string)
      removeDependency(node, pid !== undefined ? pid : raw);
    });
  });
}
function renderDepSearchResults(node) {
  const q = $('depSearchInput').value.trim().toLowerCase();
  const results = $('depSearchResults');
  if (!q) { results.innerHTML = ''; return; }
  const preds = new Set((node.predecessors || []).map(String));
  const matches = ALL_NODES.filter(n =>
    n.provider === node.provider && n.id !== node.id && !preds.has(String(n.id)) &&
    (String(n.id).toLowerCase().includes(q) || (n.externalKey || '').toLowerCase().includes(q) || (n.title || '').toLowerCase().includes(q))
  ).slice(0, 30);
  results.innerHTML = matches.length
    ? matches.map(n => `<div class="dep-result-row" data-id="${escapeHtml(String(n.id))}"><span class="dep-result-id">${escapeHtml(n.externalKey || '#' + n.id)}</span><span>${escapeHtml(n.title)}</span></div>`).join('')
    : `<div class="dep-result-row" style="color:var(--muted);cursor:default">${i18n.t('dep.noResults')}</div>`;
  results.querySelectorAll('.dep-result-row[data-id]').forEach(row => {
    row.addEventListener('click', () => {
      const pnode = ALL_NODES.find(n => n.provider === node.provider && String(n.id) === row.dataset.id);
      if (pnode) addDependency(node, pnode.id);
      $('depSearchInput').value = '';
      results.innerHTML = '';
    });
  });
}
// Shared by add/removeDependency below AND by their own undo/redo closures — a removal's
// undo is just re-adding the same link and vice versa, so one function parameterized on
// `add` covers all four directions (do-add, do-remove, undo-of-add=remove, undo-of-remove=add)
// instead of duplicating the same write+local-state-update logic four times.
async function applyDependencyChange(node, predecessorId, add) {
  const p = providers.forNode(node);
  await p.setDependency(node.project, node.id, predecessorId, add);
  node.predecessors = add
    ? [...new Set([...(node.predecessors || []), predecessorId])]
    : (node.predecessors || []).filter(pid => pid !== predecessorId);
  storage.touchCache(ALL_NODES);
  if (criticalPathVisible) criticalPathIds = computeCriticalPath();
  renderDepCurrentList(node);
  invalidate();
  refreshNodeFromAdo(node.id);
}
async function addDependency(node, predecessorId) {
  const p = providers.forNode(node);
  if (!p || typeof p.setDependency !== 'function') {
    showToast(i18n.t('dep.unsupported', { provider: node.provider }), true);
    return;
  }
  try {
    await applyDependencyChange(node, predecessorId, true);
    showToast(i18n.t('dep.added'));
    pushUndo({
      label: i18n.t('undo.depAdd', { id: node.id }),
      undo: () => applyDependencyChange(node, predecessorId, false),
      redo: () => applyDependencyChange(node, predecessorId, true)
    });
  } catch (err) {
    logger.always(`setDependency add failed for #${node.id} -> #${predecessorId}: ${err.message}`, 'ERROR');
    showToast(i18n.t('dep.writeFailed', { err: err.message }), true);
  }
}
async function removeDependency(node, predecessorId) {
  const p = providers.forNode(node);
  if (!p || typeof p.setDependency !== 'function') return;
  try {
    await applyDependencyChange(node, predecessorId, false);
    showToast(i18n.t('dep.removed'));
    pushUndo({
      label: i18n.t('undo.depRemove', { id: node.id }),
      undo: () => applyDependencyChange(node, predecessorId, true),
      redo: () => applyDependencyChange(node, predecessorId, false)
    });
  } catch (err) {
    logger.always(`setDependency remove failed for #${node.id} -> #${predecessorId}: ${err.message}`, 'ERROR');
    showToast(i18n.t('dep.writeFailed', { err: err.message }), true);
  }
}
function setupDependencyModal() {
  const modal = $('depModal');
  $('depCloseBtn').addEventListener('click', () => { modal.style.display = 'none'; });
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.style.display = 'none'; });
  let debounceTimer = null;
  $('depSearchInput').addEventListener('input', () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      const node = ALL_NODES.find(n => n.provider === modal.dataset.provider && String(n.id) === modal.dataset.nodeId);
      if (node) renderDepSearchResults(node);
    }, 150);
  });
}

// ── capacity / workload view (spec TODO 44) ──────────────────────────
// Weekly effort-per-assignee, each item's effort spread evenly across its own day-span (a
// 40h item running 10 days contributes 4h/day to whichever weeks it overlaps) — simple and
// has no per-provider dependency (works off fields every provider already normalizes), at
// the cost of not knowing a person's REAL day-to-day pacing within an item. Good enough for
// "who's overloaded, roughly when" at a glance, which is what was actually asked for.
function computeCapacityData(weeksBack, weeksForward) {
  const isoWeekStart = (d) => {
    const dt = new Date(d + 'T00:00:00Z');
    const day = (dt.getUTCDay() + 6) % 7; // Monday = 0
    dt.setUTCDate(dt.getUTCDate() - day);
    return dt.toISOString().slice(0, 10);
  };
  const firstWeek = addDays(isoWeekStart(TODAY), -7 * weeksBack);
  const weeks = [];
  for (let i = 0; i < weeksBack + weeksForward; i++) weeks.push(addDays(firstWeek, i * 7));

  const byAssignee = new Map(); // assignee display name → hours[] (one slot per week)
  ALL_NODES.forEach(node => {
    if (node.type !== 'User Story') return; // only leaves carry a direct assignee+effort here
    if (!matchesFilter(node, filterMode)) return;
    if (['Closed', 'Removed'].includes(node.state)) return;
    if (!node.rawEffort || node.rawEffort <= 0) return;
    const start = node.rawStart, finish = node.rawFinish || node.rawTarget;
    if (!start || !finish) return;
    const totalDays = Math.max(1, diffDays(start, finish) + 1);
    const perDay = node.rawEffort / totalDays;
    const assignee = node.assignee && node.assignee !== '—' ? node.assignee : i18n.t('capacity.unassigned');
    if (!byAssignee.has(assignee)) byAssignee.set(assignee, new Array(weeks.length).fill(0));
    const arr = byAssignee.get(assignee);
    weeks.forEach((wStart, wi) => {
      const wEnd = addDays(wStart, 6);
      const overlapStart = start > wStart ? start : wStart;
      const overlapEnd = finish < wEnd ? finish : wEnd;
      if (overlapStart > overlapEnd) return;
      arr[wi] += perDay * (diffDays(overlapStart, overlapEnd) + 1);
    });
  });
  return { weeks, byAssignee };
}
// Il rendering è parametrico sul contenitore (spec TODO 52): la stessa tabella serve sia la
// modale sia il widget agganciato nel dock di destra, senza duplicare il calcolo.
// Etichetta di colonna nel formato della lingua scelta (spec TODO 55): prima era un crudo
// "MM-DD" ricavato con slice(5), che per metà del mondo si legge al contrario. Intl fa il
// lavoro con i codici lingua che l'app usa già ('it', 'en', 'ja', ...).
function formatWeekLabel(isoDate) {
  const d = new Date(isoDate + 'T00:00:00');
  try {
    return new Intl.DateTimeFormat(i18n.getLanguage(), { day: 'numeric', month: 'short' }).format(d);
  } catch {
    return isoDate.slice(5); // se una lingua non fosse supportata da Intl, meglio il vecchio formato che niente
  }
}
// Sprint che copre quella settimana (spec TODO 55). Stesso insieme di iterazioni usato per
// le bande del righello — quindi solo i progetti attualmente selezionati — e a parità di
// settimana vince quello che la copre di più: una settimana può essere a cavallo di due
// sprint, e mostrarli entrambi in una cella stretta non aiuterebbe nessuno.
function sprintForWeek(weekStart) {
  const its = projectFilterSet ? ALL_ITERATIONS_FLAT.filter(it => projectFilterSet.has(it.project)) : ALL_ITERATIONS_FLAT;
  if (!its.length) return '';
  const weekEnd = addDays(weekStart, 6);
  let best = null, bestOverlap = 0;
  its.forEach(it => {
    const s = it.start > weekStart ? it.start : weekStart;
    const f = it.finish < weekEnd ? it.finish : weekEnd;
    if (s > f) return;
    const days = diffDays(s, f) + 1;
    if (days > bestOverlap) { bestOverlap = days; best = it; }
  });
  return best ? iterationLeaf(best.path) || best.name : '';
}
function renderCapacityInto(wrap, threshold, weeksBack, weeksForward) {
  const { weeks, byAssignee } = computeCapacityData(weeksBack, weeksForward);
  if (!byAssignee.size) { wrap.innerHTML = `<p style="padding:16px;color:var(--muted)">${i18n.t('capacity.empty')}</p>`; return; }
  const rows = [...byAssignee.entries()].sort((a, b) => b[1].reduce((s, v) => s + v, 0) - a[1].reduce((s, v) => s + v, 0));
  const header = `<tr><th>${i18n.t('capacity.assignee')}</th>${weeks.map(w => {
    const sp = sprintForWeek(w);
    return `<th><div class="cap-week">${escapeHtml(formatWeekLabel(w))}</div>${sp ? `<div class="cap-sprint" title="${escapeHtml(sp)}">${escapeHtml(sp)}</div>` : ''}</th>`;
  }).join('')}</tr>`;
  const body = rows.map(([assignee, arr]) => {
    const cells = arr.map(v => {
      const ratio = v / threshold;
      const bg = v <= 0.05 ? 'transparent' : ratio > 1 ? '#ef444488' : ratio > 0.75 ? '#f59e0b66' : '#22c55e44';
      return `<td style="background:${bg}">${v > 0.05 ? Math.round(v) : ''}</td>`;
    }).join('');
    return `<tr><td>${escapeHtml(assignee)}</td>${cells}</tr>`;
  }).join('');
  wrap.innerHTML = `<table class="capacity-table"><thead>${header}</thead><tbody>${body}</tbody></table>`;
}
function renderCapacityTable() {
  renderCapacityInto($('capacityTableWrap'), parseFloat($('capacityThreshold').value) || 40, 4, 12);
}

// ── dock dei widget agganciati (spec TODO 52) ───────────────────────
// Un solo widget oggi (Capacità), ma la struttura è già quella definitiva: il dock è una
// colonna della stessa flexbox del Gantt, quindi "agganciare" toglie larghezza al canvas
// invece di coprirlo, e ogni widget è una <section> indipendente dentro al dock.
let pinnedWidgets = { capacity: false };
function updateWidgetDock() {
  const dock = $('widgetDock');
  const any = Object.values(pinnedWidgets).some(Boolean);
  dock.style.display = any ? 'flex' : 'none';
  $('dockCapacityWidget').style.display = pinnedWidgets.capacity ? 'flex' : 'none';
  $('capacityPinBtn').classList.toggle('on', pinnedWidgets.capacity);
  renderPinnedWidgets();
  resize(); // il canvas ha una larghezza nuova: senza questo resterebbe tagliato o sovradimensionato
}
// Ridisegna il contenuto dei widget agganciati. Chiamata a ogni cambio di dati o di filtri
// (rebuildView) e dopo ogni scrittura che cambia un'assegnazione: il widget Capacità deve
// riflettere subito una riassegnazione, come richiesto.
function renderPinnedWidgets() {
  if (!pinnedWidgets.capacity) return;
  // Meno settimane della modale: la colonna è stretta, 8 settimane restano leggibili.
  renderCapacityInto($('capacityDockWrap'), parseFloat($('capacityDockThreshold').value) || 40, 1, 8);
}
function setWidgetPinned(name, on) {
  pinnedWidgets[name] = !!on;
  storage.setSetting('pinnedWidgets', pinnedWidgets);
  updateWidgetDock();
}
function setupCapacityModal() {
  const modal = $('capacityModal');
  $('capacityBtn').addEventListener('click', () => { modal.style.display = 'flex'; renderCapacityTable(); });
  $('capacityCloseBtn').addEventListener('click', () => { modal.style.display = 'none'; });
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.style.display = 'none'; });
  $('capacityThreshold').addEventListener('input', renderCapacityTable);
  $('capacityPinBtn').addEventListener('click', () => {
    const on = !pinnedWidgets.capacity;
    setWidgetPinned('capacity', on);
    if (on) modal.style.display = 'none'; // agganciato: la modale non serve più, il contenuto è nel dock
  });
  $('capacityUnpinBtn').addEventListener('click', () => setWidgetPinned('capacity', false));
  $('capacityDockThreshold').addEventListener('input', renderPinnedWidgets);
  const saved = storage.getSetting('pinnedWidgets', null);
  if (saved && typeof saved === 'object') pinnedWidgets = Object.assign({ capacity: false }, saved);
  updateWidgetDock();
}

// ── saved views (spec TODO 44) ───────────────────────────────────────
// A named snapshot of the current filter combination — project/state/epic selections, the
// hierarchy level, the sprint filter, and the search text — reapplied with one click. Plain
// settings.json storage (small, infrequent writes, same as every other persisted UI pref).
let savedViews = [];
function loadSavedViews() { savedViews = storage.getSetting('savedViews', []); }
function persistSavedViews() { storage.setSetting('savedViews', savedViews); }
function renderSavedViewsList() {
  const list = $('savedViewsList');
  if (!savedViews.length) { list.innerHTML = `<div class="baseline-status">${i18n.t('views.none')}</div>`; return; }
  list.innerHTML = savedViews.map((v, i) => `
    <div class="saved-view-row" data-idx="${i}">
      <span class="saved-view-name">${escapeHtml(v.name)}</span>
      <button class="saved-view-delete" data-idx="${i}" title="${i18n.t('views.delete')}"><i class="fas fa-trash"></i></button>
    </div>`).join('');
  list.querySelectorAll('.saved-view-row').forEach(row => {
    row.addEventListener('click', () => applySavedView(savedViews[parseInt(row.dataset.idx, 10)]));
  });
  list.querySelectorAll('.saved-view-delete').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      savedViews.splice(parseInt(btn.dataset.idx, 10), 1);
      persistSavedViews();
      renderSavedViewsList();
    });
  });
}
function saveCurrentAsView() {
  const name = $('newViewNameInput').value.trim();
  if (!name) return;
  savedViews.push({
    name,
    stateFilter: stateFilterList.map(s => ({ state: s.state, selected: s.selected })),
    projectFilter: projectFilterList.map(p => ({ project: p.project, selected: p.selected })),
    epicSelectedIds: getSelectedEpicIds(),
    maxTypeLevel,
    sprintFilter: filterMode,
    searchQuery: $('workItemSearchInput').value.trim()
  });
  persistSavedViews();
  $('newViewNameInput').value = '';
  renderSavedViewsList();
  showToast(i18n.t('views.savedToast'));
}
function applySavedView(view) {
  if (!view) return;
  stateFilterList = stateFilterList.map(s => {
    const m = view.stateFilter.find(x => x.state === s.state);
    return m ? { ...s, selected: m.selected } : s;
  });
  saveStateFilter();
  projectFilterList = projectFilterList.map(p => {
    const m = view.projectFilter.find(x => x.project === p.project);
    return m ? { ...p, selected: m.selected } : p;
  });
  saveProjectFilter();
  epicSelection = epicSelection.map(e => ({ ...e, selected: view.epicSelectedIds.includes(e.id) }));
  saveEpicSelection();
  maxTypeLevel = view.maxTypeLevel;
  storage.setSetting('maxTypeLevel', maxTypeLevel);
  $('typeLevelFilter').value = String(maxTypeLevel);
  filterMode = view.sprintFilter || 'all';
  $('sprintFilter').value = filterMode;
  $('workItemSearchInput').value = view.searchQuery || '';
  searchQuery = (view.searchQuery || '').toLowerCase();
  $('workItemSearchClear').style.display = searchQuery ? 'inline-flex' : 'none';
  renderStateDropdown(); renderProjectDropdown(); renderEpicDropdown(); refreshSprintFilterOptions();
  scrollY = 0;
  rebuildView();
  $('viewsDropdownPanel').style.display = 'none';
  showToast(i18n.t('views.appliedToast', { name: view.name }));
}
function setupViewsMenu() {
  loadSavedViews();
  const btn = $('viewsDropdownBtn'), panel = $('viewsDropdownPanel'), wrap = $('viewsDropdownWrap');
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const opening = panel.style.display !== 'flex';
    document.querySelectorAll('.epic-dropdown-panel').forEach(p => { if (p !== panel) p.style.display = 'none'; });
    panel.style.display = opening ? 'flex' : 'none';
    if (opening) renderSavedViewsList();
  });
  panel.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', (e) => { if (wrap && !wrap.contains(e.target)) panel.style.display = 'none'; });
  $('saveViewBtn').addEventListener('click', saveCurrentAsView);
  $('newViewNameInput').addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') saveCurrentAsView();
  });
}

function setupCreateModal() {
  $('createCancelBtn').addEventListener('click', () => { $('createModal').style.display = 'none'; createCtx = null; });
  $('createSaveBtn').addEventListener('click', submitCreateModal);
  $('createModal').addEventListener('click', e => {
    if (e.target === $('createModal')) { $('createModal').style.display = 'none'; createCtx = null; }
  });
  $('createTitle').addEventListener('keydown', e => { if (e.key === 'Enter') submitCreateModal(); });
}

// ── TODO 4: inline rename from the sidebar ──────────────────────────
function startInlineRename(rowEl, node) {
  const titleEl = rowEl.querySelector('.lbl-title');
  if (!titleEl || rowEl.querySelector('.lbl-rename-input')) return;
  const input = document.createElement('input');
  input.className = 'lbl-rename-input';
  input.value = node.title;
  titleEl.style.display = 'none';
  rowEl.insertBefore(input, titleEl);
  input.focus();
  input.select();
  let done = false;
  const finish = async (commit) => {
    if (done) return;
    done = true;
    const newTitle = input.value.trim();
    input.remove();
    titleEl.style.display = '';
    if (!commit || !newTitle || newTitle === node.title) return;
    const oldTitle = node.title;
    node.title = newTitle; // optimistic
    buildLabels();
    invalidate();
    try {
      await providers.forNode(node).patchTitle(node.project, node.id, newTitle);
      storage.touchCache(ALL_NODES);
      if (node.type === 'Epic') { syncEpicSelectionWithData(); renderEpicDropdown(); }
      showToast(i18n.t('toast.itemRenamed', { id: node.id, provider: providers.forNode(node).displayName }));
      refreshNodeFromAdo(node.id);
      pushUndo({
        label: i18n.t('undo.rename', { id: node.id }),
        undo: async () => {
          await providers.forNode(node).patchTitle(node.project, node.id, oldTitle);
          node.title = oldTitle; buildLabels(); invalidate();
          refreshNodeFromAdo(node.id);
        },
        redo: async () => {
          await providers.forNode(node).patchTitle(node.project, node.id, newTitle);
          node.title = newTitle; buildLabels(); invalidate();
          refreshNodeFromAdo(node.id);
        }
      });
    } catch (err) {
      node.title = oldTitle; // rollback
      buildLabels();
      invalidate();
      logger.always(`rename failed for #${node.id}: ${err.message}`, 'ERROR');
      showToast(i18n.t('toast.renameFailed', { id: node.id, err: err.message }), true);
    }
  };
  input.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter') finish(true);
    if (e.key === 'Escape') finish(false);
  });
  input.addEventListener('blur', () => finish(true));
  input.addEventListener('click', e => e.stopPropagation());
  input.addEventListener('dblclick', e => e.stopPropagation());
}

// ── TODO 2: vertical drag of User Story rows → re-parent on ADO ────
let rowDrag = null;
let rowDragJustEnded = false;

// Valid new parent for a dragged US given the hovered row: dropping ON a row nests the
// dragged item INSIDE it — the target itself becomes the new parent, whether it's an
// Epic, a Feature, or another User Story (spec TODO 50: dropping a User Story onto another
// User Story used to silently do nothing, because this used to redirect to the TARGET's own
// parent instead of the target itself, treating the drop as "become a sibling of this US"
// — which was a no-op whenever both stories already shared a parent, the common case). Task
// rows are never a valid drop target (Tasks don't get their own children in this app). Drops
// onto the item's own current parent (no-op) and onto itself/a descendant (would create a
// cycle) are invalid.
function dropParentFor(dragNode, targetRow) {
  const tnode = TREE.byId.get(targetRow.id);
  if (!tnode || tnode.id === dragNode.id) return null;
  let parentId = null;
  if (tnode.type === 'Feature' || tnode.type === 'Epic' || tnode.type === 'User Story') parentId = tnode.id;
  if (parentId == null || parentId === dragNode.parentId || parentId === dragNode.id) return null;
  let cur = TREE.byId.get(parentId), guard = 0;
  while (cur && guard++ < 30) {
    if (cur.id === dragNode.id) return null;
    cur = cur.parentId != null ? TREE.byId.get(cur.parentId) : null;
  }
  return parentId;
}
function clearDropHighlight() {
  document.querySelectorAll('.track-label.drop-target,.track-label.drop-invalid')
    .forEach(el => el.classList.remove('drop-target', 'drop-invalid'));
}
function beginRowDrag(e, node, rowEl) {
  if (e.button !== 0) return;
  const startY = e.clientY;
  const onMove = (ev) => {
    if (!rowDrag) {
      if (Math.abs(ev.clientY - startY) < 5) return; // threshold: click ≠ drag
      rowDrag = { node, rowEl, ghost: null, parentId: null };
      document.body.classList.add('dragging-row');
      rowEl.classList.add('drag-source');
      const g = document.createElement('div');
      g.className = 'drag-ghost';
      g.textContent = `#${node.id} ${node.title}`;
      document.body.appendChild(g);
      rowDrag.ghost = g;
      hideTooltip();
    }
    rowDrag.ghost.style.left = (ev.clientX + 12) + 'px';
    rowDrag.ghost.style.top = (ev.clientY + 8) + 'px';
    clearDropHighlight();
    rowDrag.parentId = null;
    const inner = $('labelsInner');
    const rect = inner.getBoundingClientRect();
    if (ev.clientX < rect.left || ev.clientX > rect.right || ev.clientY < rect.top || ev.clientY > rect.bottom) return;
    const idx = Math.floor((ev.clientY - rect.top + inner.scrollTop) / state.TRACK_H);
    if (idx < 0 || idx >= visRows.length) return;
    const targetRow = visRows[idx];
    const pid = dropParentFor(node, targetRow);
    const rowDom = inner.children[idx];
    if (pid != null) {
      // Highlight the actual would-be parent row (may differ from the hovered one)
      const pIdx = visRows.findIndex(r => r.id === pid);
      const pDom = pIdx >= 0 ? inner.children[pIdx] : rowDom;
      if (pDom) pDom.classList.add('drop-target');
      rowDrag.parentId = pid;
    } else if (rowDom && targetRow.id !== node.id) {
      rowDom.classList.add('drop-invalid');
    }
  };
  const onUp = async () => {
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup', onUp);
    if (!rowDrag) return;
    const { parentId, node: dragged, ghost, rowEl: srcEl } = rowDrag;
    rowDrag = null;
    clearDropHighlight();
    if (ghost) ghost.remove();
    srcEl.classList.remove('drag-source');
    document.body.classList.remove('dragging-row');
    rowDragJustEnded = true;
    setTimeout(() => { rowDragJustEnded = false; }, 80);
    if (parentId != null) await commitReparent(dragged, parentId);
  };
  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onUp);
}
async function commitReparent(node, newParentId) {
  const target = TREE.byId.get(newParentId);
  try {
    await providers.forNode(node).setParent(node.project, node.id, newParentId);
    node.parentId = newParentId;
    rebuildIndexAndRollup();
    storage.touchCache(ALL_NODES);
    rebuildView();
    showToast(i18n.t('toast.itemMoved', { id: node.id, target: target ? `#${target.id} ${target.title}` : '#' + newParentId }));
    refreshNodeFromAdo(node.id);
  } catch (err) {
    logger.always(`re-parent failed for #${node.id}: ${err.message}`, 'ERROR');
    showToast(i18n.t('toast.reparentFailed', { id: node.id, err: err.message }), true);
  }
}

// Double click on the canvas: opens the work item on Azure DevOps if it lands on an
// existing bar, or (TODO 3) creates a minimal bar if it lands on an empty User Story row.
// This used to be a SINGLE click to open ADO, but that collided with dragging a bar: the
// mousedown-to-start-a-drag also fired a 'click' on mouseup, opening the browser mid-drag.
// Double click matches the sidebar's own open-on-dblclick convention and doesn't have
// that conflict (a drag never completes as a double click).
function setupTimelineQuickCreate() {
  uiC.addEventListener('dblclick', async (e) => {
    const rect = uiC.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    if (my < state.HEADER_H) return;
    const i = Math.floor((my - state.HEADER_H + scrollY) / state.TRACK_H);
    if (i < 0 || i >= visRows.length) return;
    const node = TREE.byId.get(visRows[i].id);
    if (!node) return;
    const r = computeRollup(node.id);
    // Una barra c'è già anche quando manca la fine (segnaposto tratteggiato): il doppio click
    // deve aprire l'item, non ricrearla sopra. Prima la condizione era `r.start && r.finish`,
    // quindi su un segnaposto si cadeva nel ramo di creazione e se ne riscriveva la data di
    // inizio — parte del bug segnalato nel TODO 58.
    if (r.start) {
      const dayW = state.DAY_W * state.zoom;
      const effFinish = r.finish || r.target || addDays(r.start, 7);
      const x0 = dateToX(r.start), x1 = dateToX(effFinish) + dayW;
      if (mx >= x0 && mx <= x1) openExternal(providers.forNode(node).workItemUrl(node));
      return;
    }
    // Creazione rapida su una riga ancora senza barra. Vale per QUALSIASI riga foglia: da
    // quando i Task sono righe a sé (TODO 50) limitarla alle sole User Story lasciava metà
    // delle righe senza questa scorciatoia. I contenitori restano esclusi: le loro date sono
    // un rollup dei figli, scriverle non avrebbe effetto.
    const isContainer = node.type !== 'User Story' && node.type !== 'Task';
    if (isContainer) return;
    if (!getPat()) { showToast(i18n.t('toast.configurePatSettings'), true); return; }
    // Solo la data di INIZIO (spec TODO 58): l'elemento diventa così una barra tratteggiata
    // di 7 giorni, che dichiara "inizio noto, durata ancora da decidere" invece di inventare
    // una fine di 3 giorni che nessuno ha scelto. La fine si conferma poi trascinandone (o
    // semplicemente rilasciandone) il bordo destro.
    const day = xToDate(mx);
    const orig = { s: node.rawStart, f: node.rawFinish, t: node.rawTarget };
    node.rawStart = day;
    rollupMemo = new Map();
    invalidate();
    try {
      await providers.forNode(node).patchDates(node.project, node.id, { start: day });
      storage.touchCache(ALL_NODES);
      rebuildView();
      showToast(i18n.t('toast.barStarted', { id: node.id, day }));
      logger.always(`quick bar started for #${node.id} (start ${day}, no finish yet)`);
      refreshNodeFromAdo(node.id);
      // La creazione rapida era l'unica scrittura senza voce di annullamento: creata per
      // sbaglio sulla riga vuota accanto, l'unico rimedio era andare a ripulire il campo sul
      // provider. `null` azzera il campo su ADO, che è esattamente "torna a com'era".
      pushUndo({
        label: i18n.t('undo.dateChange', { id: node.id }),
        undo: async () => {
          // Si riporta l'elemento ESATTAMENTE alle date che aveva prima: non solo la start
          // scritta qui, ma anche fine/target, perché alcune organizzazioni hanno regole che
          // le popolano da sole appena compare una data di inizio (osservato dal vivo).
          await providers.forNode(node).patchDates(node.project, node.id,
            { start: orig.s || null, finish: orig.f || null, target: orig.t || null });
          node.rawStart = orig.s; node.rawFinish = orig.f; node.rawTarget = orig.t;
          rollupMemo = new Map(); rebuildView();
          refreshNodeFromAdo(node.id);
        },
        redo: async () => {
          await providers.forNode(node).patchDates(node.project, node.id, { start: day });
          node.rawStart = day;
          rollupMemo = new Map(); rebuildView();
          refreshNodeFromAdo(node.id);
        }
      });
    } catch (err) {
      node.rawStart = orig.s;
      node.rawFinish = orig.f;
      node.rawTarget = orig.t;
      rollupMemo = new Map();
      invalidate();
      logger.always(`quick bar failed for #${node.id}: ${err.message}`, 'ERROR');
      showToast(i18n.t('toast.barCreateFailed', { id: node.id, err: err.message }), true);
    }
  });
}

// ── clipboard shortcuts fallback ────────────────────────────────────
// Neutralino windows have no native OS "Edit" menu (Neutralino has no API to create one),
// and on macOS Cmd+C/Cmd+X/Cmd+V/Cmd+A key-equivalents for text editing are normally
// resolved via that menu before reaching the webview — with no menu, the shortcuts are
// silently swallowed by the OS and never reach the input at all (TODO 19). Fixed by
// handling them ourselves for editable elements via Neutralino.clipboard, which talks
// to the OS pasteboard directly and doesn't depend on any menu bar.
async function handleClipboardShortcut(e) {
  const mod = e.ctrlKey || e.metaKey;
  if (!mod || e.shiftKey || e.altKey) return;
  const t = e.target;
  const editable = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') && !t.disabled && !t.readOnly;
  if (!editable) return;
  const key = e.key.toLowerCase();
  if (key !== 'c' && key !== 'x' && key !== 'v') return;
  e.preventDefault();
  const start = t.selectionStart, end = t.selectionEnd;
  if (key === 'c' || key === 'x') {
    if (start === end) return;
    await Neutralino.clipboard.writeText(t.value.slice(start, end));
    if (key === 'x') {
      t.value = t.value.slice(0, start) + t.value.slice(end);
      t.setSelectionRange(start, start);
      t.dispatchEvent(new Event('input', { bubbles: true }));
    }
  } else {
    const text = await Neutralino.clipboard.readText();
    t.value = t.value.slice(0, start) + text + t.value.slice(end);
    const pos = start + text.length;
    t.setSelectionRange(pos, pos);
    t.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

// ── keyboard shortcuts (DevOps Time pattern) ────────────────────────
function setupKeyboardShortcuts() {
  document.addEventListener('keydown', handleClipboardShortcut, true);
  document.addEventListener('keydown', async (e) => {
    // Ctrl+Shift+D (Cmd on macOS): toggle debugMode — enables gated file logging
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'D' || e.key === 'd')) {
      e.preventDefault();
      const next = !logger.isDebugMode();
      logger.setDebugMode(next);
      storage.setSetting('debugMode', next);
      $('sbDebug').classList.toggle('on', next);
      if (next) {
        const paths = await logger.getLogFilePaths();
        showToast(i18n.t('toast.debugOn', { path: paths[0] || 'console' }));
      } else {
        showToast(i18n.t('toast.debugOff'));
      }
      return;
    }
    // Ctrl+Z / Cmd+Z (spec TODO 44): undo the last tracked write; Ctrl+Shift+Z or Ctrl+Y
    // redoes it. Skipped entirely while a real text input/textarea has focus (inline rename,
    // search box, ...) so the BROWSER's own native undo for that field's own text still
    // works as expected instead of being hijacked by the app-level stack.
    if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z' || e.key === 'y' || e.key === 'Y')) {
      const tag = (document.activeElement && document.activeElement.tagName) || '';
      if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        const isRedo = (e.key === 'y' || e.key === 'Y') || ((e.key === 'z' || e.key === 'Z') && e.shiftKey);
        if (isRedo) performRedo(); else performUndo();
        return;
      }
    }
    // F12 / Ctrl+Shift+I: DevTools hint (inspector opens via right click when enabled)
    if (e.key === 'F12' || ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'I' || e.key === 'i'))) {
      e.preventDefault();
      showToast(i18n.t('toast.devtoolsHint'));
      return;
    }
    if (e.key === 'Escape') {
      // TODO 42: a visible (non-background) load in progress takes priority over the other
      // ESC actions below — bail out of it immediately rather than also closing modals that
      // (with the loading overlay up) can't be open anyway.
      if ($('loadingOverlay').style.display !== 'none') { cancelLoad(); return; }
      $('patModal').style.display = 'none';
      $('createModal').style.display = 'none';
      $('helpModal').style.display = 'none';
      $('donationModal').style.display = 'none';
      // Capacità e Dipendenze mancavano da questo elenco: si aprivano come le altre modali
      // ma ESC non le chiudeva (trovato provando la Capacità per il TODO 55).
      $('capacityModal').style.display = 'none';
      $('depModal').style.display = 'none';
      createCtx = null;
      closeTypeMenu();
      document.querySelectorAll('.epic-dropdown-panel').forEach(p => p.style.display = 'none');
    }
  });
}

// ── boot ────────────────────────────────────────────────────────────
window.addEventListener('error', (e) => {
  logger.always(`uncaught error: ${e.message} @ ${e.filename}:${e.lineno}`, 'ERROR');
});
window.addEventListener('unhandledrejection', (e) => {
  logger.always(`unhandled rejection: ${e.reason && (e.reason.message || e.reason)}`, 'ERROR');
});

async function init() {
  if (typeof Neutralino !== 'undefined') {
    Neutralino.init();
    // Close UX (spec TODO 10, DevOps Time pattern): awaiting storage.flush() + app.exit()
    // BEFORE hiding the window left the window visibly hanging on screen for several
    // seconds (worse on Windows) — the user perceives the app as frozen/not closing. Fix:
    // hide the window FIRST (instant visual feedback, fire-and-forget so a slow hide()
    // can't delay anything), THEN do the flush + exit in the background on a fresh tick.
    // A safety-kill timer force-terminates the process if exit() itself ever hangs.
    let closing = false;
    // TODO 40: on Windows the window was still visibly staying open for ~5s after clicking
    // X — exactly matching the safety-kill timer below firing, which means Neutralino.app.
    // exit() itself was the thing hanging on that platform (never resolving OR rejecting),
    // not window.hide() — hide() is already fire-and-forget and not awaited, so it can't be
    // the source of a multi-second stall on its own. Rather than wait out a call already
    // shown not to return promptly on Windows, skip straight to killProcess() there — same
    // effect (the process ends) without paying for a hang first. macOS/Linux keep the
    // graceful exit() path, which has never shown this problem.
    const isWindows = /win/i.test(window.NL_OS || '');
    Neutralino.events.on('windowClose', async () => {
      if (closing) return;
      closing = true;
      const safetyKill = setTimeout(() => { Neutralino.app.killProcess().catch(() => {}); }, 2000);
      Neutralino.window.hide().catch(() => {});
      setTimeout(async () => {
        try { await storage.flush(); } catch {}
        try {
          if (isWindows) throw 0; // skip the graceful path known to hang here — see comment above
          await Neutralino.app.exit();
        } catch {
          try { await Neutralino.app.killProcess(); } catch {}
        } finally {
          clearTimeout(safetyKill);
        }
      }, 0);
    });
  }

  await storage.init();
  await logger.markReady();
  const version = (typeof NL_APPVERSION !== 'undefined' ? NL_APPVERSION : '1.0.0');
  logger.always(`Gantt AI v${version} starting (${typeof Neutralino !== 'undefined' ? 'Neutralino' : 'browser dev'} mode)`);
  $('brandVersion').textContent = 'v' + version;

  // language: persisted choice, else browser locale, else Italian — applies data-i18n/dir
  // to the whole static DOM in one shot (spec TODO 9.2: it/en/fr/es/zh/ja/ru/ar)
  const resolvedLang = storage.getSetting('lang', null) || i18n.detectBrowserLang();
  i18n.setLanguage(resolvedLang);

  // settings → runtime state
  logger.setDebugMode(storage.getSetting('debugMode', false) === true);
  $('sbDebug').classList.toggle('on', logger.isDebugMode());
  // Theme family+mode (spec TODO 22) — migrate a pre-TODO22 install's single 'theme' string
  // the first time it boots on this version; every later boot reads the two new keys directly.
  let resolvedFamily = storage.getSetting('themeFamily', null);
  let resolvedMode = storage.getSetting('themeMode', null);
  if (resolvedFamily === null || resolvedMode === null) {
    const legacy = storage.getSetting('theme', 'dark');
    resolvedMode = LEGACY_THEME_MODE[legacy] || 'dark';
    resolvedFamily = (legacy === 'dark' || legacy === 'light') ? 'default' : legacy;
    if (!THEME_FAMILIES.some(f => f.id === resolvedFamily)) resolvedFamily = 'default';
  }
  applyTheme(resolvedFamily, resolvedMode);
  // setSetting() is what actually creates settings.json on disk (debounced write) — on a
  // fresh install nothing else calls it until the user changes something, so the file never
  // appeared until then (confusing: looks like persistence is silently broken). Writing back
  // the just-resolved lang/theme here guarantees the file exists after the very first boot,
  // with no behavior change (same values that would've been used anyway).
  storage.setSetting('lang', resolvedLang);
  storage.setSetting('themeFamily', resolvedFamily);
  storage.setSetting('themeMode', resolvedMode);
  state.vZoom = parseFloat(storage.getSetting('vzoom', 1)) || 1;
  collapsedIds = new Set(storage.getSetting('collapsed', []));
  maxTypeLevel = [0, 1, 2, 3].includes(storage.getSetting('maxTypeLevel', 2)) ? storage.getSetting('maxTypeLevel', 2) : 2;
  $('typeLevelFilter').value = String(maxTypeLevel);
  loadCustomFieldsFromSettings();
  // Re-registers any cloned provider instance saved in a previous session (spec TODO
  // 12.3): providers.js's registry is in-memory only, rebuilt from scratch on every boot
  // by each adapter file's own providers.register(baseAdapter) call at <script> load
  // time — a CLONE (e.g. "jira__acme") only exists in the registry if something
  // re-creates it here first, otherwise its saved PAT/config in secret.json would be
  // orphaned (present on disk, but nothing in providers.forNode() routes to it).
  restoreProviderInstances();
  // Wires every REGISTERED provider's own PAT lookup (spec TODO 7): a future second
  // provider self-registers via providers.register() at its own <script> load time and
  // is wired here automatically, with zero changes needed in this function.
  providers.list().forEach(p => p.setPatProvider(() => storage.getPat(p.id)));

  // cache → data (per-project iteration calendar travels with the cache so sprint bands
  // render immediately on boot, before any live refresh — spec §4 generalization)
  ALL_NODES = storage.getCache().nodes || [];
  PROJECT_ITERATIONS = new Map(Object.entries(storage.getCache().iterations || {}));
  rebuildIterationsFlat();

  initLabelWidth();
  setupLabelResize();
  setupDockResize();
  setupPaneCollapse();
  setupWorkItemSearch();
  setupCanvasEvents();
  setupRibbon();
  setupToolbar();
  setupDropdowns();
  setupExportMenu();
  setupBaselineMenu();
  setupCriticalPathButton();
  setupDependencyModal();
  setupCapacityModal();
  setupViewsMenu();
  setupBulkActionBar();
  $('undoBtn').addEventListener('click', performUndo);
  $('redoBtn').addEventListener('click', performRedo);
  setupExportSavedModal();
  setupSettingsModal();
  setupWizard();
  setupHelpModal();
  setupDonationModal();
  setupUpdateModal();
  setupTour();
  setupCreateModal();
  setupTimelineQuickCreate();
  setupTooltipInteractivity();
  setupAttachmentPreview();
  setupKeyboardShortcuts();
  window.addEventListener('resize', resize);
  resize();
  loadCanvasIconFont(); // async: canvas type glyphs appear once the FA font is ready

  rebuildIndexAndRollup();
  syncEpicSelectionWithData();
  syncStateFilterWithData();
  syncProjectFilterWithData();
  renderEpicDropdown();
  renderStateDropdown();
  refreshSprintFilterOptions();
  renderProjectDropdown();
  applyVerticalZoom();
  rebuildView();
  updateLastUpdated();
  updatePatBadge();

  // First-run guidance (spec TODO 9.1): with no PAT at all configured, show the wizard
  // INSTEAD of the (necessarily empty) Gantt view rather than leaving a non-expert user
  // staring at the plain empty-state message with no next step.
  // Tour after wizard dismissal is wired into wizardSkipBtn/wizardSaveBtn (stacking both
  // full-screen overlays at once would be confusing) — only start it directly here when
  // the wizard isn't shown at all.
  if (!getPat()) showWizard(); else maybeStartTour();

  maybeShowDonationPrompt();

  // Auto-load if a PAT is configured and the cache is missing or from the pre-Task
  // schema (tooltips/progress would stay empty until a manual 🔄 Live otherwise)
  const cacheHasNoTasks = ALL_NODES.length > 0 && !ALL_NODES.some(n => n.type === 'Task');
  if (getPat() && (!storage.getCache().ts || cacheHasNoTasks)) {
    loadFromADO()
      .then(() => {
        renderEpicDropdown(); renderStateDropdown(); renderProjectDropdown(); refreshSprintFilterOptions(); rebuildView();
        // TIMELINE_START may have shifted once real data replaces an empty/stale cache —
        // re-project the saved date against the now-current timeline.
        restoreViewportPosition();
      })
      .catch(e => { setLoading(false); logger.always('auto-load failed: ' + e.message, 'WARN'); });
  }

  // Reopen at the last horizontal zoom/scroll position left (spec: "riaprissi
  // nell'ultima posizione lasciata"), falling back to today for a first-ever run.
  setTimeout(() => { restoreViewportPosition(); }, 100);

  scheduleAutoRefresh();

  // Delayed + non-blocking: a slow/unreachable update-check URL must never hold up the
  // Gantt view the user actually opened the app for.
  setTimeout(() => { checkForUpdates(false); }, 4000);

  // Anonymous usage ping — same "delayed, non-blocking, failure is silent" treatment as the
  // update check above, for the same reason (never let a network call affect app startup).
  setTimeout(() => { pingAnonymousUsage(); }, 4500);

  // Live-update completion (spec TODO 24): performUpdate() records the target version and
  // exits, handing off to a separate process — this boot, if it's running that exact
  // version, is the only point that can confirm the update actually succeeded. One-shot:
  // cleared immediately regardless of match, so a later unrelated boot never re-fires it.
  const pendingUpdateTo = storage.getSetting('pendingUpdateTo', null);
  if (pendingUpdateTo) {
    storage.setSetting('pendingUpdateTo', null);
    const currentVersion = (typeof NL_APPVERSION !== 'undefined' ? NL_APPVERSION : '');
    if (currentVersion === pendingUpdateTo) {
      setTimeout(() => { trackAppEvent('live-update-completed', { toVersion: pendingUpdateTo }); }, 4700);
    }
  }
}

init().catch(err => {
  console.error('Init error:', err);
  logger.always('FATAL init error: ' + (err.message || err), 'ERROR');
});

})();
