// Gantt AI — Persistence layer (Neutralino filesystem, replaces the prototype's localStorage)
//
// Three files in the user data dir (<os data path>/Gantt AI/), per NEUTRALINO-PORT-SPEC §5:
//  - settings.json  → all UI preferences (filters, collapsed rows, zoom, theme, custom fields,
//                     debugMode, sprint calendar override). Small, rewritten on change (debounced).
//  - cache.json     → last successful ADO fetch (ALL_NODES + timestamp). Can be large, so it
//                     lives in its own file and is only rewritten after a fetch or a PATCH.
//  - secret.json    → PATs, obfuscated (XOR+base64 — NOT encryption, just at-rest masking),
//                     keyed by provider ('ado', 'jira', ...) so a future provider's token can
//                     be stored alongside ADO's without a schema change (spec TODO 9.3 — multi
//                     PAT prep for future Jira/Trello/GitLab providers, ADO is the only one
//                     functionally wired today). Kept apart from settings so it never travels
//                     with them. Legacy single-PAT shape {pat, savedAt} is migrated to
//                     {providers:{ado:{pat,savedAt}}} transparently on first read.
//
// All reads are synchronous from an in-memory mirror after init(); writes are debounced async.
// In browser dev mode (no Neutralino), falls back to localStorage so the app stays testable.

(() => {
    const APP_DIR_NAME = 'Gantt AI';
    const OBF_KEY = 'GanttAI.local.v1'; // static obfuscation key — masking, not security

    let dataDir = null;
    let settings = {};
    let cache = { nodes: [], ts: null };
    let baseline = null;
    let secret = { providers: {} };
    let settingsTimer = null, cacheTimer = null;
    const isNeu = () => typeof Neutralino !== 'undefined';

    function obfuscate(text) {
        if (!text) return '';
        const bytes = new TextEncoder().encode(text);
        const key = new TextEncoder().encode(OBF_KEY);
        const out = bytes.map((b, i) => b ^ key[i % key.length]);
        return btoa(String.fromCharCode(...out));
    }
    function deobfuscate(blob) {
        if (!blob) return '';
        try {
            const bytes = Uint8Array.from(atob(blob), c => c.charCodeAt(0));
            const key = new TextEncoder().encode(OBF_KEY);
            const out = bytes.map((b, i) => b ^ key[i % key.length]);
            return new TextDecoder().decode(out);
        } catch { return ''; }
    }

    async function readJson(file) {
        if (!isNeu()) {
            try { return JSON.parse(localStorage.getItem('ganttai_' + file) || 'null'); } catch { return null; }
        }
        try {
            const raw = await Neutralino.filesystem.readFile(`${dataDir}/${file}`);
            return JSON.parse(raw);
        } catch { return null; }
    }

    async function writeJson(file, obj) {
        if (!isNeu()) {
            try { localStorage.setItem('ganttai_' + file, JSON.stringify(obj)); } catch {}
            return;
        }
        try {
            await Neutralino.filesystem.createDirectory(dataDir).catch(() => {});
            await Neutralino.filesystem.writeFile(`${dataDir}/${file}`, JSON.stringify(obj));
        } catch (e) {
            logger.always(`storage write failed for ${file}: ${e.message || e}`, 'ERROR');
        }
    }

    const storage = {
        async init() {
            if (isNeu()) {
                try {
                    const base = await Neutralino.os.getPath('data');
                    dataDir = `${String(base).replace(/\\/g, '/').replace(/\/+$/, '')}/${APP_DIR_NAME}`;
                } catch {
                    dataDir = `${NL_PATH}/data`;
                }
            }
            settings = (await readJson('settings.json')) || {};
            cache = (await readJson('cache.json')) || { nodes: [], ts: null };
            baseline = (await readJson('baseline.json')) || null;
            const rawSecret = (await readJson('secret.json')) || { providers: {} };
            // Migrate legacy single-PAT shape ({pat, savedAt}, pre-v2.0.0) to the
            // provider-keyed shape the first time it's read.
            secret = rawSecret.providers ? rawSecret : { providers: rawSecret.pat ? { ado: { pat: rawSecret.pat, savedAt: rawSecret.savedAt } } : {} };
            logger.always(`storage initialized (dataDir: ${dataDir || 'localStorage fallback'}, cache: ${cache.nodes.length} nodes, ts: ${cache.ts || '—'}, providers: ${Object.keys(secret.providers).join(',') || '—'})`);
        },

        getDataDir() { return dataDir; },

        // ── settings ──────────────────────────────────────────────
        getSetting(key, fallback) {
            return (key in settings) ? settings[key] : fallback;
        },
        setSetting(key, value) {
            settings[key] = value;
            clearTimeout(settingsTimer);
            settingsTimer = setTimeout(() => writeJson('settings.json', settings), 250);
        },

        // ── work item cache ───────────────────────────────────────
        // `iterations` is the per-project sprint calendar (Map<project, iteration[]>,
        // serialized as a plain object) fetched live from ADO — cached alongside the nodes
        // so the app can render sprint bands immediately on boot, before any live refresh.
        getCache() { return cache; },
        setCache(nodes, iterationsByProject) {
            const iterations = iterationsByProject ? Object.fromEntries(iterationsByProject) : (cache.iterations || {});
            cache = { nodes, ts: new Date().toISOString(), iterations };
            clearTimeout(cacheTimer);
            cacheTimer = setTimeout(() => writeJson('cache.json', cache), 400);
            return cache.ts;
        },
        // Persist current nodes without touching the fetch timestamp (post-PATCH updates)
        touchCache(nodes) {
            cache.nodes = nodes;
            clearTimeout(cacheTimer);
            cacheTimer = setTimeout(() => writeJson('cache.json', cache), 400);
        },
        clearCache() {
            cache = { nodes: [], ts: null, iterations: {} };
            writeJson('cache.json', cache);
        },

        // ── PATs, keyed by provider (never logged, never returned to UI in clear after save) ──
        // `provider` defaults to 'ado' so every pre-multi-provider call site keeps working
        // unchanged. `config` holds non-secret per-provider settings a real multi-instance
        // provider needs beyond a bare token — e.g. Jira/YouTrack/GitLab site URL, Jira
        // account email, Trello app key (spec TODO 7 real-provider phase). NOT obfuscated
        // (it's not a credential), stored alongside the PAT so each provider is one record.
        getPat(provider = 'ado') { return deobfuscate((secret.providers[provider] || {}).pat); },
        getPatSavedAt(provider = 'ado') { return (secret.providers[provider] || {}).savedAt || null; },
        getConfig(provider = 'ado') { return (secret.providers[provider] || {}).config || {}; },
        // `label` (TODO 12.3): the human name given to a cloned provider INSTANCE at
        // creation time (e.g. "Cliente ACME") — needed to rebuild that instance's
        // displayName/id when the registry is repopulated on the next app boot (the
        // registry itself is in-memory only; this is what makes a clone survive a restart).
        getInstanceLabel(provider) { return (secret.providers[provider] || {}).label || ''; },
        async setInstanceLabel(provider, label) {
            if (!secret.providers[provider]) secret.providers[provider] = {};
            secret.providers[provider].label = label;
            await writeJson('secret.json', secret);
        },
        listProviders() { return Object.keys(secret.providers).filter(p => secret.providers[p] && secret.providers[p].pat); },
        // `config`: pass an object to set/replace it, omit (undefined) to keep whatever was
        // already stored (e.g. when only rotating the token), pass null explicitly to clear
        // it. Clearing the PAT (falsy `pat`) intentionally PRESERVES config/label — a user
        // rotating or removing just their token shouldn't lose org/site settings they
        // already entered; use removeProvider() to delete a record entirely (spec TODO
        // 12.3 — removing a cloned instance for good, not just its token).
        async setPat(pat, provider = 'ado', config = undefined) {
            const existing = secret.providers[provider] || {};
            if (pat) {
                const nextConfig = config === undefined ? (existing.config || {}) : (config || {});
                secret.providers[provider] = { ...existing, pat: obfuscate(pat), savedAt: new Date().toISOString(), config: nextConfig };
            } else {
                const { pat: _drop, savedAt: _drop2, ...rest } = existing;
                if (Object.keys(rest).length) secret.providers[provider] = rest;
                else delete secret.providers[provider];
            }
            await writeJson('secret.json', secret);
        },
        // Deletes a provider record entirely (PAT + config + label) — for removing a
        // cloned instance for good, not just rotating/clearing its token (see setPat above).
        async removeProvider(provider) {
            delete secret.providers[provider];
            await writeJson('secret.json', secret);
        },

        // ── plan baseline (spec TODO 44) ────────────────────────────
        // A manually-saved snapshot of every node's dates at one point in time, so the user
        // can later see how the live plan has drifted from it (ghost bars in renderTracks).
        // Own file (not settings.json, which is small/debounced for frequent UI-pref writes;
        // not cache.json, which is fully OVERWRITTEN on every refresh — a baseline must
        // survive every subsequent live reload). Written immediately (no debounce): saving a
        // baseline is a deliberate, infrequent user action, not a high-frequency UI change.
        getBaseline() { return baseline; },
        async setBaseline(nodes) {
            baseline = {
                ts: new Date().toISOString(),
                // Only the fields a ghost bar needs — never the full node (title/custom/etc.
                // would just be dead weight, and would go stale vs. the live node anyway).
                nodes: nodes.map(n => ({ id: n.id, provider: n.provider, rawStart: n.rawStart, rawFinish: n.rawFinish, rawTarget: n.rawTarget }))
            };
            await writeJson('baseline.json', baseline);
        },
        async clearBaseline() {
            baseline = null;
            await writeJson('baseline.json', null);
        },

        // Flush all pending debounced writes (called on window close)
        async flush() {
            clearTimeout(settingsTimer);
            clearTimeout(cacheTimer);
            await writeJson('settings.json', settings);
            await writeJson('cache.json', cache);
        }
    };

    window.storage = storage;
})();
