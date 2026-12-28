"""
Slice 3 2x2 enemy sheets (or fallback individual files) in assets_raw/enemies/
and export optimized 512x512 WebP assets to:
  - public/assets/enemies/<name>.webp  (11 enemy portraits, aspect-safe centered square)
  - public/assets/icons/skill_book.webp (transparent RGBA icon, trimmed & centered)

Usage:
  python scripts/slice_enemies.py
"""
from collections import deque
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
RAW_ENEMIES = ROOT / "assets_raw" / "enemies"
OUT_ENEMIES = ROOT / "public" / "assets" / "enemies"
OUT_ICONS = ROOT / "public" / "assets" / "icons"

TARGET_SIZE = 512
WEBP_QUALITY = 85
WEBP_METHOD = 6
EXTS = (".png", ".jpg", ".jpeg", ".webp")

# (sheet_stem, [(col, row, output_stem, is_icon)])
SHEET_LAYOUTS: list[tuple[str, list[tuple[int, int, str, bool]]]] = [
    (
        "sheet_enemies_bosses1",
        [
            (0, 0, "boss_crypt_iron", False),
            (1, 0, "boss_jade_pagoda", False),
            (0, 1, "boss_asura_abyss", False),
            (1, 1, "boss_dragon_sanctum", False),
        ],
    ),
    (
        "sheet_enemies_overlords",
        [
            (0, 0, "boss_sovereign_void", False),
            (1, 0, "boss_tian_mo", False),
            (0, 1, "mob_void_warden", False),
            (1, 1, "mob_jade_golem", False),
        ],
    ),
    (
        "sheet_enemies_mobs",
        [
            (0, 0, "mob_iron_guard", False),
            (1, 0, "mob_mist_assassin", False),
            (0, 1, "mob_blood_hexer", False),
            (1, 1, "skill_book", True),
        ],
    ),
]


def find_file(directory: Path, stem: str) -> Path | None:
    for ext in EXTS:
        cand = directory / f"{stem}{ext}"
        if cand.exists():
            return cand
    return None


def crop_quadrant(img: Image.Image, col: int, row: int, trim_ratio: float = 0.025) -> Image.Image:
    """Crop one quadrant of a 2x2 grid with safe inner margin trim (~2.5%) to prevent bleed."""
    w, h = img.size
    half_w = w / 2.0
    half_h = h / 2.0
    x0 = col * half_w
    y0 = row * half_h
    x1 = (col + 1) * half_w
    y1 = (row + 1) * half_h

    mx = half_w * trim_ratio
    my = half_h * trim_ratio
    box = (
        int(round(x0 + mx)),
        int(round(y0 + my)),
        int(round(x1 - mx)),
        int(round(y1 - my)),
    )
    return img.crop(box)


def find_non_black_bbox(rgb: Image.Image, threshold: int = 16) -> tuple[int, int, int, int] | None:
    """Find bounding box of pixels brighter than threshold on black background."""
    gray = rgb.convert("L")
    mask = gray.point(lambda v: 255 if v > threshold else 0)
    return mask.getbbox()


def format_portrait_square(quad: Image.Image, size: int = TARGET_SIZE) -> Image.Image:
    """
    Preserve exact 1:1 aspect ratio without horizontal stretching (handles 16:9 sheets cleanly):
    1) Detect non-black subject bounding box.
    2) Pad symmetrically into a square with ~4% breathing margin on pure black.
    3) Resize smoothly with Image.LANCZOS to 512x512.
    """
    rgb = quad.convert("RGB")
    bbox = find_non_black_bbox(rgb, threshold=14)
    if bbox:
        cropped = rgb.crop(bbox)
    else:
        cropped = rgb

    cw, ch = cropped.size
    side = int(round(max(cw, ch) * 1.08))
    canvas = Image.new("RGB", (side, side), (0, 0, 0))
    ox = (side - cw) // 2
    oy = (side - ch) // 2
    canvas.paste(cropped, (ox, oy))
    return canvas.resize((size, size), Image.Resampling.LANCZOS)


def remove_outer_black_bg(img: Image.Image, hard_thresh: int = 18, soft_thresh: int = 44) -> Image.Image:
    """Edge-seeded BFS black-background removal preserving dark leather/metal interiors and soft aura."""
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

    # Feather immediate boundary pixels next to cleared background for smooth anti-aliased edges
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            if visited[y * w + x]:
                continue
            r, g, b, a = px[x, y]
            lum = max(r, g, b)
            if lum < soft_thresh and (
                visited[y * w + (x - 1)]
                or visited[y * w + (x + 1)]
                or visited[(y - 1) * w + x]
                or visited[(y + 1) * w + x]
            ):
                ratio = max(0.0, (lum - hard_thresh) / float(soft_thresh - hard_thresh))
                px[x, y] = (r, g, b, int(round(a * ratio)))

    return rgba


def format_icon_rgba(quad: Image.Image, size: int = TARGET_SIZE) -> Image.Image:
    """Remove black background, auto-trim, and center on transparent 512x512 square canvas."""
    cleaned = remove_outer_black_bg(quad)
    alpha = cleaned.getchannel("A")
    bbox = alpha.point(lambda v: 255 if v > 12 else 0).getbbox()
    trimmed = cleaned.crop(bbox) if bbox else cleaned

    tw, th = trimmed.size
    inner_max = int(round(size * 0.88))
    scale = inner_max / float(max(tw, th))
    nw = max(1, int(round(tw * scale)))
    nh = max(1, int(round(th * scale)))
    resized = trimmed.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.paste(resized, ((size - nw) // 2, (size - nh) // 2), resized)
    return canvas


def main() -> None:
    OUT_ENEMIES.mkdir(parents=True, exist_ok=True)
    OUT_ICONS.mkdir(parents=True, exist_ok=True)

    outputs: list[tuple[Path, tuple[int, int], int]] = []
    processed_stems: set[str] = set()

    for sheet_stem, slots in SHEET_LAYOUTS:
        sheet_path = find_file(RAW_ENEMIES, sheet_stem)
        if sheet_path is None:
            print(f"[SKIP] Sheet not found: {RAW_ENEMIES / (sheet_stem + '.*')}")
            continue
        with Image.open(sheet_path) as sheet:
            print(f"[SHEET] {sheet_path.name} ({sheet.size[0]}x{sheet.size[1]})")
            for col, row, out_stem, is_icon in slots:
                quad = crop_quadrant(sheet, col, row, trim_ratio=0.025)
                if is_icon:
                    final_img = format_icon_rgba(quad, TARGET_SIZE)
                    out_path = OUT_ICONS / f"{out_stem}.webp"
                else:
                    final_img = format_portrait_square(quad, TARGET_SIZE)
                    out_path = OUT_ENEMIES / f"{out_stem}.webp"
                final_img.save(out_path, format="WEBP", quality=WEBP_QUALITY, method=WEBP_METHOD)
                outputs.append((out_path, final_img.size, out_path.stat().st_size))
                processed_stems.add(out_stem)

    # Fallback: check individual enemy files if any expected stem wasn't produced from a sheet
    for _, slots in SHEET_LAYOUTS:
        for _, _, out_stem, is_icon in slots:
            if out_stem in processed_stems:
                continue
            indiv_stem = "icon_skill_book" if is_icon else out_stem
            indiv_path = find_file(RAW_ENEMIES, indiv_stem) or find_file(RAW_ENEMIES, out_stem)
            if indiv_path is None:
                print(f"[WARN] Missing both sheet and individual file for: {out_stem}")
                continue
            with Image.open(indiv_path) as img:
                if is_icon:
                    final_img = format_icon_rgba(img, TARGET_SIZE)
                    out_path = OUT_ICONS / f"{out_stem}.webp"
                else:
                    final_img = format_portrait_square(img, TARGET_SIZE)
                    out_path = OUT_ENEMIES / f"{out_stem}.webp"
                final_img.save(out_path, format="WEBP", quality=WEBP_QUALITY, method=WEBP_METHOD)
                outputs.append((out_path, final_img.size, out_path.stat().st_size))
                processed_stems.add(out_stem)

    print("\n=== GENERATED WEBP ASSETS ===")
    total_bytes = 0
    for path, (w, h), sz in outputs:
        total_bytes += sz
        rel = path.relative_to(ROOT).as_posix()
        print(f"  {rel:<44} {w}x{h}  {sz / 1024:6.2f} KB")
    print(f"Total: {len(outputs)} files | {total_bytes / 1024:.2f} KB ({total_bytes / (1024 * 1024):.3f} MB)")


if __name__ == "__main__":
    main()
