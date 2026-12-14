// Gantt AI — GitHub Issues provider adapter (spec TODO 7, suggested provider)
//
// ⚠️ UNVERIFIED — see providers.js header. GitHub-specific mapping decisions:
//  - "Projects v2" (GitHub's cross-repo board, with a native Iteration field closest to a
//    real sprint concept) is NOT implemented here — its GraphQL schema and per-board
//    custom Iteration field ids are too instance-specific to hardcode without a real
//    account to verify field ids against. Uses plain REST Issues + Milestones instead,
//    same "reliable baseline over fragile completeness" tradeoff as the GitLab adapter.
//  - `project` = "owner/repo" full name. 'Epic' = Repository. 'User Story' = Issue.
//    GitHub's (beta) native sub-issues relationship → nested 'User Story' (self-nesting,
//    same choice as the Linear adapter — GitHub sub-issues are full issues, not checklist
//    items).
//  - Sprint/iteration calendar: repo MILESTONES. GitHub milestones have no start date
//    (only `due_on` + `created_at`) — `created_at` is used as a rough stand-in for start,
//    clearly an approximation, not a real planned sprint start.
//  - ⚠️ GitHub issues have NO native due-date/target-date field at all (unlike every other
//    adapter here) — patchDates() throws rather than silently no-op-ing, so a date-drag on
//    a GitHub-sourced bar surfaces an honest error + optimistic-UI rollback instead of a
//    false "saved" toast.
//  - Effort/completed: no native field on Issues → both left null (no invented numbers).
//  - ID scheme: issue `number` is per-repo, not globally unique — same id→ref aliasing
//    pattern as gitlab.js (global `id` is the node id; `number`+repo resolved via a local
//    map built while loading, per-instance — see multi-instance note below).
//
// Multi-instance (spec TODO 12.3): built via makeGithubAdapter(id, displayName) — see
// providers.js's "Multi-instance" note and this adapter's own clone().

(() => {
    function makeGithubAdapter(id, displayName) {
        let getPatFn = () => '';
        const idToRef = new Map(); // global issue id -> {owner, repo, number} — per-instance

        function authHeaders() {
            return { 'Authorization': `Bearer ${getPatFn()}`, 'Accept': 'application/vnd.github+json' };
        }
        async function ghFetch(path, options = {}) {
            const url = /^https:\/\//i.test(path) ? path : `https://api.github.com${path}`;
            const res = await fetch(url, { ...options, headers: { ...authHeaders(), ...(options.headers || {}) } });
            if (!res.ok) {
                const t = await res.text().catch(() => '');
                const err = new Error(`HTTP ${res.status} — ${t.slice(0, 300)}`);
                err.status = res.status;
                throw err;
            }
            return res.status === 204 ? null : res.json();
        }
        const ghGet = (path) => ghFetch(path);
        const ghPost = (path, body) => ghFetch(path, { method: 'POST', body: JSON.stringify(body) });
        const ghPatch = (path, body) => ghFetch(path, { method: 'PATCH', body: JSON.stringify(body) });

        async function fetchRepos(onProgress) {
            const org = (storage.getConfig(id).org || '').trim();
            const base = org ? `/orgs/${encodeURIComponent(org)}/repos` : '/user/repos';
            const out = [];
            for (let page = 1; page <= 20; page++) { // safety cap ~2000 repos
                if (onProgress) onProgress(`GitHub: recupero repository (pagina ${page})...`);
                const batch = await ghGet(`${base}?per_page=100&page=${page}`);
                out.push(...batch);
                if (batch.length < 100) break;
            }
            return out;
        }
        async function fetchMilestones(owner, repo) {
            try { return await ghGet(`/repos/${owner}/${repo}/milestones?state=all&per_page=100`); } catch { return []; }
        }
        async function fetchIssues(owner, repo, onProgress) {
            const out = [];
            for (let page = 1; page <= 50; page++) { // safety cap ~5000 issues/repo
                if (onProgress) onProgress(`GitHub: issue di ${owner}/${repo} (pagina ${page})...`);
                const batch = await ghGet(`/repos/${owner}/${repo}/issues?state=all&per_page=100&page=${page}`);
                out.push(...batch.filter(i => !i.pull_request)); // the issues endpoint also returns PRs
                if (batch.length < 100) break;
            }
            return out;
        }

        function issueToNode(issue, owner, repo, milestoneById) {
            idToRef.set(issue.id, { owner, repo, number: issue.number });
            const ms = issue.milestone;
            const msDates = ms ? milestoneById.get(ms.id) : null;
            return {
                id: issue.id, type: 'User Story', title: issue.title || '', state: issue.state === 'closed' ? 'Closed' : 'Open',
                assignee: (issue.assignee && issue.assignee.login) || (issue.assignees && issue.assignees[0] && issue.assignees[0].login) || '—',
                provider: id,
                externalKey: String(issue.number),
                project: `${owner}/${repo}`,
                iterPath: ms ? ms.title : '',
                rawStart: (msDates && msDates.start) || null,
                rawFinish: (msDates && msDates.finish) || null,
                rawTarget: (msDates && msDates.finish) || null,
                rawEffort: null, rawCompleted: null, // no native estimate/time-tracking field
                parentId: `${owner}/${repo}`,
                custom: {}, tags: (issue.labels || []).map(l => (typeof l === 'object' ? l.name : l)).filter(Boolean),
                description: issue.body || ''
            };
        }
        function repoToEpicNode(repo) {
            return {
                id: repo.full_name, type: 'Epic', title: repo.name, state: repo.archived ? 'Archived' : 'Open',
                assignee: '—', provider: id, project: repo.owner ? repo.owner.login : repo.full_name.split('/')[0],
                iterPath: '', rawStart: null, rawFinish: null, rawTarget: null, rawEffort: null, rawCompleted: null,
                parentId: null, custom: {}, description: repo.description || ''
            };
        }

        const adapter = {
            id,
            displayName,
            configFields: [{ key: 'org', label: 'Organizzazione (opzionale)', placeholder: 'lascia vuoto per tutti i tuoi repo', type: 'text' }],
            patLabel: 'Personal Access Token',
            authHint: 'Genera un fine-grained o classic PAT su <code>github.com/settings/tokens</code> con permesso <code>repo</code> (Issues: Read &amp; Write).',
            setPatProvider(fn) { getPatFn = fn; },

            // Registers a NEW GitHub instance (spec TODO 12.3, e.g. a second account/org)
            // sharing this file's logic but with its own id → own PAT/config/idToRef map.
            clone(newId, label) {
                const c = makeGithubAdapter(newId, `${displayName} — ${label}`);
                c.baseId = id;
                return c;
            },

            async loadAllNodes({ onProgress } = {}) {
                const repos = await fetchRepos(onProgress);
                const epicNodes = repos.map(repoToEpicNode);
                const iterationsByProject = new Map();
                const nested = await Promise.all(repos.map(async r => {
                    const [owner, repo] = r.full_name.split('/');
                    try {
                        const [milestones, issues] = await Promise.all([fetchMilestones(owner, repo), fetchIssues(owner, repo, onProgress)]);
                        const milestoneById = new Map(milestones.filter(m => m.due_on).map(m => [m.id, { start: (m.created_at || '').slice(0, 10), finish: m.due_on.slice(0, 10) }]));
                        iterationsByProject.set(r.full_name, milestones.filter(m => m.due_on).map(m => ({
                            name: m.title, path: `${r.full_name}\\${m.title}`, start: (m.created_at || '').slice(0, 10), finish: m.due_on.slice(0, 10)
                        })));
                        return issues.map(i => issueToNode(i, owner, repo, milestoneById));
                    } catch (err) {
                        logger.always(`GitHub: repo "${r.full_name}" failed to load: ${err.message}`, 'WARN');
                        iterationsByProject.set(r.full_name, []);
                        return [];
                    }
                }));
                return { nodes: [...epicNodes, ...nested.flat()], iterationsByProject };
            },

            async fetchOneWorkItem(itemId) {
                const ref = idToRef.get(itemId);
                if (!ref) { const repo = await ghGet(`/repositories/${itemId}`); return repoToEpicNode(repo); }
                const issue = await ghGet(`/repos/${ref.owner}/${ref.repo}/issues/${ref.number}`);
                const milestones = await fetchMilestones(ref.owner, ref.repo);
                const milestoneById = new Map(milestones.filter(m => m.due_on).map(m => [m.id, { start: (m.created_at || '').slice(0, 10), finish: m.due_on.slice(0, 10) }]));
                return issueToNode(issue, ref.owner, ref.repo, milestoneById);
            },

            async fetchProjectIterations(project) {
                const [owner, repo] = project.split('/');
                const milestones = await fetchMilestones(owner, repo);
                return milestones.filter(m => m.due_on).map(m => ({ name: m.title, path: `${project}\\${m.title}`, start: (m.created_at || '').slice(0, 10), finish: m.due_on.slice(0, 10) }));
            },

            // GitHub issues have no native due/target date field — see header. Throwing (not
            // a silent no-op) so app.js's optimistic drag rolls back with an honest error toast.
            async patchDates() { throw new Error('GitHub Issues non ha un campo data nativo: assegna un Milestone con scadenza dall\'interfaccia GitHub, poi ricarica.'); },

            async createWorkItem(project, type, { title, description, parentId } = {}) {
                if (type === 'Epic') throw new Error('Creare un nuovo repository GitHub non è supportato da questa integrazione — crealo su GitHub, poi ricarica.');
                const [owner, repo] = String(parentId).split('/');
                const issue = await ghPost(`/repos/${owner}/${repo}/issues`, { title, body: description || '' });
                logger.always(`created GitHub issue #${issue.number} in ${parentId}`);
                idToRef.set(issue.id, { owner, repo, number: issue.number });
                return issue;
            },
            parseWorkItem(raw, opts) {
                const ref = idToRef.get(raw.id);
                if (ref) return issueToNode(raw, ref.owner, ref.repo, new Map());
                const [owner, repo] = ((opts && opts.project) || '').split('/');
                return issueToNode(raw, owner, repo, new Map());
            },

            // GitHub's native sub-issues relationship (public beta as of this writing).
            async setParent(project, itemId, newParentId) {
                const child = idToRef.get(itemId), parent = idToRef.get(newParentId);
                if (!child || !parent) throw new Error('re-parenting is only supported between two GitHub issues (not repositories)');
                const res = await ghPost(`/repos/${parent.owner}/${parent.repo}/issues/${parent.number}/sub_issues`, { sub_issue_id: itemId });
                logger.always(`GitHub issue ${itemId} added as sub-issue of ${newParentId}`);
                return res;
            },
            async patchTitle(project, itemId, title) {
                const ref = idToRef.get(itemId);
                if (ref) return ghPatch(`/repos/${ref.owner}/${ref.repo}/issues/${ref.number}`, { title });
                const [owner, repo] = String(itemId).split('/');
                return ghPatch(`/repos/${owner}/${repo}`, { name: title }); // repo/Epic rename
            },

            async fetchAvailableCustomFields() { return []; }, // Projects v2 custom fields not implemented — see header

            workItemUrl(node) {
                if (node.type === 'Epic') return `https://github.com/${node.id}`;
                const ref = idToRef.get(node.id);
                return ref ? `https://github.com/${ref.owner}/${ref.repo}/issues/${ref.number}` : `https://github.com/${node.project}/issues/${node.externalKey || ''}`;
            },

            isProviderHostedUrl(url) { try { return /(^|\.)githubusercontent\.com$/i.test(new URL(url).hostname); } catch { return false; } },
            async fetchAsDataUrl(url) {
                const res = await fetch(url, { headers: authHeaders() });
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

    const github = makeGithubAdapter('github', 'GitHub Issues');
    window.github = github;
    providers.register(github);
})();
