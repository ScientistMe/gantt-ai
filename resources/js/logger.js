// Gantt AI — Logging system (ported from DevOps Time)
//
// Two layers, same contract as DevOps Time:
//  - logger.always(msg)          → always written to app.log (startup, errors, discovery)
//  - logger.debug(msg, type)     → written ONLY when debugMode is enabled (toggle: Ctrl+Shift+D)
//
// Log files are written to the user data dir (~/Library/Application Support/Gantt AI/logs
// on macOS, %APPDATA%/Gantt AI/logs on Windows, ~/.local/share/Gantt AI/logs on Linux),
// with NL_PATH/logs as a fallback so logs are always recoverable next to the app.
//
// SECURITY: the PAT must NEVER transit through this module. Callers are responsible,
// but scrub() provides a last line of defense against accidental token-looking strings.

(() => {
    const APP_DIR_NAME = 'Gantt AI';
    let logDirs = null;         // resolved once, cached
    let debugMode = false;      // toggled at runtime (Ctrl+Shift+D) and persisted in settings
    let buffer = [];            // messages logged before Neutralino/storage ready
    let ready = false;

    const hasNeu = () => typeof Neutralino !== 'undefined' && window.NL_TOKEN !== undefined || typeof NL_PATH !== 'undefined';

    function normalizePath(p) {
        if (!p) return '';
        return String(p).replace(/\\/g, '/').replace(/\/+$/g, '');
    }

    // Defense in depth: mask anything that looks like an ADO PAT (52+ base64-ish chars)
    function scrub(msg) {
        return String(msg).replace(/[a-zA-Z0-9+/=_-]{40,}/g, s => s.slice(0, 4) + '…[masked]');
    }

    async function resolveLogDirs() {
        if (logDirs) return logDirs;
        const dirs = [];
        if (typeof Neutralino !== 'undefined') {
            try {
                const dataPath = await Neutralino.os.getPath('data');
                if (dataPath) dirs.push(`${normalizePath(dataPath)}/${APP_DIR_NAME}/logs`);
            } catch {}
            if (dirs.length === 0 && typeof NL_PATH !== 'undefined') {
                dirs.push(`${normalizePath(NL_PATH)}/logs`);
            }
        }
        logDirs = [...new Set(dirs)];
        return logDirs;
    }

    async function writeLine(line) {
        const dirs = await resolveLogDirs();
        for (const dir of dirs) {
            try {
                // createDirectory is not recursive: on a fresh install the parent app dir
                // may not exist yet, so create it explicitly before the logs subdir.
                const parent = dir.replace(/\/logs$/, '');
                await Neutralino.filesystem.createDirectory(parent).catch(() => {});
                await Neutralino.filesystem.createDirectory(dir).catch(() => {});
                await Neutralino.filesystem.appendFile(`${dir}/app.log`, line + '\n');
            } catch {}
        }
    }

    async function emit(message, logType) {
        const ts = new Date().toISOString();
        const line = `[${ts}] [${logType}] ${scrub(message)}`;
        console.log(line);
        if (typeof Neutralino === 'undefined') return; // browser dev mode: console only
        if (!ready) { buffer.push(line); return; }
        await writeLine(line);
    }

    const logger = {
        // Always-on log (startup, errors, ADO discovery) — bypasses debugMode gate
        async always(message, logType = 'INFO') {
            await emit(message, logType);
        },

        // Gated log — only written when debugMode is on. Types mirror DevOps Time:
        // PERFORMANCE, API_DEBUG, RENDER_DEBUG, ROLLUP_DEBUG, FILTER_DEBUG, ...
        async debug(message, logType = 'DEBUG') {
            if (!debugMode) return;
            await emit(message, logType);
        },

        setDebugMode(on) {
            debugMode = !!on;
            emit(`debugMode ${debugMode ? 'ENABLED' : 'DISABLED'}`, 'INFO');
        },

        isDebugMode() { return debugMode; },

        // Flush buffered pre-init lines once Neutralino is up
        async markReady() {
            ready = true;
            const pending = buffer;
            buffer = [];
            for (const line of pending) await writeLine(line);
        },

        async getLogFilePaths() {
            const dirs = await resolveLogDirs();
            return dirs.map(d => `${d}/app.log`);
        },

        // Timing helper: const t = logger.time('fetch'); ... t.end();
        time(label) {
            const t0 = Date.now();
            return {
                end: (extra = '') => logger.debug(`${label} completed in ${Date.now() - t0}ms ${extra}`.trim(), 'PERFORMANCE')
            };
        }
    };

    window.logger = logger;
})();
