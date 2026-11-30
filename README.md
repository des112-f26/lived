# LIVED — time as it was lived

An experimental, interactive website about how time is lived, felt and remembered.

Static HTML, CSS and JavaScript only. No libraries, no frameworks, no build step.

## Files

```
site/
  index.html   page structure and the interface markup (inside <template id="lived-template">)
  style.css    styles and animations
  script.js    all behaviour: settings, a small template runtime, and the LIVED component
```

There are no image files. Every painting is generated in the browser with the Canvas 2D API.
Fonts (Instrument Serif, Inter Tight, JetBrains Mono) load from Google Fonts.

## Run it

Open `site/index.html` in a browser, or serve the folder:

```
cd site
python3 -m http.server 8000
```

In GitHub Codespaces, open the forwarded port 8000 from the Ports tab.

## Settings

The intro settings are at the top of `script.js` in `CONFIG` (the word, tagline, word size,
font, colour, ring speed, tilt, ring size, card size, orbit line).

## Data

Moments are saved only in the visitor's browser (`localStorage`, keys `lived-v1` and
`lived-more-v1`). Nothing is sent to a server. Sample moments are created on first visit.
