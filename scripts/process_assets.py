from collections import deque
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "assets_raw"
OUT_BG = ROOT / "public" / "assets" / "bg"
OUT_PORTRAITS = ROOT / "public" / "assets" / "portraits"
OUT_ICONS = ROOT / "public" / "assets" / "icons"

BACKGROUNDS = ["bg_forge.png", "bg_shop.png"]
PORTRAITS = [
    "char_swordsman.png",
    "char_assassin.png",
    "char_cultivator.png",
    "char_general.png",
]
SHEETS = {
    "sheet_set_ironwolf.png": [
        "ironwolf_weapon.png",
        "ironwolf_helm.png",
        "ironwolf_armor.png",
        "ironwolf_boots.png",
        "ironwolf_ring.png",
        "ironwolf_amulet.png",
    ],
    "sheet_set_crimsonasura.png": [
        "crimsonasura_weapon.png",
        "crimsonasura_helm.png",
        "crimsonasura_armor.png",
        "crimsonasura_boots.png",
        "crimsonasura_ring.png",
        "crimsonasura_amulet.png",
    ],
    "sheet_materials.png": [
        "mat_iron_ore.png",
        "mat_jade_crystal.png",
        "mat_demon_core.png",
        "mat_enhance_stone.png",
        "mat_blueprint_scroll.png",
        "mat_phoenix_ingot.png",
    ],
}


def find_raw_file(name: str) -> Path:
    stem = Path(name).stem
    for ext in (".png", ".jpg", ".jpeg", ".webp"):
        direct = RAW / f"{stem}{ext}"
        if direct.exists():
            return direct
        matches = list(RAW.rglob(f"{stem}{ext}"))
        if matches:
            return matches[0]
    raise FileNotFoundError(f"Missing raw asset: {RAW / name}")


def remove_outer_black_bg(img: Image.Image, hard_thresh: int = 10, soft_thresh: int = 24) -> Image.Image:
    """Edge-seeded BFS flood-fill preserving dark iron/obsidian interiors."""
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

    # Flood-fill connected near-black background pixels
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

    # Single-pass soft alpha feather on dark fringe pixels bordering removed bg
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


def trim_and_center(rgba: Image.Image, canvas_size: int = 256, max_content: int = 212) -> tuple[Image.Image, float]:
    alpha = rgba.getchannel("A")
    # Ignore stray near-invisible speckles when computing bounding box
    mask = alpha.point(lambda a: 255 if a > 20 else 0)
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
    fill_ratio = max(nw, nh) / canvas_size
    return canvas, fill_ratio


def process_backgrounds() -> None:
    OUT_BG.mkdir(parents=True, exist_ok=True)
    for name in BACKGROUNDS:
        src = find_raw_file(name)
        with Image.open(src) as im:
            rgb = im.convert("RGB")
            if rgb.width > 1600:
                nh = int(round(rgb.height * (1600 / rgb.width)))
                rgb = rgb.resize((1600, nh), Image.Resampling.LANCZOS)
            out = OUT_BG / name
            rgb.save(out, format="PNG", optimize=True)
            print(f"[bg] {name}: {rgb.width}x{rgb.height} ({out.stat().st_size // 1024} KB)")


def process_portraits() -> None:
    OUT_PORTRAITS.mkdir(parents=True, exist_ok=True)
    for name in PORTRAITS:
        src = find_raw_file(name)
        with Image.open(src) as im:
            rgb = im.convert("RGB")
            # Center-crop to square if slightly non-1:1
            side = min(rgb.width, rgb.height)
            left = (rgb.width - side) // 2
            top = (rgb.height - side) // 2
            sq = rgb.crop((left, top, left + side, top + side))
            resized = sq.resize((512, 512), Image.Resampling.LANCZOS)
            out = OUT_PORTRAITS / name
            resized.save(out, format="PNG", optimize=True)
            print(f"[portrait] {name}: {resized.width}x{resized.height} ({out.stat().st_size // 1024} KB)")


def process_sheets() -> None:
    OUT_ICONS.mkdir(parents=True, exist_ok=True)
    for sheet_name, icon_names in SHEETS.items():
        src = find_raw_file(sheet_name)
        with Image.open(src) as im:
            rgba = im.convert("RGBA")
            w, h = rgba.size
            cols, rows = 3, 2
            for idx, icon_name in enumerate(icon_names):
                col = idx % cols
                row = idx // cols
                x0 = int(round(col * w / cols))
                x1 = int(round((col + 1) * w / cols))
                y0 = int(round(row * h / rows))
                y1 = int(round((row + 1) * h / rows))
                cell = rgba.crop((x0, y0, x1, y1))
                cleaned = remove_outer_black_bg(cell)
                final_icon, fill = trim_and_center(cleaned, canvas_size=256, max_content=212)
                out = OUT_ICONS / icon_name
                final_icon.save(out, format="PNG", optimize=True)
                print(
                    f"[icon] {icon_name}: cell=({x1-x0}x{y1-y0}) -> 256x256 "
                    f"fill={fill:.2f} ({out.stat().st_size // 1024} KB)"
                )


def main() -> None:
    process_backgrounds()
    process_portraits()
    process_sheets()
    print("Done processing all Murim Forge assets.")


if __name__ == "__main__":
    main()
