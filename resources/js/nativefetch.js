// Gantt AI — native HTTP via a real OS process (spec TODO 29)
//
// WHY THIS EXISTS: the webview's own fetch() is subject to the same CORS enforcement as a
// request from any ordinary web page — the browser blocks the response unless the SERVER
// sends Access-Control-Allow-Origin. Most cloud SaaS REST APIs opt into this (Azure DevOps,
// Jira Cloud); self-hosted/on-prem servers usually don't, since they were never designed to
// be called directly from an arbitrary browser origin — confirmed live against a real Jira
// Server/Data Center instance (jira.example.com): "Access to fetch... has been blocked by CORS
// policy: ... No 'Access-Control-Allow-Origin' header is present." The exact same request
// works fine from curl, because CORS is a BROWSER-enforced restriction, never a server-side
// capability check — a native OS process making the request is simply not a browser and was
// never subject to it in the first place.
//
// ⚠️ UNVERIFIED ON WINDOWS in this environment (no Windows machine available here) — this is
// exactly the kind of thing that needs a real test on the machine that hit the original bug
// (see docs/BACKLOG.md TODO 29). Requires `curl` on PATH — present by default on macOS/Linux
// and on Windows 10 1803+/Windows 11 (ships in System32), but not guaranteed on an older or
// stripped-down Windows install.
//
// SAFETY: every piece of untrusted/sensitive content (URL, JQL query strings with quotes and
// spaces, Authorization header containing a PAT, request body) goes into a curl CONFIG FILE
// (`curl -K <path>`), written by us and parsed by curl itself — NOT interpolated into the
// shell command string. The only thing that ever touches the shell command line is a
// self-generated, shell-safe temp file path (timestamp + counter, no special characters) —
// this sidesteps shell-injection/quoting risk entirely instead of trying to get POSIX sh AND
// Windows cmd.exe quoting both right by hand.
(() => {
    let seq = 0;

    // curl config file value quoting: wrap in double quotes, escape backslash and embedded
    // double quotes (per curl's own config-file syntax, not shell syntax — see `man curl`,
    // "-K, --config").
    function q(s) {
        return `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
    }

    async function cleanup(paths) {
        for (const p of paths) {
            try { await Neutralino.filesystem.removeFile(p); } catch { /* best-effort */ }
        }
    }

    // fetch()-compatible subset: resolves to { ok, status, text(), json() }. Rejects with a
    // regular Error (never a fetch-specific TypeError) on transport failure — callers that
    // already handle fetch() rejections work unchanged.
    async function nativeFetch(url, options = {}) {
        const method = (options.method || 'GET').toUpperCase();
        const headers = options.headers || {};
        const body = options.body;

        const dir = `${storage.getDataDir()}/native-fetch`;
        await Neutralino.filesystem.createDirectory(dir).catch(() => {});
        const id = `${Date.now()}-${seq++}`;
        const configPath = `${dir}/${id}.curlcfg`;
        const outPath = `${dir}/${id}.out`;
        const bodyPath = `${dir}/${id}.body`;
        const tempFiles = [configPath, outPath];

        const lines = [
            `url = ${q(url)}`,
            `request = ${q(method)}`,
            `output = ${q(outPath)}`,
            'silent', 'show-error', 'location',
            // A hung TCP connection (see TODO 28 — the exact failure class that motivated
            // adding timeouts everywhere else in the live-update path) would otherwise block
            // this exec forever, same as an un-timed-out fetch() would.
            'max-time = 30',
        ];
        headers && Object.entries(headers).forEach(([k, v]) => lines.push(`header = ${q(`${k}: ${v}`)}`));
        if (body !== undefined && body !== null) {
            const bodyText = typeof body === 'string' ? body : JSON.stringify(body);
            await Neutralino.filesystem.writeFile(bodyPath, bodyText);
            lines.push(`data-binary = ${q('@' + bodyPath)}`);
            tempFiles.push(bodyPath);
        }
        await Neutralino.filesystem.writeFile(configPath, lines.join('\n'));

        try {
            const res = await Neutralino.os.execCommand(`curl -K "${configPath}" -w "%{http_code}"`);
            const statusMatch = (res.stdOut || '').trim().match(/(\d{3})$/);
            if (!statusMatch) {
                throw new Error(`curl did not return an HTTP status (stdout: ${(res.stdOut || '').slice(0, 200)}, stderr: ${(res.stdErr || '').slice(0, 200)})`);
            }
            const status = parseInt(statusMatch[1], 10);
            const text = await Neutralino.filesystem.readFile(outPath).catch(() => '');
            return {
                ok: status >= 200 && status < 300,
                status,
                text: async () => text,
                json: async () => JSON.parse(text || 'null'),
            };
        } finally {
            cleanup(tempFiles); // fire-and-forget — never let cleanup failure mask the real result/error
        }
    }

    function arrayBufferToBase64(buf) {
        const bytes = new Uint8Array(buf);
        let binary = '';
        const CHUNK = 0x8000; // avoid apply()'s argument-count limit on very large files
        for (let i = 0; i < bytes.length; i += CHUNK) {
            binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
        }
        return btoa(binary);
    }

    // Binary counterpart to nativeFetch() — for attachment/image previews (spec TODO 29's
    // known gap: jira.js's fetchAsDataUrl() still used plain fetch(), which hits the same
    // CORS block as the main data-fetch did for Jira Server/Data Center). Downloads straight
    // to a `data:` URL string (the shape every provider's fetchAsDataUrl() already returns)
    // instead of trying to emulate fetch()'s Response.blob() — curl already wrote the body to
    // a file, so reading it as binary and base64-encoding it directly is both simpler and
    // avoids an extra Blob/FileReader round-trip. Content-Type is read from curl's own
    // dumped response headers (`dump-header`), same as a real Response would report it.
    async function nativeFetchDataUrl(url, headers = {}) {
        const dir = `${storage.getDataDir()}/native-fetch`;
        await Neutralino.filesystem.createDirectory(dir).catch(() => {});
        const id = `${Date.now()}-${seq++}`;
        const configPath = `${dir}/${id}.curlcfg`;
        const outPath = `${dir}/${id}.out`;
        const headerPath = `${dir}/${id}.hdr`;
        const tempFiles = [configPath, outPath, headerPath];

        const lines = [
            `url = ${q(url)}`,
            `request = "GET"`,
            `output = ${q(outPath)}`,
            `dump-header = ${q(headerPath)}`,
            'silent', 'show-error', 'location',
            'max-time = 30',
        ];
        Object.entries(headers).forEach(([k, v]) => lines.push(`header = ${q(`${k}: ${v}`)}`));
        await Neutralino.filesystem.writeFile(configPath, lines.join('\n'));

        try {
            const res = await Neutralino.os.execCommand(`curl -K "${configPath}" -w "%{http_code}"`);
            const statusMatch = (res.stdOut || '').trim().match(/(\d{3})$/);
            if (!statusMatch) {
                throw new Error(`curl did not return an HTTP status (stdout: ${(res.stdOut || '').slice(0, 200)}, stderr: ${(res.stdErr || '').slice(0, 200)})`);
            }
            const status = parseInt(statusMatch[1], 10);
            if (status < 200 || status >= 300) throw new Error(`HTTP ${status}`);
            const headerText = await Neutralino.filesystem.readFile(headerPath).catch(() => '');
            const ctMatch = headerText.match(/^content-type:\s*([^\r\n;]+)/im);
            const mime = ctMatch ? ctMatch[1].trim() : 'application/octet-stream';
            const bin = await Neutralino.filesystem.readBinaryFile(outPath);
            return `data:${mime};base64,${arrayBufferToBase64(bin)}`;
        } finally {
            cleanup(tempFiles);
        }
    }

    window.nativeFetch = nativeFetch;
    window.nativeFetchDataUrl = nativeFetchDataUrl;
})();
