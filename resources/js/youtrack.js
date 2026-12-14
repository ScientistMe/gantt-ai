// Gantt AI — YouTrack provider adapter (spec TODO 7, suggested provider)
//
// ⚠️ UNVERIFIED — see providers.js header. This is the SINGLE MOST INSTANCE-SPECIFIC
// adapter here: YouTrack has no fixed Epic/Story taxonomy at all — every instance defines
// its own custom fields and issue link types via admin configuration, unlike ADO's fixed
// System.WorkItemType or even Jira's semi-standard "Epic" issue type. Mapping used:
//  - `project` = YouTrack project shortName.
//  - Container tier: looks for a custom field literally named "Type" with value "Epic"
//    (a common but NOT universal YouTrack convention) → 'Epic'; everything else →
//    'User Story'. An instance without a "Type" field, or using a different name/value,
//    will show ALL issues as flat 'User Story' rows with no Epic grouping — degrades
//    gracefully (nothing crashes), just loses the hierarchy tier.
//  - Parent-child: looks for an issue LINK whose linkType name contains "subtask" —
//    also a common but not universal convention (link type names are fully
//    customizable per instance).
//  - Assignee/state: reads whichever custom field is literally named "Assignee"/"State"
//    (YouTrack's own defaults for a fresh project) — instances renaming these fields will
//    show "—"/"Unknown" instead until the field name is adjusted here.
//  - Sprint/iteration calendar: YouTrack's native Agile Boards → Sprints (a REAL built-in
//    feature, the most reliable part of this adapter) — start/finish are real fields, no
//    naming ambiguity.
//  - Effort/completed: no reliably-named field to assume → both left null.
//
// Multi-instance (spec TODO 12.3): built via makeYoutrackAdapter(id, displayName) — see
// providers.js's "Multi-instance" note and this adapter's own clone().

(() => {
    const ISSUE_FIELDS = 'id,idReadable,summary,description,project(shortName),' +
        'customFields(name,value(name,login,fullName)),links(direction,linkType(name),issues(id)),tags(name)';

    function makeYoutrackAdapter(id, displayName) {
        let getPatFn = () => '';

        function baseUrl() {
            let u = (storage.getConfig(id).siteUrl || '').trim().replace(/\/+$/, '');
            if (u && !/^https?:\/\//i.test(u)) u = `https://${u}`;
            return u;
        }
        async function ytFetch(path, options = {}) {
            const url = /^https?:\/\//i.test(path) ? path : `${baseUrl()}/api${path}`;
            const res = await fetch(url, { ...options, headers: { 'Authorization': `Bearer ${getPatFn()}`, 'Accept': 'application/json', 'Content-Type': 'application/json', ...(options.headers || {}) } });
            if (!res.ok) {
                const t = await res.text().catch(() => '');
                const err = new Error(`HTTP ${res.status} — ${t.slice(0, 300)}`);
                err.status = res.status;
                throw err;
            }
            return res.status === 204 ? null : res.json();
        }
        const ytGet = (path) => ytFetch(path);
        const ytPost = (path, body) => ytFetch(path, { method: 'POST', body: JSON.stringify(body) });

        function cfValue(issue, name) {
            const f = (issue.customFields || []).find(cf => cf.name === name);
            if (!f || f.value == null) return null;
            return typeof f.value === 'object' ? (f.value.name || f.value.login || f.value.fullName || null) : f.value;
        }
        function parentIdOf(issue) {
            const link = (issue.links || []).find(l => l.linkType && /subtask/i.test(l.linkType.name || '') && l.direction === 'INWARD');
            return link && link.issues && link.issues[0] ? link.issues[0].id : null;
        }

        async function fetchAllIssues(onProgress) {
            const out = [];
            let skip = 0;
            for (let guard = 0; guard < 200; guard++) { // safety cap ~20k issues
                if (onProgress) onProgress('YouTrack: recupero issue...');
                const batch = await ytGet(`/issues?fields=${ISSUE_FIELDS}&$top=100&$skip=${skip}`);
                out.push(...batch);
                if (batch.length < 100) break;
                skip += 100;
            }
            return out;
        }
        async function fetchAgileBoards() {
            try { return await ytGet('/agiles?fields=id,name,projects(shortName),sprints(name,start,finish)'); } catch { return []; }
        }

        function issueToNode(issue, sprintByIssueId) {
            const type = cfValue(issue, 'Type') === 'Epic' ? 'Epic' : 'User Story';
            const sp = sprintByIssueId.get(issue.id);
            return {
                id: issue.id, type, title: issue.summary || '', state: cfValue(issue, 'State') || 'Unknown',
                assignee: cfValue(issue, 'Assignee') || '—',
                provider: id,
                externalKey: issue.idReadable,
                project: (issue.project && issue.project.shortName) || '',
                iterPath: sp ? sp.name : '',
                rawStart: (sp && sp.start) || null,
                rawFinish: (sp && sp.finish) || null,
                rawTarget: (sp && sp.finish) || null,
                rawEffort: null, rawCompleted: null, // no reliably-named field — see header
                parentId: parentIdOf(issue),
                custom: {}, tags: (issue.tags || []).map(t => t.name).filter(Boolean),
                description: issue.description || ''
            };
        }

        const adapter = {
            id,
            displayName,
            configFields: [{ key: 'siteUrl', label: 'URL istanza YouTrack', placeholder: 'https://tuaazienda.youtrack.cloud', type: 'text' }],
            patLabel: 'Permanent Token',
            authHint: 'Genera un permanent token su <code>Profilo → Account Security → Tokens</code> nella tua istanza YouTrack.',
            setPatProvider(fn) { getPatFn = fn; },

            // Registers a NEW YouTrack instance (spec TODO 12.3, e.g. a client's own
            // server) sharing this file's logic but with its own id → own PAT/config.
            clone(newId, label) {
                const c = makeYoutrackAdapter(newId, `${displayName} — ${label}`);
                c.baseId = id;
                return c;
            },

            async loadAllNodes({ onProgress } = {}) {
                const [issues, boards] = await Promise.all([fetchAllIssues(onProgress), fetchAgileBoards()]);
                const sprintByIssueId = new Map(); // best-effort: not populated per-issue without a per-board issue query (agile API doesn't list member issues directly here) — sprints still populate the calendar below.
                const nodes = issues.map(i => issueToNode(i, sprintByIssueId));
                const iterationsByProject = new Map();
                boards.forEach(b => (b.projects || []).forEach(p => {
                    const list = (b.sprints || []).filter(s => s.start && s.finish).map(s => ({
                        name: s.name, path: `${p.shortName}\\${s.name}`, start: new Date(s.start).toISOString().slice(0, 10), finish: new Date(s.finish).toISOString().slice(0, 10)
                    }));
                    iterationsByProject.set(p.shortName, (iterationsByProject.get(p.shortName) || []).concat(list));
                }));
                [...new Set(nodes.map(n => n.project))].forEach(p => { if (!iterationsByProject.has(p)) iterationsByProject.set(p, []); });
                return { nodes, iterationsByProject };
            },

            async fetchOneWorkItem(itemId) {
                const issue = await ytGet(`/issues/${itemId}?fields=${ISSUE_FIELDS}`);
                return issueToNode(issue, new Map());
            },

            async fetchProjectIterations(project) {
                const boards = await fetchAgileBoards();
                const out = [];
                boards.forEach(b => (b.projects || []).forEach(p => {
                    if (p.shortName !== project) return;
                    (b.sprints || []).filter(s => s.start && s.finish).forEach(s => out.push({
                        name: s.name, path: `${project}\\${s.name}`, start: new Date(s.start).toISOString().slice(0, 10), finish: new Date(s.finish).toISOString().slice(0, 10)
                    }));
                }));
                return out;
            },

            // No reliably-named due-date custom field across instances (see header) —
            // rather than guess a field name and silently write to the wrong one, this throws.
            async patchDates() { throw new Error('YouTrack: nessun campo data standard rilevabile automaticamente — imposta le date direttamente in YouTrack, poi ricarica.'); },

            async createWorkItem(project, type, { title, description, parentId } = {}) {
                const issue = await ytPost('/issues?fields=id,idReadable', { project: { shortName: project }, summary: title, description: description || '' });
                if (parentId) {
                    await ytPost(`/issues/${issue.id}/links`, { linkType: { name: 'Subtask' }, issues: [{ id: parentId }] }).catch(() => {});
                }
                logger.always(`created YouTrack issue ${issue.idReadable} in ${project}`);
                return ytGet(`/issues/${issue.id}?fields=${ISSUE_FIELDS}`);
            },
            parseWorkItem: (raw) => issueToNode(raw, new Map()),

            async setParent(project, itemId, newParentId) {
                const res = await ytPost(`/issues/${itemId}/links`, { linkType: { name: 'Subtask' }, issues: [{ id: newParentId }] });
                logger.always(`YouTrack issue ${itemId} linked as subtask of ${newParentId}`);
                return res;
            },
            async patchTitle(project, itemId, title) {
                return ytFetch(`/issues/${itemId}?fields=id`, { method: 'POST', body: JSON.stringify({ summary: title }) });
            },

            async fetchAvailableCustomFields() {
                try {
                    const data = await ytGet('/admin/customFieldSettings/customFields?fields=id,name');
                    return (data || []).map(f => ({ refName: f.id, name: f.name })).sort((a, b) => a.name.localeCompare(b.name));
                } catch { return []; }
            },

            workItemUrl(node) { return `${baseUrl()}/issue/${node.externalKey || node.id}`; },

            isProviderHostedUrl(url) {
                const b = baseUrl();
                if (!b) return false;
                try { return new URL(url).hostname === new URL(b).hostname; } catch { return false; }
            }
            // fetchAsDataUrl/fetchAttachments not implemented — YouTrack attachment URLs need
            // per-issue attachment metadata lookups too instance-specific to assume here.
        };
        return adapter;
    }

    const youtrack = makeYoutrackAdapter('youtrack', 'YouTrack');
    window.youtrack = youtrack;
    providers.register(youtrack);
})();
