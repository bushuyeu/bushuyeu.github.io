"""Build the pipeline graph (two inline SVGs: wide for desktop, tall for phones) for digital-twin-capture.html.

    uv run --with pillow python tools/digital_twin_pipeline_graph.py > /tmp/graph.html   (then paste between <figure class="pg-figure"> and <figcaption> in digital-twin-capture.html)

Text is measured with the system font (SF Pro), so every label wraps inside its box.
Colours come from the site's tokens (classes styled in the page's <style> block), so both themes work.
"""
from PIL import ImageFont

FONT = "/System/Library/Fonts/SFNS.ttf"
PAD_TOP, PAD_BOT = 10, 10


def fonts(t, d):
    a = ImageFont.truetype(FONT, t)
    a.set_variation_by_name("Semibold")
    return a, ImageFont.truetype(FONT, d)


# wide: badge inline before the title; compact (phones): smaller text, badge on the box's top-left corner
MODES = {False: dict(f=fonts(13, 12), lt=16, ld=15, pad=10, badge=24, ts=13, ds=12),
         True: dict(f=fonts(12, 11), lt=15, ld=14, pad=8, badge=0, ts=12, ds=11)}
SLACK = 1.04  # browsers may set the font a little wider than PIL measures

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
EDGES = [("rec", "vggt"), ("rec", "lidar"), ("vggt", "masks"), ("vggt", "points"), ("lidar", "points"),
         ("masks", "points"), ("masks", "splats"), ("points", "mesh"), ("points", "mass"),
         ("mesh", "asset"), ("mass", "asset"), ("asset", "out"), ("splats", "out")]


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
    return lines


def box(nid, x, w, compact=False):
    m = MODES[compact]
    ft, fd = m["f"]
    PAD_X, BADGE, LH_T, LH_D = m["pad"], m["badge"], m["lt"], m["ld"]
    num, title, detail, link, kind = NODES[nid]
    inner = w - 2 * PAD_X
    t_lines = wrap(title, ft, inner - (BADGE if num else 0))
    if kind == "out":
        d_lines = [t for t, _ in OUT_LINKS]
    else:
        d_lines = wrap(detail, fd, inner)
    for ln in t_lines:
        assert ft.getlength(ln) * SLACK <= inner - (BADGE if num else 0), (nid, ln)
    for ln in d_lines:
        assert fd.getlength(ln) * SLACK <= inner, (nid, ln)
    h = PAD_TOP + LH_T * len(t_lines) + 3 + LH_D * len(d_lines) + PAD_BOT
    return {"compact": compact, "id": nid, "x": x, "w": w, "h": h, "t": t_lines, "d": d_lines, "num": num, "link": link, "kind": kind}


def place(layout, compact=False):
    """layout: list of (node id, x, width, cy) -> boxes with y set so that the box is centred on cy."""
    bs = {}
    for nid, x, w, cy in layout:
        b = box(nid, x, w, compact)
        b["y"] = cy - b["h"] / 2
        bs[nid] = b
    return bs


def node_svg(b):
    m = MODES[b["compact"]]
    PAD_X, BADGE, LH_T, LH_D = m["pad"], m["badge"], m["lt"], m["ld"]
    x, y, w, h = b["x"], b["y"], b["w"], b["h"]
    out = [f'<g class="pg-node pg-node--{b["kind"]}">',
           f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="9"/>']
    ty = y + PAD_TOP + m["ts"] - 1
    tx = x + PAD_X
    sz = f' style="font-size:{m["ts"]}px"'
    dsz = f' style="font-size:{m["ds"]}px"'
    if b["num"] and b["compact"]:
        out.append(f'<circle class="pg-badge" cx="{x + 1:.1f}" cy="{y + 1:.1f}" r="8"/>'
                   f'<text class="pg-badge-n" x="{x + 1:.1f}" y="{y + 4.8:.1f}" text-anchor="middle">{b["num"]}</text>')
        tx2 = tx
        ty += 3
    elif b["num"]:
        out.append(f'<circle class="pg-badge" cx="{tx + 9:.1f}" cy="{ty - 4.5:.1f}" r="9"/>'
                   f'<text class="pg-badge-n" x="{tx + 9:.1f}" y="{ty - 0.5:.1f}" text-anchor="middle">{b["num"]}</text>')
        tx2 = tx + BADGE
    else:
        tx2 = tx
    for i, ln in enumerate(b["t"]):
        out.append(f'<text class="pg-title"{sz} x="{tx2:.1f}" y="{ty + i * LH_T:.1f}">{ln}</text>')
    dy = ty + LH_T * (len(b["t"]) - 1) + 3 + LH_D
    for i, ln in enumerate(b["d"]):
        if b["kind"] == "out":
            href = OUT_LINKS[i][1]
            out.append(f'<a href="{href}"><text class="pg-link"{dsz} x="{tx:.1f}" y="{dy + i * LH_D:.1f}">{ln}</text></a>')
        else:
            out.append(f'<text class="pg-detail"{dsz} x="{tx:.1f}" y="{dy + i * LH_D:.1f}">{ln}</text>')
    out.append("</g>")
    g = "".join(out)
    if b["link"]:
        g = f'<a href="{b["link"]}" class="pg-a" aria-label="Step {b["num"]}: {" ".join(b["t"])}">{g}</a>'
    return g


def svg(bs, edge_paths, W, H, aid, label):
    parts = [f'<svg class="pg pg--{aid}" viewBox="0 0 {W} {H:.0f}" width="{W}" height="{H:.0f}" '
             f'aria-labelledby="pg-title-{aid}">',
             f'<title id="pg-title-{aid}">{label}</title>',
             f'<defs><marker id="pg-arrow-{aid}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" '
             f'orient="auto-start-reverse"><path class="pg-arrowhead" d="M0,1 L9,5 L0,9 z"/></marker></defs>']
    for d in edge_paths:
        parts.append(f'<path class="pg-edge" d="{d}" marker-end="url(#pg-arrow-{aid})"/>')
    for b in bs.values():
        parts.append(node_svg(b))
    parts.append("</svg>")
    return "\n".join(parts)


def R(b):  # right middle
    return b["x"] + b["w"], b["y"] + b["h"] / 2


def L(b):
    return b["x"], b["y"] + b["h"] / 2


def T(b, dx=0):
    return b["x"] + b["w"] / 2 + dx, b["y"]


def B(b, dx=0):
    return b["x"] + b["w"] / 2 + dx, b["y"] + b["h"]


def hcurve(p, q):
    (x1, y1), (x2, y2) = p, q
    x2 -= 1.5
    if abs(y1 - y2) < 0.5:
        return f"M{x1:.1f},{y1:.1f} L{x2:.1f},{y2:.1f}"
    k = (x2 - x1) * 0.55
    return f"M{x1:.1f},{y1:.1f} C{x1 + k:.1f},{y1:.1f} {x2 - k:.1f},{y2:.1f} {x2:.1f},{y2:.1f}"


def vcurve(p, q):
    (x1, y1), (x2, y2) = p, q
    y2 -= 1.5
    if abs(x1 - x2) < 0.5:
        return f"M{x1:.1f},{y1:.1f} L{x2:.1f},{y2:.1f}"
    k = (y2 - y1) * 0.55
    return f"M{x1:.1f},{y1:.1f} C{x1:.1f},{y1 + k:.1f} {x2:.1f},{y2 - k:.1f} {x2:.1f},{y2:.1f}"


# ---- wide: six columns left to right, three rows
W = 904
widths = [128, 124, 148, 140, 138, 110]
gap = (W - sum(widths)) / 5
xs = [sum(widths[:i]) + gap * i for i in range(6)]
ROW = {"top": 58, "mid": 178, "bot": 298}
wide = place([
    ("rec", xs[0], widths[0], ROW["mid"]),
    ("vggt", xs[1], widths[1], ROW["top"]), ("lidar", xs[1], widths[1], ROW["bot"]),
    ("masks", xs[2], widths[2], ROW["top"]), ("points", xs[2], widths[2], ROW["mid"] + 10),
    ("splats", xs[3], widths[3], ROW["top"]), ("mesh", xs[3], widths[3], ROW["mid"] + 10), ("mass", xs[3], widths[3], ROW["bot"]),
    ("asset", xs[4], widths[4], ROW["mid"] + 40),
    ("out", xs[5], widths[5], ROW["mid"] + 40),
])
Hw = max(b["y"] + b["h"] for b in wide.values()) + 4
top_w = min(b["y"] for b in wide.values())
assert top_w >= 2, top_w
we = []
for s, t in EDGES:
    a, b = wide[s], wide[t]
    if (s, t) == ("masks", "points"):
        we.append(vcurve(B(a), T(b)))
    elif (s, t) == ("splats", "out"):           # over the physics box, then down into the results box
        x1, y1 = R(a)
        x2, y2 = T(b)
        y2 -= 1.5
        we.append(f"M{x1:.1f},{y1:.1f} L{x2 - 18:.1f},{y1:.1f} Q{x2:.1f},{y1:.1f} {x2:.1f},{y1 + 18:.1f} L{x2:.1f},{y2:.1f}")
    else:
        we.append(hcurve(R(a), L(b)))

# ---- tall: rows top to bottom, three columns
Wt = 368
cw, cg = 108, 17
cx = [9, 9 + cw + cg, 9 + 2 * (cw + cg)]
wideW = 216
wx = (Wt - wideW) / 2
rows = {}
tall_layout = [("rec", wx, wideW, 1), ("vggt", cx[0], cw, 2), ("lidar", cx[2], cw, 2),
               ("masks", cx[0], cw, 3), ("points", cx[1], cw, 3),
               ("splats", cx[0], cw, 4), ("mesh", cx[1], cw, 4), ("mass", cx[2], cw, 4),
               ("asset", wx, wideW, 5), ("out", wx + 18, wideW - 36, 6)]
hs = {}
for nid, x, w, r in tall_layout:
    hs[r] = max(hs.get(r, 0), box(nid, x, w, True)["h"] + 3)
cy, y = {}, 10
for r in sorted(hs):
    cy[r] = y + hs[r] / 2
    y += hs[r] + 34
tall = place([(nid, x, w, cy[r]) for nid, x, w, r in tall_layout], True)
Ht = max(b["y"] + b["h"] for b in tall.values()) + 4
te = []
for s, t in EDGES:
    a, b = tall[s], tall[t]
    if (s, t) == ("masks", "points"):
        te.append(hcurve(R(a), L(b)))
    elif (s, t) == ("splats", "out"):           # down the left side, then right into the results box
        x1, y1 = B(a, -30)
        x2, y2 = L(b)
        x2 -= 1.5
        te.append(f"M{x1:.1f},{y1:.1f} L{x1:.1f},{y2 - 14:.1f} Q{x1:.1f},{y2:.1f} {x1 + 14:.1f},{y2:.1f} L{x2:.1f},{y2:.1f}")
    elif t in ("asset",):
        te.append(vcurve(B(a), T(b, -40 if s == "mesh" else 40)))
    elif (s, t) in (("rec", "vggt"), ("rec", "lidar")):
        te.append(vcurve(B(a, -60 if t == "vggt" else 60), T(b)))
    else:
        te.append(vcurve(B(a), T(b)))

LABEL = ("The pipeline: a phone recording goes through background removal, VGGT and LiDAR fusion to the object's points "
         "in metres, then to a mesh with a lid joint marked by Claude, Gaussian splats, a mass estimate by Claude, "
         "and a physics asset checked in Isaac Sim.")
print(svg(wide, we, W, Hw, "wide", LABEL))
print(svg(tall, te, Wt, Ht, "tall", LABEL))
