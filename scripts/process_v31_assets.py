from collections import deque
from pathlib import Path
from PIL import Image, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "assets_raw"
OUT_SETS = ROOT / "public" / "assets" / "icons" / "sets"
OUT_PORTRAITS = ROOT / "public" / "assets" / "portraits"
OUT_ICONS = ROOT / "public" / "assets" / "icons"

SLOTS = ["weapon", "helm", "armor", "boots", "ring", "amulet"]

EQUIPMENT_SHEETS = {
    "sheet_set_celestialdragon": "celestialdragon",
    "sheet_set_voidphantom": "voidphantom",
    "sheet_set_primordial": "primordial",
}

HERO_SHEETS = {
    "sheet_heroes_squad2": [
        "char_spearmaster.png",
        "char_rogue.png",
        "char_taoist.png",
        "char_guardian.png",
    ],
    "sheet_heroes_squad3": [
        "char_empress.png",
        "char_archer.png",
        "char_grandmaster.png",
        "char_dragonking.png",
    ],
}


def find_raw(stem: str) -> Path:
    for ext in (".png", ".jpg", ".jpeg", ".webp"):
        direct = RAW / f"{stem}{ext}"
        if direct.exists():
            return direct
        matches = list(RAW.rglob(f"{stem}{ext}"))
        if matches:
            return matches[0]
    raise FileNotFoundError(f"Missing raw asset: {RAW / (stem + '.*')}")


def remove_outer_black_bg(img: Image.Image, hard_thresh: int = 20, soft_thresh: int = 52) -> Image.Image:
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
    thresh = max(14, int(max_len * min_ratio))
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
    OUT_SETS.mkdir(parents=True, exist_ok=True)
    OUT_PORTRAITS.mkdir(parents=True, exist_ok=True)
    OUT_ICONS.mkdir(parents=True, exist_ok=True)

    # 1. Slice 3 equipment sheets (3x2 grid) -> 18 transparent PNGs
    for stem, set_id in EQUIPMENT_SHEETS.items():
        path = find_raw(stem)
        with Image.open(path) as im:
            rgba = im.convert("RGBA")
            w, h = rgba.size
            print(f"Loaded {path.name}: {w}x{h} -> {set_id}")
            for idx, slot in enumerate(SLOTS):
                col = idx % 3
                row = idx // 3
                x0 = int(round(col * w / 3))
                x1 = int(round((col + 1) * w / 3))
                y0 = int(round(row * h / 2))
                y1 = int(round((row + 1) * h / 2))
                cell = rgba.crop((x0, y0, x1, y1))
                clean = drop_tiny_specks(remove_outer_black_bg(cell))
                out = trim_and_center(clean, 256, 224)
                dest = OUT_SETS / f"{set_id}_{slot}.png"
                out.save(dest, optimize=True)
                print(f"  Saved {dest.name}")

    # 2. Slice 2 hero portrait sheets (2x2 grid) -> 8 portraits (512x512)
    for stem, names in HERO_SHEETS.items():
        try:
            path = find_raw(stem)
        except FileNotFoundError:
            print(f"  SKIPPING {stem}: not downloaded yet")
            continue
        with Image.open(path) as im:
            rgb = im.convert("RGB")
            w, h = rgb.size
            print(f"Loaded {path.name}: {w}x{h}")
            for idx, fname in enumerate(names):
                col = idx % 2
                row = idx // 2
                x0 = int(round(col * w / 2))
                x1 = int(round((col + 1) * w / 2))
                y0 = int(round(row * h / 2))
                y1 = int(round((row + 1) * h / 2))
                cell = rgb.crop((x0, y0, x1, y1)).resize((512, 512), Image.Resampling.LANCZOS)
                dest = OUT_PORTRAITS / fname
                cell.save(dest, optimize=True)
                print(f"  Saved {dest.name}")

    # 3. Synthesize crisp T4/T5 material icons from high-res Flow gems/relics so all 8 mats have unique art
    cd_amulet = Image.open(OUT_SETS / "celestialdragon_amulet.png").convert("RGBA")
    scale_glow = ImageEnhance.Color(cd_amulet).enhance(1.35)
    scale_glow.filter(ImageFilter.UnsharpMask(radius=1.2, percent=120)).save(OUT_ICONS / "mat_dragon_scale.png", optimize=True)

    ps_amulet = Image.open(OUT_SETS / "primordial_amulet.png").convert("RGBA")
    ess_glow = ImageEnhance.Brightness(ImageEnhance.Color(ps_amulet).enhance(1.3)).enhance(1.12)
    ess_glow.filter(ImageFilter.UnsharpMask(radius=1.2, percent=120)).save(OUT_ICONS / "mat_celestial_essence.png", optimize=True)
    print("  Saved mat_dragon_scale.png & mat_celestial_essence.png")


if __name__ == "__main__":
    main()
