"""Standalone entry point used by the PyInstaller build (cgeo-web.exe).

Double-click behavior:
- first run: creates a .env template next to the exe, opens it in the default
  editor, and exits so the user can fill in credentials
- later runs: starts the server on http://localhost:8747 with logs in the
  console window

Also runnable directly for development: python run_server.py
"""

import os
import sys
from pathlib import Path

ENV_TEMPLATE = """\
# cgeo-web configuration. Fill in and save, then start cgeo-web again.

# geocaching.com account (used only by this server on your machine)
GC_USERNAME=your_gc_username
GC_PASSWORD=your_gc_password

# https://developer.mapy.com -> My projects -> API key (free Basic tier)
MAPY_API_KEY=

# Set to 1 to serve generated demo data without touching geocaching.com
GC_FAKE=0
"""


def app_dir() -> Path:
    """Folder the exe lives in (or this file, when running from source)."""
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parent


def main() -> None:
    base = app_dir()
    env_path = base / ".env"

    if not env_path.exists():
        env_path.write_text(ENV_TEMPLATE)
        print(f"First run: created {env_path}")
        print("Fill in your geocaching.com credentials and Mapy.com key,")
        print("save the file, then start cgeo-web again.")
        if hasattr(os, "startfile"):  # Windows: open in default editor
            try:
                os.startfile(env_path)  # noqa: S606
            except OSError:
                pass
        input("Press Enter to close...")
        return

    # Everything mutable lives next to the exe, not in the bundle temp dir.
    os.environ.setdefault("DATA_DIR", str(base / "data"))

    from dotenv import load_dotenv

    load_dotenv(env_path)

    import uvicorn

    from server.main import app

    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "8747"))
    print()
    print(f"cgeo-web running at http://localhost:{port}")
    print("Expose it to your iPhone with: tailscale serve --bg localhost:8747")
    print("Press Ctrl+C (or close this window) to stop.")
    print()
    try:
        uvicorn.run(app, host=host, port=port, log_level="info")
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
