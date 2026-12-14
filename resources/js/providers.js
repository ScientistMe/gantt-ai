// Gantt AI — provider registry & adapter contract (spec TODO 7)
//
// A "provider" adapter is a plain object exposing this contract (documented here,
// enforced by convention — this app has no TypeScript/build step — not by the language).
// ado.js is the reference/first implementation; jira.js, trello.js, gitlab.js, linear.js,
// github.js, youtrack.js, clickup.js and shortcut.js (spec TODO 7 real-provider phase) are
// siblings implementing the same shape and calling providers.register(self) at load time.
//
// ⚠️ UNVERIFIED PROVIDERS: jira/trello/gitlab/linear/github/youtrack/clickup/shortcut were
// written against each service's public REST API docs WITHOUT a real account to test
// against (unlike ado.js, verified live against a real org throughout this app's
// development). Field-mapping assumptions are called out in each file's own header
// comment. Treat them as a solid starting point to debug against a real instance, not as
// already-proven code.
//
//   id                       — stable string key (e.g. 'ado', 'jira'). Used as:
//                              node.provider, storage.getPat(id)/setPat(pat,id,config)/
//                              getConfig(id), providers.get(id).
//   displayName              — human label, shown in the Provider & PAT settings tab.
//   configFields             — [] for a provider needing only a bare token (ado); for
//                              anything self-hosted/multi-tenant (Jira site, GitLab
//                              instance, ...) an array of
//                              {key, label, placeholder, type:'text'|'email'} describing
//                              EXTRA fields the generic settings UI must collect and pass
//                              as `config` to storage.setPat(pat, id, config). Read back
//                              via storage.getConfig(id) — adapters call setPatProvider()
//                              expecting getPat() only; they read their OWN config
//                              directly from storage.getConfig(id) at call time (config
//                              rarely changes mid-session, no need to push it like the PAT).
//   patLabel                 — label for the secret input itself (not always "PAT" — Trello
//                              calls it a "Token", GitHub a "Personal Access Token", ...).
//   authHint                 — short HTML hint shown under the token field (where/how to
//                              generate it) — same spirit as the existing ADO PAT hints.
//   setPatProvider(fn)       — fn() => current PAT/token string for this provider's writes.
//   loadAllNodes({customFields, onProgress}) → {nodes, iterationsByProject}
//     Every returned node MUST carry `provider: id` (internal node model stays
//     provider-agnostic in SHAPE, but every instance is tagged with its origin so a write
//     can be routed back to the adapter that produced it).
//   fetchOneWorkItem(id, {customFields, iterationsByProject}) → node
//   fetchProjectIterations(project) → iteration[]   (per-project/board sprint calendar —
//     NEVER a calendar shared across projects/boards, see agent doc §9)
//   patchDates(project, id, {start, finish, target})
//   createWorkItem(project, type, {...}) → raw item (caller normalizes via parseWorkItem)
//   parseWorkItem(raw, opts) → node
//   setParent(project, id, newParentId)
//   patchTitle(project, id, title)
//   patchState(project, id, state) — OPTIONAL (spec TODO 57): set the item's state/status.
//     On ado this is a plain field write; on providers where a status change is a workflow
//     TRANSITION (jira), the adapter is responsible for resolving the transition that lands
//     on the requested status. Feature-detect before offering the UI.
//   fetchStates(project, type, id) → [{name, color?, category?}] — OPTIONAL (spec TODO 57):
//     the states ALLOWED for that work item type in that project. Never infer the list from
//     the already-loaded data: states depend on the project's process template, so two
//     projects in one org can legitimately offer different sets, and offering a state the
//     process doesn't allow only produces a rejected write. `id` is passed for providers
//     whose allowed set depends on the item itself (jira: its available transitions).
//   patchIteration(project, id, iteration) — OPTIONAL (spec TODO 56): move an item into a
//     sprint/iteration. `iteration` is the FULL object out of the project's own calendar
//     ({name, path, start, finish, externalId?}) — not a string — because each provider needs
//     a different piece of it: ado writes the path (prefixed with the project), jira posts to
//     the sprint's own id. `null` means "take it out of the sprint" (ado: back to the project
//     root, its default iteration; jira: back to the backlog). Feature-detect before offering
//     the UI, and note that the UI must ALSO have iterations for that project to offer at all.
//   patchAssignee(project, id, identity) — OPTIONAL (spec TODO 52): reassign a work item.
//     `identity` is the provider's own unique handle for the person (ADO: uniqueName/email,
//     carried on the node as `assigneeKey`), or '' to clear the field. Only ado implements
//     it today; callers MUST feature-detect with
//     `typeof adapter.patchAssignee === 'function'` before offering the UI action, exactly
//     like setDependency.
//   setDependency(project, id, predecessorId, add) — OPTIONAL (spec TODO 44): add/remove a
//     predecessor dependency link. Only implemented where the underlying service has a real
//     native concept of it (ado: System.LinkTypes.Dependency-Reverse; jira: "Blocks" issue
//     links) — absent entirely on providers with no such concept. Callers MUST feature-detect
//     via `typeof adapter.setDependency === 'function'` before offering the UI action, same
//     as any other optional adapter capability in this contract.
//   fetchAvailableCustomFields() → {refName, name}[]
//   workItemUrl(node) → url string — takes the FULL node (not just project/id): several
//     providers need more than a numeric id to build a browsable URL (e.g. Jira needs the
//     issue KEY, not its internal numeric id) — see node.externalKey below.
//
// Node shape addendum: `node.tags` — array of strings (possibly empty), the provider's own
// tag/label concept (ADO System.Tags, Jira/GitLab/GitHub/Shortcut "labels", Trello card
// labels, YouTrack native tags, Linear/ClickUp label sets). Searched by the sidebar text box
// alongside title/assignee/id (spec TODO 36) — NOT rendered anywhere in the UI on its own.
// `node.predecessors` — array of ids (possibly empty), THIS provider's own ids of items that
// must finish before this one starts (spec TODO 44). Only ado/jira currently populate it from
// a real relation; every other adapter simply omits the field, and app.js treats a missing/
// undefined predecessors the same as an empty array everywhere it's read.
// `node.externalKey` (optional, undefined for ado) — a provider may
// stash a human-facing identifier here (Jira issue key "PROJ-123", GitLab "!42", ...) for
// its own workItemUrl()/UI use. NEVER read by shared app.js rendering code and NEVER put
// provider bookkeeping in `node.custom` — that object is rendered verbatim as tooltip rows
// (one per user-selected custom field), so anything stashed there leaks into the UI.
//   isProviderHostedUrl(url) → bool — true if this provider's authenticated fetch is
//     needed to load an asset at this URL (inline description images, attachments).
//   fetchAsDataUrl(url) → data: URL          — optional, only if the provider hosts assets
//   fetchAttachments(id) → attachment[]      — optional, only if the provider has file attachments
//
// Still NOT designed (out of scope even in this phase): simultaneously querying multiple
// CONFIGURED providers' custom-fields catalogues in one settings view (today's UI shows
// one provider's custom fields at a time), and true incremental/webhook sync per provider.
//
// Multi-instance (spec TODO 12.3): a single provider TYPE (e.g. Jira) may be configured
// more than once — a company's own Jira and a client's Jira are both "jira" adapters but
// different servers/tokens. Each additional instance is a CLONE of the base adapter under
// its own id (`<baseId>__<slug>`, e.g. `jira__acme`), registered like any other provider —
// `providers.forNode()`/`configured()`/`loadFromADO()`'s merge loop don't need to know or
// care that several ids share the same underlying adapter code. A clonable adapter exposes
// `clone(newId, label) → adapter` (ado.js does NOT implement this — one ADO org per
// install covers the overwhelming common case, and its settings UI is hand-crafted rather
// than the generic per-provider card, so multi-instance there would need separate work);
// `baseId` on the returned clone marks it as removable/non-original for the UI.

(() => {
    const registry = new Map();

    const providers = {
        register(adapter) {
            if (!adapter || !adapter.id) throw new Error('provider adapter must have an id');
            registry.set(adapter.id, adapter);
            logger.always(`provider registered: ${adapter.id} (${adapter.displayName || adapter.id})`);
        },
        get(id) { return registry.get(id); },
        list() { return [...registry.values()]; },

        // Providers that currently have a PAT saved — i.e. actually usable right now, not
        // just registered. Drives loadFromADO()'s multi-provider load loop.
        configured() { return this.list().filter(p => storage.getPat(p.id)); },

        // Node → its owning adapter. Falls back to 'ado' for nodes/cache entries created
        // before the `provider` field existed (pre-v1.12.0 cache.json) — never throws on
        // legacy data.
        forNode(node) { return this.get((node && node.provider) || 'ado') || this.get('ado'); },

        // URL → the provider whose authenticated fetch it needs, or undefined if none of
        // the registered providers claim it (e.g. a public/non-provider-hosted image).
        forUrl(url) { return this.list().find(p => p.isProviderHostedUrl && p.isProviderHostedUrl(url)); },

        // All registered ids sharing a base adapter type (the base itself + every clone).
        instancesOf(baseId) { return this.list().filter(p => p.id === baseId || p.baseId === baseId); },

        // Creates and registers a new instance of `baseId` with a human label (e.g. "Cliente
        // ACME"). Throws if the base adapter doesn't support cloning (ado, or an id that
        // isn't registered at all). `explicitId` (spec TODO 12.3 restoration path, see
        // app.js's restoreProviderInstances()) reuses an EXACT id from a previous session
        // instead of deriving a fresh one from the label — the registry is in-memory only,
        // so a clone configured before an app restart must be re-registered under the
        // SAME id it originally got, or its saved PAT/config in secret.json would become
        // orphaned (right shape, but nothing routes to it via providers.forNode()).
        createInstance(baseId, label, explicitId) {
            const base = this.get(baseId);
            if (!base || typeof base.clone !== 'function') throw new Error(`provider "${baseId}" does not support multiple instances`);
            let newId = explicitId;
            if (!newId) {
                const slug = (label || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || Math.random().toString(36).slice(2, 8);
                newId = `${baseId}__${slug}`;
                for (let n = 2; this.get(newId); n++) newId = `${baseId}__${slug}-${n}`;
            }
            const clone = base.clone(newId, label);
            this.register(clone);
            return clone;
        },

        // Removes a CLONED instance (never the original base adapter — `baseId` is only
        // set on clones) and its stored PAT/config. Returns false if `id` isn't a
        // removable clone.
        removeInstance(id) {
            const p = this.get(id);
            if (!p || !p.baseId) return false;
            registry.delete(id);
            return true;
        }
    };

    window.providers = providers;
})();
