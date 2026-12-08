"""Build the pipeline graph for digital-twin-capture.html: two inline SVGs, both top-down
(desk: three wide columns; tall: three narrow columns for phones). The five numbered steps run straight down the
middle column; the helpers (LiDAR fusion, VGGT, mass) and the results sit beside them.

    uv run --with pillow python tools/digital_twin_pipeline_graph.py > /tmp/graph.html
    (then paste it between <figure class="pg-figure"> and <figcaption> in digital-twin-capture.html)

The arrows follow the capture app's data flow (haw-ai-i/heco, digital-twins/capture-app), checked 2026-12-07:
  lidar_pass.py    recording (LiDAR depth, ARKit poses)              -> frame.json (table plane, object frame)
  vggt_pass.py     recording (frames, ARKit poses) + frame.json       -> 24 keyframes, rembg masks on them,
                                                                         object_points.ply, Poisson mesh, keyframes.npz
  splat_pass.py    recording (frames, ARKit poses) + object points    -> masks (rembg on each frame, kept where the
                                                                         object points project), splats
  joints.py        keyframe views (Claude) + keyframes.npz + mesh     -> joint.json (hinge, lid cut)
  mass.py          keyframe views (Claude) + mesh size                -> mass estimate
  physics.py       mesh + joint.json + mass                           -> USD asset, Isaac Sim gate, clip
  web_export.py / vr_serve.py: mesh split by the joint + splats      -> 3D views on the page, VR headset
Text is measured with the system font (SF Pro), so every label wraps inside its box; the script stops if one does not fit.
Colours come from the site's tokens (classes styled in the page's <style> block), so both themes work.
"""
from PIL import ImageFont

FONT = "/System/Library/Fonts/SFNS.ttf"
SLACK = 1.07  # browsers may set the font a little wider than Pillow measures
PAD_TOP, PAD_BOT, ROW_GAP = 10, 10, 34

# id: (step number or None, title, detail text, link, kind)
NODES = {
    "rec":    (1, "Recording", "An iPhone video with LiDAR depth and ARKit camera poses, graded by 9 capture checks", "#step-1", "step"),
    "lidar":  (None, "LiDAR fusion", "The table plane and the object’s frame, in meters", "#step-2", "sub"),
    "vggt":   (None, "VGGT-1B", "Depth and cameras for 24 frames, fitted to the ARKit cameras; rembg keeps the object’s pixels", "#step-2", "sub"),
    "points": (2, "Shape and scale", "The object’s points in meters: height and footprint", "#step-2", "step"),
    "splats": (3, "Gaussian splats", "gsplat on the whole frames and ARKit cameras; the object is cut out with masks afterwards", "#step-3", "step"),
    "mass":   (None, "Mass", "Entered with the upload; if not, Claude Fable estimates it from 4 views and the object’s size", "#step-5", "claude"),
    "mesh":   (4, "Mesh and lid joint", "A visual hull from the masks, colored from the photos; Claude marks the hinge and the lid on 4 views", "#step-4", "step"),
    "asset":  (5, "Physics check", "Mesh, joint and mass as a USD asset; Isaac Sim tests it", "#step-5", "step"),
    "out":    (None, "Results", None, None, "out"),
}
OUT_LINKS = [("3D views below", "#pipeline"), ("VR headset", "/digital-twin-capture-vr")]
LANE_LABEL = "whole frames and ARKit cameras"

# rows top to bottom; columns 0 (left), 1 (middle), 2 (right)
GRID = [  # (node, row, column, wide): steps 1-5 in the middle column
    ("rec", 1, 1, True),
    ("lidar", 2, 0, False), ("vggt", 2, 2, False),
    ("points", 3, 1, False),
    ("splats", 4, 1, False), ("mass", 4, 2, False),
    ("mesh", 5, 1, False),
    ("out", 6, 0, False), ("asset", 6, 1, False),
]

MODES = {
    "desk": dict(W=760, x0=30, lane=17, col=218, t=14, d=13, lt=17, ld=16, pad=12, badge=26, corner=False, rec_w=420, lab=11),
    "tall": dict(W=368, x0=27, lane=15, col=104, t=12, d=11, lt=15, ld=14, pad=8, badge=0, corner=True, rec_w=230, lab=9.5),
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
    W, cw, x0 = m["W"], m["col"], m["x0"]
    cg = (W - x0 - 3 * cw) / 2
    colx = [x0 + i * (cw + cg) for i in range(3)]
    boxes = {}
    for nid, row, col, wide in GRID:
        w = m["rec_w"] if wide else cw
        x = colx[col] + cw / 2 - w / 2
        num, title, detail, link, kind = NODES[nid]
        inner = w - 2 * m["pad"]
        tag = f"step {link[-1]}" if (link and not num) else None
        tag_line = bool(tag) and m["corner"]          # phones: the tag gets a line of its own under the text
        tag_w = fd.getlength(tag) * SLACK + 8 if (tag and not tag_line) else 0
        tl = wrap(title, ft, inner - (m["badge"] if num else 0) - tag_w)
        dl = [t for t, _ in OUT_LINKS] if kind == "out" else wrap(detail, fd, inner)
        shift = 3 if (num and m["corner"]) else 0
        h = PAD_TOP + shift + m["lt"] * len(tl) + 3 + m["ld"] * (len(dl) + tag_line) + PAD_BOT
        boxes[nid] = dict(id=nid, row=row, x=x, w=w, h=h, t=tl, d=dl, num=num, link=link, kind=kind, shift=shift, tag=tag, tag_line=tag_line)
    y, cy = 10 if m["corner"] else 2, {}
    for r in sorted({b["row"] for b in boxes.values()}):
        rh = max(b["h"] for b in boxes.values() if b["row"] == r)
        cy[r] = y + rh / 2
        y += rh + ROW_GAP
    for b in boxes.values():
        b["y"] = cy[b["row"]] - b["h"] / 2
    H = max(b["y"] + b["h"] for b in boxes.values()) + 4
    B = boxes

    def top(b, dx=0):
        return b["x"] + b["w"] / 2 + dx, b["y"]

    def bot(b, dx=0):
        return b["x"] + b["w"] / 2 + dx, b["y"] + b["h"]

    def ym(b):
        return b["y"] + b["h"] / 2

    def down(p, q):
        (x1, y1), (x2, y2) = p, q
        y2 -= 1.5
        if abs(x1 - x2) < 0.5:
            return f"M{x1:.1f},{y1:.1f} L{x2:.1f},{y2:.1f}"
        k = (y2 - y1) * 0.55
        return f"M{x1:.1f},{y1:.1f} C{x1:.1f},{y1 + k:.1f} {x2:.1f},{y2 - k:.1f} {x2:.1f},{y2:.1f}"

    def down_then_side(p, b, r=10):
        """Straight down from p, then turn into the side of box b that faces p."""
        x1, y1 = p
        yy = ym(b)
        if x1 < b["x"]:
            x2, s = b["x"] - 1.5, 1
        else:
            x2, s = b["x"] + b["w"] + 1.5, -1
        return f"M{x1:.1f},{y1:.1f} L{x1:.1f},{yy - r:.1f} Q{x1:.1f},{yy:.1f} {x1 + s * r:.1f},{yy:.1f} L{x2:.1f},{yy:.1f}"

    side = cw * 0.25
    gap = (colx[2] - (colx[1] + cw))                     # between the middle and the right column
    xg = colx[1] + cw + gap / 2
    rr = max(3.0, min(9.0, gap / 2 - 2))

    def side_down(b, fy, xt, bt, r=9, left=True):
        """From the left (or right) side of box b, at fraction fy of its height, across to x = xt, then down into bt."""
        x1 = b["x"] - 0 if left else b["x"] + b["w"]
        y1 = b["y"] + b["h"] * fy
        s_ = -1 if left else 1
        return (f"M{x1:.1f},{y1:.1f} L{xt - s_ * r:.1f},{y1:.1f} Q{xt:.1f},{y1:.1f} {xt:.1f},{y1 + r:.1f} "
                f"L{xt:.1f},{bt['y'] - 1.5:.1f}")

    def around_right(b, fy, bt, r):
        """From the right side of box b down the gap beside the middle column, into the right side of bt."""
        x1, y1 = b["x"] + b["w"], b["y"] + b["h"] * fy
        yy = ym(bt)
        return (f"M{x1:.1f},{y1:.1f} L{xg - r:.1f},{y1:.1f} Q{xg:.1f},{y1:.1f} {xg:.1f},{y1 + r:.1f} "
                f"L{xg:.1f},{yy - r:.1f} Q{xg:.1f},{yy:.1f} {xg - r:.1f},{yy:.1f} L{bt['x'] + bt['w'] + 1.5:.1f},{yy:.1f}")

    def lane_to(b, fy, r=9):
        """From the recording's left side along the lane on the far left, into the left side of box b."""
        lx = m["lane"]
        x1, y1 = B["rec"]["x"], ym(B["rec"])
        yy = b["y"] + b["h"] * fy
        return (f"M{x1:.1f},{y1:.1f} L{lx + r:.1f},{y1:.1f} Q{lx:.1f},{y1:.1f} {lx:.1f},{y1 + r:.1f} "
                f"L{lx:.1f},{yy - r:.1f} Q{lx:.1f},{yy:.1f} {lx + r:.1f},{yy:.1f} L{b['x'] - 1.5:.1f},{yy:.1f}")

    out_c = B["out"]["x"] + B["out"]["w"] / 2
    edges = [
        down(bot(B["rec"], -B["rec"]["w"] * 0.3), top(B["lidar"])),    # LiDAR depth and poses
        down(bot(B["rec"], B["rec"]["w"] * 0.3), top(B["vggt"])),       # frames and ARKit poses (for the fit)
        down(bot(B["lidar"]), top(B["points"], -side)),                 # the object frame
        down(bot(B["vggt"]), top(B["points"], side)),                   # depth, cameras, rembg masks
        down(bot(B["points"]), top(B["splats"])),                       # starting points, the object's points for the cut
        side_down(B["points"], 0.35, colx[2] + cw / 2, B["mass"], r=rr, left=False),   # height, footprint, mesh size
        around_right(B["points"], 0.75, B["mesh"], rr),                 # VGGT's point maps lift Claude's marks
        lane_to(B["splats"], 0.3),                                      # whole frames and ARKit cameras
        down(bot(B["splats"]), top(B["mesh"])),                         # the splat run's fitted cameras and masks -> the mesh
        down(bot(B["mesh"]), top(B["asset"])),                          # mesh and joint
        down_then_side(bot(B["mass"]), B["asset"]),                     # the mass
        side_down(B["splats"], 0.75, out_c - side * 0.6, B["out"]),     # splats for the views and VR
        side_down(B["mesh"], 0.5, out_c + side * 0.6, B["out"]),        # mesh split by the joint, for the views and VR
        f"M{B['asset']['x']:.1f},{ym(B['asset']):.1f} L{B['out']['x'] + B['out']['w'] + 1.5:.1f},{ym(B['out']):.1f}",  # clip
    ]

    label = ("The pipeline: the recording's LiDAR depth gives the object's frame; VGGT gives depth and cameras fitted to "
             "ARKit; together they give the object's points in meters. Gaussian splats are trained on the whole frames and "
             "the object is cut out with masks afterwards; the masks and the fitted cameras give the mesh, a visual hull. Claude marks the lid's hinge. The mass is entered with "
             "the upload, or Claude Fable estimates it. The mesh, joint and mass make the physics asset that Isaac Sim tests.")
    out = [f'<svg class="pg pg--{name}" viewBox="0 0 {W} {H:.0f}" width="{W}" height="{H:.0f}" aria-labelledby="pg-title-{name}">',
           f'<title id="pg-title-{name}">{label}</title>',
           f'<defs><marker id="pg-arrow-{name}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" '
           f'orient="auto-start-reverse"><path class="pg-arrowhead" d="M0,1 L9,5 L0,9 z"/></marker></defs>']
    for d in edges:
        out.append(f'<path class="pg-edge" d="{d}" marker-end="url(#pg-arrow-{name})"/>')
    # the lane's label, read bottom to top, left of the lane, between the recording and the splats
    ly = (ym(B["rec"]) + ym(B["splats"])) / 2
    out.append(f'<text class="pg-lane" style="font-size:{m["lab"]}px" text-anchor="middle" '
               f'transform="translate({m["lane"] - 4.5:.1f},{ly:.1f}) rotate(-90)">{LANE_LABEL}</text>')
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
        if b["tag"] and not b["tag_line"]:
            g.append(f'<text class="pg-tag"{ds} x="{x + w - m["pad"]:.1f}" y="{ty:.1f}" text-anchor="end">{b["tag"]}</text>')
        dy = ty + m["lt"] * (len(b["t"]) - 1) + 3 + m["ld"]
        for i, ln in enumerate(b["d"]):
            if b["kind"] == "out":
                g.append(f'<a href="{OUT_LINKS[i][1]}"><text class="pg-link"{ds} x="{tx:.1f}" y="{dy + i * m["ld"]:.1f}">{ln}</text></a>')
            else:
                g.append(f'<text class="pg-detail"{ds} x="{tx:.1f}" y="{dy + i * m["ld"]:.1f}">{ln}</text>')
        if b["tag_line"]:
            g.append(f'<text class="pg-tag"{ds} x="{tx:.1f}" y="{dy + len(b["d"]) * m["ld"]:.1f}">{b["tag"]}</text>')
        g.append("</g>")
        s = "".join(g)
        if b["link"]:
            lab = f'Step {b["num"]}: {" ".join(b["t"])}' if b["num"] else f'{" ".join(b["t"])}, explained in {b["tag"]}'
            s = f'<a href="{b["link"]}" class="pg-a" aria-label="{lab}">{s}</a>'
        out.append(s)
    out.append("</svg>")
    return "\n".join(out)


print(build("desk"))
print(build("tall"))
