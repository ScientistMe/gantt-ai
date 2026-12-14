// Gantt AI — GitLab provider adapter (spec TODO 7 real-provider phase)
//
// ⚠️ UNVERIFIED — see providers.js header. GitLab-specific mapping decisions:
//  - GitLab's native "Epics" are a Premium/Ultimate-only feature — most self-hosted/free
//    accounts don't have them. To work for everyone: 'Epic' = GitLab PROJECT (repo),
//    'User Story' = Issue, parented under its project. No 'Feature' tier, no 'Task' tier
//    (GitLab has no small-item concept available uniformly across all tiers) — issues load
//    as flat rows under their project, same 2-tier shape as the Jira/Trello adapters.
//  - Sprint/iteration calendar: GitLab MILESTONES (available on every tier, unlike
//    Premium-only "Iterations") — start_date/due_date map directly onto
//    iterationsByProject, same per-project-never-shared constraint as every other adapter.
//  - Effort/completed: GitLab's Time Tracking feature (time_stats.time_estimate /
//    total_time_spent, both in seconds — same unit as Jira's timetracking).
//  - ID scheme: an issue's project-scoped `iid` (used in URLs and single-issue API calls)
//    is NOT globally unique across projects — using it directly as node.id would collide
//    across two loaded GitLab projects (this matters even more with multi-instance, since
//    two DIFFERENT GitLab servers could easily assign the same global `id` too — the
//    id→iid map is per-INSTANCE, see below, precisely to keep two configured GitLab
//    servers from clobbering each other's lookups). node.id uses GitLab's globally-unique
//    (per-instance) `id` instead; `iid` is cached in a local id→iid map (built while
//    loading) and in node.externalKey, resolved back to `iid` inside
//    patchDates/patchTitle/setParent.
//
// Multi-instance (spec TODO 12.3): built via makeGitlabAdapter(id, displayName) — see
// providers.js's "Multi-instance" note and this adapter's own clone().

(() => {
    function makeGitlabAdapter(id, displayName) {
        let getPatFn = () => '';
        const idToIid = new Map(); // global issue id -> {project, iid} — per-instance, see header

        function baseUrl() {
            let u = (storage.getConfig(id).siteUrl || 'https://gitlab.com').trim().replace(/\/+$/, '');
            if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
            return u;
        }
        function authHeader() { return { 'PRIVATE-TOKEN': getPatFn() }; }
        async function gFetch(path, options = {}) {
            const url = /^https?:\/\//i.test(path) ? path : `${baseUrl()}/api/v4${path}`;
            const res = await fetch(url, { ...options, headers: { ...authHeader(), ...(options.headers || {}) } });
            if (!res.ok) {
                const t = await res.text().catch(() => '');
                const err = new Error(`HTTP ${res.status} — ${t.slice(0, 300)}`);
                err.status = res.status;
                throw err;
            }
            return res.status === 204 ? null : res.json();
        }
        const gGet = (path) => gFetch(path);
        const gPost = (path) => gFetch(path, { method: 'POST' });
        const gPut = (path) => gFetch(path, { method: 'PUT' });
        const projPath = (project) => encodeURIComponent(project);

        async function fetchAllProjects(onProgress) {
            const out = [];
            for (let page = 1; page <= 20; page++) { // safety cap ~2000 projects
                if (onProgress) onProgress(`GitLab: recupero progetti (pagina ${page})...`);
                const batch = await gGet(`/projects?membership=true&per_page=100&page=${page}&simple=true`);
                out.push(...batch);
                if (batch.length < 100) break;
            }
            return out;
        }
        async function fetchMilestones(project) {
            try { return await gGet(`/projects/${projPath(project)}/milestones?per_page=100&state=all`); } catch { return []; }
        }
        async function fetchIssues(project, onProgress) {
            const out = [];
            for (let page = 1; page <= 50; page++) { // safety cap ~5000 issues/project
                if (onProgress) onProgress(`GitLab: issue di ${project} (pagina ${page})...`);
                const batch = await gGet(`/projects/${projPath(project)}/issues?per_page=100&page=${page}`);
                out.push(...batch);
                if (batch.length < 100) break;
            }
            return out;
        }

        function issueToNode(issue, project, milestoneByIid) {
            idToIid.set(issue.id, { project, iid: issue.iid });
            const ms = issue.milestone;
            const msDates = ms ? milestoneByIid.get(ms.id) : null;
            const ts = issue.time_stats || {};
            return {
                id: issue.id, type: 'User Story', title: issue.title || '', state: issue.state === 'closed' ? 'Closed' : 'Open',
                assignee: (issue.assignees && issue.assignees[0] && issue.assignees[0].name) || (issue.assignee && issue.assignee.name) || '—',
                provider: id,
                externalKey: String(issue.iid),
                project,
                iterPath: ms ? ms.title : '',
                rawStart: (msDates && msDates.start) || null,
                rawFinish: issue.due_date || (msDates && msDates.finish) || null,
                rawTarget: issue.due_date || null,
                rawEffort: ts.time_estimate ? ts.time_estimate / 3600 : null,
                rawCompleted: ts.total_time_spent ? ts.total_time_spent / 3600 : null,
                parentId: project, // parented under the synthetic project/Epic node — see below
                custom: {}, // GitLab custom fields are Premium-only labels/health status, not implemented
                tags: Array.isArray(issue.labels) ? issue.labels : [],
                description: issue.description || ''
            };
        }
        function projectToEpicNode(project) {
            return {
                id: project.path_with_namespace, type: 'Epic', title: project.name || project.path_with_namespace,
                state: project.archived ? 'Archived' : 'Open', assignee: '—', provider: id,
                project: project.namespace ? project.namespace.full_path : project.path_with_namespace,
                iterPath: '', rawStart: null, rawFinish: null, rawTarget: null, rawEffort: null, rawCompleted: null,
                parentId: null, custom: {}, description: ''
            };
        }

        const adapter = {
            id,
            displayName,
            configFields: [{ key: 'siteUrl', label: 'URL istanza GitLab', placeholder: 'https://gitlab.com (o il tuo self-hosted)', type: 'text' }],
            patLabel: 'Personal Access Token',
            authHint: 'Genera un token con scope <code>api</code> su <code>{istanza}/-/user_settings/personal_access_tokens</code>.',
            setPatProvider(fn) { getPatFn = fn; },

            // Registers a NEW GitLab instance (spec TODO 12.3, e.g. a self-hosted server
            // besides gitlab.com) sharing this file's logic but with its own id → own
            // PAT/config/getPatFn/idToIid map.
            clone(newId, label) {
                const c = makeGitlabAdapter(newId, `${displayName} — ${label}`);
                c.baseId = id;
                return c;
            },

            async loadAllNodes({ onProgress } = {}) {
                const projects = await fetchAllProjects(onProgress);
                const epicNodes = projects.map(projectToEpicNode);
                const iterationsByProject = new Map();
                const issueNodesNested = await Promise.all(projects.map(async proj => {
                    const key = proj.path_with_namespace;
                    try {
                        const [milestones, issues] = await Promise.all([fetchMilestones(key), fetchIssues(key, onProgress)]);
                        const milestoneByIid = new Map(milestones.filter(m => m.start_date || m.due_date).map(m => [m.id, { start: m.start_date, finish: m.due_date }]));
                        iterationsByProject.set(key, milestones.filter(m => m.start_date && m.due_date).map(m => ({
                            name: m.title, path: `${key}\\${m.title}`, start: m.start_date, finish: m.due_date
                        })));
                        return issues.map(i => { const n = issueToNode(i, key, milestoneByIid); n.parentId = key; return n; });
                    } catch (err) {
                        logger.always(`GitLab: project "${key}" failed to load: ${err.message}`, 'WARN');
                        iterationsByProject.set(key, []);
                        return [];
                    }
                }));
                return { nodes: [...epicNodes, ...issueNodesNested.flat()], iterationsByProject };
            },

            async fetchOneWorkItem(itemId) {
                const ref = idToIid.get(itemId);
                if (!ref) {
                    // Might be a project/Epic id (path_with_namespace string, not a numeric issue id)
                    const project = await gGet(`/projects/${projPath(itemId)}`);
                    return projectToEpicNode(project);
                }
                const issue = await gGet(`/projects/${projPath(ref.project)}/issues/${ref.iid}`);
                const milestones = await fetchMilestones(ref.project);
                const milestoneByIid = new Map(milestones.filter(m => m.start_date || m.due_date).map(m => [m.id, { start: m.start_date, finish: m.due_date }]));
                const n = issueToNode(issue, ref.project, milestoneByIid);
                n.parentId = ref.project;
                return n;
            },

            async fetchProjectIterations(project) {
                const milestones = await fetchMilestones(project);
                return milestones.filter(m => m.start_date && m.due_date).map(m => ({ name: m.title, path: `${project}\\${m.title}`, start: m.start_date, finish: m.due_date }));
            },

            async patchDates(project, itemId, { target, finish } = {}) {
                const ref = idToIid.get(itemId);
                if (!ref) return null;
                const due = target !== undefined ? target : finish;
                if (due === undefined) return null;
                return gPut(`/projects/${projPath(ref.project)}/issues/${ref.iid}?due_date=${due || ''}`);
            },

            async createWorkItem(project, type, { title, description, target, finish, parentId } = {}) {
                if (type === 'Epic') throw new Error('GitLab projects (mapped as Epic) cannot be created from Gantt AI — create the repository in GitLab first, then reload.');
                const due = target || finish;
                const qs = [`title=${encodeURIComponent(title)}`, description ? `description=${encodeURIComponent(description)}` : '', due ? `due_date=${due}` : ''].filter(Boolean).join('&');
                const issue = await gPost(`/projects/${projPath(parentId)}/issues?${qs}`);
                logger.always(`created GitLab issue #${issue.iid} in ${parentId}`);
                idToIid.set(issue.id, { project: parentId, iid: issue.iid });
                return issue;
            },
            parseWorkItem(raw, opts) {
                if (raw.iid == null) return projectToEpicNode(raw); // shouldn't happen (Epic create is blocked above), defensive only
                const ref = idToIid.get(raw.id);
                return issueToNode(raw, (ref && ref.project) || (opts && opts.project), new Map());
            },

            // GitLab has no cross-project "move issue" endpoint usable here reliably across
            // versions — reassigning an issue to a different project is not implemented.
            async setParent() { throw new Error('Moving a GitLab issue to a different project is not supported by this integration.'); },

            async patchTitle(project, itemId, title) {
                const ref = idToIid.get(itemId);
                if (ref) return gPut(`/projects/${projPath(ref.project)}/issues/${ref.iid}?title=${encodeURIComponent(title)}`);
                return gPut(`/projects/${projPath(itemId)}?name=${encodeURIComponent(title)}`); // project/Epic rename
            },

            async fetchAvailableCustomFields() { return []; }, // no custom-fields concept implemented for GitLab

            workItemUrl(node) {
                if (node.type === 'Epic') return `${baseUrl()}/${node.id}`;
                const ref = idToIid.get(node.id);
                return ref ? `${baseUrl()}/${ref.project}/-/issues/${ref.iid}` : `${baseUrl()}/${node.project}/-/issues/${node.externalKey || node.id}`;
            },

            isProviderHostedUrl(url) {
                try { return new URL(url).hostname === new URL(baseUrl()).hostname; } catch { return false; }
            },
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
            }
            // fetchAttachments not implemented — GitLab issue attachments are inline markdown
            // uploads, not a discrete list endpoint like ADO/Jira/Trello.
        };
        return adapter;
    }

    const gitlab = makeGitlabAdapter('gitlab', 'GitLab');
    window.gitlab = gitlab;
    providers.register(gitlab);
})();
