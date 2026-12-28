"""Convert all PNG assets under public/assets/ to WebP (quality=85, method=6).

Keeps assets_raw/ untouched and deletes duplicate .png files inside public/assets/
only after verifying the generated .webp file exists and is non-empty.
"""
from pathlib import Path
from PIL import Image, features

ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT / "public" / "assets"


def main() -> None:
    if not features.check("webp"):
        raise RuntimeError("Pillow does not have WebP encoder support in this environment.")

    png_files = sorted(ASSETS_DIR.rglob("*.png"))
    if not png_files:
        print("No .png files found in", ASSETS_DIR)
        return

    before_bytes = 0
    after_bytes = 0
    converted = 0

    for png_path in png_files:
        webp_path = png_path.with_suffix(".webp")
        size_before = png_path.stat().st_size
        before_bytes += size_before

        with Image.open(png_path) as img:
            has_alpha = img.mode in ("RGBA", "LA") or (
                img.mode == "P" and "transparency" in img.info
            )
            save_img = img.convert("RGBA") if has_alpha else img.convert("RGB")
            save_img.save(webp_path, format="WEBP", quality=85, method=6)

        if not webp_path.exists() or webp_path.stat().st_size == 0:
            raise RuntimeError(f"Failed to produce valid WebP for {png_path}")

        size_after = webp_path.stat().st_size
        after_bytes += size_after
        converted += 1
        png_path.unlink()

    saved_bytes = before_bytes - after_bytes
    pct = (saved_bytes / before_bytes * 100.0) if before_bytes > 0 else 0.0
    print(f"Converted: {converted} files")
    print(f"Before (PNG):  {before_bytes:,} bytes ({before_bytes / (1024 * 1024):.2f} MB)")
    print(f"After (WebP):  {after_bytes:,} bytes ({after_bytes / (1024 * 1024):.2f} MB)")
    print(f"Saved:         {saved_bytes:,} bytes ({pct:.1f}%)")


if __name__ == "__main__":
    main()
