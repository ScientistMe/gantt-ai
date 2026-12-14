#!/usr/bin/env python3
# Minimal local test server for the live-update feature (docs/LIVE_UPDATE_PATTERN.md).
# Plain `python3 -m http.server` does NOT send CORS headers, and a fetch() from inside the
# app's webview needs them (see the pattern doc's CORS gotcha) — this adds exactly one header
# on top of the standard library's static file server, nothing else.
#
# Usage: python3 docs/live-update-test-server/serve.py [port]
# Then point Gantt AI's Settings > Generale > "URL controllo aggiornamenti" at
# http://localhost:<port>/update.json
import http.server
import socketserver
import sys
import os

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8791
os.chdir(os.path.dirname(os.path.abspath(__file__)))

class CORSHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        super().end_headers()

with socketserver.TCPServer(("", PORT), CORSHandler) as httpd:
    print(f"serving {os.getcwd()} at http://localhost:{PORT}/update.json")
    httpd.serve_forever()
