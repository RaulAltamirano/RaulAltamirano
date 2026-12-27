#!/usr/bin/env python3
"""Generates the GitHub profile README artwork (animated + static reduced-motion).

Embeds the photorealistic Cycles studio render of Shipyard's zero-blue harbor
(reproducibly encoded from site/assets/shipyard-poster.webp as an inline JPEG
data URI so GitHub's image proxy renders full photographic detail with zero
external fetches) and layers GitHub-compatible SMIL animations (rotating warm
amber Fresnel beacon sweep, lantern breath, and coastal water shimmer).

    python3 tools/build_hero.py
"""
import base64
import io
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
POSTER = ROOT / "site/assets/shipyard-poster.webp"


def smil(enabled: bool, tag: str, attrs: str) -> str:
    return f"<{tag} {attrs}/>" if enabled else ""


def encode_bay_plate() -> str:
    im = Image.open(POSTER).convert("RGB")
    im = im.resize((920, 646), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, format="JPEG", quality=82, optimize=True, progressive=False)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def build_hero(animated: bool, bay_b64: str) -> str:
    # Lighthouse Fresnel lantern center in the 696x482 vitrine coordinates: (408, 172)
    lx, ly = 408, 172

    beam_sweep = smil(
        animated,
        "animateTransform",
        f'attributeName="transform" type="rotate" '
        f'values="-5 {lx} {ly}; 11 {lx} {ly}; -5 {lx} {ly}" '
        'keyTimes="0;0.5;1" calcMode="spline" keySplines="0.42 0 0.58 1;0.42 0 0.58 1" '
        'dur="14s" repeatCount="indefinite"',
    )
    beam_op = smil(
        animated,
        "animate",
        'attributeName="opacity" values="0.34;0.88;0.34" '
        'keyTimes="0;0.5;1" calcMode="spline" keySplines="0.42 0 0.58 1;0.42 0 0.58 1" '
        'dur="14s" repeatCount="indefinite"',
    )
    lantern_pulse = smil(
        animated,
        "animate",
        'attributeName="opacity" values="0.58;0.96;0.58" dur="7s" repeatCount="indefinite"',
    )
    water_a = smil(
        animated,
        "animateTransform",
        'attributeName="transform" type="translate" values="-22 0; 22 0; -22 0" '
        'dur="11s" repeatCount="indefinite"',
    )
    water_b = smil(
        animated,
        "animateTransform",
        'attributeName="transform" type="translate" values="16 0; -16 0; 16 0" '
        'dur="15s" repeatCount="indefinite"',
    )
    water_op = smil(
        animated,
        "animate",
        'attributeName="opacity" values="0.22;0.48;0.22" dur="9s" repeatCount="indefinite"',
    )
    dot_pulse = smil(
        animated,
        "animate",
        'attributeName="opacity" values="0.55;1;0.55" dur="4s" repeatCount="indefinite"',
    )

    label = (
        "Raúl Altamirano, full-stack developer. Architectural portfolio preview showing "
        "Shipyard's stone lighthouse, quay, and tugboats over graphite-and-amber water."
    )

    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 580" width="1280" height="580" role="img" aria-label="{label}">
  <defs>
    <clipPath id="bay-clip">
      <rect x="556" y="28" width="696" height="482" rx="2"/>
    </clipPath>
    <linearGradient id="beam-grad-l" x1="1" y1="0.5" x2="0" y2="0.5">
      <stop offset="0%" stop-color="#ffd58c" stop-opacity="0.62"/>
      <stop offset="35%" stop-color="#e3a04b" stop-opacity="0.24"/>
      <stop offset="100%" stop-color="#e3a04b" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="beam-grad-r" x1="0" y1="0.5" x2="1" y2="0.5">
      <stop offset="0%" stop-color="#ffd58c" stop-opacity="0.46"/>
      <stop offset="50%" stop-color="#e3a04b" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#e3a04b" stop-opacity="0"/>
    </linearGradient>
    <radialGradient id="lantern-halo" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#fff5dc" stop-opacity="0.95"/>
      <stop offset="35%" stop-color="#f2b25a" stop-opacity="0.48"/>
      <stop offset="100%" stop-color="#dca054" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="bay-vig" cx="56%" cy="46%" r="68%">
      <stop offset="55%" stop-color="#100f0d" stop-opacity="0"/>
      <stop offset="100%" stop-color="#100f0d" stop-opacity="0.46"/>
    </radialGradient>
  </defs>

  <!-- Warm Limestone Studio Card -->
  <rect width="1280" height="580" rx="8" fill="#f4f0e8"/>
  <rect x="0.5" y="0.5" width="1279" height="579" rx="8" fill="none" stroke="#d4ccbe"/>

  <!-- Left Editorial Column -->
  <g font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif">
    <text x="52" y="74" font-size="11.5" font-weight="700" letter-spacing="2.2" fill="#8d4b12">FULL-STACK &amp; SYSTEMS DEVELOPER</text>
    <text x="50" y="138" font-size="52" font-weight="700" letter-spacing="-1.6" fill="#161412">Raúl</text>
    <text x="50" y="192" font-size="52" font-weight="700" letter-spacing="-1.6" fill="#161412">Altamirano</text>

    <text x="52" y="236" font-size="16" font-weight="600" fill="#161412">Complete products, from interface to infrastructure.</text>
    <text x="52" y="261" font-size="15" fill="#524c44">Web applications, Rust engines, Linux desktop audio,</text>
    <text x="52" y="283" font-size="15" fill="#524c44">and real-time 3D.</text>

    <!-- Architectural Index Ledger -->
    <line x1="52" y1="316" x2="508" y2="316" stroke="#d4ccbe" stroke-width="1"/>

    <text x="52" y="346" font-size="11" font-weight="700" letter-spacing="1.4" fill="#8d4b12">01</text>
    <text x="80" y="346" font-size="15" font-weight="700" fill="#161412">Shipyard</text>
    <text x="156" y="346" font-size="12" fill="#6b6358">In development</text>
    <text x="80" y="366" font-size="13.5" fill="#524c44">Agent harbor · Rust, React, three.js, Blender</text>

    <line x1="52" y1="384" x2="508" y2="384" stroke="#e2dbd0" stroke-width="1"/>

    <text x="52" y="412" font-size="11" font-weight="700" letter-spacing="1.4" fill="#8d4b12">02</text>
    <text x="80" y="412" font-size="15" font-weight="700" fill="#161412">Qobuz Player</text>
    <text x="188" y="412" font-size="12" fill="#6b6358">Unofficial, personal</text>
    <text x="80" y="432" font-size="13.5" fill="#524c44">Native-rate Linux audio · Rust, Symphonia, Tauri, SvelteKit</text>

    <line x1="52" y1="450" x2="508" y2="450" stroke="#e2dbd0" stroke-width="1"/>

    <text x="52" y="478" font-size="11" font-weight="700" letter-spacing="1.4" fill="#8d4b12">03–05</text>
    <text x="104" y="478" font-size="14.5" font-weight="650" fill="#161412">SyntiIQ · Ritmo · War room</text>
    <text x="104" y="498" font-size="13.5" fill="#524c44">Public web repositories on GitHub</text>

    <line x1="52" y1="522" x2="508" y2="522" stroke="#d4ccbe" stroke-width="1"/>
    <text x="52" y="546" font-size="12.5" font-weight="650" fill="#8d4b12">OPEN INTERACTIVE 3D PORTFOLIO ↗</text>
    <text x="508" y="546" text-anchor="end" font-size="12" fill="#6b6358">raulaltamirano.github.io/RaulAltamirano</text>
  </g>

  <!-- Right Obsidian Vitrine: Real Photorealistic Cycles Render + SMIL Atmospheric Motion -->
  <rect x="556" y="28" width="696" height="524" rx="2" fill="#100f0d" stroke="#c9c0b0"/>

  <g clip-path="url(#bay-clip)">
    <g transform="translate(556 28)">
      <image href="data:image/jpeg;base64,{bay_b64}" x="0" y="-4" width="696" height="490" preserveAspectRatio="xMidYMid slice"/>

      <!-- Subtle live volumetric amber Fresnel beacon sweep -->
      <g opacity="0.62">
        {beam_op}
        <g>{beam_sweep}
          <polygon points="{lx},{ly} -40,126 -40,256" fill="url(#beam-grad-l)"/>
          <polygon points="{lx},{ly} 760,136 760,224" fill="url(#beam-grad-r)"/>
        </g>
      </g>

      <!-- Warm breathing lantern core halo -->
      <circle cx="{lx}" cy="{ly}" r="48" fill="url(#lantern-halo)" opacity="0.72">{lantern_pulse}</circle>

      <rect width="696" height="482" fill="url(#bay-vig)"/>
    </g>
  </g>

  <!-- Vitrine Footer Caption Strip -->
  <line x1="556" y1="510" x2="1252" y2="510" stroke="#2c2823" stroke-width="1"/>
  <g font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif">
    <circle cx="574" cy="532" r="3" fill="#dca054">{dot_pulse}</circle>
    <text x="586" y="536" font-size="11" font-weight="700" letter-spacing="1.6" fill="#dca054">01 · SHIPYARD BAY</text>
    <text x="730" y="536" font-size="12.5" fill="#bab2a4">Graphite, silver &amp; amber · Live WebGL on the site</text>
    <text x="1232" y="536" text-anchor="end" font-size="11.5" font-weight="600" fill="#f2ece2">Faro · Remolcador · Nave</text>
  </g>
</svg>
'''


def main() -> None:
    bay_b64 = encode_bay_plate()
    outputs = {
        "assets/hero.svg": build_hero(animated=True, bay_b64=bay_b64),
        "assets/hero-static.svg": build_hero(animated=False, bay_b64=bay_b64),
    }
    for rel, content in outputs.items():
        path = ROOT / rel
        path.write_text(content, encoding="utf-8")
        print(f"{rel}: {len(content) / 1024:.1f} KB")


if __name__ == "__main__":
    main()
