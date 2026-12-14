// Gantt AI — Shortcut (formerly Clubhouse) provider adapter (spec TODO 7, suggested provider)
//
// ⚠️ UNVERIFIED — see providers.js header. Shortcut is structurally the CLOSEST fit to
// ADO's own model of any provider here: native Epics, native Stories with a real
// epic_id parent link, native Iterations (a real sprint concept, not a heuristic), and
// per-story "Tasks" (lightweight checklist items, same shape as Trello's checklist items).
//  - `project` = Shortcut Group name (Shortcut's modern "team" concept; falls back to the
//    numeric project id for workspaces still on the legacy "Projects" feature).
//  - Epic (native) → 'Epic'. Story (native) → 'User Story', parented via story.epic_id.
//    Story Tasks (native, lightweight, boolean-complete only) → 'Task', rawEffort=1/
//    rawCompleted=(complete?1:0) per item — same item-count completion-ratio proxy as the
//    Trello checklist mapping (Shortcut Tasks have no estimate field of their own).
//  - Sprint/iteration calendar: native Iterations, start_date/end_date — no heuristics
//    needed, the most reliable calendar of any adapter besides ADO's own.
//  - Effort/completed: Story `estimate` (points, per-workspace scale, same ambiguity as
//    Linear/ClickUp) for rawEffort; rawCompleted derived from Task completion (see above),
//    NOT from the estimate itself (Shortcut has no time-tracking field on stories).
//  - Auth header is `Shortcut-Token: <token>` (not a generic Bearer/Basic scheme).
//
// Multi-instance (spec TODO 12.3): built via makeShortcutAdapter(id, displayName) — see
// providers.js's "Multi-instance" note and this adapter's own clone().

(() => {
    function makeShortcutAdapter(id, displayName) {
        let getPatFn = () => '';

        async function scFetch(path, options = {}) {
            const url = /^https:\/\//i.test(path) ? path : `https://api.app.shortcut.com/api/v3${path}`;
            const res = await fetch(url, { ...options, headers: { 'Shortcut-Token': getPatFn(), 'Content-Type': 'application/json', ...(options.headers || {}) } });
            if (!res.ok) {
                const t = await res.text().catch(() => '');
                const err = new Error(`HTTP ${res.status} — ${t.slice(0, 300)}`);
                err.status = res.status;
                throw err;
            }
            return res.status === 204 ? null : res.json();
        }
        const scGet = (path) => scFetch(path);
        const scPost = (path, body) => scFetch(path, { method: 'POST', body: JSON.stringify(body) });
        const scPut = (path, body) => scFetch(path, { method: 'PUT', body: JSON.stringify(body) });

        function storyToNode(story, groupName, iterById) {
            const taskItems = (story.tasks || []).map(t => ({
                id: `${story.id}:${t.id}`, type: 'Task', title: t.description || '', state: t.complete ? 'Closed' : 'Open',
                assignee: '—', provider: id, project: null, iterPath: '',
                rawStart: null, rawFinish: null, rawTarget: null,
                rawEffort: 1, rawCompleted: t.complete ? 1 : 0,
                parentId: story.id, custom: {}, description: ''
            }));
            const iter = story.iteration_id ? iterById.get(story.iteration_id) : null;
            const storyNode = {
                id: story.id, type: 'User Story', title: story.name || '', state: (story.workflow_state_id && story.completed) ? 'Done' : (story.started ? 'In Progress' : 'To Do'),
                assignee: (story.owner_ids && story.owner_ids.length) ? String(story.owner_ids[0]) : '—',
                provider: id,
                externalKey: String(story.id),
                project: groupName,
                iterPath: iter ? iter.name : '',
                rawStart: (iter && iter.start) || null,
                rawFinish: story.deadline ? story.deadline.slice(0, 10) : ((iter && iter.finish) || null),
                rawTarget: story.deadline ? story.deadline.slice(0, 10) : null,
                rawEffort: story.estimate != null ? story.estimate : null,
                rawCompleted: null, // derived bottom-up from Task completion, not stored on the story itself
                parentId: story.epic_id || null,
                custom: {}, tags: (story.labels || []).map(l => l.name).filter(Boolean),
                description: story.description || ''
            };
            return [storyNode, ...taskItems];
        }
        function epicToNode(epic) {
            return {
                id: epic.id, type: 'Epic', title: epic.name || '', state: epic.state || 'to do', assignee: '—',
                provider: id, project: epic.group_id || '', iterPath: '',
                rawStart: epic.planned_start_date ? epic.planned_start_date.slice(0, 10) : null,
                rawFinish: epic.deadline ? epic.deadline.slice(0, 10) : null,
                rawTarget: epic.deadline ? epic.deadline.slice(0, 10) : null,
                rawEffort: null, rawCompleted: null, parentId: null, custom: {},
                tags: (epic.labels || []).map(l => l.name).filter(Boolean),
                description: epic.description || ''
            };
        }

        async function fetchGroups() { try { return await scGet('/groups'); } catch { return []; } }
        async function fetchIterations() {
            try { return await scGet('/iterations'); } catch { return []; }
        }
        async function fetchEpics() { return scGet('/epics'); }
        async function fetchStoriesForEpic(epicId, onProgress) {
            if (onProgress) onProgress(`Shortcut: story dell'epic #${epicId}...`);
            // Shortcut's search API paginates via next token; the simpler /epics/{id}/stories
            // endpoint returns the full list directly (fine for typical epic sizes).
            return scGet(`/epics/${epicId}/stories`);
        }

        const adapter = {
            id,
            displayName,
            configFields: [],
            patLabel: 'API Token',
            authHint: 'Genera un API token su <code>app.shortcut.com/settings/account/api-tokens</code>.',
            setPatProvider(fn) { getPatFn = fn; },

            // Registers a NEW Shortcut instance (spec TODO 12.3, e.g. a second workspace)
            // sharing this file's logic but with its own id → own PAT/getPatFn.
            clone(newId, label) {
                const c = makeShortcutAdapter(newId, `${displayName} — ${label}`);
                c.baseId = id;
                return c;
            },

            async loadAllNodes({ onProgress } = {}) {
                const [groups, iterations, epics] = await Promise.all([fetchGroups(), fetchIterations(), fetchEpics()]);
                const groupById = new Map(groups.map(g => [g.id, g.name]));
                const iterById = new Map(iterations.filter(i => i.start_date && i.end_date).map(i => [i.id, { name: i.name, start: i.start_date.slice(0, 10), finish: i.end_date.slice(0, 10) }]));
                const epicNodes = epics.map(epicToNode);
                const storyLists = await Promise.all(epics.map(e => fetchStoriesForEpic(e.id, onProgress).catch(() => [])));
                const groupNameOf = (epic) => groupById.get(epic.group_id) || String(epic.group_id || '');
                const storyNodes = epics.flatMap((e, i) => storyLists[i].flatMap(s => storyToNode(s, groupNameOf(e), iterById)));
                // Iterations in Shortcut are workspace-wide (not per-group) — every group
                // gets the same calendar, the one real deviation from the strict "never
                // shared across projects" rule every other adapter follows, because
                // Shortcut itself doesn't scope iterations per-group at the API level.
                const sharedCalendar = [...iterById.values()].map(it => ({ name: it.name, path: it.name, start: it.start, finish: it.finish }));
                const iterationsByProject = new Map([...new Set([...groupById.values(), ...epicNodes.map(n => n.project)])].map(p => [p, sharedCalendar]));
                return { nodes: [...epicNodes, ...storyNodes], iterationsByProject };
            },

            async fetchOneWorkItem(itemId) {
                try {
                    const story = await scGet(`/stories/${itemId}`);
                    const groups = await fetchGroups();
                    const groupById = new Map(groups.map(g => [g.id, g.name]));
                    const iterations = await fetchIterations();
                    const iterById = new Map(iterations.filter(i => i.start_date && i.end_date).map(i => [i.id, { name: i.name, start: i.start_date.slice(0, 10), finish: i.end_date.slice(0, 10) }]));
                    return storyToNode(story, groupById.get(story.group_id) || '', iterById)[0];
                } catch {
                    const epic = await scGet(`/epics/${itemId}`);
                    return epicToNode(epic);
                }
            },

            async fetchProjectIterations() {
                const iterations = await fetchIterations();
                return iterations.filter(i => i.start_date && i.end_date).map(i => ({ name: i.name, path: i.name, start: i.start_date.slice(0, 10), finish: i.end_date.slice(0, 10) }));
            },

            async patchDates(project, itemId, { target } = {}) {
                if (target === undefined) return null;
                return scPut(`/stories/${itemId}`, { deadline: target || null });
            },

            async createWorkItem(project, type, { title, description, target, parentId } = {}) {
                if (type === 'Epic') {
                    const groups = await fetchGroups();
                    const group = groups.find(g => g.name === project);
                    const epic = await scPost('/epics', { name: title, description: description || '', group_id: group && group.id });
                    logger.always(`created Shortcut epic "${title}"`);
                    return epic;
                }
                const body = { name: title, description: description || '', epic_id: parentId };
                if (target) body.deadline = target;
                const story = await scPost('/stories', body);
                logger.always(`created Shortcut story "${title}" under epic #${parentId}`);
                return story;
            },
            parseWorkItem(raw, opts) {
                if (raw.epic_id !== undefined) return storyToNode(raw, (opts && opts.project) || '', new Map())[0];
                return epicToNode(raw);
            },

            async setParent(project, itemId, newParentId) {
                const res = await scPut(`/stories/${itemId}`, { epic_id: newParentId });
                logger.always(`Shortcut story ${itemId} re-parented to epic ${newParentId}`);
                return res;
            },
            async patchTitle(project, itemId, title) {
                try { return await scPut(`/stories/${itemId}`, { name: title }); }
                catch { return scPut(`/epics/${itemId}`, { name: title }); }
            },

            async fetchAvailableCustomFields() {
                try {
                    const data = await scGet('/custom-fields');
                    return (data || []).map(f => ({ refName: f.id, name: f.name })).sort((a, b) => a.name.localeCompare(b.name));
                } catch { return []; }
            },

            workItemUrl(node) {
                return node.type === 'Epic' ? `https://app.shortcut.com/epic/${node.id}` : `https://app.shortcut.com/story/${node.externalKey || node.id}`;
            },

            isProviderHostedUrl(url) { try { return /(^|\.)shortcut\.com$/i.test(new URL(url).hostname); } catch { return false; } },
            async fetchAsDataUrl(url) {
                const res = await fetch(url, { headers: { 'Shortcut-Token': getPatFn() } });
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

    const shortcut = makeShortcutAdapter('shortcut', 'Shortcut');
    window.shortcut = shortcut;
    providers.register(shortcut);
})();
