"""Tiny static server for ECHOBLOOM. Run with the bundled venv:

    .venv/bin/python serve.py [port]
"""
import functools
import http.server
import pathlib
import socketserver
import sys
import webbrowser

PORT = int(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1].isdigit() else 8765
ROOT = pathlib.Path(__file__).resolve().parent

handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
socketserver.TCPServer.allow_reuse_address = True

with socketserver.TCPServer(("127.0.0.1", PORT), handler) as httpd:
    url = f"http://127.0.0.1:{PORT}/"
    print(f"ECHOBLOOM running at {url}  (ctrl+c to stop)")
    webbrowser.open(url)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nbye.")
