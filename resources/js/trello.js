// Gantt AI — Trello provider adapter (spec TODO 7 real-provider phase)
//
// ⚠️ UNVERIFIED — see providers.js header. Trello-specific mapping decisions (Trello has
// no Epic/Feature/User Story/Task taxonomy at all, unlike Jira/ADO):
//  - Organization (Workspace) → `project` grouping. Boards without an org use "Personal".
//  - Board → 'Epic' (the only container tier used — Trello Lists are workflow STATES, not
//    a hierarchy level, so they map to `node.state` instead of a 'Feature' tier).
//  - Card → 'User Story', parented directly under its board.
//  - Checklist item → 'Task' (parented under its card), rawEffort=1/rawCompleted=(checked
//    ?1:0) per item — item-COUNT based progress, not hours (Trello has no time tracking),
//    reusing the existing Task-rollup aggregation mechanism as a completion-ratio proxy.
//  - No native sprint/iteration concept: fetchProjectIterations always returns [].
//  - Auth is NOT a single bearer token: Trello's REST API takes `key` (a developer API
//    key, https://trello.com/power-ups/admin) + `token` (a user auth token) as query
//    params on every request — hence the extra `apiKey` config field.
//
// Multi-instance (spec TODO 12.3): built via makeTrelloAdapter(id, displayName) — see
// providers.js's "Multi-instance" note and this adapter's own clone().

(() => {
    const BASE = 'https://api.trello.com/1';

    function makeTrelloAdapter(id, displayName) {
        let getPatFn = () => '';

        function authQS() {
            const key = (storage.getConfig(id).apiKey || '').trim();
            return `key=${encodeURIComponent(key)}&token=${encodeURIComponent(getPatFn())}`;
        }
        async function tFetch(path, options = {}) {
            const sep = path.includes('?') ? '&' : '?';
            const res = await fetch(`${BASE}${path}${sep}${authQS()}`, options);
            if (!res.ok) {
                const t = await res.text().catch(() => '');
                const err = new Error(`HTTP ${res.status} — ${t.slice(0, 300)}`);
                err.status = res.status;
                throw err;
            }
            return res.status === 204 ? null : res.json();
        }
        const tGet = (path) => tFetch(path);
        const tPost = (path) => tFetch(path, { method: 'POST' });
        const tPut = (path) => tFetch(path, { method: 'PUT' });

        async function fetchOrgs() {
            try { return await tGet('/members/me/organizations?fields=displayName'); } catch { return []; }
        }
        async function fetchBoardsForOrg(orgId) {
            return tGet(`/organizations/${orgId}/boards?fields=name,id`);
        }
        async function fetchPersonalBoards() {
            // Boards with no organization: filter the member's full board list against ones
            // already attributed to a known org (fetchAllBoards below does this).
            return tGet('/members/me/boards?fields=name,id,idOrganization');
        }

        function cardToNode(card, { checklistMap, memberMap, project, customFields = new Set() } = {}) {
            const custom = {};
            (card.customFieldItems || []).forEach(cfi => {
                if (customFields.has(cfi.idCustomField)) custom[cfi.idCustomField] = (cfi.value && (cfi.value.text || cfi.value.number || cfi.value.date)) || '';
            });
            return {
                id: card.id, type: 'User Story', title: card.name || '', state: card.closed ? 'Archived' : 'Open',
                assignee: (card.idMembers && card.idMembers.length && memberMap.get(card.idMembers[0])) || '—',
                provider: id,
                externalKey: card.shortLink,
                project,
                iterPath: '',
                rawStart: card.start ? card.start.slice(0, 10) : null,
                rawFinish: card.due ? card.due.slice(0, 10) : null,
                rawTarget: card.due ? card.due.slice(0, 10) : null,
                rawEffort: null, rawCompleted: null, // no native time tracking — see checklist Tasks
                parentId: card.idBoard,
                custom, tags: (card.labels || []).map(l => l.name).filter(Boolean),
                description: card.desc || ''
            };
        }
        function checklistItemsToTaskNodes(card, checklists) {
            const items = [];
            (card.idChecklists || []).forEach(clId => {
                const cl = checklists.get(clId);
                if (!cl) return;
                (cl.checkItems || []).forEach(ci => {
                    items.push({
                        id: `${card.id}:${ci.id}`, type: 'Task', title: ci.name || '', state: ci.state === 'complete' ? 'Closed' : 'Open',
                        assignee: '—', provider: id, project: null, iterPath: '',
                        rawStart: null, rawFinish: null, rawTarget: null,
                        rawEffort: 1, rawCompleted: ci.state === 'complete' ? 1 : 0,
                        parentId: card.id, custom: {}, description: ''
                    });
                });
            });
            return items;
        }

        async function fetchAllBoards(onProgress) {
            if (onProgress) onProgress('Trello: recupero organizzazioni e board...');
            const orgs = await fetchOrgs();
            const boardsByOrg = new Map();
            for (const org of orgs) boardsByOrg.set(org.id, { name: org.displayName, boards: await fetchBoardsForOrg(org.id) });
            const allKnownIds = new Set([...boardsByOrg.values()].flatMap(o => o.boards.map(b => b.id)));
            const personal = (await fetchPersonalBoards()).filter(b => !allKnownIds.has(b.id));
            const result = []; // {id, name, project}
            boardsByOrg.forEach(({ name, boards }) => boards.forEach(b => result.push({ id: b.id, name: b.name, project: name })));
            personal.forEach(b => result.push({ id: b.id, name: b.name, project: 'Personal' }));
            return result;
        }

        async function loadBoardData(board, customFields, onProgress) {
            if (onProgress) onProgress(`Trello: carico board "${board.name}"...`);
            const [cards, checklists, members] = await Promise.all([
                tGet(`/boards/${board.id}/cards?fields=name,desc,due,start,idList,idMembers,idChecklists,idBoard,closed,shortLink,labels&customFieldItems=true`),
                tGet(`/boards/${board.id}/checklists?fields=name,idCard&checkItems=all`),
                tGet(`/boards/${board.id}/members?fields=fullName`)
            ]);
            const checklistMap = new Map(checklists.map(c => [c.id, c]));
            const memberMap = new Map(members.map(m => [m.id, m.fullName]));
            const epicNode = {
                id: board.id, type: 'Epic', title: board.name, state: 'Open', assignee: '—',
                provider: id, project: board.project, iterPath: '',
                rawStart: null, rawFinish: null, rawTarget: null, rawEffort: null, rawCompleted: null,
                parentId: null, custom: {}, description: ''
            };
            const cardNodes = cards.map(c => cardToNode(c, { checklistMap, memberMap, project: board.project, customFields }));
            const taskNodes = cards.flatMap(c => checklistItemsToTaskNodes(c, checklistMap));
            return [epicNode, ...cardNodes, ...taskNodes];
        }

        const adapter = {
            id,
            displayName,
            configFields: [{ key: 'apiKey', label: 'API Key', placeholder: 'la tua Trello API key', type: 'text' }],
            patLabel: 'Token',
            authHint: 'Genera API key e token su <code>trello.com/power-ups/admin</code> (o <code>trello.com/app-key</code>): la key identifica l\'app, il token autorizza il tuo account. Trello non ha un concetto nativo di sprint: i cicli/iterazioni non sono disponibili per questo provider.',
            setPatProvider(fn) { getPatFn = fn; },

            // Registers a NEW Trello instance (spec TODO 12.3) sharing this file's logic
            // but with its own id → own PAT/config/getPatFn.
            clone(newId, label) {
                const c = makeTrelloAdapter(newId, `${displayName} — ${label}`);
                c.baseId = id;
                return c;
            },

            async loadAllNodes({ customFields, onProgress } = {}) {
                const boards = await fetchAllBoards(onProgress);
                const perBoard = await Promise.all(boards.map(b => loadBoardData(b, customFields, onProgress).catch(err => {
                    logger.always(`Trello: board "${b.name}" failed to load: ${err.message}`, 'WARN');
                    return [];
                })));
                const nodes = perBoard.flat();
                // No native sprint concept (see header) — every project gets an empty calendar.
                const iterationsByProject = new Map([...new Set(boards.map(b => b.project))].map(p => [p, []]));
                return { nodes, iterationsByProject };
            },

            async fetchOneWorkItem(itemId, { customFields = new Set() } = {}) {
                try {
                    const card = await tGet(`/cards/${itemId}?fields=name,desc,due,start,idList,idMembers,idChecklists,idBoard,closed,shortLink,labels&customFieldItems=true`);
                    const board = await tGet(`/boards/${card.idBoard}?fields=name,idOrganization`);
                    const project = board.idOrganization ? (await tGet(`/organizations/${board.idOrganization}?fields=displayName`)).displayName : 'Personal';
                    const members = await tGet(`/boards/${card.idBoard}/members?fields=fullName`);
                    return cardToNode(card, { memberMap: new Map(members.map(m => [m.id, m.fullName])), project, customFields });
                } catch (err) {
                    // Not a card — maybe a board (Epic) id.
                    const board = await tGet(`/boards/${itemId}?fields=name,idOrganization,closed`);
                    const project = board.idOrganization ? (await tGet(`/organizations/${board.idOrganization}?fields=displayName`)).displayName : 'Personal';
                    return {
                        id: board.id, type: 'Epic', title: board.name, state: board.closed ? 'Archived' : 'Open', assignee: '—',
                        provider: id, project, iterPath: '', rawStart: null, rawFinish: null, rawTarget: null,
                        rawEffort: null, rawCompleted: null, parentId: null, custom: {}, description: ''
                    };
                }
            },

            async fetchProjectIterations() { return []; }, // no native sprint concept — see header

            // Trello only has ONE due date, mirrored to both finish and target on load; `start`
            // is a real separate field Trello does support (the card "Start date").
            async patchDates(project, itemId, { start, finish, target } = {}) {
                const params = [];
                if (start !== undefined) params.push(`start=${start ? encodeURIComponent(new Date(start).toISOString()) : ''}`);
                const due = target !== undefined ? target : finish;
                if (due !== undefined) params.push(`due=${due ? encodeURIComponent(new Date(due).toISOString()) : ''}`);
                if (!params.length) return null;
                return tPut(`/cards/${itemId}?${params.join('&')}`);
            },

            async createWorkItem(project, type, { title, description, start, target, finish, parentId } = {}) {
                if (type === 'Epic') {
                    const orgs = await fetchOrgs();
                    const org = orgs.find(o => o.displayName === project);
                    const qs = [`name=${encodeURIComponent(title)}`, org ? `idOrganization=${org.id}` : ''].filter(Boolean).join('&');
                    const board = await tPost(`/boards?${qs}`);
                    logger.always(`created Trello board "${title}"`);
                    return board;
                }
                // Card: needs a target LIST on the parent board — use the first open list.
                const lists = await tGet(`/boards/${parentId}/lists?fields=name,id&filter=open`);
                const listId = (lists[0] || {}).id;
                if (!listId) throw new Error('board has no open list to create the card in');
                const due = target || finish;
                const qs = [
                    `idList=${listId}`, `name=${encodeURIComponent(title)}`,
                    description ? `desc=${encodeURIComponent(description)}` : '',
                    due ? `due=${encodeURIComponent(new Date(due).toISOString())}` : '',
                    start ? `start=${encodeURIComponent(new Date(start).toISOString())}` : ''
                ].filter(Boolean).join('&');
                const card = await tPost(`/cards?${qs}`);
                logger.always(`created Trello card "${title}" on board #${parentId}`);
                return card;
            },
            parseWorkItem(raw, opts) {
                // raw is either a freshly-created card or board — distinguish by shape.
                if ('idBoard' in raw || 'idList' in raw) return cardToNode(raw, { ...opts, memberMap: new Map() });
                return {
                    id: raw.id, type: 'Epic', title: raw.name, state: 'Open', assignee: '—', provider: id,
                    project: opts && opts.project, iterPath: '', rawStart: null, rawFinish: null, rawTarget: null,
                    rawEffort: null, rawCompleted: null, parentId: null, custom: {}, description: ''
                };
            },

            // Cross-board move (the only "reparent" that makes sense for a Trello card: Epic
            // in this mapping IS the board, so reassigning parent = moving to a different board).
            async setParent(project, itemId, newParentId) {
                const res = await tPut(`/cards/${itemId}/idBoard?value=${newParentId}`);
                logger.always(`Trello card ${itemId} moved to board ${newParentId}`);
                return res;
            },
            async patchTitle(project, itemId, title) {
                try { return await tPut(`/cards/${itemId}?name=${encodeURIComponent(title)}`); }
                catch { return tPut(`/boards/${itemId}?name=${encodeURIComponent(title)}`); }
            },

            async fetchAvailableCustomFields() {
                const boards = await fetchAllBoards();
                const lists = await Promise.all(boards.map(b => tGet(`/boards/${b.id}/customFields`).catch(() => [])));
                const seen = new Map();
                lists.flat().forEach(f => seen.set(f.id, f.name || f.id));
                return [...seen.entries()].map(([refName, name]) => ({ refName, name })).sort((a, b) => a.name.localeCompare(b.name));
            },

            workItemUrl(node) { return `https://trello.com/c/${node.externalKey || node.id}`; },

            isProviderHostedUrl(url) {
                try { return /(^|\.)trello\.com$/i.test(new URL(url).hostname); } catch { return false; }
            },
            async fetchAsDataUrl(url) {
                const sep = url.includes('?') ? '&' : '?';
                const res = await fetch(`${url}${sep}${authQS()}`);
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
                const list = await tGet(`/cards/${itemId}/attachments`);
                return (list || []).map(a => ({ name: a.name, url: a.url, size: a.bytes, isImage: /image\//.test(a.mimeType || '') }));
            }
        };
        return adapter;
    }

    const trello = makeTrelloAdapter('trello', 'Trello');
    window.trello = trello;
    providers.register(trello);
})();
