# ARreels 3D

An interactive 3D version of the ARreels portfolio (EN / عربي). It's separate from
`arreels-portfolio` and doesn't touch it.

## Preview
Run this in a terminal, then open http://127.0.0.1:5180

```
python -m http.server 5180 --directory "%USERPROFILE%\Desktop\arreels-3d"
```

## What's inside
- **3D scene** (`js/scene.js`, Three.js): a coffee-brown film reel, a film strip flowing
  through the page, floating lens rings, play buttons, slates and dust. It follows the
  mouse, spins faster when you scroll, and glides to a new spot in every section.
- **Hero**: a 3D phone playing the showreel, tilting with the mouse, with floating
  "184k" / REC / CUT chips. The headline letters roll up in 3D.
- **Reels**: a 3D ring of his 6 reels. Drag to spin it, use the arrows, or click a reel
  to watch it with sound (← → and Esc work too). The front reel plays muted, and the
  ring turns by itself.
- **Also**: a preloader with a counter and timecode, crossing marquees that speed up
  with scrolling, count-up stats, 3D tilt service cards with glare, a pinned
  "How it works" film strip that slides sideways, words that light up as you read,
  magnetic buttons, a custom cursor, light ↔ dark sections, and smooth scrolling.
- Respects "reduce motion" settings. Works on phones.

## Editing text and videos
All text, prices, links and the reel list are in `js/content.js`. Videos and covers go
in `assets/`. After changing a CSS/JS file, bump `?v=10` in `index.html` so browsers
load the new version.
