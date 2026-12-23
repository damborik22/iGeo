"""A tiny made-up map (every tile is all water) in the shape of the
"offline-map" release, for the tests. Nothing in it comes from a real map.

python3 ios/tests/map_fixture.py OUT          write the release files to OUT/release
python3 ios/tests/map_fixture.py OUT PORT     … and serve them like GitHub does,
                                              cutting the second map request short
"""
import http.server
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "web"))
from server import offline_map  # noqa: E402

MAX_ZOOM = 6
PADDING = 9_000_000      # makes the download take several ranges


def varint(n):
    out = b""
    while n > 127:
        out += bytes([n & 127 | 128])
        n >>= 7
    return out + bytes([n])


def field(number, value):
    if isinstance(value, int):
        return varint(number << 3) + varint(value)
    return varint(number << 3 | 2) + varint(len(value)) + value


def tile():
    """Vector tile with one layer, "water", and one square covering the tile."""
    zigzag = lambda n: n * 2 if n >= 0 else -n * 2 - 1  # noqa: E731
    e = 4096
    moves = [9, 0, 0, 26, *map(zigzag, (e, 0, 0, e, -e, 0)), 15]
    square = field(2, varint(0) + varint(0)) + field(3, 3) + field(4, b"".join(map(varint, moves)))
    layer = (field(15, 2) + field(1, b"water") + field(2, square) + field(3, b"kind")
             + field(4, field(1, b"ocean")) + field(5, e))
    return field(3, layer)


def pmtiles():
    data = tile()
    tiles = (4 ** (MAX_ZOOM + 1) - 1) // 3
    # one directory entry: tile 0, repeated for every tile of every zoom
    root = b"".join(map(varint, (1, 0, tiles, len(data), 1)))
    meta = b"{}"
    at = 127 + len(root)
    e7 = lambda d: int(d * 1e7)  # noqa: E731
    header = (b"PMTiles\x03"
              + struct.pack("<11Q", 127, len(root), at, len(meta), at + len(meta), 0, at + len(meta), len(data), tiles, 1, 1)
              + bytes([1, 1, 1, 1, 0, MAX_ZOOM])            # clustered, uncompressed, vector tiles
              + struct.pack("<4iB2i", e7(-180), e7(-85), e7(180), e7(85), 0, 0, 0))
    assert len(header) == 127
    return header + root + meta + data + bytes(PADDING)


def write(out):
    out.mkdir(parents=True, exist_ok=True)
    (out / offline_map.FILE_NAME).write_bytes(pmtiles())
    return offline_map.release_files(out)


def serve(folder, port):
    requests = []

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            file = folder / Path(self.path).name
            if not file.is_file():
                return self.send_error(404)
            body = file.read_bytes()
            wanted = self.headers.get("Range")
            if wanted:
                first, last = map(int, wanted.removeprefix("bytes=").split("-"))
                size, body = len(body), body[first:last + 1]
                self.send_response(206)
                self.send_header("Content-Range", f"bytes {first}-{first + len(body) - 1}/{size}")
                requests.append(wanted)
            else:
                self.send_response(200)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body[:1000] if wanted and len(requests) == 2 else body)
            self.close_connection = True

    http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()


if __name__ == "__main__":
    out = Path(sys.argv[1])
    print(write(out), flush=True)
    if len(sys.argv) > 2:
        serve(out / "release", int(sys.argv[2]))
