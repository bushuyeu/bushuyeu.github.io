#!/usr/bin/env python3
"""Build /sliceoflife from tools/sliceoflife.json (issue #281).

Writes:
  sliceoflife.html              the index: the photo heatmap, then the albums under one heading per year
  sliceoflife/<slug>.html       one page per album (trip, event or month), with the grid and the viewer
  sliceoflife/all.html          every photo in one grid, newest first (?review, ?pick and ?results live here)
  sitemap.xml                   the /sliceoflife entries (the index and every album)

Albums are by trip, by event or by month: a photo from a trip goes in the trip's album, a photo from an event
at home (2+ photos) in the event's album, everything else in the album for its month. To add photos, put the
web copies in media/sliceoflife/, add them to the right album in tools/sliceoflife.json (newest first is done
here), run `python3 tools/sliceoflife_heat.py` to refresh the map, then run this script.

    python3 tools/sliceoflife_build.py
"""
import datetime as dt
import html
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "tools" / "sliceoflife.json"
SITE = "https://bushuyeu.com"
V_CSS, V_JS, V_MAP = 1, 2, 1          # bump when media/sliceoflife.css, .js or the map files change
MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
          "November", "December"]

# Rough centres of the places in the list file, for the map: a click on a heat spot opens the newest album
# with a photo near it. City or landmark level only.
PLACE_XY = {
    "Honolulu": (-157.83, 21.30), "Nuʻuanu, Honolulu": (-157.82, 21.35), "Waikīkī, Honolulu": (-157.83, 21.28),
    "Keʻehi Lagoon, Honolulu": (-157.89, 21.32), "Hawaiʻi Kai, Oʻahu": (-157.70, 21.28), "Kailua, Oʻahu": (-157.74, 21.40),
    "ʻĀina Haina, Oʻahu": (-157.75, 21.29), "the Koʻolau Range, Oʻahu": (-157.79, 21.37), "Kaʻaʻawa, Oʻahu": (-157.85, 21.55),
    "Makapuʻu, Oʻahu": (-157.66, 21.31), "Kāneʻohe, Oʻahu": (-157.80, 21.41), "Haleʻiwa, Oʻahu": (-158.10, 21.59),
    "Kualoa, Oʻahu": (-157.84, 21.52), "Oʻahu": (-157.95, 21.45), "Maui": (-156.55, 20.85),
    "New York": (-73.99, 40.73), "Jersey City": (-74.05, 40.72), "Piermont, New York": (-73.91, 41.04),
    "the Palisades, New York": (-73.93, 41.00), "the Palisades, New Jersey": (-73.95, 40.86),
    "Kyoto": (135.77, 35.00), "Seoul": (126.98, 37.55), "Istanbul": (28.97, 41.01), "San Diego": (-117.16, 32.71),
    "Yosemite National Park": (-119.60, 37.75), "Sequoia National Park": (-118.60, 36.50), "Los Angeles": (-118.29, 34.10),
    "Konstanz, Germany": (9.18, 47.66), "Heilbronn, Germany": (9.22, 49.14), "San Francisco": (-122.42, 37.77),
    "Baltimore": (-76.61, 39.29), "Annapolis": (-76.49, 38.98), "Taos, New Mexico": (-105.57, 36.41),
    "Alaska": (-149.50, 61.00), "Girdwood, Alaska": (-149.17, 60.94), "Eagle River, Alaska": (-149.57, 61.32),
    "Chena Hot Springs, Alaska": (-146.05, 65.05), "Fairbanks, Alaska": (-147.72, 64.84), "Austin": (-97.74, 30.27),
    "Dripping Springs, Texas": (-98.09, 30.19), "Mexico City": (-99.13, 19.43), "Florence": (11.25, 43.77),
    "the Tatra Mountains, Poland": (20.07, 49.20), "Minsk": (27.56, 53.90), "Plovdiv, Bulgaria": (24.75, 42.15),
    "the Rila Mountains, Bulgaria": (23.58, 42.18), "Kazbegi, Georgia": (44.64, 42.66), "Martha's Vineyard": (-70.60, 41.40),
}

e = lambda s: html.escape(s, quote=True)


def month_name(d):
    return f"{MONTHS[int(d[5:7]) - 1]} {d[:4]}" if len(d) >= 7 else ""


def alt(p):
    if p.get("alt"):
        return p["alt"]
    what = "Video of Pavel Bushuyeu" if p["file"].endswith(".mp4") else "Pavel Bushuyeu"
    bits = [b for b in (p.get("place"), month_name(p.get("date", ""))) if b]
    if not bits:
        return "Video of Pavel Bushuyeu" if p["file"].endswith(".mp4") else "Photo of Pavel Bushuyeu"
    return what + " in " + ", ".join(bits) if p.get("place") else what + ", " + bits[0]


def tile(p, eager=False):
    href = "/media/" + p["file"]
    src = "/media/" + p.get("poster", p["file"])
    credit = ""
    if p.get("credit"):
        credit = f' data-credit="{e(p["credit"])}" data-credit-href="{e(p["credit_href"])}"'
    lazy = "" if eager else ' loading="lazy"'
    cls = ' class="is-video"' if p["file"].endswith(".mp4") else ""
    return (f'      <li{cls}><a href="{e(href)}"{credit}><img src="{e(src)}" alt="{e(alt(p))}"{lazy} decoding="async" '
            f'width="{p["w"]}" height="{p["h"]}"></a></li>')


def head(title, desc, path, extra=""):
    url = SITE + path
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<script>/* Theme: apply a stored Light/Dark pick before the first paint (theme.js) */(function(){{var r=document.documentElement;try{{var t=localStorage.getItem("theme");if(t==="light"||t==="dark"){{r.setAttribute("data-theme",t);document.querySelector('meta[name="color-scheme"]').content=t}}}}catch(e){{}}r.classList.add("theme-js")}})()</script>
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="website">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="https://bushuyeu.com/media/og-card.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Pavel Bushuyeu, AI researcher, University of Hawaiʻi at Mānoa">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="https://bushuyeu.com/media/og-card.jpg">
<link rel="icon" href="/favicon-32.png?v=3" type="image/png" sizes="32x32">
<link rel="icon" href="/icon-512.png?v=3" type="image/png" sizes="512x512">
<link rel="apple-touch-icon" href="/apple-touch-icon.png?v=3">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap">
<link rel="alternate" type="application/rss+xml" title="Pavel Bushuyeu — News" href="https://bushuyeu.com/feed.xml">
<link rel="stylesheet" href="/style.css?v=34">
<link rel="stylesheet" href="/media/sliceoflife.css?v={V_CSS}">
{extra}<script type="application/ld+json">
{{"@context": "https://schema.org", "@type": "WebPage", "author": {{"@type": "Person", "@id": "https://bushuyeu.com/#person", "name": "Pavel Bushuyeu", "url": "https://bushuyeu.com/"}}}}
</script>
<script src="/faro.js" async></script>
<script src="/theme.js?v=2" defer></script>
</head>
<body>
"""




def masthead(h1, above="", below=""):
    src = (ROOT / "tools" / "sliceoflife_masthead.html").read_text()
    return src.replace("{{above}}", above).replace("{{h1}}", e(h1)).replace("{{below}}", below)


def footer():
    return (ROOT / "tools" / "sliceoflife_footer.html").read_text()


LIGHTBOX = """
<div class="lb" id="lb" role="dialog" aria-modal="true" aria-label="Photo viewer" hidden>
  <span class="lb__count" id="lb-count" aria-live="polite"></span>
  <img class="lb__img" id="lb-img" alt="Photo of Pavel Bushuyeu">
  <video class="lb__img" id="lb-vid" controls playsinline preload="none" hidden></video>
  <p class="lb__credit" id="lb-credit" hidden></p>
  <button type="button" class="lb__btn lb__prev" id="lb-prev" aria-label="Previous photo">&#8249;</button>
  <button type="button" class="lb__btn lb__next" id="lb-next" aria-label="Next photo">&#8250;</button>
  <button type="button" class="lb__btn lb__close" id="lb-close" aria-label="Close">&#10005;</button>
</div>
"""


def grid_page(path, title, desc, h1, above, below, photos, after="", ends=""):
    tiles = "\n".join(tile(p, i < 4) for i, p in enumerate(photos))
    return (head(title, desc, path) + masthead(h1, above, below) +
            f'<section id="photos">\n  <div class="wrap">\n    <ul class="slice"{ends}>\n{tiles}\n    </ul>\n{after}  </div>\n</section>\n\n'
            + footer() + LIGHTBOX + f'<script src="/media/sliceoflife.js?v={V_JS}"></script>\n\n</body>\n</html>\n')


def order(p):
    """Newest first: by year-month, then by the order number n (1 = newest); photos without n keep list order."""
    return (p.get("date") or "", -p.get("n", 10 ** 6))


def js(v):
    """JSON for a <script> element: "<" escaped, so a "</script>" in a title cannot end the element."""
    return json.dumps(v, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")


def count(n):
    return f"{n} photo" if n == 1 else f"{n} photos"


def main():
    doc = json.loads(DATA.read_text())
    albums = doc["albums"]
    for a in albums:
        a["photos"] = sorted(a["photos"], key=order, reverse=True)
        a["newest"] = max((p.get("date") or "" for p in a["photos"]), default="")
        a["rank"] = min((p["n"] for p in a["photos"] if "n" in p), default=10 ** 6)
    dated = sorted([a for a in albums if a["kind"] != "earlier"], key=lambda a: (a["newest"], -a["rank"]), reverse=True)
    albums = dated + [a for a in albums if a["kind"] == "earlier"]
    where = {}
    for a in albums:
        for i, p in enumerate(a["photos"], 1):
            where[p["file"]] = f'{a["slug"]}#{i}'

    # Album pages
    out_dir = ROOT / "sliceoflife"
    out_dir.mkdir(exist_ok=True)
    for old in out_dir.glob("*.html"):
        old.unlink()
    for k, a in enumerate(albums):
        n = len(a["photos"])
        title = f'{a["title"]} — Slice of life — Pavel Bushuyeu'
        desc = f'{count(n)} of Pavel Bushuyeu: {a["title"]}, {a["line"]}.'
        above = '<p class="back"><a href="/sliceoflife">&larr; All albums</a></p>\n    '
        below = f'\n    <p class="album-line">{e(a["line"])} &middot; {count(n)}</p>'
        nav = ['    <nav class="album-nav" aria-label="Albums">']
        if k > 0:
            b = albums[k - 1]
            nav.append(f'      <a class="newer" href="/sliceoflife/{b["slug"]}">&larr; {e(b["title"])}, {e(b["line"])}</a>')
        if k + 1 < len(albums):
            b = albums[k + 1]
            nav.append(f'      <a class="older" href="/sliceoflife/{b["slug"]}">{e(b["title"])}, {e(b["line"])} &rarr;</a>')
        nav.append("    </nav>\n")
        (out_dir / f'{a["slug"]}.html').write_text(
            grid_page(f'/sliceoflife/{a["slug"]}', title, desc, a["title"], above, below, a["photos"], "\n".join(nav), ' data-ends="stop"'))

    # All photos
    allp = sorted([p for a in albums for p in a["photos"] if p.get("date")], key=order, reverse=True)
    allp += [p for a in albums for p in a["photos"] if not p.get("date")]
    (out_dir / "all.html").write_text(grid_page(
        "/sliceoflife/all", "All photos — Slice of life — Pavel Bushuyeu", "Every photo of Pavel Bushuyeu on this site, newest first.",
        "All photos", '<p class="back"><a href="/sliceoflife">&larr; All albums</a></p>\n    ',
        f'\n    <p class="album-line">{count(len(allp))}, newest first</p>', allp))

    # Index
    years, sections = [], {}
    for a in albums:
        y = a["newest"][:4] if a["kind"] != "earlier" else a["title"]
        if y not in sections:
            sections[y] = []
            years.append(y)
        sections[y].append(a)
    cover_of = {p["file"]: p for a in albums for p in a["photos"]}
    parts = []
    for y in years:
        cards = []
        for a in sections[y]:
            c = cover_of[a["cover"]]
            src = "/media/" + c.get("poster", c["file"])
            cards.append(f'      <li><a href="/sliceoflife/{a["slug"]}"><img src="{e(src)}" alt="" loading="lazy" decoding="async" '
                         f'width="{c["w"]}" height="{c["h"]}"><span class="album-t">{e(a["title"])}</span>'
                         f'<span class="album-m">{e(a["line"])} &middot; {count(len(a["photos"]))}</span></a></li>')
        h = y if y[:1].isdigit() else y
        parts.append(f'<section class="year" aria-labelledby="y-{e(y.lower().replace(" ", "-"))}">\n  <div class="wrap">\n'
                     f'    <h2 class="year-h" id="y-{e(y.lower().replace(" ", "-"))}">{e(h)}</h2>\n    <ul class="albums">\n'
                     + "\n".join(cards) + "\n    </ul>\n  </div>\n</section>")
    points = []
    for a in albums:
        xy = sorted({PLACE_XY[p["place"]] for p in a["photos"] if p.get("place") in PLACE_XY})
        if xy:
            points.append({"s": a["slug"], "t": a["title"], "l": a["line"], "d": a["newest"], "p": [list(v) for v in xy]})
    legacy = [where[f] for f in doc["legacy_order"]]
    all_pos = {p["file"]: i for i, p in enumerate(allp, 1)}
    legacy_all = [all_pos[f] for f in doc["legacy_order"]]
    total = sum(len(a["photos"]) for a in albums)
    extra = f'<link rel="stylesheet" href="/media/vendor/maplibre-gl.css?v=5.24.2">\n'
    redirect = ("<script>/* Old links (before the albums, issue #281): /sliceoflife#n opens photo n in its album; ?pick, ?results "
                "and ?review live on /sliceoflife/all. */(function(){var s=location.search,m=/^#(\\d+)$/.exec(location.hash),"
                "old=" + js(legacy) + ",all=" + js(legacy_all) + ";"
                "if(/[?&](pick|results|review)(=|&|$)/.test(s)){location.replace('/sliceoflife/all'+s+(m&&all[m[1]-1]?'#'+all[m[1]-1]:''));return}"
                "if(m&&old[m[1]-1]){location.replace('/sliceoflife/'+old[m[1]-1])}})()</script>\n")
    index = (head("Slice of life — Pavel Bushuyeu", "Photos by and of Pavel Bushuyeu, in albums by trip, event and month, with a map of where they were taken.",
                  "/sliceoflife", extra + redirect)
             + masthead("Slice of life")
             + '<section class="photo-map" aria-label="Map">\n  <div class="wrap">\n'
               '    <div class="map" id="map" role="region" aria-label="Heatmap of where the photos were taken"></div>\n'
               '    <p class="map-note">Where the photos were taken. A spot with an album on this page opens it when you tap it.</p>\n  </div>\n</section>\n'
             + "\n".join(parts)
             + f'\n<section class="year">\n  <div class="wrap">\n    <p class="all-link"><a href="/sliceoflife/all">All photos ({total})</a></p>\n  </div>\n</section>\n\n'
             + footer()
             + '<script id="album-points" type="application/json">' + js(points) + "</script>\n"
             + f'<script src="/media/vendor/maplibre-gl.js?v=5.24.2"></script>\n<script src="/media/sliceoflife-map.js?v={V_MAP}"></script>\n\n</body>\n</html>\n')
    (ROOT / "sliceoflife.html").write_text(index)

    # Sitemap: the index and every album
    today = dt.date.today().isoformat()
    sm = (ROOT / "sitemap.xml").read_text()
    sm = re.sub(r"  <url><loc>https://bushuyeu\.com/sliceoflife[^<]*</loc>.*?</url>\n", "", sm)
    lines = [f"  <url><loc>{SITE}/sliceoflife</loc><lastmod>{today}</lastmod></url>"]
    lines += [f"  <url><loc>{SITE}/sliceoflife/{a['slug']}</loc><lastmod>{today}</lastmod></url>" for a in albums]
    anchor = "  <url><loc>https://bushuyeu.com/projects</loc>"
    sm = sm.replace(anchor, "\n".join(lines) + "\n" + anchor, 1) if anchor in sm else sm.replace("</urlset>", "\n".join(lines) + "\n</urlset>")
    (ROOT / "sitemap.xml").write_text(sm)
    print(f"{len(albums)} albums, {total} photos, {len(years)} sections, {len(points)} albums on the map")


if __name__ == "__main__":
    main()
