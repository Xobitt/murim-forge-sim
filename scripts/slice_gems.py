from collections import deque
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "assets_raw"
OUT_GEMS = ROOT / "public" / "assets" / "icons" / "gems"

GEM_NAMES = [
    "gem_ruby.png",      # Top-left (0, 0)
    "gem_sapphire.png",  # Top-right (1, 0)
    "gem_jade.png",      # Bottom-left (0, 1)
    "gem_onyx.png",      # Bottom-right (1, 1)
]


def find_raw_sheet() -> Path:
    for ext in (".png", ".jpg", ".jpeg", ".webp"):
        direct = RAW / f"sheet_spirit_gems{ext}"
        if direct.exists():
            return direct
        matches = list(RAW.rglob(f"sheet_spirit_gems{ext}"))
        if matches:
            return matches[0]
    raise FileNotFoundError(f"Missing raw asset: {RAW / 'sheet_spirit_gems.*'}")


def remove_outer_black_bg(img: Image.Image, hard_thresh: int = 34, soft_thresh: int = 72) -> Image.Image:
    """Edge-seeded BFS flood-fill stopping cleanly at ornate gold rims."""
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()
    visited = bytearray(w * h)
    q: deque[tuple[int, int]] = deque()

    def try_seed(x: int, y: int) -> None:
        idx = y * w + x
        if visited[idx]:
            return
        r, g, b, _ = px[x, y]
        if max(r, g, b) <= hard_thresh:
            visited[idx] = 1
            q.append((x, y))

    for x in range(w):
        try_seed(x, 0)
        try_seed(x, h - 1)
    for y in range(h):
        try_seed(0, y)
        try_seed(w - 1, y)

    while q:
        x, y = q.popleft()
        px[x, y] = (0, 0, 0, 0)
        if x > 0:
            try_seed(x - 1, y)
        if x + 1 < w:
            try_seed(x + 1, y)
        if y > 0:
            try_seed(x, y - 1)
        if y + 1 < h:
            try_seed(x, y + 1)

    fringe: list[tuple[int, int, int]] = []
    for y in range(h):
        for x in range(w):
            if visited[y * w + x]:
                continue
            r, g, b, a = px[x, y]
            lum = max(r, g, b)
            if lum > soft_thresh:
                continue
            has_bg = (
                (x > 0 and visited[y * w + (x - 1)])
                or (x + 1 < w and visited[y * w + (x + 1)])
                or (y > 0 and visited[(y - 1) * w + x])
                or (y + 1 < h and visited[(y + 1) * w + x])
            )
            if has_bg:
                ratio = max(0.0, (lum - hard_thresh) / max(1, soft_thresh - hard_thresh))
                fringe.append((x, y, int(a * ratio)))

    for x, y, new_a in fringe:
        r, g, b, _ = px[x, y]
        px[x, y] = (r, g, b, new_a)

    return rgba


def trim_and_center(rgba: Image.Image, canvas_size: int = 256, max_content: int = 220) -> tuple[Image.Image, float]:
    alpha = rgba.getchannel("A")
    mask = alpha.point(lambda a: 255 if a > 80 else 0)
    bbox = mask.getbbox()
    if bbox is None:
        return Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0)), 0.0

    crop = rgba.crop(bbox)
    cw, ch = crop.size
    scale = min(max_content / max(1, cw), max_content / max(1, ch))
    nw, nh = max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))
    resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    ox = (canvas_size - nw) // 2
    oy = (canvas_size - nh) // 2
    canvas.paste(resized, (ox, oy), resized)
    return canvas, max(nw, nh) / canvas_size


def main() -> None:
    OUT_GEMS.mkdir(parents=True, exist_ok=True)
    src = find_raw_sheet()
    with Image.open(src) as im:
        rgba = im.convert("RGBA")
        w, h = rgba.size
        cols, rows = 2, 2
        print(f"Loaded {src.name}: {w}x{h}")
        for idx, name in enumerate(GEM_NAMES):
            col = idx % cols
            row = idx // cols
            x0 = int(round(col * w / cols))
            x1 = int(round((col + 1) * w / cols))
            y0 = int(round(row * h / rows))
            y1 = int(round((row + 1) * h / rows))
            cell = rgba.crop((x0, y0, x1, y1))
            cleaned = remove_outer_black_bg(cell)
            final_icon, fill = trim_and_center(cleaned, canvas_size=256, max_content=212)
            out = OUT_GEMS / name
            final_icon.save(out, format="PNG", optimize=True)
            print(f"[gem] {name}: cell=({x1-x0}x{y1-y0}) -> 256x256 fill={fill:.2f} ({out.stat().st_size // 1024} KB)")
    print("Done slicing 4 spirit gem icons.")


if __name__ == "__main__":
    main()
