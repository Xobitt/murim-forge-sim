from collections import deque
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "assets_raw"
OUT_ITEMS = ROOT / "public" / "assets" / "icons" / "items"
OUT_BG = ROOT / "public" / "assets" / "bg"

ITEM_NAMES = [
    "item_qi_pill.png",          # col 0, row 0
    "item_dragon_elixir.png",    # col 1, row 0
    "item_luck_elixir.png",      # col 2, row 0
    "item_merchant_elixir.png",  # col 0, row 1
    "item_stabilizer.png",       # col 1, row 1
    "item_relic_chest.png",      # col 2, row 1
]


def find_raw(stem: str) -> Path:
    for ext in (".png", ".jpg", ".jpeg", ".webp"):
        direct = RAW / f"{stem}{ext}"
        if direct.exists():
            return direct
        matches = list(RAW.rglob(f"{stem}{ext}"))
        if matches:
            return matches[0]
    raise FileNotFoundError(f"Missing raw asset: {RAW / (stem + '.*')}")


def remove_outer_black_bg(img: Image.Image, hard_thresh: int = 24, soft_thresh: int = 58) -> Image.Image:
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

    fringe = []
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


def drop_tiny_specks(rgba: Image.Image, min_ratio: float = 0.025) -> Image.Image:
    w, h = rgba.size
    px = rgba.load()
    seen = bytearray(w * h)
    comps: list[list[tuple[int, int]]] = []

    for y in range(h):
        for x in range(w):
            idx = y * w + x
            if seen[idx] or px[x, y][3] <= 40:
                continue
            q = deque([(x, y)])
            seen[idx] = 1
            pts = []
            while q:
                cx, cy = q.popleft()
                pts.append((cx, cy))
                for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                    if 0 <= nx < w and 0 <= ny < h:
                        nidx = ny * w + nx
                        if not seen[nidx] and px[nx, ny][3] > 40:
                            seen[nidx] = 1
                            q.append((nx, ny))
            comps.append(pts)

    if not comps:
        return rgba
    max_len = max(len(c) for c in comps)
    thresh = max(12, int(max_len * min_ratio))
    for c in comps:
        if len(c) < thresh:
            for cx, cy in c:
                px[cx, cy] = (0, 0, 0, 0)
    return rgba


def trim_and_center(rgba: Image.Image, canvas_size: int = 256, max_content: int = 224) -> Image.Image:
    alpha = rgba.getchannel("A")
    mask = alpha.point(lambda a: 255 if a > 70 else 0)
    bbox = mask.getbbox()
    if bbox is None:
        return Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    crop = rgba.crop(bbox)
    cw, ch = crop.size
    scale = min(max_content / max(1, cw), max_content / max(1, ch))
    nw, nh = max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))
    resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    canvas.paste(resized, ((canvas_size - nw) // 2, (canvas_size - nh) // 2), resized)
    return canvas


def main() -> None:
    OUT_ITEMS.mkdir(parents=True, exist_ok=True)
    OUT_BG.mkdir(parents=True, exist_ok=True)

    # 1. Slice 3x2 alchemy/items sheet
    sheet_path = find_raw("sheet_alchemy_items")
    with Image.open(sheet_path) as im:
        rgba = im.convert("RGBA")
        w, h = rgba.size
        cols, rows = 3, 2
        print(f"Loaded {sheet_path.name}: {w}x{h}")
        for idx, fname in enumerate(ITEM_NAMES):
            col = idx % cols
            row = idx // cols
            x0 = int(round(col * w / cols))
            x1 = int(round((col + 1) * w / cols))
            y0 = int(round(row * h / rows))
            y1 = int(round((row + 1) * h / rows))
            cell = rgba.crop((x0, y0, x1, y1))
            clean = drop_tiny_specks(remove_outer_black_bg(cell))
            out = trim_and_center(clean, 256, 224)
            dest = OUT_ITEMS / fname
            out.save(dest, optimize=True)
            print(f"  Saved {dest.name} ({out.size[0]}x{out.size[1]})")

    # 2. Optimize bg_altar.png to 1280x720
    try:
        altar_path = find_raw("bg_altar")
        with Image.open(altar_path) as im:
            rgb = im.convert("RGB")
            # Cover-crop to 16:9 then resize to 1280x720
            sw, sh = rgb.size
            target_ratio = 16 / 9
            if sw / sh > target_ratio:
                nw = int(sh * target_ratio)
                left = (sw - nw) // 2
                rgb = rgb.crop((left, 0, left + nw, sh))
            else:
                nh = int(sw / target_ratio)
                top = (sh - nh) // 2
                rgb = rgb.crop((0, top, sw, top + nh))
            rgb = rgb.resize((1280, 720), Image.Resampling.LANCZOS)
            dest_bg = OUT_BG / "bg_altar.png"
            rgb.save(dest_bg, optimize=True)
            print(f"  Saved {dest_bg.name} ({rgb.size[0]}x{rgb.size[1]})")
    except FileNotFoundError:
        print("  WARNING: bg_altar not found yet")


if __name__ == "__main__":
    main()
