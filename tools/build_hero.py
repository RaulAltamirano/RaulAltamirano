#!/usr/bin/env python3
"""Generates the GitHub profile README artwork (animated + static reduced-motion).

Reproducibly embeds the beam-free Cycles render (`site/assets/shipyard-hero.webp`)
as an inline JPEG data URI and layers ONE soft Gaussian-blurred warm-amber Fresnel
beam with a slow seamless 18-second sweep (stopped in `hero-static.svg`).
Zero blue, zero external fetches, zero scripts, zero emoji characters.

    python3 tools/build_hero.py
"""
import base64
import io
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
HERO_PLATE = ROOT / "site/assets/shipyard-hero.webp"

# Exact Blender-projected Fresnel lantern UV inside shipyard-hero.webp (1600x1000, Round 4)
LANTERN_U = 0.6763
LANTERN_V = 0.3683


def smil(enabled: bool, tag: str, attrs: str) -> str:
    return f"<{tag} {attrs}/>" if enabled else ""


def encode_bay_plate(crop_box: tuple[int, int, int, int]) -> str:
    im = Image.open(HERO_PLATE).convert("RGB").crop(crop_box)
    im = im.resize((900, 624), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, format="JPEG", quality=82, optimize=True, progressive=False)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def build_hero(animated: bool, bay_b64: str, lx: float, ly: float) -> str:
    # Single soft beam sweeping clearly and calmly across the misty harbor (16s seamless loop)
    beam_sweep = smil(
        animated,
        "animateTransform",
        f'attributeName="transform" type="rotate" '
        f'values="-14 {lx:.1f} {ly:.1f}; 16 {lx:.1f} {ly:.1f}; -14 {lx:.1f} {ly:.1f}" '
        'keyTimes="0;0.5;1" calcMode="spline" keySplines="0.42 0 0.58 1;0.42 0 0.58 1" '
        'dur="16s" repeatCount="indefinite"',
    )
    beam_op = smil(
        animated,
        "animate",
        'attributeName="opacity" values="0.34;0.92;0.34" '
        'keyTimes="0;0.5;1" calcMode="spline" keySplines="0.42 0 0.58 1;0.42 0 0.58 1" '
        'dur="16s" repeatCount="indefinite"',
    )
    lantern_pulse = smil(
        animated,
        "animate",
        'attributeName="opacity" values="0.56;0.96;0.56" dur="8s" repeatCount="indefinite"',
    )

    label = (
        "Raúl Altamirano, full-stack developer. Shipyard harbor showing the stone "
        "lighthouse, work warehouse quay, and four tugboats over graphite-and-amber water."
    )

    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 560" width="1280" height="560" role="img" aria-label="{label}">
  <defs>
    <clipPath id="bay-clip">
      <rect x="548" y="24" width="708" height="512" rx="2"/>
    </clipPath>
    <filter id="beam-soft" x="-30%" y="-40%" width="160%" height="180%">
      <feGaussianBlur stdDeviation="16"/>
    </filter>
    <linearGradient id="beam-grad" x1="1" y1="0.5" x2="0" y2="0.5">
      <stop offset="0%" stop-color="#ffe1a8" stop-opacity="0.72"/>
      <stop offset="32%" stop-color="#e5a44d" stop-opacity="0.34"/>
      <stop offset="72%" stop-color="#d4903e" stop-opacity="0.10"/>
      <stop offset="100%" stop-color="#d4903e" stop-opacity="0"/>
    </linearGradient>
    <radialGradient id="lantern-halo" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#fff4d8" stop-opacity="0.90"/>
      <stop offset="38%" stop-color="#f0b058" stop-opacity="0.42"/>
      <stop offset="100%" stop-color="#dca054" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="bay-vig" cx="56%" cy="48%" r="70%">
      <stop offset="60%" stop-color="#100f0d" stop-opacity="0"/>
      <stop offset="100%" stop-color="#100f0d" stop-opacity="0.42"/>
    </radialGradient>
  </defs>

  <!-- Warm Limestone Studio Sheet -->
  <rect width="1280" height="560" rx="6" fill="#f4f0e8"/>
  <rect x="0.5" y="0.5" width="1279" height="559" rx="6" fill="none" stroke="#d5cdc0"/>

  <!-- Left Editorial Column (clean typography, zero template numbering or uppercase kickers) -->
  <g font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif">
    <text x="50" y="102" font-size="52" font-weight="700" letter-spacing="-1.6" fill="#161412">Raúl</text>
    <text x="50" y="156" font-size="52" font-weight="700" letter-spacing="-1.6" fill="#161412">Altamirano</text>

    <text x="52" y="202" font-size="16" font-weight="600" fill="#161412">Full-stack developer.</text>
    <text x="52" y="227" font-size="15" fill="#4d473f">Complete products—web interfaces, Rust engines,</text>
    <text x="52" y="249" font-size="15" fill="#4d473f">Linux desktop audio, and real-time 3D.</text>

    <line x1="52" y1="286" x2="500" y2="286" stroke="#d5cdc0" stroke-width="1"/>

    <text x="52" y="318" font-size="15.5" font-weight="700" fill="#161412">Shipyard</text>
    <text x="500" y="318" text-anchor="end" font-size="13" fill="#8a4a12">In development</text>
    <text x="52" y="339" font-size="13.5" fill="#4d473f">Agent harbor · Rust, React, three.js, Blender</text>

    <line x1="52" y1="358" x2="500" y2="358" stroke="#e2dbd0" stroke-width="1"/>

    <text x="52" y="388" font-size="15.5" font-weight="700" fill="#161412">Qobuz Player</text>
    <text x="500" y="388" text-anchor="end" font-size="13" fill="#8a4a12">Unofficial, personal</text>
    <text x="52" y="409" font-size="13.5" fill="#4d473f">Native-rate Linux audio · Rust, Symphonia, Tauri, SvelteKit</text>

    <line x1="52" y1="428" x2="500" y2="428" stroke="#e2dbd0" stroke-width="1"/>

    <text x="52" y="458" font-size="15" font-weight="650" fill="#161412">SyntiIQ · Ritmo · War room</text>
    <text x="52" y="479" font-size="13.5" fill="#4d473f">Public web repositories on GitHub</text>

    <line x1="52" y1="504" x2="500" y2="504" stroke="#d5cdc0" stroke-width="1"/>
    <path d="M52 529 L60 521 M54 521 H60 V527" fill="none" stroke="#8a4a12" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
    <text x="68" y="530" font-size="13.5" font-weight="650" fill="#8a4a12">Open interactive portfolio</text>
    <text x="500" y="530" text-anchor="end" font-size="12.5" fill="#5b544b">raulaltamirano.github.io/RaulAltamirano</text>
  </g>

  <!-- Right Obsidian Harbor Plate: All 4 tugboats complete + single soft Gaussian-blurred Fresnel beam -->
  <rect x="548" y="24" width="708" height="512" rx="2" fill="#100f0d"/>

  <g clip-path="url(#bay-clip)">
    <g transform="translate(548 24)">
      <image href="data:image/jpeg;base64,{bay_b64}" x="0" y="0" width="708" height="512" preserveAspectRatio="xMidYMid slice"/>

      <!-- Single soft volumetric Fresnel beam sweeping clearly across the coastal mist -->
      <g opacity="0.78" filter="url(#beam-soft)">
        {beam_op}
        <g>{beam_sweep}
          <polygon points="{lx:.1f},{ly:.1f} -90,{ly - 92:.1f} -90,{ly + 110:.1f}" fill="url(#beam-grad)"/>
        </g>
      </g>

      <!-- Warm breathing lantern glow -->
      <circle cx="{lx:.1f}" cy="{ly:.1f}" r="42" fill="url(#lantern-halo)" opacity="0.78">{lantern_pulse}</circle>

      <rect width="708" height="512" fill="url(#bay-vig)"/>
    </g>
  </g>
</svg>
'''


def main() -> None:
    # Crop shipyard-hero.webp (1600x1000) focusing cleanly on warehouse + lighthouse + all 4 complete boats
    # Crop box: x=310..1580 (w=1270), y=40..960 (h=920) -> 1.380 aspect matching 708x512 (1.383)!
    x0, y0, x1, y1 = 310, 40, 1580, 960
    bay_b64 = encode_bay_plate((x0, y0, x1, y1))

    # Project exact lantern coordinates into the 708x512 vitrine
    lx = ((LANTERN_U * 1600.0 - x0) / (x1 - x0)) * 708.0
    ly = ((LANTERN_V * 1000.0 - y0) / (y1 - y0)) * 512.0

    outputs = {
        "assets/hero.svg": build_hero(animated=True, bay_b64=bay_b64, lx=lx, ly=ly),
        "assets/hero-static.svg": build_hero(animated=False, bay_b64=bay_b64, lx=lx, ly=ly),
    }
    for rel, content in outputs.items():
        path = ROOT / rel
        path.write_text(content, encoding="utf-8")
        print(f"{rel}: {len(content) / 1024:.1f} KB (lantern at {lx:.1f}, {ly:.1f})")


if __name__ == "__main__":
    main()
