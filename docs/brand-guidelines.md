# Windocker brand

The app icon uses two interlocking mint brackets on a royal-blue square. The open center is part of the mark. Preserve the approved proportions, rounded silhouette, and transparent margin at every size. The source artwork lives in `src-tauri/icons/source.png`. Generate Windows assets from it with `npm run tauri -- icon`.

| Role | Color | Use |
| --- | --- | --- |
| Primary | Royal blue `#0019D5` | Icon field and primary actions with white text |
| Secondary | Mint `#3BF7B8` | Icon mark, focus rings on dark surfaces, and selected navigation indicators |
| Desktop background | Ink `#101526` | Windocker’s own windows |
| Raised surface | Slate blue `#171F33` | Panels, cards, and lists |

Use the semantic variables in `src/brand.css` for component colors. Keep small text legible with white or blue-light on dark surfaces. Use blue for focus on light surfaces. Use green, amber, and red where they convey a meaningful status.

Both brand colors are available as dock accent presets. Themes and custom accent colors remain user preferences.
