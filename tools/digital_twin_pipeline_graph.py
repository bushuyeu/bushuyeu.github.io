"""Build the pipeline graph for digital-twin-capture.html: two inline SVGs, both top-down
(desk: three wide columns; tall: three narrow columns for phones).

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
  web_export.py / vr_serve.py: mesh split by the joint + splats      -> 3D views on the page, VR headset, gallery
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
    "lidar":  (None, "LiDAR fusion", "The table plane and the object’s frame, in metres", "#step-3", "sub"),
    "vggt":   (None, "VGGT-1B", "Depth and cameras for 24 frames, fitted to the ARKit cameras; rembg keeps the object’s pixels", "#step-3", "sub"),
    "points": (3, "Shape and scale", "The object’s points in metres: height and footprint", "#step-3", "step"),
    "masks":  (2, "Background removed", "rembg on each frame, kept where the object’s points project", "#step-2", "step"),
    "mass":   (None, "Mass", "Claude estimates it from 4 views and the mesh’s size", "#step-6", "claude"),
    "mesh":   (4, "Mesh and lid joint", "Poisson mesh; Claude marks the hinge and the lid on 4 views", "#step-4", "step"),
    "splats": (5, "Gaussian splats", "gsplat on the frames and ARKit cameras, inside the masks, from the object’s points", "#step-5", "step"),
    "asset":  (6, "Physics check", "Mesh, joint and mass as a USD asset; Isaac Sim tests it", "#step-6", "step"),
    "out":    (None, "Results", None, None, "out"),
}
OUT_LINKS = [("3D views below", "#pipeline"), ("VR headset", "/digital-twin-capture-vr"), ("Gallery", "#gallery")]
LANE_LABEL = "frames and ARKit cameras"

# rows top to bottom; columns 0 (left), 1 (middle), 2 (right)
GRID = [  # (node, row, column, wide)
    ("rec", 1, 1, True),
    ("lidar", 2, 0, False), ("vggt", 2, 1, False),
    ("points", 3, 1, False),
    ("masks", 4, 0, False), ("mass", 4, 1, False), ("mesh", 4, 2, False),
    ("splats", 5, 0, False), ("asset", 5, 1, False),
    ("out", 6, 1, False),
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

    def lane_to(b, r=9):
        """From the recording's left side along the lane on the far left, into the left side of box b."""
        lx = m["lane"]
        x1, y1 = B["rec"]["x"], ym(B["rec"])
        yy = ym(b)
        return (f"M{x1:.1f},{y1:.1f} L{lx + r:.1f},{y1:.1f} Q{lx:.1f},{y1:.1f} {lx:.1f},{y1 + r:.1f} "
                f"L{lx:.1f},{yy - r:.1f} Q{lx:.1f},{yy:.1f} {lx + r:.1f},{yy:.1f} L{b['x'] - 1.5:.1f},{yy:.1f}")

    side = cw * 0.25
    edges = [
        down(bot(B["rec"], -B["rec"]["w"] * 0.3), top(B["lidar"])),    # LiDAR depth and poses
        down(bot(B["rec"]), top(B["vggt"])),                            # frames and ARKit poses (for the fit)
        down(bot(B["lidar"]), top(B["points"], -side)),                 # the object frame
        down(bot(B["vggt"]), top(B["points"])),                         # depth, cameras, rembg masks
        down(bot(B["points"], -side), top(B["masks"])),                 # the points, projected into each frame
        down(bot(B["points"]), top(B["mass"])),                         # the mesh's size
        down(bot(B["points"], side), top(B["mesh"])),                   # points -> Poisson mesh; point maps lift the marks
        lane_to(B["masks"]),                                            # frames for rembg
        lane_to(B["splats"]),                                           # frames and ARKit cameras
        down(bot(B["masks"]), top(B["splats"])),                        # the masks
        down(bot(B["mass"]), top(B["asset"])),                          # the mass
        down(bot(B["mesh"], -side), top(B["asset"], side)),             # mesh and joint
        down(bot(B["asset"]), top(B["out"])),                           # Isaac Sim clip
        down_then_side(bot(B["splats"]), B["out"]),                     # splats for the views and VR
        down_then_side(bot(B["mesh"], side), B["out"]),                 # mesh split by the joint, for the views and VR
    ]

    label = ("The pipeline: the recording's LiDAR depth gives the object's frame; VGGT gives depth and cameras fitted to "
             "ARKit; together they give the object's points in metres. The points give the background masks, the mesh, "
             "Claude's lid joint and Claude's mass estimate. The frames, ARKit cameras, masks and points give the Gaussian "
             "splats. The mesh, joint and mass make the physics asset that Isaac Sim tests.")
    out = [f'<svg class="pg pg--{name}" viewBox="0 0 {W} {H:.0f}" width="{W}" height="{H:.0f}" aria-labelledby="pg-title-{name}">',
           f'<title id="pg-title-{name}">{label}</title>',
           f'<defs><marker id="pg-arrow-{name}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" '
           f'orient="auto-start-reverse"><path class="pg-arrowhead" d="M0,1 L9,5 L0,9 z"/></marker></defs>']
    for d in edges:
        out.append(f'<path class="pg-edge" d="{d}" marker-end="url(#pg-arrow-{name})"/>')
    # the lane's label, read bottom to top, left of the lane, between the recording and box 2
    ly = (ym(B["rec"]) + ym(B["masks"])) / 2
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
