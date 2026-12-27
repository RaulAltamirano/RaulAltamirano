#!/usr/bin/env python3
"""Generates the README art: an isometric stack that turns and breathes, with no JavaScript.

GitHub strips scripts from READMEs, so the 3D is solved here, ahead of time. Under an orthographic
camera the top of a turning slab is exactly rotate(yaw) followed by a vertical squash, which SVG can
animate natively. Only the side walls need their outlines sampled along the turn.

    pip install fonttools brotli
    python tools/build_hero.py
"""
from math import cos, pi, radians, sin
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
FONT = ROOT / "site/assets/schibsted-grotesk.woff2"

UNIT = 72                      # pixels per world unit
PITCH = radians(30)            # camera elevation
SQUASH, RISE = sin(PITCH), cos(PITCH)
CYCLE = 14                     # seconds for one full turn there and back
FRAMES = 13
YAWS = [45 + 11 * sin(2 * pi * f / (FRAMES - 1)) for f in range(FRAMES)]
OPENING = [1 - 0.10 * (1 - cos(2 * pi * f / (FRAMES - 1))) for f in range(FRAMES)]

BLUE, SKY, CORAL, YELLOW, INK, WHITE = "#1a35e0", "#8fa4ff", "#ff5a3d", "#ffc02e", "#101a4d", "#f6f7ff"
# material: (top, left wall, right wall)
MATERIALS = {
    "white": (WHITE, "#c5cdf3", "#e0e5fc"),
    "blue": (BLUE, "#1226a8", "#1a30cc"),
    "sky": (SKY, "#6a80ea", "#7d93f7"),
    "coral": (CORAL, "#cf3a20", "#ec4a2e"),
    "yellow": (YELLOW, "#dc9200", "#f2a90f"),
    "ink": (INK, "#070d30", "#0b133f"),
    "inkSoft": ("#2a3a8f", "#1b286c", "#22307c"),
}

fmt = lambda v: f"{v:.1f}".rstrip("0").rstrip(".") if "." in f"{v:.1f}" else f"{v:.1f}"


class Scene:
    """Collects shapes; `animated=False` writes the same picture with every clock stopped."""

    def __init__(self, animated):
        self.animated = animated

    def animate(self, tag, attribute, values, extra=""):
        if not self.animated:
            return ""
        return (f'<{tag} attributeName="{attribute}" {extra}values="{";".join(values)}" '
                f'dur="{CYCLE}s" repeatCount="indefinite"/>')

    def flat(self, height, content):
        """Content drawn in plan coordinates, lying on the horizontal plane at `height`."""
        spin = self.animate("animateTransform", "transform", [fmt(y) for y in YAWS], 'type="rotate" ')
        return (f'<g transform="translate(0 {fmt(-height * UNIT * RISE)}) scale(1 {SQUASH:g})">'
                f'<g transform="rotate({fmt(YAWS[0])})">{spin}{content}</g></g>')

    def morph(self, paths, fill):
        return f'<path d="{paths[0]}" fill="{fill}">{self.animate("animate", "d", paths)}</path>'

    def box(self, material, size, at, height, base=0, radius=0.06):
        """A rounded box: two shaded walls whose outline follows the turn, then its top."""
        top, left, right = MATERIALS[material]
        (w, d), (x, z) = size, at
        radius = min(radius, w / 2, d / 2)
        both, lit = [], []
        for yaw in map(radians, YAWS):
            left_arc = [(-1, 1, a) for a in arc(pi, yaw + pi / 2)]
            front_arc = [(1, 1, a) for a in arc(yaw + pi / 2, yaw)]
            right_arc = [(1, -1, a) for a in arc(yaw, 0)]
            place = lambda points: [
                project(x + sx * (w / 2 - radius), z + sz * (d / 2 - radius), yaw, radius, a)
                for sx, sz, a in points]
            both.append(wall(place(left_arc + front_arc + right_arc), base, height))
            lit.append(wall(place(front_arc[2:] + right_arc), base, height))
        px = lambda v: fmt(v * UNIT)
        lid = (f'<rect x="{px(x - w / 2)}" y="{px(z - d / 2)}" width="{px(w)}" height="{px(d)}" '
               f'rx="{px(radius)}" fill="{top}"/>')
        return self.morph(both, left) + self.morph(lit, right) + self.flat(base + height, lid)

    def cylinder(self, material, radius, at, height, base=0):
        top, left, right = MATERIALS[material]
        r, h = radius * UNIT, height * UNIT * RISE
        side = lambda x0, x1: (f'M{fmt(x0)} 0V{fmt(h)}A{fmt(r)} {fmt(r * SQUASH)} 0 0 0 {fmt(x1)} '
                               f'{fmt(h if x1 else h + r * SQUASH)}V0Z')
        spots = [project(*at, radians(yaw)) for yaw in YAWS]
        lift = (base + height) * UNIT * RISE
        moves = [f"{fmt(sx)} {fmt(sy - lift)}" for sx, sy in spots]
        go = self.animate("animateTransform", "transform", moves, 'type="translate" ')
        return (f'<g transform="translate({moves[0]})">{go}'
                f'<path d="{side(-r, r)}" fill="{left}"/>'
                f'<path d="M0 0V{fmt(h + r * SQUASH)}A{fmt(r)} {fmt(r * SQUASH)} 0 0 0 {fmt(r)} {fmt(h)}V0Z" fill="{right}"/>'
                f'<ellipse rx="{fmt(r)}" ry="{fmt(r * SQUASH)}" fill="{top}"/></g>')


def arc(start, end, steps=4):
    return [start + (end - start) * i / (steps - 1) for i in range(steps)]


def project(x, z, yaw, radius=0, angle=0):
    """Plan point (plus an offset of `radius` towards a screen angle) to screen pixels."""
    return ((x * cos(yaw) - z * sin(yaw) + radius * cos(angle)) * UNIT,
            (x * sin(yaw) + z * cos(yaw) + radius * sin(angle)) * UNIT * SQUASH)


def wall(points, base, height):
    low, high = base * UNIT * RISE, (base + height) * UNIT * RISE
    outline = [f"{fmt(px)} {fmt(py - low)}" for px, py in points]
    (x0, y0), (x1, y1) = points[0], points[-1]
    return f"M{fmt(x0)} {fmt(y0 - high)}L{'L'.join(outline)}L{fmt(x1)} {fmt(y1 - high)}Z"


# Layers -----------------------------------------------------------------------------------------
# Parts are listed back to front; the turn is small enough (±11°) that the order never changes.

SLAB_HEIGHT = 0.32


def slab(s, material):
    return s.box(material, (4, 4), (0, 0), SLAB_HEIGHT, -SLAB_HEIGHT, 0.2)


def interface(s):
    parts = [slab(s, "white"), s.box("blue", (3.5, 3.5), (0, 0), 0.05),
             s.box("white", (3.3, 0.36), (0, -1.47), 0.06, 0.05)]
    parts += [s.cylinder(c, 0.08, (-1.45 + i * 0.25, -1.47), 0.03, 0.11) for i, c in enumerate(["coral", "yellow", "sky"])]
    parts += [s.box("sky", (0.72, 2.72), (-1.29, 0.24), 0.08, 0.05)]
    parts += [s.box("white", (0.46, 0.13), (-1.29, -0.85 + i * 0.36), 0.03, 0.13) for i in range(5)]
    parts += [s.box("white", (2.36, 1.16), (0.45, -0.55), 0.2, 0.05)]
    parts += [s.box("coral" if i == 4 else "blue", (0.24, 0.24), (-0.36 + i * 0.4, -0.55), h, 0.25)
              for i, h in enumerate([0.26, 0.42, 0.33, 0.56, 0.7])]
    parts += [s.box("white", (1.1, 1.3), (-0.18, 0.93), 0.16, 0.05), s.box("sky", (0.72, 0.5), (-0.18, 0.68), 0.05, 0.21),
              s.box("blue", (0.72, 0.1), (-0.18, 1.12), 0.03, 0.21), s.box("blue", (0.72, 0.1), (-0.18, 1.32), 0.03, 0.21),
              s.box("yellow", (1.1, 0.76), (1.08, 0.66), 0.16, 0.05), s.box("coral", (1.1, 0.4), (1.08, 1.38), 0.18, 0.05, 0.15)]
    return parts


def api(s):
    nodes = [(-1.35, -1.35), (0, -1.45), (-1.45, 0.1), (1.35, -1.35), (1.45, 0.1), (-1.25, 1.4), (1.25, 1.4)]
    tracks = ""
    for i, (x, z) in enumerate(nodes):
        x, z = x * UNIT, z * UNIT
        tracks += f'<path d="M0 0L{fmt(x)} {fmt(z)}" stroke="{WHITE}" stroke-width="5"/>'
        if s.animated:
            tracks += (f'<circle r="8" fill="#fff"><animateMotion path="M0 0L{fmt(x)} {fmt(z)}L0 0" dur="3.4s" begin="{-i * 0.7:.1f}s" '
                       f'repeatCount="indefinite" calcMode="spline" keyTimes="0;.5;1" keyPoints="0;.5;1" keySplines=".4 0 .2 1;.4 0 .2 1"/></circle>')
    parts = [slab(s, "coral"), s.flat(0, tracks)]
    blocks = [((x, z), "yellow" if i in (0, 5) else "white", 0.24 + i % 3 * 0.1, 0.5) for i, (x, z) in enumerate(nodes)]
    blocks.append(((0, 0), "ink", 0.3, 1.04))
    for at, material, height, side in sorted(blocks, key=lambda b: sum(b[0])):
        parts.append(s.box(material, (side, side), at, height, radius=0.1))
        if side > 1:
            parts.append(s.box("coral", (0.56, 0.56), at, 0.06, height))
    return parts


def data(s):
    def database(material, radius, at, discs):
        return [s.cylinder("ink" if k % 2 else material, radius - (k % 2) * 0.05, at, 0.05 if k % 2 else 0.17, (k // 2) * 0.22 + (k % 2) * 0.17)
                for k in range(discs * 2 - 1)]
    parts = [slab(s, "yellow"), *database("white", 0.78, (-0.85, -0.85), 3), *database("coral", 0.56, (-1.05, 1.05), 2),
             *database("blue", 0.56, (1.05, -1), 2), s.box("ink", (1.7, 1.7), (0.85, 0.85), 0.05)]
    parts += [s.box("coral" if i in (5, 10, 3) else "white", (0.3, 0.3), (0.28 + i % 4 * 0.38, 0.28 + i // 4 * 0.38), 0.1, 0.05)
              for i in range(16)]
    return parts


def infrastructure(s):
    crate = (1.55, 0.72)
    parts = [slab(s, "ink"), s.box("blue", crate, (-0.95, -1.3), 0.4), s.box("yellow", crate, (-0.95, -0.3), 0.4),
             s.box("sky", crate, (-0.95, 0.7), 0.4)]
    for z in (-1, 0.35):
        parts += [s.box("inkSoft" if k % 2 else "white", (1.2, 1.05), (1, z), 0.15, k * 0.17) for k in range(3)]
    parts.append(s.box("inkSoft", (3.3, 0.34), (0, 1.55), 0.03))
    parts += [s.box("coral", (0.3, 0.2), (x, 1.55), 0.12, 0.03) for x in (-1, 0.1, 1.2)]
    return parts


LAYERS = [
    ("Interface", ["React, Next.js, Vue, Nuxt", "TypeScript, Tailwind CSS"], interface),
    ("API", ["Node.js, Python, Go", "REST, GraphQL"], api),
    ("Data", ["PostgreSQL, MongoDB", "Redis"], data),
    ("Infrastructure", ["AWS, Docker, Kubernetes", "GitHub Actions, Linux"], infrastructure),
]


# Text is drawn as outlines: an SVG shown as an image cannot load a web font. ----------------------

class Type:
    def __init__(self, weight):
        self.font = instantiateVariableFont(TTFont(FONT), {"wght": weight})
        self.glyphs, self.cmap = self.font.getGlyphSet(), self.font.getBestCmap()

    def draw(self, text, x, y, size, fill="#fff", tracking=0.0):
        scale = size / self.font["head"].unitsPerEm
        pen = SVGPathPen(self.glyphs, ntos=fmt)
        for char in text:
            name = self.cmap[ord(char)]
            self.glyphs[name].draw(TransformPen(pen, (scale, 0, 0, -scale, x, y)))
            x += self.glyphs[name].width * scale + tracking * size
        return f'<path d="{pen.getCommands()}" fill="{fill}"/>'


def stack(s, spacing, labels=None):
    """All four layers, painted bottom up, each riding its own opening movement."""
    shadow = (f'<rect x="{-2.75 * UNIT}" y="{-1.7 * UNIT}" width="{4 * UNIT}" height="{4 * UNIT}" rx="16" fill="#0a1a8c" opacity=".55"/>')
    out = [f'<g transform="translate(0 {fmt(1.5 * spacing + 40)})">{s.flat(-0.3, shadow)}</g>']
    for i in reversed(range(4)):
        offset = (i - 1.5) * spacing
        moves = [f"0 {fmt(offset * o)}" for o in OPENING]
        drift = s.animate("animateTransform", "transform", moves, 'type="translate" ')
        label = labels(i) if labels else ""
        out.append(f'<g transform="translate({moves[0]})">{drift}{"".join(LAYERS[i][2](s))}{label}</g>')
    return "".join(out)


def svg(width, height, title, body):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}" '
            f'role="img" aria-label="{title}">{body}</svg>\n')


def hero(animated):
    bold, body = Type(750), Type(480)

    def label(i):
        name, lines, _ = LAYERS[i]
        text = f'<path d="M216 10H262" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".6"/>' + bold.draw(name, 276, 6, 23)
        return text + "".join(body.draw(line, 276, 30 + 21 * k, 16.5, "#d5dcff") for k, line in enumerate(lines))

    copy = (bold.draw("Raúl", 64, 250, 92, tracking=-0.025) + bold.draw("Altamirano", 64, 342, 92, tracking=-0.025)
            + body.draw("Full-stack developer", 68, 396, 30)
            + body.draw("Complete web products, from the", 68, 446, 20, "#d5dcff")
            + body.draw("interface down to the infrastructure.", 68, 474, 20, "#d5dcff"))
    return svg(1320, 680, "Raúl Altamirano, full-stack developer. A turning 3D stack of four layers: interface, API, data and infrastructure.",
               f'<rect width="1320" height="680" rx="20" fill="{BLUE}"/>{copy}<g transform="translate(792 334)">{stack(Scene(animated), 122, label)}</g>')


def main():
    outputs = {
        "assets/hero.svg": hero(animated=True),
        "assets/hero-static.svg": hero(animated=False),
        "site/assets/stack.svg": svg(640, 720, "", f'<g transform="translate(320 350) scale(1.1)">{stack(Scene(False), 122)}</g>'),
    }
    for path, content in outputs.items():
        (ROOT / path).write_text(content, encoding="utf-8")
        print(f"{path}: {len(content) / 1024:.0f} KB")


if __name__ == "__main__":
    main()
