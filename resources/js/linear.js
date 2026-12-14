// Gantt AI — Linear provider adapter (spec TODO 7, suggested provider)
//
// ⚠️ UNVERIFIED — see providers.js header. Linear-specific mapping decisions:
//  - Linear's API is GraphQL-only (single POST endpoint), unlike every other adapter here.
//  - `project` = Linear TEAM name (closest equivalent to an ADO/Jira project).
//  - Linear PROJECT (cross-team roadmap grouping) → 'Epic'.
//  - Issue → 'User Story'. Linear issues natively support sub-issues (a real parent-child
//    issue relationship, not a lightweight checklist item like Trello) → sub-issues map to
//    'User Story' too, nested under their parent issue (the app already supports
//    User-Story-under-User-Story self-nesting, see agent doc — no synthetic 'Task' tier
//    needed/used here).
//  - Sprint/iteration calendar: Linear CYCLES, per-team (never shared across teams).
//  - Effort: issue.estimate (unit depends on the team's own estimation scale — points by
//    default, NOT hours; shown as-is, no unit conversion attempted). "Completed" is a
//    binary proxy: full estimate if the issue has a completedAt timestamp, else 0 — Linear
//    has no separate time-tracking field to split partial progress like Jira/GitLab.
//  - No generic custom-fields concept exposed by the API → fetchAvailableCustomFields: [].
//
// Multi-instance (spec TODO 12.3): built via makeLinearAdapter(id, displayName) — see
// providers.js's "Multi-instance" note and this adapter's own clone().

(() => {
    const ENDPOINT = 'https://api.linear.app/graphql';
    const ISSUE_FIELDS = `id identifier title description dueDate completedAt estimate
        state { name type } assignee { name } team { id name }
        project { id name } parent { id } cycle { number startsAt endsAt }
        labels { nodes { name } }`;

    function makeLinearAdapter(id, displayName) {
        let getPatFn = () => '';
        let orgSlugCache = null;

        async function gql(query, variables) {
            const res = await fetch(ENDPOINT, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': getPatFn() },
                body: JSON.stringify({ query, variables })
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            if (data.errors && data.errors.length) throw new Error(data.errors.map(e => e.message).join('; '));
            return data.data;
        }
        async function orgSlug() {
            if (orgSlugCache) return orgSlugCache;
            const d = await gql(`query { organization { urlKey } }`);
            orgSlugCache = d.organization.urlKey;
            return orgSlugCache;
        }

        function issueToNode(i) {
            const cycle = i.cycle;
            return {
                id: i.id, type: 'User Story', title: i.title || '', state: (i.state && i.state.name) || 'Unknown',
                assignee: (i.assignee && i.assignee.name) || '—',
                provider: id,
                externalKey: i.identifier,
                project: (i.team && i.team.name) || '',
                iterPath: cycle ? String(cycle.number || '') : '',
                rawStart: (cycle && cycle.startsAt) ? cycle.startsAt.slice(0, 10) : null,
                rawFinish: i.dueDate || (cycle && cycle.endsAt ? cycle.endsAt.slice(0, 10) : null),
                rawTarget: i.dueDate || null,
                rawEffort: i.estimate != null ? i.estimate : null,
                rawCompleted: i.completedAt && i.estimate != null ? i.estimate : (i.estimate != null ? 0 : null),
                parentId: (i.parent && i.parent.id) || (i.project && i.project.id) || null,
                custom: {}, tags: (i.labels && i.labels.nodes || []).map(l => l.name).filter(Boolean),
                description: i.description || ''
            };
        }
        function projectToEpicNode(p, teamName) {
            return {
                id: p.id, type: 'Epic', title: p.name || '', state: p.state || 'planned', assignee: '—',
                provider: id, project: teamName || '', iterPath: '',
                rawStart: p.startDate || null, rawFinish: p.targetDate || null, rawTarget: p.targetDate || null,
                rawEffort: null, rawCompleted: null, parentId: null, custom: {}, description: p.description || ''
            };
        }

        async function fetchAllIssues(onProgress) {
            const out = [];
            let cursor = null;
            for (let guard = 0; guard < 200; guard++) { // safety cap ~20k issues
                if (onProgress) onProgress(`Linear: recupero issue...`);
                const d = await gql(`query($after: String) { issues(first: 100, after: $after) {
                    nodes { ${ISSUE_FIELDS} } pageInfo { hasNextPage endCursor } } }`, { after: cursor });
                out.push(...d.issues.nodes);
                if (!d.issues.pageInfo.hasNextPage) break;
                cursor = d.issues.pageInfo.endCursor;
            }
            return out;
        }
        async function fetchAllProjects(onProgress) {
            const out = [];
            let cursor = null;
            for (let guard = 0; guard < 50; guard++) {
                if (onProgress) onProgress(`Linear: recupero project...`);
                const d = await gql(`query($after: String) { projects(first: 100, after: $after) {
                    nodes { id name description state startDate targetDate teams { nodes { name } } }
                    pageInfo { hasNextPage endCursor } } }`, { after: cursor });
                out.push(...d.projects.nodes);
                if (!d.projects.pageInfo.hasNextPage) break;
                cursor = d.projects.pageInfo.endCursor;
            }
            return out;
        }
        async function fetchTeamCycles(onProgress) {
            if (onProgress) onProgress('Linear: calendario cicli...');
            const d = await gql(`query { teams(first: 100) { nodes { id name cycles(first: 100) { nodes { name number startsAt endsAt } } } } }`);
            const map = new Map();
            (d.teams.nodes || []).forEach(t => map.set(t.name, (t.cycles.nodes || []).filter(c => c.startsAt && c.endsAt).map(c => ({
                name: c.name || `Cycle ${c.number}`, path: `${t.name}\\${c.number}`, start: c.startsAt.slice(0, 10), finish: c.endsAt.slice(0, 10)
            }))));
            return map;
        }

        const adapter = {
            id,
            displayName,
            configFields: [],
            patLabel: 'Personal API Key',
            authHint: 'Genera una API key personale su <code>linear.app/settings/account/security</code> → "Personal API keys". Usata direttamente come header <code>Authorization</code> (senza prefisso "Bearer").',
            setPatProvider(fn) { getPatFn = fn; },

            // Registers a NEW Linear instance (spec TODO 12.3, e.g. a second workspace)
            // sharing this file's logic but with its own id → own PAT/getPatFn/org cache.
            clone(newId, label) {
                const c = makeLinearAdapter(newId, `${displayName} — ${label}`);
                c.baseId = id;
                return c;
            },

            async loadAllNodes({ onProgress } = {}) {
                const [issues, projects, cyclesByTeam] = await Promise.all([
                    fetchAllIssues(onProgress), fetchAllProjects(onProgress), fetchTeamCycles(onProgress), orgSlug().catch(() => null)
                ]);
                const epicNodes = projects.map(p => projectToEpicNode(p, (p.teams && p.teams.nodes[0] && p.teams.nodes[0].name)));
                const storyNodes = issues.map(issueToNode);
                const iterationsByProject = cyclesByTeam;
                // Projects without a dated cycle still need an (empty) calendar entry so the
                // per-project iteration Map covers every discovered project, same convention
                // as every other adapter.
                [...new Set(storyNodes.map(n => n.project))].forEach(p => { if (!iterationsByProject.has(p)) iterationsByProject.set(p, []); });
                return { nodes: [...epicNodes, ...storyNodes], iterationsByProject };
            },

            async fetchOneWorkItem(itemId) {
                const d = await gql(`query($id: String!) { issue(id: $id) { ${ISSUE_FIELDS} } }`, { id: itemId });
                if (d.issue) return issueToNode(d.issue);
                const p = await gql(`query($id: String!) { project(id: $id) { id name description state startDate targetDate teams(first:1) { nodes { name } } } }`, { id: itemId });
                return projectToEpicNode(p.project, p.project.teams.nodes[0] && p.project.teams.nodes[0].name);
            },

            async fetchProjectIterations(project) {
                const map = await fetchTeamCycles();
                return map.get(project) || [];
            },

            async patchDates(project, itemId, { target } = {}) {
                if (target === undefined) return null;
                return gql(`mutation($id: String!, $dueDate: TimelessDate) { issueUpdate(id: $id, input: { dueDate: $dueDate }) { success } }`, { id: itemId, dueDate: target || null });
            },

            async createWorkItem(project, type, { title, description, target, parentId } = {}) {
                if (type === 'Epic') throw new Error('Creare un nuovo Linear Project non è supportato da questa integrazione — crealo in Linear, poi ricarica.');
                const teams = await gql(`query { teams(first: 100) { nodes { id name } } }`);
                const team = (teams.teams.nodes || []).find(t => t.name === project);
                if (!team) throw new Error(`team Linear "${project}" non trovato`);
                const input = { teamId: team.id, title };
                if (description) input.description = description;
                if (target) input.dueDate = target;
                if (parentId) input.parentId = parentId;
                const d = await gql(`mutation($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { ${ISSUE_FIELDS} } } }`, { input });
                logger.always(`created Linear issue ${d.issueCreate.issue.identifier} in ${project}`);
                return d.issueCreate.issue;
            },
            parseWorkItem: (raw) => issueToNode(raw),

            async setParent(project, itemId, newParentId) {
                const d = await gql(`mutation($id: String!, $parentId: String) { issueUpdate(id: $id, input: { parentId: $parentId }) { success } }`, { id: itemId, parentId: newParentId });
                logger.always(`Linear issue ${itemId} re-parented to ${newParentId}`);
                return d;
            },
            async patchTitle(project, itemId, title) {
                return gql(`mutation($id: String!, $title: String!) { issueUpdate(id: $id, input: { title: $title }) { success } }`, { id: itemId, title });
            },

            async fetchAvailableCustomFields() { return []; },

            // Synchronous (contract requirement — callers pass the return value straight to
            // openExternal(), not awaited): relies on orgSlugCache warmed by loadAllNodes().
            // Falls back to a bare linear.app link (still opens the app, just not deep-linked)
            // if called before any load has happened.
            workItemUrl(node) {
                const slug = orgSlugCache;
                if (!slug) return 'https://linear.app';
                return node.type === 'Epic'
                    ? `https://linear.app/${slug}/project/${node.id}`
                    : `https://linear.app/${slug}/issue/${node.externalKey || node.id}`;
            },

            isProviderHostedUrl(url) { try { return new URL(url).hostname === 'uploads.linear.app'; } catch { return false; } },
            async fetchAsDataUrl(url) {
                const res = await fetch(url, { headers: { 'Authorization': getPatFn() } });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const blob = await res.blob();
                return await new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(reader.result);
                    reader.onerror = () => reject(reader.error || new Error('FileReader error'));
                    reader.readAsDataURL(blob);
                });
            }
        };
        return adapter;
    }

    const linear = makeLinearAdapter('linear', 'Linear');
    window.linear = linear;
    providers.register(linear);
})();
