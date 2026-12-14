// Gantt AI — ClickUp provider adapter (spec TODO 7, suggested provider)
//
// ⚠️ UNVERIFIED — see providers.js header. ClickUp-specific mapping decisions:
//  - Hierarchy used: Workspace → Space → Folder → List → Task → Subtask.
//    `project` = Space name. Folder → 'Epic'. Task → 'User Story', parented under its
//    Folder. Native ClickUp subtasks (task.parent set) → 'User Story' nested under their
//    parent task (full items, same self-nesting choice as Linear/GitHub — NOT mapped to
//    'Task', ClickUp subtasks carry their own status/assignee/dates just like a top task).
//  - ClickUp's Sprints ClickApp (Lists flagged as sprint folders) is NOT implemented —
//    reliably detecting a "sprint folder" vs a normal folder needs an extra per-folder
//    settings call this adapter doesn't make; fetchProjectIterations returns [] (same
//    honest gap as the Trello adapter, rather than guessing at list due-dates as sprints).
//  - Dates/effort map cleanly onto NATIVE ClickUp task fields (the best native fit of any
//    adapter here besides ADO/Shortcut): start_date/due_date (epoch millis) and
//    time_estimate/time_spent (native time tracking, epoch millis too).
//  - Auth header is the raw token with NO "Bearer" prefix (ClickUp API convention).
//  - Task ids are globally unique strings — no id/ref aliasing map needed (unlike
//    GitLab/GitHub).
//
// Multi-instance (spec TODO 12.3): built via makeClickupAdapter(id, displayName) — see
// providers.js's "Multi-instance" note and this adapter's own clone().

(() => {
    function makeClickupAdapter(id, displayName) {
        let getPatFn = () => '';

        async function cuFetch(path, options = {}) {
            const url = /^https:\/\//i.test(path) ? path : `https://api.clickup.com/api/v2${path}`;
            const res = await fetch(url, { ...options, headers: { 'Authorization': getPatFn(), 'Content-Type': 'application/json', ...(options.headers || {}) } });
            if (!res.ok) {
                const t = await res.text().catch(() => '');
                const err = new Error(`HTTP ${res.status} — ${t.slice(0, 300)}`);
                err.status = res.status;
                throw err;
            }
            return res.status === 204 ? null : res.json();
        }
        const cuGet = (path) => cuFetch(path);
        const cuPost = (path, body) => cuFetch(path, { method: 'POST', body: JSON.stringify(body) });
        const cuPut = (path, body) => cuFetch(path, { method: 'PUT', body: JSON.stringify(body) });

        const msToDate = (ms) => ms ? new Date(Number(ms)).toISOString().slice(0, 10) : null;
        const dateToMs = (d) => d ? String(new Date(d).getTime()) : null;

        function taskToNode(task, folderId, spaceName) {
            return {
                id: task.id, type: 'User Story', title: task.name || '', state: (task.status && task.status.status) || 'Unknown',
                assignee: (task.assignees && task.assignees[0] && task.assignees[0].username) || '—',
                provider: id,
                externalKey: task.custom_id || task.id,
                project: spaceName,
                iterPath: '',
                rawStart: msToDate(task.start_date),
                rawFinish: msToDate(task.due_date),
                rawTarget: msToDate(task.due_date),
                rawEffort: task.time_estimate ? task.time_estimate / 3600000 : null,
                rawCompleted: task.time_spent ? task.time_spent / 3600000 : null,
                parentId: task.parent || folderId,
                custom: {}, tags: (task.tags || []).map(t => t.name).filter(Boolean),
                description: task.text_content || task.description || ''
            };
        }
        function folderToEpicNode(folder, spaceName) {
            return {
                id: folder.id, type: 'Epic', title: folder.name || '', state: 'Open', assignee: '—',
                provider: id, project: spaceName, iterPath: '',
                rawStart: null, rawFinish: null, rawTarget: null, rawEffort: null, rawCompleted: null,
                parentId: null, custom: {}, description: ''
            };
        }

        async function fetchTeams() { const d = await cuGet('/team'); return d.teams || []; }
        async function fetchSpaces(teamId) { const d = await cuGet(`/team/${teamId}/space?archived=false`); return d.spaces || []; }
        async function fetchFolders(spaceId) { const d = await cuGet(`/space/${spaceId}/folder?archived=false`); return d.folders || []; }
        async function fetchListsInFolder(folderId) { const d = await cuGet(`/folder/${folderId}/list?archived=false`); return d.lists || []; }
        async function fetchTasksInList(listId, onProgress) {
            const out = [];
            for (let page = 0; page < 50; page++) { // safety cap ~5000 tasks/list
                if (onProgress) onProgress(`ClickUp: task (pagina ${page})...`);
                const d = await cuGet(`/list/${listId}/task?page=${page}&subtasks=true&include_closed=true`);
                out.push(...(d.tasks || []));
                if (d.last_page !== false && (!d.tasks || d.tasks.length < 100)) break;
            }
            return out;
        }

        const adapter = {
            id,
            displayName,
            configFields: [],
            patLabel: 'Personal API Token',
            authHint: 'Copia il tuo Personal API Token da <code>Impostazioni → Apps</code> nel tuo Workspace ClickUp.',
            setPatProvider(fn) { getPatFn = fn; },

            // Registers a NEW ClickUp instance (spec TODO 12.3, e.g. a second workspace)
            // sharing this file's logic but with its own id → own PAT/getPatFn.
            clone(newId, label) {
                const c = makeClickupAdapter(newId, `${displayName} — ${label}`);
                c.baseId = id;
                return c;
            },

            async loadAllNodes({ onProgress } = {}) {
                const teams = await fetchTeams();
                const nodes = [];
                for (const team of teams) {
                    const spaces = await fetchSpaces(team.id);
                    for (const space of spaces) {
                        const folders = await fetchFolders(space.id);
                        for (const folder of folders) {
                            nodes.push(folderToEpicNode(folder, space.name));
                            const lists = await fetchListsInFolder(folder.id);
                            for (const list of lists) {
                                const tasks = await fetchTasksInList(list.id, onProgress);
                                tasks.forEach(t => nodes.push(taskToNode(t, folder.id, space.name)));
                            }
                        }
                    }
                }
                // No reliable sprint-folder detection implemented (see header) — every
                // discovered project still gets an (empty) calendar entry per convention.
                const iterationsByProject = new Map([...new Set(nodes.map(n => n.project))].map(p => [p, []]));
                return { nodes, iterationsByProject };
            },

            async fetchOneWorkItem(itemId) {
                try {
                    const task = await cuGet(`/task/${itemId}`);
                    const list = await cuGet(`/list/${task.list.id}`);
                    const space = await cuGet(`/space/${list.space.id}`);
                    return taskToNode(task, task.folder && task.folder.id, space.name);
                } catch {
                    const folder = await cuGet(`/folder/${itemId}`);
                    const space = await cuGet(`/space/${folder.space.id}`);
                    return folderToEpicNode(folder, space.name);
                }
            },

            async fetchProjectIterations() { return []; }, // see header — sprint-folder detection not implemented

            async patchDates(project, itemId, { start, finish, target } = {}) {
                const body = {};
                if (start !== undefined) body.start_date = dateToMs(start);
                const due = target !== undefined ? target : finish;
                if (due !== undefined) body.due_date = dateToMs(due);
                if (!Object.keys(body).length) return null;
                return cuPut(`/task/${itemId}`, body);
            },

            async createWorkItem(project, type, { title, description, start, target, finish, parentId } = {}) {
                if (type === 'Epic') throw new Error('Creare un nuovo Folder ClickUp non è supportato da questa integrazione — crealo in ClickUp, poi ricarica.');
                const lists = await fetchListsInFolder(parentId);
                const listId = (lists[0] || {}).id;
                if (!listId) throw new Error('il folder non ha nessuna lista in cui creare il task');
                const body = { name: title, description: description || '' };
                if (start) body.start_date = dateToMs(start);
                const due = target || finish;
                if (due) body.due_date = dateToMs(due);
                const task = await cuPost(`/list/${listId}/task`, body);
                logger.always(`created ClickUp task "${title}" in folder #${parentId}`);
                return task;
            },
            parseWorkItem(raw, opts) { return taskToNode(raw, raw.folder && raw.folder.id, opts && opts.project); },

            async setParent(project, itemId, newParentId) {
                // ClickUp doesn't expose a direct "move to folder" for a task via a single
                // field — only re-parenting to another TASK (subtask) is supported here.
                const res = await cuPut(`/task/${itemId}`, { parent: newParentId });
                logger.always(`ClickUp task ${itemId} re-parented under ${newParentId}`);
                return res;
            },
            async patchTitle(project, itemId, title) {
                try { return await cuPut(`/task/${itemId}`, { name: title }); }
                catch { return cuPut(`/folder/${itemId}`, { name: title }); }
            },

            async fetchAvailableCustomFields() {
                // Custom fields are per-List in ClickUp, not global — this returns []
                // rather than doing a full workspace crawl just to populate a settings
                // dropdown.
                return [];
            },

            workItemUrl(node) { return node.type === 'Epic' ? `https://app.clickup.com/f/${node.id}` : `https://app.clickup.com/t/${node.id}`; },

            isProviderHostedUrl(url) { try { return /(^|\.)clickup\.com$/i.test(new URL(url).hostname); } catch { return false; } },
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

    const clickup = makeClickupAdapter('clickup', 'ClickUp');
    window.clickup = clickup;
    providers.register(clickup);
})();
