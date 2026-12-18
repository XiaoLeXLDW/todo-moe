"""Rebuild Todo's approved launcher planes from the editable illustration and portrait masters."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import xml.etree.ElementTree as ET

from PIL import Image, ImageFilter


BRAND = Path(__file__).resolve().parents[2] / "apps/mobile/moe/brand"
SOURCE = BRAND / "v2"
ANDROID = "{http://schemas.android.com/apk/res/android}"


def pixels(path):
    with Image.open(path) as image:
        return image.convert("RGBA")


def place_sticker(source, spec, canvas, resolution, badge=False):
    image = pixels(source)
    opaque = image.getchannel("A").point(lambda a: 255 if a >= 128 else 0).getbbox()
    width, height = opaque[2] - opaque[0], opaque[3] - opaque[1]
    scale = spec["widthPx"] / width if badge else spec["longestPx"] / max(width, height)
    image = image.crop(spec["crop"]).convert("RGBa")
    w, h = math.floor(image.width * scale), math.floor(image.height * scale)
    dx, dy = (image.width - w / scale) / 2, (image.height - h / scale) / 2
    image = image.resize((w * resolution, h * resolution), Image.Resampling.LANCZOS,
                         box=(dx, dy, image.width - dx, image.height - dy)).convert("RGBA")
    if badge:
        if resolution == 1:
            box = image.getchannel("A").point(lambda a: 255 if a >= 128 else 0).getbbox()
            xy = spec["origin"]
            if [value + xy[i % 2] for i, value in enumerate(box)] != spec["stickerBounds"]:
                raise ValueError("Personal logo has moved outside its approved bounds")
        edge = spec["separator"]
        mask = image.getchannel("A").filter(ImageFilter.MaxFilter(2 * resolution + 1))
        mask = mask.filter(ImageFilter.GaussianBlur(edge["blurPx"] * resolution))
        offset = Image.new("L", image.size)
        offset.paste(mask.point(lambda a: round(a * edge["opacity"])), (0, edge["offsetYPx"] * resolution))
        separator = Image.new("RGBA", image.size, tuple(edge["rgb"]))
        separator.putalpha(offset)
        image = Image.alpha_composite(separator, image)
    canvas.alpha_composite(image, tuple(v * resolution for v in spec["origin"]))


def foreground(layout, resolution):
    side = layout["canvasPx"] * resolution
    image = Image.new("RGBA", (side, side))
    place_sticker(SOURCE / "checklist-2048.png", layout["main"], image, resolution)
    place_sticker(SOURCE / "personal-mascot-logo-1024.png", layout["badge"], image, resolution, badge=True)
    return image


def verify_safe_circle(image, layout):
    size = image.width
    radius = size * layout["safeRadiusDp"] / layout["canvasDp"]
    alpha = image.getchannel("A")
    for y in range(size):
        row = alpha.crop((0, y, size, y + 1)).getbbox()
        if row:
            dx = max(abs(row[0] + .5 - size / 2), abs(row[2] - .5 - size / 2))
            if dx ** 2 + (y + .5 - size / 2) ** 2 > radius ** 2:
                raise ValueError("Visible source artwork exceeds the 66dp safe circle")


def background(layout):
    # V1 quantized its 18–90dp gradient on a 1024px grid, then sampled it at xxxhdpi.
    bg = layout["background"]
    size = bg["sampleGrid"]
    start = size * bg["startDp"] / layout["canvasDp"]
    span = size * (bg["endDp"] - bg["startDp"]) / layout["canvasDp"]
    rows = []
    for y in range(size):
        t = min(1, max(0, (y - start) / span))
        rows.append(tuple(math.floor(a * (1 - t) + b * t + .5)
                          for a, b in zip(bg["top"], bg["bottom"])) + (255,))
    strip = Image.new("RGBA", (1, size))
    strip.putdata(rows)
    side = layout["canvasPx"]
    return strip.resize((side, side), Image.Resampling.NEAREST)


def vector_svg(source):
    root = ET.parse(source).getroot()
    side = root.attrib[ANDROID + "viewportWidth"]
    svg = ET.Element("svg", xmlns="http://www.w3.org/2000/svg", viewBox=f"0 0 {side} {side}")
    group = root.find("group")
    px, py, sx, sy = [group.attrib[ANDROID + key] for key in ("pivotX", "pivotY", "scaleX", "scaleY")]
    shapes = ET.SubElement(svg, "g", transform=f"translate({px} {py}) scale({sx} {sy}) translate(-{px} -{py})")
    for path in group.findall("path"):
        p = {k.removeprefix(ANDROID): v for k, v in path.attrib.items()}
        shape = ET.SubElement(shapes, "path", d=p["pathData"])
        for key in ("fill", "stroke"):
            color = p.get(key + "Color", "#00000000")
            shape.set(key, "none" if color[1:3] == "00" else "#" + color[-6:])
        for key, name in (("strokeWidth", "stroke-width"), ("strokeLineCap", "stroke-linecap"),
                          ("strokeLineJoin", "stroke-linejoin")):
            if key in p:
                shape.set(name, p[key])
    ET.indent(svg, space="  ")
    return ET.tostring(svg, encoding="unicode") + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--svg-only", action="store_true")
    args = parser.parse_args()
    layout = json.loads((SOURCE / "layout.json").read_text(encoding="utf-8"))
    mono = layout["monochrome"]
    vector = SOURCE / mono["vector"]
    (BRAND / "monochrome.svg").write_bytes(vector_svg(vector).encode("utf-8"))
    if args.svg_only:
        return
    for source, fingerprint in ((vector, mono["vectorSha256"]), (SOURCE / mono["coverage"], mono["coverageSha256"])):
        if hashlib.sha256(source.read_bytes()).hexdigest() != fingerprint:
            raise ValueError("Monochrome vector/coverage pair changed. Refresh the vector masters first.")
    size = layout["canvasPx"]
    coverage = Image.open(SOURCE / mono["coverage"]).convert("L")
    if coverage.size != (4 * size, 4 * size):
        raise ValueError("Expected 4x monochrome pixel coverage")
    themed = Image.new("RGBA", coverage.size, "white")
    themed.putalpha(coverage)
    themed = themed.resize((size, size), Image.Resampling.BOX)
    color = foreground(layout, 1)
    verify_safe_circle(themed, layout)
    verify_safe_circle(color, layout)
    themed.save(BRAND / "monochrome.png")
    color.save(BRAND / "foreground.png")
    bg = background(layout)
    bg.save(BRAND / "background.png")
    # About and the system splash share the launcher's central 72dp composition.
    hd = foreground(layout, 4)
    full = Image.alpha_composite(bg.resize(hd.size, Image.Resampling.BICUBIC), hd)
    inset = (layout["canvasDp"] - layout["visibleDp"]) * hd.width // (2 * layout["canvasDp"])
    viewport = (inset, inset, hd.width - inset, hd.height - inset)
    hd.crop(viewport).save(BRAND / "splash-icon.png")
    full.crop(viewport).resize((1024, 1024), Image.Resampling.LANCZOS).save(BRAND / "icon.png")


if __name__ == "__main__":
    main()
