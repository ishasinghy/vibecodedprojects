"""Tiny static server so Google Fonts + WebAudio load cleanly (run inside the venv)."""
import http.server
import socketserver
import webbrowser

PORT = 8770

class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

socketserver.TCPServer.allow_reuse_address = True
with socketserver.TCPServer(("", PORT), Handler) as httpd:
    url = f"http://localhost:{PORT}/index.html"
    print(f"Sandsinger running at {url}  (ctrl+c to stop)")
    webbrowser.open(url)
    httpd.serve_forever()
