// Gantt AI — Azure DevOps data access layer
//
// ALL provider-specific knowledge lives HERE (endpoints, field reference names, WIQL,
// URL construction). Nothing outside this file may mention dev.azure.com or System.* /
// Microsoft.VSTS.* fields — this keeps the door open for the future multi-provider
// abstraction (NEUTRALINO-PORT-SPEC §8 TODO 7) without a rewrite.
//
// Key invariants ported from the prototype (DO NOT regress):
//  - Two-phase WIQL fetch (§3.3): org-wide Epic/Feature/US first, Tasks only for the
//    projects actually involved. A single org-wide query including Tasks explodes past
//    ADO's hard 20 000-result limit (VS402337) on large organizations.
//  - normalizeAdoDate adds +12h before truncating to YYYY-MM-DD: ADO returns scheduling
//    dates as the UTC instant of local midnight, so a naive slice(0,10) yields the
//    PREVIOUS day in positive-offset timezones.
//  - Effort source field depends on type: Task → OriginalEstimate; other types →
//    Custom.Effortestimate with Microsoft.VSTS.Scheduling.Effort as fallback.
//  - PATCH writes only the fields actually changed by the drag region.
//
// Batch fetching sends errorPolicy: 'Omit' on every workitemsbatch call (spec TODO 47
// follow-up) so ADO silently drops inaccessible/invalid ids from the response instead of
// 400ing the whole batch — the common case now costs one request per batch regardless of how
// many ids in it are inaccessible. The recursive-bisect fallback from DevOps Time
// (AZURE_BULK_SMART_FETCHING.md, split a failing batch in half and retry) still exists for
// whatever 400s 'Omit' doesn't cover, but should rarely trigger now — it used to be the ONLY
// mechanism, which is O(log N) for a handful of bad ids but degrades toward O(N) individual
// calls when most of a batch is inaccessible (a real org with ~12500 org-wide ids and access
// to ~30 of them was blowing past the 180s load timeout on every single load before this).

(() => {
    // TODO 12.1: the org (and optional project fallback) used to be hardcoded constants —
    // fine for a single-organization deployment, but not generic enough for other ADO
    // customers to point this app at their own org. Now read from per-provider config
    // (storage.getConfig('ado'), set via the Provider & PAT settings tab), evaluated fresh
    // on every call rather than once at load time — so a saved config change takes effect
    // immediately without a restart. No hardcoded fallback org/project (deliberately empty
    // — this app used to ship with one specific customer's org/project baked in as the
    // default; removed so nothing customer-specific ships in the code at all): an install
    // with no 'ado' config entry yet just gets an empty string until the user configures it.
    function ADO_ORG() { return (storage.getConfig('ado').org || '').trim(); }
    function ADO_PROJECT_FALLBACK() { return (storage.getConfig('ado').project || '').trim(); }
    const API = 'api-version=7.1';
    const BASE = () => `https://dev.azure.com/${ADO_ORG()}`;

    const ADO_FIELDS = [
        'System.Id', 'System.Title', 'System.WorkItemType', 'System.State', 'System.AssignedTo',
        'System.IterationPath', 'System.TeamProject', 'System.Description',
        'Microsoft.VSTS.Scheduling.StartDate', 'Microsoft.VSTS.Scheduling.FinishDate',
        'Microsoft.VSTS.Scheduling.TargetDate',
        'Custom.Effortestimate', 'Microsoft.VSTS.Scheduling.Effort',
        'Microsoft.VSTS.Scheduling.OriginalEstimate', 'Microsoft.VSTS.Scheduling.CompletedWork',
        'System.Parent', 'System.Tags'
    ];

    let getPatFn = () => '';

    function authHeader() {
        return { 'Authorization': 'Basic ' + btoa(':' + getPatFn()) };
    }

    async function adoFetch(url, options = {}) {
        const res = await fetch(url, {
            ...options,
            headers: { ...(options.headers || {}), ...authHeader() }
        });
        if (!res.ok) {
            const t = await res.text();
            const err = new Error(`HTTP ${res.status} — ${t.slice(0, 300)}`);
            err.status = res.status;
            throw err;
        }
        return res.json();
    }

    const adoPost = (url, body) => adoFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
    const adoGet = (url) => adoFetch(url);

    // WIQL string literal escaping (single quotes doubled, as in SQL)
    const wiqlEscape = s => String(s).replace(/'/g, "''");

    // ADO scheduling dates arrive as the UTC instant of LOCAL midnight
    // (e.g. "2026-05-24T22:00:00Z" for 25/05 in UTC+2): +12h before truncation
    // always recovers the intended calendar day regardless of the org timezone.
    function normalizeAdoDate(raw) {
        if (!raw) return '';
        const d = new Date(raw);
        if (isNaN(d.getTime())) return '';
        d.setUTCHours(d.getUTCHours() + 12);
        return d.toISOString().slice(0, 10);
    }

    // ── two-phase WIQL (spec §3.3 — NEVER merge into a single org-wide query) ──
    // Also returns the discovered project set: the caller needs it to fetch each
    // project's own sprint/iteration calendar (§4 generalization — no more hardcoded
    // global sprints, every project can have a different calendar).
    async function fetchAllWorkItemIds(onProgress) {
        const t = logger.time('WIQL two-phase');
        const wiqlMain = `SELECT [System.Id] FROM WorkItems WHERE [System.WorkItemType] IN ('Epic','Feature','User Story') AND [System.State]<>'Removed' ORDER BY [System.Id] ASC`;
        const mainData = await adoPost(`${BASE()}/_apis/wit/wiql?${API}`, { query: wiqlMain });
        const mainIds = (mainData.workItems || []).map(w => w.id);
        logger.debug(`phase 1: ${mainIds.length} Epic/Feature/US ids (org-wide)`, 'API_DEBUG');
        if (!mainIds.length) { t.end(); return { ids: mainIds, projects: new Set() }; }

        // Lightweight pass: only System.TeamProject, to find the projects actually involved
        if (onProgress) onProgress(`Rilevo i progetti coinvolti (${mainIds.length} item)...`);
        const projects = new Set();
        for (let i = 0; i < mainIds.length; i += 200) {
            const batch = mainIds.slice(i, i + 200);
            const data = await adoPost(`${BASE()}/_apis/wit/workitemsbatch?${API}`, { ids: batch, fields: ['System.TeamProject'], errorPolicy: 'Omit' });
            (data.value || []).forEach(wi => {
                const p = wi.fields && wi.fields['System.TeamProject'];
                if (p) projects.add(p);
            });
        }
        logger.debug(`projects involved: ${[...projects].join(', ')}`, 'API_DEBUG');
        if (!projects.size) { t.end(); return { ids: mainIds, projects }; }

        // Phase 2: Tasks scoped to those projects only (rollup source, never rendered as rows)
        if (onProgress) onProgress(`Recupero i Task di ${projects.size} progetti...`);
        const projectList = [...projects].map(p => `'${wiqlEscape(p)}'`).join(',');
        const wiqlTask = `SELECT [System.Id] FROM WorkItems WHERE [System.WorkItemType]='Task' AND [System.State]<>'Removed' AND [System.TeamProject] IN (${projectList}) ORDER BY [System.Id] ASC`;
        const taskData = await adoPost(`${BASE()}/_apis/wit/wiql?${API}`, { query: wiqlTask });
        const taskIds = (taskData.workItems || []).map(w => w.id);
        logger.debug(`phase 2: ${taskIds.length} Task ids in ${projects.size} projects`, 'API_DEBUG');
        t.end(`(${mainIds.length + taskIds.length} ids total)`);
        return { ids: mainIds.concat(taskIds), projects };
    }

    // ── per-project iteration (sprint) calendar ─────────────────────────
    // Azure DevOps organizes iterations as a classification-node tree PER PROJECT — there
    // is no such thing as a single org-wide sprint calendar, and different projects rarely
    // share the same sprint numbering/dates. This replaces the old hardcoded global
    // calendar: each project's calendar is fetched live from ADO and used only for that
    // project's own work items. Projects with no iterations configured (or iterations
    // without dates) simply contribute nothing — those items/areas show plain days with no
    // sprint band, by design (never invent a date).
    //
    // The classification-node API returns paths like "\ProjectName\Iteration\Release 1\Sprint 2"
    // (a leading "\Iteration\" segment that is NOT part of System.IterationPath on work
    // items, which instead looks like "ProjectName\Release 1\Sprint 2"). Both are reduced to
    // the same project-relative segment chain ("Release 1\Sprint 2") before comparing.
    function apiIterationRelativePath(nodePath) {
        const segs = String(nodePath || '').split('\\').filter(Boolean);
        return segs.slice(2).join('\\'); // drop [ProjectName, "Iteration"]
    }
    function workItemIterationRelativePath(iterPath) {
        const segs = String(iterPath || '').split('\\').filter(Boolean);
        return segs.slice(1).join('\\'); // drop [ProjectName]
    }
    function flattenIterationTree(root) {
        const out = [];
        (function walk(node) {
            if (!node) return;
            const relPath = apiIterationRelativePath(node.path);
            if (relPath) {
                const attrs = node.attributes || {};
                out.push({
                    name: node.name,
                    path: relPath,
                    start: attrs.startDate ? normalizeAdoDate(attrs.startDate) : null,
                    finish: attrs.finishDate ? normalizeAdoDate(attrs.finishDate) : null
                });
            }
            (node.children || []).forEach(walk);
        })(root);
        return out;
    }
    const STATES_CACHE = new Map(); // "project::type" → Promise<[{name,color,category}]> (spec TODO 57)
    async function fetchProjectIterations(project) {
        try {
            const data = await adoGet(`${BASE()}/${encodeURIComponent(project)}/_apis/wit/classificationnodes/Iterations?$depth=20&${API}`);
            const list = flattenIterationTree(data);
            logger.debug(`${project}: ${list.length} iterations (${list.filter(i => i.start && i.finish).length} with dates)`, 'API_DEBUG');
            return list;
        } catch (err) {
            logger.always(`fetchProjectIterations failed for ${project}: ${err.message}`, 'WARN');
            return [];
        }
    }
    // Find the iteration matching a work item's IterationPath, scoped to its own project —
    // never match across projects, since the same relative path ("Sprint 1") can exist in
    // several projects with completely different dates.
    function findIterationForNode(iterPath, project, iterationsByProject) {
        const list = iterationsByProject && iterationsByProject.get(project);
        if (!list || !list.length) return null;
        const relPath = workItemIterationRelativePath(iterPath);
        if (!relPath) return null;
        return list.find(it => it.path === relPath) || null;
    }

    // ── smart batch fetch with recursive bisect (DevOps Time pattern) ──
    // errorPolicy: 'Omit' (spec TODO 47 follow-up) — ADO's default ('Fail') 400s the WHOLE
    // batch if even ONE id in it is invalid/inaccessible, which forces fetchBatchWithBisect's
    // recursive halving below. Fine for a rare stray deleted item, but catastrophic when the
    // PAT can only see a small fraction of a large org (a real user's org-wide WIQL returned
    // ~12500 ids with access to only ~30). 'Omit' tells ADO to silently drop inaccessible ids
    // from the response instead of failing the whole batch.
    //
    // TWO separate requests, not one (found live, real ADO error): `fields` and `$expand`
    // are MUTUALLY EXCLUSIVE on this endpoint — combining them (as an earlier version of this
    // function did, spec TODO 44's dependency-links addition) throws HTTP 400
    // ConflictingParametersException "The expand parameter can not be used with the fields
    // parameter" on EVERY SINGLE BATCH, unconditionally — the batch bisects (wrongly
    // believing individual ids were the problem) all the way down to one-by-one
    // fetchSingleItem calls for the ENTIRE result set every time, which is what was actually
    // causing loads to blow past PROVIDER_LOAD_TIMEOUT_MS, not the (real, but secondary)
    // large-org accessibility issue errorPolicy addresses above. Fetching fields and
    // relations as two parallel requests per batch and merging by id costs one extra request
    // per batch (still ~2×N/200 total, nowhere near the O(N) individual-item disaster) and
    // keeps the field-limiting (payload size, custom fields selection) that dropping `fields`
    // entirely would have lost.
    async function fetchBatchApi(ids, fields) {
        const [fieldsData, relData] = await Promise.all([
            adoPost(`${BASE()}/_apis/wit/workitemsbatch?${API}`, { ids, fields, errorPolicy: 'Omit' }),
            adoPost(`${BASE()}/_apis/wit/workitemsbatch?${API}`, { ids, $expand: 'relations', errorPolicy: 'Omit' })
        ]);
        const relById = new Map((relData.value || []).map(wi => [wi.id, wi.relations || []]));
        return (fieldsData.value || []).map(wi => ({ ...wi, relations: relById.get(wi.id) || [] }));
    }

    async function fetchSingleItem(id, fields) {
        const fieldsParam = encodeURIComponent(fields.join(','));
        const data = await adoGet(`${BASE()}/_apis/wit/workitems/${id}?fields=${fieldsParam}&$expand=relations&${API}`);
        return data || null;
    }

    async function fetchBatchWithBisect(ids, fields, depth = 0) {
        const MAX_DEPTH = 8;
        if (!ids.length) return [];
        if (ids.length === 1) {
            try { const item = await fetchSingleItem(ids[0], fields); return item ? [item] : []; }
            catch { logger.debug(`item ${ids[0]} not found/inaccessible`, 'API_DEBUG'); return []; }
        }
        if (depth >= MAX_DEPTH) {
            const results = [];
            for (const id of ids) {
                try { const item = await fetchSingleItem(id, fields); if (item) results.push(item); } catch {}
            }
            return results;
        }
        try {
            return await fetchBatchApi(ids, fields);
        } catch (error) {
            if (error.status === 404 || error.status === 400) {
                logger.debug(`batch of ${ids.length} failed (${error.status}), bisecting at depth ${depth}: ${error.message}`, 'API_DEBUG');
                const mid = Math.floor(ids.length / 2);
                const [left, right] = await Promise.all([
                    fetchBatchWithBisect(ids.slice(0, mid), fields, depth + 1),
                    fetchBatchWithBisect(ids.slice(mid), fields, depth + 1)
                ]);
                return [...left, ...right];
            }
            throw error;
        }
    }

    // ── normalization: raw work item → internal node (spec §3.5) ──
    function parseNode(wi, { iterationsByProject = null, customFields = new Set() } = {}) {
        const f = wi.fields;
        const type = f['System.WorkItemType'] || 'User Story';
        const ip = f['System.IterationPath'] || '';
        const project = f['System.TeamProject'] || ADO_PROJECT_FALLBACK();
        let start = normalizeAdoDate(f['Microsoft.VSTS.Scheduling.StartDate']);
        let finish = normalizeAdoDate(f['Microsoft.VSTS.Scheduling.FinishDate']);
        const target = normalizeAdoDate(f['Microsoft.VSTS.Scheduling.TargetDate']) || null;
        if (type === 'User Story' && (!start || !finish)) {
            // Derived from the PROJECT'S OWN iteration calendar (never a global/shared one —
            // different projects rarely share sprint numbering or dates). If the project has
            // no iterations configured, or this item's iteration has no dates, dates stay
            // empty: no bar is invented out of thin air.
            const it = findIterationForNode(ip, project, iterationsByProject);
            if (it) {
                if (!start) start = it.start || '';
                if (!finish) finish = it.finish || '';
            }
        }
        const ar = f['System.AssignedTo'];
        const assignee = ar ? (typeof ar === 'object' ? (ar.displayName || '—') : String(ar).split('<')[0].trim()) : '—';
        // Chiave univoca dell'identità (spec TODO 52): il nome visualizzato NON è un
        // identificatore affidabile in scrittura — due persone possono chiamarsi allo stesso
        // modo, e ADO risolve per uniqueName/email. Il display name resta quello mostrato in
        // UI, questa viaggia solo nelle PATCH.
        const assigneeKey = (ar && typeof ar === 'object') ? (ar.uniqueName || ar.mailAddress || '') : '';
        // Tasks estimate hours in OriginalEstimate; other types use Custom.Effortestimate
        // with Microsoft.VSTS.Scheduling.Effort as fallback (spec §3.5)
        const rawEffortField = type === 'Task'
            ? f['Microsoft.VSTS.Scheduling.OriginalEstimate']
            : ((f['Custom.Effortestimate'] != null && f['Custom.Effortestimate'] !== '') ? f['Custom.Effortestimate'] : f['Microsoft.VSTS.Scheduling.Effort']);
        let effort = null;
        try { effort = (rawEffortField != null && rawEffortField !== '') ? parseFloat(rawEffortField) : null; } catch {}
        let completed = null;
        try {
            const rc = f['Microsoft.VSTS.Scheduling.CompletedWork'];
            completed = (rc != null && rc !== '') ? parseFloat(rc) : null;
        } catch {}
        const custom = {};
        customFields.forEach(rn => {
            const v = f[rn];
            if (v != null && v !== '') custom[rn] = (typeof v === 'object' ? (v.displayName || JSON.stringify(v)) : v);
        });
        // ADO stores tags as one semicolon-separated string (e.g. "urgent; frontend"), not
        // an array — split/trim/filter into the normalized array shape every adapter uses.
        const tags = (f['System.Tags'] || '').split(';').map(t => t.trim()).filter(Boolean);
        // Predecessors (spec TODO 44 — dependency links): 'System.LinkTypes.Dependency-Reverse'
        // is ADO's own relation name for "Predecessor" (the forward variant, 'Dependency-
        // Forward', is "Successor" — read from the OTHER item's own relations, not needed
        // here since we only need the predecessor DIRECTION to compute critical path). The
        // relation's `url` is a REST URL ending in the numeric work item id, not the id
        // itself — extracted with a trailing-digits match rather than assuming any fixed
        // URL shape (API version/route could change how many segments precede the id).
        const predecessors = (wi.relations || [])
            .filter(r => r.rel === 'System.LinkTypes.Dependency-Reverse')
            .map(r => { const m = /(\d+)$/.exec(r.url || ''); return m ? parseInt(m[1], 10) : null; })
            .filter(Boolean);
        return {
            id: wi.id, type, title: f['System.Title'] || '', state: f['System.State'] || 'New', assignee, assigneeKey,
            // Tags every node with its owning provider (spec TODO 7 architecture phase) so a
            // write/read can be routed back to the right adapter via providers.forNode(node).
            provider: 'ado',
            project,
            iterPath: ip, rawStart: start || null, rawFinish: finish || null, rawTarget: target,
            rawEffort: effort, rawCompleted: completed, parentId: f['System.Parent'] || null, custom, tags, predecessors,
            // Raw HTML as ADO stores it (rich-text editor). NEVER inserted unsanitized into
            // the DOM — app.js sanitizeHtml() strips scripts/handlers before rendering.
            description: f['System.Description'] || ''
        };
    }

    // Human-readable fallback name for custom fields whose API "name" comes back empty
    // (marketplace-extension fields): strips "Custom." and splits camelCase/snake_case.
    function humanizeFieldRefName(refName) {
        if (!refName) return '';
        return refName.replace(/^Custom\./, '').replace(/[_.]+/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').trim();
    }

    const ado = {
        id: 'ado',
        displayName: 'Azure DevOps',
        // Org/project ARE configurable (TODO 12.1) via storage.getConfig('ado'), but this
        // adapter is still kept out of the generic multi-provider settings loop (app.js):
        // ado has its own hand-tuned, translated PAT section with its own org/project
        // inputs already, so `configFields` here is unused (documented for contract
        // consistency only — see providers.js).
        configFields: [
            { key: 'org', label: 'Organizzazione Azure DevOps', placeholder: 'es. tuaazienda', type: 'text' },
            { key: 'project', label: 'Progetto di fallback (opzionale)', placeholder: '', type: 'text' }
        ],
        setPatProvider(fn) { getPatFn = fn; },
        get org() { return ADO_ORG(); },
        get projectFallback() { return ADO_PROJECT_FALLBACK(); },
        normalizeAdoDate,
        humanizeFieldRefName,
        // Normalize a single raw work item (e.g. the response of createWorkItem)
        parseWorkItem: (wi, opts) => parseNode(wi, opts),

        // Full load: two-phase WIQL ids → per-project iteration calendars → smart batch
        // fetch → normalized nodes. Returns iterationsByProject too, so the UI can render
        // sprint bands and per-project default target dates without a second round-trip.
        async loadAllNodes({ customFields, onProgress } = {}) {
            const { ids, projects } = await fetchAllWorkItemIds(onProgress);

            if (onProgress) onProgress(`Recupero il calendario sprint di ${projects.size} progetti...`);
            const iterationsByProject = new Map();
            await Promise.all([...projects].map(async p => {
                iterationsByProject.set(p, await fetchProjectIterations(p));
            }));

            if (onProgress) onProgress(`Caricamento ${ids.length} work item (${Math.ceil(ids.length / 200)} batch)...`);
            const fields = customFields && customFields.size ? ADO_FIELDS.concat([...customFields]) : ADO_FIELDS;
            const batches = [];
            for (let i = 0; i < ids.length; i += 200) batches.push(ids.slice(i, i + 200));
            const t = logger.time(`batch fetch of ${ids.length} items`);
            const raw = (await Promise.all(batches.map(b => fetchBatchWithBisect(b, fields)))).flat();
            t.end(`(${raw.length}/${ids.length} fetched)`);
            if (raw.length < ids.length) {
                logger.always(`${ids.length - raw.length} work items not found or inaccessible (skipped)`, 'WARN');
            }
            const nodes = raw.map(wi => parseNode(wi, { iterationsByProject, customFields }));
            return { nodes, iterationsByProject };
        },

        // Targeted single-item re-fetch (spec TODO 10.3): after a local write, pulls the
        // authoritative post-write state for JUST that item — not a full reload — so any
        // ADO-side side effect (workflow rule, computed field) shows up immediately instead
        // of waiting for the next background poll.
        async fetchOneWorkItem(id, { customFields = new Set(), iterationsByProject = null } = {}) {
            const fields = customFields && customFields.size ? ADO_FIELDS.concat([...customFields]) : ADO_FIELDS;
            // $expand=relations (spec TODO 48 follow-up, found live): the single-item GET
            // endpoint (unlike workitemsbatch, see fetchBatchApi's comment) allows `fields`
            // and `$expand` together just fine — but this call was missing $expand entirely,
            // so refreshNodeFromAdo's targeted post-write refresh (TODO 48) silently wiped
            // node.predecessors back to empty on every single-item refresh, including right
            // after addDependency/removeDependency's own refresh call — undoing the very
            // dependency the user had just added, even though the write to ADO succeeded.
            const wi = await adoGet(`${BASE()}/_apis/wit/workitems/${id}?fields=${fields.map(encodeURIComponent).join(',')}&$expand=relations&${API}`);
            return parseNode(wi, { iterationsByProject, customFields });
        },

        fetchProjectIterations,

        // Drag&drop commit: PATCH only the fields the drag region actually changed
        async patchDates(project, id, { start, finish, target } = {}) {
            const patch = [];
            // SVUOTARE un campo data non si fa con `value: null` — ADO risponde 400
            // "Value cannot be null" (visto dal vivo annullando una creazione rapida, spec
            // TODO 58): il modo documentato è l'operazione `remove`. Serve a ogni annullamento
            // che deve riportare un elemento allo stato "nessuna data".
            const put = (path, value) => patch.push(
                (value === null || value === '') ? { op: 'remove', path } : { op: 'add', path, value }
            );
            if (start !== undefined) put('/fields/Microsoft.VSTS.Scheduling.StartDate', start);
            if (finish !== undefined) put('/fields/Microsoft.VSTS.Scheduling.FinishDate', finish);
            if (target !== undefined) put('/fields/Microsoft.VSTS.Scheduling.TargetDate', target);
            if (!patch.length) return null;
            logger.debug(`PATCH #${id} [${project}]: ${patch.map(p => p.path.split('.').pop() + '=' + p.value).join(', ')}`, 'API_DEBUG');
            return adoFetch(`${BASE()}/${encodeURIComponent(project)}/_apis/wit/workitems/${id}?${API}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json-patch+json' },
                body: JSON.stringify(patch)
            });
        },

        // TODO 1 — create a work item as child of an existing node (POST, json-patch body).
        // Effort goes to the right field per type (spec §3.5): Task → OriginalEstimate,
        // other types → Custom.Effortestimate with automatic retry on
        // Microsoft.VSTS.Scheduling.Effort if the custom field doesn't exist in the process.
        async createWorkItem(project, type, { title, description, start, finish, target, effort, parentId, customFields } = {}) {
            const buildPatch = (effortField) => {
                const patch = [{ op: 'add', path: '/fields/System.Title', value: title }];
                if (description) patch.push({ op: 'add', path: '/fields/System.Description', value: description });
                if (start) patch.push({ op: 'add', path: '/fields/Microsoft.VSTS.Scheduling.StartDate', value: start });
                if (finish) patch.push({ op: 'add', path: '/fields/Microsoft.VSTS.Scheduling.FinishDate', value: finish });
                if (target) patch.push({ op: 'add', path: '/fields/Microsoft.VSTS.Scheduling.TargetDate', value: target });
                if (effort != null && effort !== '') patch.push({ op: 'add', path: `/fields/${effortField}`, value: parseFloat(effort) });
                // TODO 11: custom fields the user picked in Settings, filled in at creation
                // time — same {refName: value} shape used everywhere else (parseNode's
                // `custom`), only non-empty values are sent.
                if (customFields) Object.entries(customFields).forEach(([refName, value]) => {
                    if (value != null && value !== '') patch.push({ op: 'add', path: `/fields/${refName}`, value });
                });
                if (parentId) patch.push({
                    op: 'add', path: '/relations/-',
                    value: { rel: 'System.LinkTypes.Hierarchy-Reverse', url: `${BASE()}/_apis/wit/workItems/${parentId}` }
                });
                return patch;
            };
            const url = `${BASE()}/${encodeURIComponent(project)}/_apis/wit/workitems/$${encodeURIComponent(type)}?${API}`;
            const post = (patch) => adoFetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json-patch+json' },
                body: JSON.stringify(patch)
            });
            const primaryEffortField = type === 'Task' ? 'Microsoft.VSTS.Scheduling.OriginalEstimate' : 'Custom.Effortestimate';
            try {
                const wi = await post(buildPatch(primaryEffortField));
                logger.always(`created ${type} #${wi.id} in ${project}${parentId ? ` (parent #${parentId})` : ''}`);
                return wi;
            } catch (err) {
                // Process without the custom effort field: retry once on the standard field
                if (primaryEffortField === 'Custom.Effortestimate' && /Effortestimate/i.test(err.message) && effort != null && effort !== '') {
                    logger.debug('Custom.Effortestimate rejected, retrying with Microsoft.VSTS.Scheduling.Effort', 'API_DEBUG');
                    const wi = await post(buildPatch('Microsoft.VSTS.Scheduling.Effort'));
                    logger.always(`created ${type} #${wi.id} in ${project} (effort on standard field)`);
                    return wi;
                }
                throw err;
            }
        },

        // TODO 2 — reassign the parent of a work item. System.Parent is read-only:
        // the hierarchy is changed by removing the existing Hierarchy-Reverse relation
        // (by index) and adding a new one pointing at the new parent.
        async setParent(project, id, newParentId) {
            const item = await adoGet(`${BASE()}/_apis/wit/workitems/${id}?$expand=relations&${API}`);
            const rels = item.relations || [];
            const idx = rels.findIndex(r => r.rel === 'System.LinkTypes.Hierarchy-Reverse');
            const patch = [];
            if (idx >= 0) patch.push({ op: 'remove', path: `/relations/${idx}` });
            patch.push({
                op: 'add', path: '/relations/-',
                value: { rel: 'System.LinkTypes.Hierarchy-Reverse', url: `${BASE()}/_apis/wit/workItems/${newParentId}` }
            });
            logger.debug(`setParent #${id} → #${newParentId} (old relation idx: ${idx})`, 'API_DEBUG');
            const res = await adoFetch(`${BASE()}/${encodeURIComponent(project)}/_apis/wit/workitems/${id}?${API}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json-patch+json' },
                body: JSON.stringify(patch)
            });
            logger.always(`work item #${id} re-parented to #${newParentId}`);
            return res;
        },

        // TODO 44 — add/remove a predecessor dependency link. Same relations-array pattern
        // as setParent (System.LinkTypes.Dependency-Reverse is ADO's "Predecessor" relation;
        // the item on the OTHER end automatically gains the matching "Successor" —
        // Dependency-Forward — relation, ADO keeps both directions in sync itself).
        async setDependency(project, id, predecessorId, add) {
            const item = await adoGet(`${BASE()}/_apis/wit/workitems/${id}?$expand=relations&${API}`);
            const rels = item.relations || [];
            const patch = [];
            if (add) {
                const already = rels.some(r => r.rel === 'System.LinkTypes.Dependency-Reverse' && new RegExp(`/${predecessorId}$`).test(r.url || ''));
                if (already) return null; // no-op — link already exists
                patch.push({
                    op: 'add', path: '/relations/-',
                    value: { rel: 'System.LinkTypes.Dependency-Reverse', url: `${BASE()}/_apis/wit/workItems/${predecessorId}` }
                });
            } else {
                const idx = rels.findIndex(r => r.rel === 'System.LinkTypes.Dependency-Reverse' && new RegExp(`/${predecessorId}$`).test(r.url || ''));
                if (idx < 0) return null; // no-op — nothing to remove
                patch.push({ op: 'remove', path: `/relations/${idx}` });
            }
            const res = await adoFetch(`${BASE()}/${encodeURIComponent(project)}/_apis/wit/workitems/${id}?${API}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json-patch+json' },
                body: JSON.stringify(patch)
            });
            logger.always(`work item #${id} ${add ? 'now depends on' : 'no longer depends on'} #${predecessorId}`);
            return res;
        },

        // TODO 4 — inline rename
        async patchTitle(project, id, title) {
            const res = await adoFetch(`${BASE()}/${encodeURIComponent(project)}/_apis/wit/workitems/${id}?${API}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json-patch+json' },
                body: JSON.stringify([{ op: 'add', path: '/fields/System.Title', value: title }])
            });
            logger.always(`work item #${id} renamed`);
            return res;
        },

        // Stato (spec TODO 57) — metodo OPZIONALE del contratto providers.js.
        async patchState(project, id, state) {
            const res = await adoFetch(`${BASE()}/${encodeURIComponent(project)}/_apis/wit/workitems/${id}?${API}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json-patch+json' },
                body: JSON.stringify([{ op: 'add', path: '/fields/System.State', value: state }])
            });
            logger.always(`work item #${id} state → "${state}"`);
            return res;
        },
        // Stati AMMESSI per un tipo di work item in QUEL progetto (spec TODO 57). Non si può
        // dedurli dai dati già caricati: gli stati dipendono dal processo del progetto (Agile,
        // Scrum, CMMI o un processo ereditato personalizzato) e dal tipo, quindi due progetti
        // della stessa org possono avere insiemi diversi — proporre uno stato non ammesso
        // produrrebbe solo una PATCH rifiutata. Memoizzato per progetto+tipo: è una tabella
        // che non cambia mentre l'app è aperta.
        async fetchStates(project, type) {
            const key = `${project}::${type}`;
            if (STATES_CACHE.has(key)) return STATES_CACHE.get(key);
            const p = (async () => {
                const data = await adoGet(`${BASE()}/${encodeURIComponent(project)}/_apis/wit/workitemtypes/${encodeURIComponent(type)}/states?${API}`);
                return (data.value || []).map(st => ({ name: st.name, color: st.color ? `#${st.color}` : null, category: st.category || '' }));
            })();
            STATES_CACHE.set(key, p);
            p.catch(() => STATES_CACHE.delete(key)); // un errore non deve restare in cache
            return p;
        },

        // Sprint / iterazione (spec TODO 56) — metodo OPZIONALE del contratto providers.js.
        // `iteration` è l'oggetto intero preso da PROJECT_ITERATIONS ({name, path, start,
        // finish}), non una stringa: ogni provider ha bisogno di un pezzo diverso (ADO del
        // path, Jira dell'id dello sprint). `path` qui è RELATIVO al progetto (senza il
        // segmento "Iteration" e senza il nome del progetto — vedi apiIterationRelativePath):
        // ADO in scrittura vuole invece il path completo con il progetto in testa.
        // `iteration` null significa "togli dallo sprint": in ADO il campo non può essere
        // vuoto, quindi si torna alla radice del progetto, che è l'iterazione di default.
        async patchIteration(project, id, iteration) {
            const full = iteration && iteration.path ? `${project}\\${iteration.path}` : project;
            const res = await adoFetch(`${BASE()}/${encodeURIComponent(project)}/_apis/wit/workitems/${id}?${API}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json-patch+json' },
                body: JSON.stringify([{ op: 'add', path: '/fields/System.IterationPath', value: full }])
            });
            logger.always(`work item #${id} moved to iteration "${full}"`);
            return res;
        },

        // Assegnatario (spec TODO 52) — metodo OPZIONALE del contratto providers.js: chi lo
        // implementa abilita la tendina di riassegnazione nel tooltip, gli altri semplicemente
        // non la mostrano. `identity` è la uniqueName/email quando disponibile (vedi
        // assigneeKey in parseWorkItem); una stringa vuota svuota il campo.
        async patchAssignee(project, id, identity) {
            const res = await adoFetch(`${BASE()}/${encodeURIComponent(project)}/_apis/wit/workitems/${id}?${API}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json-patch+json' },
                body: JSON.stringify([identity
                    ? { op: 'add', path: '/fields/System.AssignedTo', value: identity }
                    : { op: 'remove', path: '/fields/System.AssignedTo' }])
            });
            logger.always(`work item #${id} assigned to ${identity || '(nessuno)'}`);
            return res;
        },

        // Custom fields catalogue for the settings modal
        async fetchAvailableCustomFields() {
            const data = await adoGet(`${BASE()}/_apis/wit/fields?${API}`);
            const seen = new Set();
            return (data.value || [])
                .filter(f => f.referenceName && f.referenceName.startsWith('Custom.') && !seen.has(f.referenceName) && seen.add(f.referenceName))
                .map(f => {
                    const rawName = (f.name || '').trim();
                    const fallback = humanizeFieldRefName(f.referenceName);
                    return { refName: f.referenceName, name: rawName || fallback || f.referenceName };
                })
                .sort((a, b) => a.name.localeCompare(b.name));
        },

        // Work item page URL (opened in the system browser via Neutralino.os.open). Takes
        // the full node (contract v2, spec TODO 7 real-provider phase) — ADO only needs
        // project+id, but e.g. Jira needs the issue KEY, not the internal numeric id.
        workItemUrl(node) {
            return `${BASE()}/${encodeURIComponent(node.project || ADO_PROJECT_FALLBACK())}/_workitems/edit/${node.id}`;
        },

        // True for any URL that needs our Basic-auth PAT header to load (dev.azure.com /
        // *.visualstudio.com) — inline description images and attachment downloads are
        // both served from here and, unlike a plain <img src>, browsers don't attach
        // custom headers to that request. Used by the tooltip's image/attachment loader
        // (app.js) to know which URLs need an authenticated fetch instead of a direct src.
        isProviderHostedUrl(url) {
            try {
                const h = new URL(url, BASE()).hostname;
                return /(^|\.)dev\.azure\.com$/i.test(h) || /\.visualstudio\.com$/i.test(h);
            } catch { return false; }
        },

        // Authenticated download of an ADO-hosted resource (inline description image,
        // attachment), returned as a data: URL so it can be dropped straight into an
        // <img src> without a second, unauthenticated browser-initiated request.
        async fetchAsDataUrl(url) {
            const res = await fetch(url, { headers: authHeader() });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const blob = await res.blob();
            return await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result);
                reader.onerror = () => reject(reader.error || new Error('FileReader error'));
                reader.readAsDataURL(blob);
            });
        },

        // File attachments (rel: AttachedFile) for a single work item. Fetched lazily
        // per-item on tooltip hover (NOT part of the bulk batch fetch — most items have no
        // attachments, and $expand=relations on 12k+ items would bloat the initial load
        // for little benefit). Callers should cache by id; this always hits the network.
        async fetchAttachments(id) {
            const data = await adoGet(`${BASE()}/_apis/wit/workitems/${id}?$expand=relations&${API}`);
            const rels = data.relations || [];
            return rels
                .filter(r => r.rel === 'AttachedFile')
                .map(r => {
                    const name = (r.attributes && r.attributes.name) || 'file';
                    return {
                        name,
                        url: r.url,
                        size: r.attributes && r.attributes.resourceSize,
                        isImage: /\.(png|jpe?g|gif|bmp|webp|svg)$/i.test(name)
                    };
                });
        }
    };

    window.ado = ado;
    providers.register(ado);
})();
