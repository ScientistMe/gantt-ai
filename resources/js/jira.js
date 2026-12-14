// Gantt AI — Jira provider adapter, Cloud AND Server/Data Center (spec TODO 7/27/30)
//
// Two deployment types, two REST API versions, picked per-instance via `authMode`
// (config, 'cloud' default or 'server' — see apiBase()/authHeader() below): Cloud uses
// REST API v3 + Basic auth (email:token); Server/Data Center only supports up to v2 (v3
// is Cloud-exclusive) + Bearer auth (a bare PAT, no email). Confirmed live against a real
// Server/Data Center instance (TODO 27/29/30) — Cloud itself remains ⚠️ UNVERIFIED, written
// against Atlassian's docs with no real Cloud instance to test against (unlike ado.js). See
// providers.js header for the general caveat. Specific known risk areas in THIS adapter,
// called out inline below:
//  - Epic↔Story linkage (READ side, TODO 42): `parent` is reliable for TEAM-MANAGED
//    (next-gen) projects. CLASSIC projects link Epics via a separate "Epic Link" custom
//    field instead — its field id varies per instance, so it's discovered dynamically by
//    SCHEMA TYPE (`com.pyxis.greenhopper.jira:gh-epic-link`, stable across instances/
//    renames) rather than hardcoded — see fetchEpicLinkFieldId(). Its value is the parent
//    Epic's KEY, not id, resolved via a key→id map built from the same load's full issue
//    batch (loadAllNodes) or a small one-off lookup (fetchOneWorkItem). WRITE side (moving
//    an item between Epics) is still not implemented for classic projects — see setParent().
//  - Sprint dates: resolved via the Agile API (board → sprint), not the JQL search's
//    "sprint" field (that field's custom-field id also varies per instance/isn't reliably
//    aliased) — see fetchProjectIterations/loadAllNodes.
//  - Only ONE issue type is treated as a container ('Epic'); everything else becomes
//    'User Story' except sub-tasks ('Task') — Jira has no native "Feature" tier.
//
// Auth: Jira Cloud API tokens use Basic auth as `email:token`, not a bearer token — hence
// the extra `email` config field (unlike ado.js's single-secret PAT).
//
// Multi-instance (spec TODO 12.3): built via makeJiraAdapter(id, displayName) so a second
// (third, ...) Jira server can be configured as its own provider instance — see
// providers.js's "Multi-instance" note and this adapter's own clone().

(() => {
    const AGILE = '/rest/agile/1.0'; // same path on both Cloud and Server/Data Center

    // Plain text → minimal Atlassian Document Format (Jira v3 API requires ADF, not a
    // plain string, for the description field on write). Stateless — shared across instances.
    function toADF(text) {
        return { type: 'doc', version: 1, content: (text ? String(text).split(/\n+/) : ['']).map(line => ({
            type: 'paragraph', content: line ? [{ type: 'text', text: line }] : []
        })) };
    }
    // ADF → plain text (best-effort: walks `content` recursively, joins text nodes,
    // paragraph/heading boundaries become newlines). No rich formatting round-trip —
    // matches this app's tooltip, which just needs readable text, not exact reproduction.
    function fromADF(doc) {
        if (!doc || typeof doc !== 'object') return '';
        const lines = [];
        (function walk(node) {
            if (!node) return;
            if (node.type === 'text') { lines.push(node.text || ''); return; }
            if (Array.isArray(node.content)) node.content.forEach(walk);
            if (node.type === 'paragraph' || node.type === 'heading') lines.push('\n');
        })(doc);
        return lines.join('').replace(/\n{3,}/g, '\n\n').trim();
    }
    // TODO 19: without scoping, loadAllNodes pulls EVERY issue on the whole Jira site —
    // fine for a small instance, risky for a large one. `queries` (config, optional, one
    // per configured "+" row) lets the user narrow this per Jira instance: a bare project
    // key becomes `project = "KEY"`, anything else is treated as a raw JQL fragment and
    // used as-is (wrapped in parens). Multiple entries are OR'd together. Empty/unset →
    // unchanged previous behavior (fetch everything).
    function buildJql(queries) {
        const list = (queries || []).map(q => (q || '').trim()).filter(Boolean);
        if (!list.length) return 'ORDER BY created ASC';
        const clauses = list.map(q => /^[A-Za-z][A-Za-z0-9_]*$/.test(q) ? `project = "${q}"` : `(${q})`);
        return `${clauses.join(' OR ')} ORDER BY created ASC`;
    }
    function mapType(issuetype) {
        if (!issuetype) return 'User Story';
        if (issuetype.name === 'Epic') return 'Epic';
        if (issuetype.subtask) return 'Task';
        return 'User Story';
    }

    function makeJiraAdapter(id, displayName) {
        let getPatFn = () => '';
        // TODO 42: cached per adapter instance for the session — the Epic Link field's id
        // never changes mid-session, so this network call only ever needs to happen once
        // even though loadAllNodes/fetchOneWorkItem both need the answer independently.
        let epicLinkFieldIdCache;
        async function fetchEpicLinkFieldId() {
            if (epicLinkFieldIdCache !== undefined) return epicLinkFieldIdCache;
            try {
                const fields = await jGet(`${apiBase()}/field`);
                const f = (fields || []).find(x => x.schema && x.schema.custom === 'com.pyxis.greenhopper.jira:gh-epic-link');
                epicLinkFieldIdCache = f ? f.id : null;
            } catch { epicLinkFieldIdCache = null; }
            return epicLinkFieldIdCache;
        }

        function baseUrl() {
            let u = (storage.getConfig(id).siteUrl || '').trim().replace(/\/+$/, '');
            if (u && !/^https?:\/\//i.test(u)) u = `https://${u}`;
            return u;
        }
        // REST API v3 is Jira CLOUD-ONLY — Server/Data Center tops out at v2 (confirmed live,
        // TODO 30: a v3 request against a real Server/Data Center instance came back as an
        // HTML page — a reverse proxy/error page, not a clean 404 — instead of throwing a
        // catchable HTTP error, which surfaced as `JSON.parse` choking on "<!DOCTYPE ...").
        function apiBase() {
            return (storage.getConfig(id).authMode || 'cloud') === 'server' ? '/rest/api/2' : '/rest/api/3';
        }
        // Jira Cloud (email + API token, Basic auth) and Jira Server/Data Center (a bare
        // Personal Access Token, Bearer auth) are two genuinely different auth schemes, not
        // just "email optional" — TODO 27: a customer setup uses a Server/Data Center
        // technical account with ONLY a PAT, no email at all. Basic-auth-with-empty-username
        // does not work as a substitute for Bearer auth against Server/Data Center.
        function authHeader() {
            if ((storage.getConfig(id).authMode || 'cloud') === 'server') {
                return { 'Authorization': 'Bearer ' + getPatFn() };
            }
            const email = (storage.getConfig(id).email || '').trim();
            return { 'Authorization': 'Basic ' + btoa(`${email}:${getPatFn()}`) };
        }
        // TODO 40: a single hung/slow Jira request used to be able to stall the ENTIRE load
        // indefinitely — nativeFetch (Server/Data Center) already bounds itself via curl's own
        // `max-time = 30` (see nativefetch.js), but plain fetch() (Cloud) had no bound at all.
        // Giving every jFetch call the same explicit 30s ceiling, regardless of which
        // transport handles it, means a slow/unreachable endpoint always surfaces as a
        // catchable error instead of an unbounded hang.
        async function fetchWithTimeout30s(url, options) {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 30000);
            try {
                return await fetch(url, { ...options, signal: controller.signal });
            } catch (e) {
                if (e.name === 'AbortError') throw new Error(`Jira request timed out after 30s: ${url}`);
                throw e;
            } finally {
                clearTimeout(timer);
            }
        }
        async function jFetch(path, options = {}) {
            const url = /^https?:\/\//i.test(path) ? path : `${baseUrl()}${path}`;
            // Server/Data Center (TODO 29): confirmed live against a real instance
            // (jira.example.com) that the webview's own fetch() gets blocked by CORS — the
            // server never sends Access-Control-Allow-Origin, unlike Jira Cloud's API. Routed
            // through nativeFetch() (a real `curl` process, not subject to browser CORS at
            // all) ONLY for Server/Data Center — Cloud keeps using ordinary fetch() unchanged.
            const doFetch = (storage.getConfig(id).authMode === 'server') ? nativeFetch : fetchWithTimeout30s;
            const res = await doFetch(url, { ...options, headers: { 'Content-Type': 'application/json', ...authHeader(), ...(options.headers || {}) } });
            if (!res.ok) {
                const t = await res.text().catch(() => '');
                const err = new Error(`HTTP ${res.status} — ${t.slice(0, 300)}`);
                err.status = res.status;
                throw err;
            }
            return res.status === 204 ? null : res.json();
        }
        const jGet = (path) => jFetch(path);
        const jPost = (path, body) => jFetch(path, { method: 'POST', body: JSON.stringify(body) });
        const jPut = (path, body) => jFetch(path, { method: 'PUT', body: JSON.stringify(body) });

        // Per-project Agile board + sprint discovery. One project can have several boards;
        // sprints from all of them are merged into that project's calendar (never a
        // calendar shared ACROSS projects — spec §4/§9 constraint every provider must respect).
        async function fetchBoardsForProject(projectKey) {
            const data = await jGet(`${AGILE}/board?projectKeyOrId=${encodeURIComponent(projectKey)}&maxResults=50`);
            return (data.values || []);
        }
        async function fetchSprintsForBoard(boardId) {
            const out = [];
            let startAt = 0;
            for (let guard = 0; guard < 20; guard++) {
                const data = await jGet(`${AGILE}/board/${boardId}/sprint?startAt=${startAt}&maxResults=50`);
                out.push(...(data.values || []));
                if (data.isLast !== false || !data.values || data.values.length < 50) break;
                startAt += 50;
            }
            return out;
        }
        async function fetchProjectIterations(projectKey) {
            try {
                const boards = await fetchBoardsForProject(projectKey);
                const sprintLists = await Promise.all(boards.map(b => fetchSprintsForBoard(b.id).catch(() => [])));
                const sprints = sprintLists.flat();
                return sprints.filter(s => s.startDate && s.endDate).map(s => ({
                    name: s.name, path: `${projectKey}\\${s.name}`,
                    start: s.startDate.slice(0, 10), finish: s.endDate.slice(0, 10),
                    // Id nativo dello sprint (spec TODO 56): serve a patchIteration, perché
                    // l'endpoint Agile sposta le issue per id di sprint, non per nome.
                    externalId: s.id
                }));
            } catch { return []; }
        }
        // Issue id → sprint (for date inheritance, mirrors ADO's US-inherits-iteration-dates
        // pattern). Built once per load from the same board/sprint calls above, keyed by issue.
        // Paginates ALL issues on a board (spec TODO 47 follow-up: was sequential board-by-
        // board AND page-by-page — a project with several large boards could take well past
        // PROJECT_SPRINT_TIMEOUT_MS just for this one call, contributing to a real user's
        // Jira load blowing past the overall 180s provider timeout on every attempt). Boards
        // are now fetched in parallel; pages within a board stay sequential (the Agile API
        // gives no reliable way to know the total count up front to request pages 2..N
        // without first seeing page 1), but that's the smaller part of the cost when a
        // project has multiple boards, which is the common case that was hurting most.
        async function fetchIssueSprintMap(projectKey) {
            const map = new Map();
            try {
                const boards = await fetchBoardsForProject(projectKey);
                async function fetchBoardIssues(b) {
                    let startAt = 0;
                    for (let guard = 0; guard < 40; guard++) {
                        const data = await jGet(`${AGILE}/board/${b.id}/issue?startAt=${startAt}&maxResults=100&fields=sprint`);
                        (data.issues || []).forEach(i => {
                            const sp = i.fields && i.fields.sprint;
                            if (sp && sp.startDate && sp.endDate) map.set(i.id, { start: sp.startDate.slice(0, 10), finish: sp.endDate.slice(0, 10) });
                        });
                        if (!data.issues || data.issues.length < 100) break;
                        startAt += 100;
                    }
                }
                await Promise.all(boards.map(b => fetchBoardIssues(b).catch(() => {})));
            } catch { /* best-effort — issues just won't inherit sprint dates */ }
            return map;
        }

        function parseIssue(issue, { customFields = new Set(), sprintByIssueId = new Map(), epicLinkFieldId = null, keyToId = null } = {}) {
            const f = issue.fields || {};
            const type = mapType(f.issuetype);
            const sprintDates = sprintByIssueId.get(issue.id);
            const custom = {};
            customFields.forEach(rn => {
                const v = f[rn];
                if (v != null && v !== '') custom[rn] = (typeof v === 'object' ? (v.value || v.name || JSON.stringify(v)) : v);
            });
            // TODO 42: `parent` covers native sub-tasks and team-managed-project Epic links;
            // classic projects need the Epic Link custom field instead, whose value is the
            // parent's KEY (not id) — resolved through keyToId, built from the full batch of
            // issues already fetched in this same load (every possible Epic is already in it).
            let parentId = (f.parent && f.parent.id) || null;
            if (!parentId && epicLinkFieldId && f[epicLinkFieldId] && keyToId) {
                parentId = keyToId.get(f[epicLinkFieldId]) || null;
            }
            // Predecessors (spec TODO 44): a Jira issue link has `inwardIssue` set when THIS
            // issue holds the "inward" end of the relationship — for the near-universal
            // "Blocks" link type, that means "this issue IS BLOCKED BY inwardIssue", i.e.
            // inwardIssue is this issue's predecessor. Matched by link type NAME containing
            // "block" (case-insensitive) rather than a hardcoded id, since link type ids are
            // as instance-specific as custom field ids — but unlike Epic Link, Jira's REST
            // API already returns link type by human name directly, no discovery call needed.
            const predecessors = (f.issuelinks || [])
                .filter(l => l.inwardIssue && /block/i.test((l.type && l.type.name) || ''))
                .map(l => l.inwardIssue.id);
            return {
                id: issue.id, type, title: f.summary || '', state: (f.status && f.status.name) || 'Unknown',
                assignee: (f.assignee && f.assignee.displayName) || '—',
                provider: id,
                externalKey: issue.key,
                project: (f.project && f.project.key) || '',
                iterPath: '',
                rawStart: (sprintDates && sprintDates.start) || null,
                rawFinish: f.duedate || (sprintDates && sprintDates.finish) || null,
                rawTarget: f.duedate || null,
                rawEffort: (f.timetracking && f.timetracking.originalEstimateSeconds != null) ? f.timetracking.originalEstimateSeconds / 3600 : null,
                rawCompleted: (f.timetracking && f.timetracking.timeSpentSeconds != null) ? f.timetracking.timeSpentSeconds / 3600 : null,
                parentId,
                custom, tags: Array.isArray(f.labels) ? f.labels : [], predecessors,
                description: typeof f.description === 'object' ? fromADF(f.description) : (f.description || '')
            };
        }

        async function fetchAllIssuesRaw(customFields, onProgress) {
            const baseFields = ['summary', 'status', 'assignee', 'issuetype', 'project', 'parent', 'duedate', 'timetracking', 'description', 'issuelinks'];
            const epicLinkFieldId = await fetchEpicLinkFieldId();
            if (epicLinkFieldId) baseFields.push(epicLinkFieldId);
            const fields = customFields && customFields.size ? baseFields.concat([...customFields]) : baseFields;
            const jql = buildJql(storage.getConfig(id).queries);
            const out = [];
            let startAt = 0;
            for (let guard = 0; guard < 200; guard++) { // safety cap ~20k issues
                if (onProgress) onProgress(`Jira: recupero issue ${startAt}-${startAt + 100}...`);
                const data = await jGet(`${apiBase()}/search?jql=${encodeURIComponent(jql)}&startAt=${startAt}&maxResults=100&fields=${fields.join(',')}`);
                out.push(...(data.issues || []));
                if (!data.issues || data.issues.length < 100 || out.length >= data.total) break;
                startAt += 100;
            }
            return out;
        }

        const adapter = {
            id,
            displayName,
            configFields: [
                { key: 'siteUrl', label: 'URL sito Jira', placeholder: 'https://tuaazienda.atlassian.net', type: 'text' },
                {
                    key: 'authMode', label: 'Modalità di autenticazione', type: 'select', default: 'cloud',
                    options: [
                        { value: 'cloud', label: 'Cloud (email + API token)' },
                        { value: 'server', label: 'Server / Data Center (solo PAT)' }
                    ]
                },
                { key: 'email', label: 'Email account Jira', placeholder: 'nome@azienda.com', type: 'email', showWhen: { key: 'authMode', value: 'cloud' } },
                { key: 'queries', label: 'Progetto o query JQL (opzionale)', placeholder: 'Es: PROJ oppure project = PROJ AND status != Done', type: 'queryList' }
            ],
            patLabel: 'API Token / PAT',
            authHint: '<strong>Cloud</strong>: genera un API token su <code>id.atlassian.com/manage-profile/security/api-tokens</code> — serve anche l\'email dell\'account (Basic auth: email + token). <strong>Server / Data Center</strong>: genera un Personal Access Token dal tuo profilo Jira — nessuna email richiesta (Bearer auth: solo il token). Scegli la modalità corretta qui sotto.',
            setPatProvider(fn) { getPatFn = fn; },

            // Registers a NEW Jira instance (spec TODO 12.3, e.g. a client's own server)
            // sharing this file's logic but with its own id → own PAT/config/getPatFn.
            clone(newId, label) {
                const c = makeJiraAdapter(newId, `${displayName} — ${label}`);
                c.baseId = id;
                return c;
            },

            async loadAllNodes({ customFields, onProgress } = {}) {
                const raw = await fetchAllIssuesRaw(customFields, onProgress);
                const projects = [...new Set(raw.map(i => i.fields && i.fields.project && i.fields.project.key).filter(Boolean))];
                // TODO 40: this used to be a sequential `for` loop awaiting each project one at
                // a time — a single slow/stuck project blocked every project after it, and the
                // single progress message shown before the loop never updated again, making a
                // merely-slow load look identical to a truly hung one. Now: every project's
                // calendar loads in PARALLEL (bounded per-request by fetchWithTimeout30s/curl's
                // own max-time above, so no single one can hang forever), each with its own
                // progress line, and Promise.allSettled means one project's failure/timeout
                // can never block the others' results from landing.
                // TODO 43: each individual request is already bounded (fetchWithTimeout30s /
                // curl's own max-time), but fetchIssueSprintMap paginates up to 40 requests PER
                // BOARD sequentially — many fast-but-not-instant requests can still add up to a
                // very long per-project wait that never trips any single request's own timeout.
                // Cap the WHOLE per-project sprint fetch (both calls together) at a fixed
                // budget so one project can never stall the load far beyond what's reasonable,
                // regardless of how many individual requests it took internally.
                const PROJECT_SPRINT_TIMEOUT_MS = 60000;
                let done = 0;
                const results = await Promise.allSettled(projects.map(async p => {
                    const [iterations, sprintMap] = await Promise.race([
                        Promise.all([fetchProjectIterations(p), fetchIssueSprintMap(p)]),
                        new Promise((_, reject) => setTimeout(
                            () => reject(new Error(`sprint calendar for "${p}" timed out after ${PROJECT_SPRINT_TIMEOUT_MS / 1000}s`)),
                            PROJECT_SPRINT_TIMEOUT_MS
                        ))
                    ]);
                    done++;
                    if (onProgress) onProgress(`Jira: calendario sprint ${done}/${projects.length} progetti (${p})...`);
                    return { p, iterations, sprintMap };
                }));
                const iterationsByProject = new Map();
                const sprintByIssueId = new Map();
                results.forEach((r, i) => {
                    if (r.status === 'fulfilled') {
                        iterationsByProject.set(r.value.p, r.value.iterations);
                        r.value.sprintMap.forEach((v, k) => sprintByIssueId.set(k, v));
                    } else {
                        logger.always(`Jira: calendario sprint fallito per progetto "${projects[i]}": ${r.reason && (r.reason.message || r.reason)}`, 'WARN');
                        iterationsByProject.set(projects[i], []);
                    }
                });
                // TODO 42: every possible Epic is already among `raw` (it's the whole batch
                // this load fetched), so a key→id map built from it is enough to resolve
                // classic-project Epic Link values without any extra API calls.
                const epicLinkFieldId = await fetchEpicLinkFieldId();
                const keyToId = new Map(raw.map(i => [i.key, i.id]));
                const nodes = raw.map(issue => parseIssue(issue, { customFields, sprintByIssueId, epicLinkFieldId, keyToId }));
                return { nodes, iterationsByProject };
            },

            async fetchOneWorkItem(itemId, { customFields = new Set(), sprintByIssueId = new Map() } = {}) {
                const epicLinkFieldId = await fetchEpicLinkFieldId();
                const baseFields = ['summary', 'status', 'assignee', 'issuetype', 'project', 'parent', 'duedate', 'timetracking', 'description', 'issuelinks'];
                if (epicLinkFieldId) baseFields.push(epicLinkFieldId);
                const fields = customFields && customFields.size ? baseFields.concat([...customFields]) : baseFields;
                const issue = await jGet(`${apiBase()}/issue/${itemId}?fields=${fields.join(',')}`);
                // No full batch to resolve an Epic Link key→id from here (this is a single-item
                // targeted refresh, not a full load) — one small extra lookup, only when it's
                // actually needed (classic project, has an Epic Link value, no native parent).
                let keyToId = null;
                const f = issue.fields || {};
                if (!f.parent && epicLinkFieldId && f[epicLinkFieldId]) {
                    try {
                        const epic = await jGet(`${apiBase()}/issue/${encodeURIComponent(f[epicLinkFieldId])}?fields=summary`);
                        keyToId = new Map([[f[epicLinkFieldId], epic.id]]);
                    } catch { /* best-effort — item just loads without its Epic parent this time */ }
                }
                return parseIssue(issue, { customFields, sprintByIssueId, epicLinkFieldId, keyToId });
            },

            fetchProjectIterations,

            // Only `target` (→ duedate) is a real writable date field. start/finish have no
            // universal native equivalent in Jira — silently ignored rather than failing the
            // whole write (mirrors ado.js's "only patch what changed" partial-write spirit).
            async patchDates(project, itemId, { target } = {}) {
                if (target === undefined) return null;
                return jPut(`${apiBase()}/issue/${itemId}`, { fields: { duedate: target } });
            },

            async createWorkItem(project, type, { title, description, target, parentId } = {}) {
                const issuetype = type === 'Epic' ? 'Epic' : type === 'Task' ? 'Sub-task' : 'Story';
                const fields = { project: { key: project }, issuetype: { name: issuetype }, summary: title };
                // ADF is a v3-only (Cloud) requirement — v2 (Server/Data Center) wants the
                // description as a plain string, an ADF object would be rejected/mis-stored.
                if (description) fields.description = apiBase() === '/rest/api/2' ? description : toADF(description);
                if (target) fields.duedate = target;
                if (parentId) fields.parent = { id: String(parentId) };
                const created = await jPost(`${apiBase()}/issue`, { fields });
                logger.always(`created Jira ${issuetype} ${created.key} in ${project}${parentId ? ` (parent #${parentId})` : ''}`);
                // The create response only has id/key/self — re-fetch for a fully-populated node.
                return jGet(`${apiBase()}/issue/${created.id}?fields=summary,status,assignee,issuetype,project,parent,duedate,timetracking,description`);
            },
            parseWorkItem: (raw, opts) => parseIssue(raw, opts),

            async setParent(project, itemId, newParentId) {
                const res = await jPut(`${apiBase()}/issue/${itemId}`, { fields: { parent: { id: String(newParentId) } } });
                logger.always(`Jira issue ${itemId} re-parented to ${newParentId} (works for team-managed projects; classic projects need the Epic Link field, not implemented)`);
                return res;
            },
            async patchTitle(project, itemId, title) {
                return jPut(`${apiBase()}/issue/${itemId}`, { fields: { summary: title } });
            },

            // TODO 57 — su Jira lo stato NON è un campo scrivibile: si cambia eseguendo una
            // TRANSIZIONE del workflow. Quindi si chiedono le transizioni disponibili per
            // QUELLA issue e si esegue quella che porta allo stato richiesto; se nessuna ci
            // arriva, il workflow non lo consente da lì e il messaggio lo dice invece di
            // fallire in modo opaco. NON VERIFICATO dal vivo (nessun account Jira, §36).
            async fetchStates(project, type, itemId) {
                const data = await jGet(`${apiBase()}/issue/${itemId}/transitions`);
                return (data.transitions || []).map(t => ({ name: (t.to && t.to.name) || t.name, transitionId: t.id }));
            },
            async patchState(project, itemId, state) {
                const data = await jGet(`${apiBase()}/issue/${itemId}/transitions`);
                const tr = (data.transitions || []).find(t => ((t.to && t.to.name) || t.name) === state);
                if (!tr) throw new Error(`nessuna transizione disponibile verso "${state}"`);
                return jPost(`${apiBase()}/issue/${itemId}/transitions`, { transition: { id: tr.id } });
            },

            // TODO 56 — sposta la issue in uno sprint. NON VERIFICATO dal vivo (nessun account
            // Jira reale disponibile, vedi §36 dell'agent doc): si appoggia all'endpoint Agile
            // documentato `POST /rest/agile/1.0/sprint/{id}/issue`, che accetta chiavi o id
            // delle issue nel corpo. È l'unica via pulita: il campo "Sprint" è un custom field
            // il cui id (customfield_1002x) cambia da istanza a istanza, quindi scriverlo
            // direttamente non sarebbe portabile. Togliere una issue da uno sprint (backlog)
            // richiede invece l'endpoint del backlog, con la stessa incertezza di verifica.
            async patchIteration(project, itemId, iteration) {
                if (iteration && iteration.externalId != null) {
                    return jPost(`${AGILE}/sprint/${iteration.externalId}/issue`, { issues: [String(itemId)] });
                }
                return jPost(`${AGILE}/backlog/issue`, { issues: [String(itemId)] });
            },

            // TODO 44 — add/remove a predecessor dependency, via Jira's "Blocks" issue link
            // type (near-universal default, unlike custom link types). outwardIssue "blocks"
            // inwardIssue in Jira's own model — predecessorId must be the outward side for
            // itemId to correctly read as "is blocked by" (i.e. depends on) predecessorId.
            async setDependency(project, itemId, predecessorId, add) {
                if (add) {
                    await jPost(`${apiBase()}/issueLink`, {
                        type: { name: 'Blocks' },
                        inwardIssue: { id: String(itemId) },
                        outwardIssue: { id: String(predecessorId) }
                    });
                    logger.always(`Jira issue ${itemId} now depends on ${predecessorId}`);
                    return;
                }
                // Deleting a Jira issue link needs the LINK's own id, not the issues' ids —
                // not returned by the normal search/batch fetch, so re-fetch just this one
                // issue's links to find it.
                const issue = await jGet(`${apiBase()}/issue/${itemId}?fields=issuelinks`);
                const links = (issue.fields && issue.fields.issuelinks) || [];
                const link = links.find(l => l.inwardIssue && String(l.inwardIssue.id) === String(predecessorId) && /block/i.test((l.type && l.type.name) || ''));
                if (!link) return null;
                await jFetch(`${apiBase()}/issueLink/${link.id}`, { method: 'DELETE' });
                logger.always(`Jira issue ${itemId} no longer depends on ${predecessorId}`);
            },

            async fetchAvailableCustomFields() {
                const data = await jGet(`${apiBase()}/field`);
                return (data || [])
                    .filter(f => f.custom)
                    .map(f => ({ refName: f.id, name: f.name || f.id }))
                    .sort((a, b) => a.name.localeCompare(b.name));
            },

            workItemUrl(node) { return `${baseUrl()}/browse/${node.externalKey || node.id}`; },

            isProviderHostedUrl(url) {
                const b = baseUrl();
                if (!b) return false;
                try { return new URL(url, b).hostname === new URL(b).hostname; } catch { return false; }
            },
            // Server/Data Center (TODO 29's known gap, closed): attachment previews hit the
            // exact same CORS block as the main data-fetch did — routed through
            // nativeFetchDataUrl() (curl-backed, not subject to browser CORS) the same way
            // jFetch() already is for this auth mode. Cloud is unaffected, unchanged below.
            async fetchAsDataUrl(url) {
                if (storage.getConfig(id).authMode === 'server') {
                    return nativeFetchDataUrl(url, authHeader());
                }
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
            async fetchAttachments(itemId) {
                const data = await jGet(`${apiBase()}/issue/${itemId}?fields=attachment`);
                const list = (data.fields && data.fields.attachment) || [];
                return list.map(a => ({ name: a.filename, url: a.content, size: a.size, isImage: /^image\//.test(a.mimeType || '') }));
            }
        };
        return adapter;
    }

    const jira = makeJiraAdapter('jira', 'Jira');
    window.jira = jira;
    providers.register(jira);
})();
