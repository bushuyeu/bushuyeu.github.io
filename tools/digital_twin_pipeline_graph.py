"""Build the pipeline graph for digital-twin-capture.html: two inline SVGs, both top-down
(desk: three wide columns; tall: three narrow columns for phones).

    uv run --with pillow python tools/digital_twin_pipeline_graph.py > /tmp/graph.html
    (then paste it between <figure class="pg-figure"> and <figcaption> in digital-twin-capture.html)

Text is measured with the system font (SF Pro), so every label wraps inside its box; the script stops if one does not fit.
Colours come from the site's tokens (classes styled in the page's <style> block), so both themes work.
"""
from PIL import ImageFont

FONT = "/System/Library/Fonts/SFNS.ttf"
SLACK = 1.04  # browsers may set the font a little wider than Pillow measures
PAD_TOP, PAD_BOT, ROW_GAP = 10, 10, 34

# id: (step number or None, title, detail text, link, kind)
NODES = {
    "rec":    (1, "Recording", "An iPhone video with LiDAR depth and camera poses, graded by 9 capture checks", "#step-1", "step"),
    "vggt":   (None, "VGGT-1B", "Depth and cameras from 24 frames, fitted to the ARKit cameras", None, "sub"),
    "lidar":  (None, "LiDAR fusion", "The table plane and the object’s frame, in metres", None, "sub"),
    "masks":  (2, "Background removed", "rembg on each frame, kept where the object’s points land", "#step-2", "step"),
    "points": (3, "Shape and scale", "The object’s points in metres: height and footprint", "#step-3", "step"),
    "splats": (5, "Gaussian splats", "gsplat on the masked frames", "#step-5", "step"),
    "mesh":   (4, "Mesh and lid joint", "Poisson mesh; Claude marks the hinge and the lid", "#step-4", "step"),
    "mass":   (None, "Mass", "Claude estimates it from the views and the size", None, "claude"),
    "asset":  (6, "Physics check", "A USD asset with mass, inertia and the hinge; Isaac Sim tests it", "#step-6", "step"),
    "out":    (None, "Results", None, None, "out"),
}
OUT_LINKS = [("3D views below", "#pipeline"), ("VR headset", "/digital-twin-capture-vr"), ("Gallery", "#gallery")]

# rows top to bottom; columns 0 (left), 1 (middle), 2 (right); span = number of columns a box covers
GRID = [  # (node, row, column, span)
    ("rec", 1, 1, "wide"),
    ("vggt", 2, 0, 1), ("lidar", 2, 1, 1),
    ("masks", 3, 0, 1), ("points", 3, 1, 1),
    ("splats", 4, 0, 1), ("mesh", 4, 1, 1), ("mass", 4, 2, 1),
    ("out", 5, 0, 1), ("asset", 5, 1, 2),
]

MODES = {
    "desk": dict(W=760, col=228, t=14, d=13, lt=17, ld=16, pad=12, badge=26, corner=False, rec_w=400),
    "tall": dict(W=368, col=108, t=12, d=11, lt=15, ld=14, pad=8, badge=0, corner=True, rec_w=216),
}


def fonts(t, d):
    a = ImageFont.truetype(FONT, t)
    a.set_variation_by_name("Semibold")
    return a, ImageFont.truetype(FONT, d)


def wrap(text, font, width):
    lines, cur = [], ""
    for w in text.split():
        t = (cur + " " + w).strip()
        if font.getlength(t) * SLACK <= width or not cur:
            cur = t
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    for ln in lines:
        assert font.getlength(ln) * SLACK <= width, ln
    return lines


def build(name):
    m = MODES[name]
    ft, fd = fonts(m["t"], m["d"])
    W, cw = m["W"], m["col"]
    cg = (W - 3 * cw) / 2 if name == "desk" else 17
    x0 = 0 if name == "desk" else (W - 3 * cw - 2 * cg) / 2
    colx = [x0 + i * (cw + cg) for i in range(3)]
    boxes = {}
    for nid, row, col, span in GRID:
        if span == "wide":
            w = m["rec_w"]
            x = colx[col] + cw / 2 - w / 2
        else:
            w = cw * span + cg * (span - 1)
            x = colx[col]
        num, title, detail, link, kind = NODES[nid]
        inner = w - 2 * m["pad"]
        tl = wrap(title, ft, inner - (m["badge"] if num else 0))
        dl = [t for t, _ in OUT_LINKS] if kind == "out" else wrap(detail, fd, inner)
        shift = 3 if (num and m["corner"]) else 0
        h = PAD_TOP + shift + m["lt"] * len(tl) + 3 + m["ld"] * len(dl) + PAD_BOT
        boxes[nid] = dict(id=nid, row=row, x=x, w=w, h=h, t=tl, d=dl, num=num, link=link, kind=kind, shift=shift)
    rows = sorted({b["row"] for b in boxes.values()})
    y, cy = 10 if m["corner"] else 2, {}
    for r in rows:
        rh = max(b["h"] for b in boxes.values() if b["row"] == r)
        cy[r] = y + rh / 2
        y += rh + ROW_GAP
    for b in boxes.values():
        b["y"] = cy[b["row"]] - b["h"] / 2
    H = max(b["y"] + b["h"] for b in boxes.values()) + 4

    def top(b, dx=0):
        return b["x"] + b["w"] / 2 + dx, b["y"]

    def bot(b, dx=0):
        return b["x"] + b["w"] / 2 + dx, b["y"] + b["h"]

    def mid_x(b, side):
        return (b["x"] + b["w"] if side == "r" else b["x"]), b["y"] + b["h"] / 2

    def down(p, q):
        (x1, y1), (x2, y2) = p, q
        y2 -= 1.5
        if abs(x1 - x2) < 0.5:
            return f"M{x1:.1f},{y1:.1f} L{x2:.1f},{y2:.1f}"
        k = (y2 - y1) * 0.55
        return f"M{x1:.1f},{y1:.1f} C{x1:.1f},{y1 + k:.1f} {x2:.1f},{y2 - k:.1f} {x2:.1f},{y2:.1f}"

    def across(p, q):
        (x1, y1), (x2, y2) = p, q
        x2 += -1.5 if x2 > x1 else 1.5
        return f"M{x1:.1f},{y1:.1f} L{x2:.1f},{y1:.1f}"

    B = boxes
    off = B["rec"]["w"] * 0.3
    side = cw * 0.25
    asset_col1 = colx[1] + cw / 2 - B["asset"]["x"] - B["asset"]["w"] / 2     # dx of the middle column's centre
    asset_col2 = colx[2] + cw / 2 - B["asset"]["x"] - B["asset"]["w"] / 2     # dx of the right column's centre
    edges = [
        down(bot(B["rec"], -off), top(B["vggt"])),
        down(bot(B["rec"]), top(B["lidar"])),
        down(bot(B["vggt"], -side * 0.6), top(B["masks"], -side * 0.6)),
        down(bot(B["vggt"], side), top(B["points"], -side)),
        down(bot(B["lidar"], side * 0.4), top(B["points"], side * 0.4)),
        across(mid_x(B["masks"], "r"), mid_x(B["points"], "l")),
        down(bot(B["masks"], -side * 0.6), top(B["splats"], -side * 0.6)),
        down(bot(B["points"]), top(B["mesh"])),
        down(bot(B["points"], side), top(B["mass"])),
        down(bot(B["mesh"]), top(B["asset"], asset_col1)),
        down(bot(B["mass"]), top(B["asset"], asset_col2)),
        down(bot(B["splats"], -side * 0.6), top(B["out"], -side * 0.6)),
        across(mid_x(B["asset"], "l"), mid_x(B["out"], "r")),
    ]

    label = ("The pipeline: a phone recording goes through VGGT and LiDAR fusion and background removal to the object's "
             "points in metres, then to Gaussian splats, a mesh with a lid joint marked by Claude, a mass estimated by Claude, "
             "and a physics asset checked in Isaac Sim.")
    out = [f'<svg class="pg pg--{name}" viewBox="0 0 {W} {H:.0f}" width="{W}" height="{H:.0f}" aria-labelledby="pg-title-{name}">',
           f'<title id="pg-title-{name}">{label}</title>',
           f'<defs><marker id="pg-arrow-{name}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" '
           f'orient="auto-start-reverse"><path class="pg-arrowhead" d="M0,1 L9,5 L0,9 z"/></marker></defs>']
    for d in edges:
        out.append(f'<path class="pg-edge" d="{d}" marker-end="url(#pg-arrow-{name})"/>')
    ts, ds = f' style="font-size:{m["t"]}px"', f' style="font-size:{m["d"]}px"'
    for b in B.values():
        x, y, w, h = b["x"], b["y"], b["w"], b["h"]
        g = [f'<g class="pg-node pg-node--{b["kind"]}">',
             f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="9"/>']
        ty = y + PAD_TOP + b["shift"] + m["t"] - 1
        tx = x + m["pad"]
        tx2 = tx
        if b["num"] and m["corner"]:
            g.append(f'<circle class="pg-badge" cx="{x + 1:.1f}" cy="{y + 1:.1f}" r="8"/>'
                     f'<text class="pg-badge-n" x="{x + 1:.1f}" y="{y + 4.8:.1f}" text-anchor="middle">{b["num"]}</text>')
        elif b["num"]:
            r = 9.5
            g.append(f'<circle class="pg-badge" cx="{tx + r:.1f}" cy="{ty - 5:.1f}" r="{r}"/>'
                     f'<text class="pg-badge-n" x="{tx + r:.1f}" y="{ty - 1:.1f}" text-anchor="middle">{b["num"]}</text>')
            tx2 = tx + m["badge"]
        for i, ln in enumerate(b["t"]):
            g.append(f'<text class="pg-title"{ts} x="{tx2:.1f}" y="{ty + i * m["lt"]:.1f}">{ln}</text>')
        dy = ty + m["lt"] * (len(b["t"]) - 1) + 3 + m["ld"]
        for i, ln in enumerate(b["d"]):
            if b["kind"] == "out":
                g.append(f'<a href="{OUT_LINKS[i][1]}"><text class="pg-link"{ds} x="{tx:.1f}" y="{dy + i * m["ld"]:.1f}">{ln}</text></a>')
            else:
                g.append(f'<text class="pg-detail"{ds} x="{tx:.1f}" y="{dy + i * m["ld"]:.1f}">{ln}</text>')
        g.append("</g>")
        s = "".join(g)
        if b["link"]:
            s = f'<a href="{b["link"]}" class="pg-a" aria-label="Step {b["num"]}: {" ".join(b["t"])}">{s}</a>'
        out.append(s)
    out.append("</svg>")
    return "\n".join(out)


print(build("desk"))
print(build("tall"))
