"""Tiny static server so Google Fonts + WebAudio behave (run inside the venv)."""
import http.server
import socketserver
import webbrowser

PORT = 8765

class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

with socketserver.TCPServer(("", PORT), Handler) as httpd:
    url = f"http://localhost:{PORT}/index.html"
    print(f"Phasebloom running at {url}  (ctrl+c to stop)")
    webbrowser.open(url)
    httpd.serve_forever()
