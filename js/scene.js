/* ARreels 3D: the WebGL layer behind the page (Three.js from a CDN).
   A film reel, a film strip that flows through the scene, floating lens rings and play
   buttons, and dust. It reacts to the mouse, and glides to a new spot for every section
   (each section's data-gl="x,y,scale,pose"). Nothing here loads images or videos, so it
   also works when index.html is opened straight from the disk. */
(async () => {
  "use strict";
  const canvas = document.getElementById("gl");
  const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let THREE;
  try {
    THREE = await import("https://cdn.jsdelivr.net/npm/three@0.169.0/build/three.module.js");
  } catch (e) {
    canvas.remove();
    return;
  }
  const AR = window.AR3D || { velocity: 0, mouse: { x: 0, y: 0 } };
  const isRTL = document.documentElement.dir === "rtl";
  const small = () => innerWidth < 900;
  const phone = () => innerWidth < 640; // on phones the reel parks at the screen edge so it never covers text

  /* ---------- renderer / camera ---------- */
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  } catch (e) { canvas.remove(); return; }
  // quality drops a little on its own if the device can't keep up (see tick)
  let quality = 1;
  const dpr = () => Math.max(0.75, Math.min(devicePixelRatio, small() ? 1.5 : 2) * quality);
  renderer.setPixelRatio(dpr());
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.1, 100);
  camera.position.set(0, 0, 16);

  /* ---------- lights ---------- */
  scene.add(new THREE.HemisphereLight(0xfff3e2, 0x2a1a0f, 1.3));
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(5, 7, 9);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xc9a27e, 3.2);
  rim.position.set(-7, -3, -5);
  scene.add(rim);
  const glow = new THREE.PointLight(0xffd6a8, 40, 18, 1.6); // follows the mouse
  glow.position.set(0, 0, 6);
  scene.add(glow);

  /* ---------- materials ---------- */
  const brown = new THREE.MeshPhysicalMaterial({ color: 0x6b4a33, metalness: 0.55, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.2 });
  const tan = new THREE.MeshPhysicalMaterial({ color: 0xc9a27e, metalness: 0.65, roughness: 0.28, clearcoat: 1 });
  const ink = new THREE.MeshStandardMaterial({ color: 0x17130f, metalness: 0.2, roughness: 0.55 });
  const cream = new THREE.MeshPhysicalMaterial({ color: 0xf3ece1, metalness: 0.05, roughness: 0.35, clearcoat: 1 });

  /* ---------- film reel ---------- */
  const reel = new THREE.Group();
  const R = 2.5;
  function plateGeometry() {
    const s = new THREE.Shape();
    s.absarc(0, 0, R, 0, Math.PI * 2, false);
    const holes = 6;
    for (let i = 0; i < holes; i++) {
      const a = (i / holes) * Math.PI * 2 + Math.PI / 6;
      const h = new THREE.Path();
      h.absarc(Math.cos(a) * 1.55, Math.sin(a) * 1.55, 0.58, 0, Math.PI * 2, true);
      s.holes.push(h);
    }
    const c = new THREE.Path();
    c.absarc(0, 0, 0.22, 0, Math.PI * 2, true);
    s.holes.push(c);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 3, curveSegments: 64 });
    g.center();
    return g;
  }
  const plateGeo = plateGeometry();
  const front = new THREE.Mesh(plateGeo, brown);
  front.position.z = 0.36;
  const back = new THREE.Mesh(plateGeo, brown);
  back.position.z = -0.36;
  const film = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 0.6, 96, 1, false), ink);
  film.rotation.x = Math.PI / 2;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.95, 48), tan);
  hub.rotation.x = Math.PI / 2;
  const spindle = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.07, 16, 48), cream);
  spindle.position.z = 0.5;
  // spokes ring on the front
  const rimRing = new THREE.Mesh(new THREE.TorusGeometry(R - 0.05, 0.06, 16, 128), tan);
  rimRing.position.z = 0.45;
  reel.add(front, back, film, hub, spindle, rimRing);
  scene.add(reel);

  /* ---------- film strip (canvas texture, so no image files) ---------- */
  function stripTexture() {
    const c = document.createElement("canvas");
    c.width = 2048; c.height = 160;
    const g = c.getContext("2d");
    g.fillStyle = "#17130f";
    g.fillRect(0, 0, c.width, c.height);
    // sprocket holes
    g.fillStyle = "#f3ece1";
    for (let x = 10; x < c.width; x += 32) {
      g.beginPath(); g.roundRect(x, 10, 16, 18, 4); g.fill();
      g.beginPath(); g.roundRect(x, c.height - 28, 16, 18, 4); g.fill();
    }
    // frames
    const tones = [["#5c3f2c", "#c9a27e"], ["#c9a27e", "#f3ece1"], ["#26221d", "#5c3f2c"], ["#8a6448", "#e9d4bb"]];
    const fw = 240;
    for (let i = 0, x = 12; x < c.width; i++, x += fw + 16) {
      const [a, b] = tones[i % tones.length];
      const grd = g.createLinearGradient(x, 40, x + fw, 120);
      grd.addColorStop(0, a); grd.addColorStop(1, b);
      g.fillStyle = grd;
      g.beginPath(); g.roundRect(x, 40, fw, 80, 6); g.fill();
      g.fillStyle = "rgba(243,236,225,.85)";
      g.font = "bold 34px Anton, Impact, sans-serif";
      g.fillText(i % 2 ? "AR" : "▶", x + 16, 96);
      g.font = "16px monospace";
      g.fillStyle = "rgba(243,236,225,.6)";
      g.fillText(String(i + 1).padStart(2, "0"), x + fw - 34, 112);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(3, 1);
    tex.anisotropy = 8;
    return tex;
  }
  const stripTex = stripTexture();
  const SEG = 260, LEN = 34;
  const stripGeo = new THREE.PlaneGeometry(LEN, 1.05, SEG, 1);
  const stripBase = stripGeo.attributes.position.array.slice();
  const strip = new THREE.Mesh(stripGeo, new THREE.MeshStandardMaterial({ map: stripTex, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.1, transparent: true }));
  scene.add(strip);

  /* ---------- floating objects ---------- */
  const floaters = [];
  function addFloater(mesh, x, y, z, speed) {
    mesh.position.set(x, y, z);
    mesh.userData = { base: new THREE.Vector3(x, y, z), speed, phase: Math.random() * 6.28, spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.01) };
    scene.add(mesh);
    floaters.push(mesh);
  }
  // play-button prisms
  const tri = new THREE.Shape();
  tri.moveTo(-0.45, -0.52); tri.lineTo(0.6, 0); tri.lineTo(-0.45, 0.52); tri.closePath();
  const triGeo = new THREE.ExtrudeGeometry(tri, { depth: 0.28, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 4 });
  triGeo.center();
  addFloater(new THREE.Mesh(triGeo, tan), -6.5, 3.2, -2, 0.8);
  addFloater(new THREE.Mesh(triGeo, cream), 7.2, -3.6, -4, 1.1);
  // lens rings
  addFloater(new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.22, 32, 96), brown), 6.8, 3.8, -3, 0.7);
  addFloater(new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.16, 32, 96), tan), -7.4, -3.2, -1, 1.3);
  // small slates (clapper boards)
  const slate = new THREE.Group();
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.95, 0.1), ink);
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.22, 0.1), cream);
  top.position.set(0, 0.62, 0); top.rotation.z = 0.25;
  slate.add(board, top);
  addFloater(slate, -3.8, -4.6, -5, 0.9);
  // spheres
  addFloater(new THREE.Mesh(new THREE.SphereGeometry(0.32, 48, 48), cream), 3.6, 4.8, -6, 1.2);
  addFloater(new THREE.Mesh(new THREE.IcosahedronGeometry(0.4, 0), brown), -1.6, 5.2, -7, 1.0);

  /* ---------- dust ---------- */
  const DUST = small() ? 350 : 800;
  const dpos = new Float32Array(DUST * 3);
  for (let i = 0; i < DUST; i++) {
    dpos[i * 3] = (Math.random() - 0.5) * 34;
    dpos[i * 3 + 1] = (Math.random() - 0.5) * 22;
    dpos[i * 3 + 2] = (Math.random() - 0.5) * 16 - 3;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dpos, 3));
  const dot = document.createElement("canvas");
  dot.width = dot.height = 64;
  const dg = dot.getContext("2d");
  const rg = dg.createRadialGradient(32, 32, 0, 32, 32, 32);
  rg.addColorStop(0, "rgba(255,255,255,1)"); rg.addColorStop(1, "rgba(255,255,255,0)");
  dg.fillStyle = rg; dg.fillRect(0, 0, 64, 64);
  const dustMat = new THREE.PointsMaterial({ size: 0.09, map: new THREE.CanvasTexture(dot), color: 0xc9a27e, transparent: true, opacity: 0.75, depthWrite: false });
  const dust = new THREE.Points(dustGeo, dustMat);
  scene.add(dust);

  /* ---------- section poses ---------- */
  // pose: how the reel faces the camera in that section
  const POSES = [
    { rx: 0.25, ry: -0.55 }, { rx: 1.1, ry: 0.2 }, { rx: 0.1, ry: 0.9 }, { rx: -0.4, ry: -0.9 },
    { rx: 1.35, ry: 0 }, { rx: 0.2, ry: 0.6 }, { rx: 0, ry: 0 },
  ];
  let stops = [];
  function measure() {
    stops = [...document.querySelectorAll("section[data-gl]")].map((el) => {
      const [x, y, s, p] = el.dataset.gl.split(",").map(Number);
      const r = el.getBoundingClientRect();
      return { top: r.top + scrollY, h: r.height, x: isRTL ? -x : x, y, s, pose: POSES[p] || POSES[0] };
    });
  }
  measure();
  addEventListener("load", measure);
  // pinned sections change the page height
  if (window.ResizeObserver) new ResizeObserver(() => measure()).observe(document.body);
  else setInterval(measure, 2000);

  const cur = { x: 3.4, y: 0.2, s: 1, rx: 0.25, ry: -0.55 };
  const KEYS = ["x", "y", "s", "rx", "ry"];
  const DUST_DARK = new THREE.Color(0xe9d4bb), DUST_LIGHT = new THREE.Color(0x8a6448);
  const lerp = (a, b, k) => a + (b - a) * k;
  const smooth = (k) => k * k * (3 - 2 * k);
  function targetPose() {
    const mid = scrollY + innerHeight * 0.5;
    let a = stops[0], b = stops[0], k = 0;
    for (let i = 0; i < stops.length; i++) {
      const c = stops[i].top + stops[i].h * 0.5;
      if (mid >= c) { a = stops[i]; b = stops[i + 1] || stops[i]; const nc = b.top + b.h * 0.5; k = nc > c ? Math.min(1, (mid - c) / (nc - c)) : 0; }
    }
    if (!a) return cur;
    if (mid < stops[0].top + stops[0].h * 0.5) { a = b = stops[0]; k = 0; }
    const e = smooth(k);
    if (phone()) {
      // switch sides quickly near the section boundary, shrinking as it crosses
      const e2 = smooth(Math.min(1, Math.max(0, (k - 0.4) / 0.2)));
      const sa = Math.sign(a.x) || 1, sb = Math.sign(b.x) || 1, dip = Math.sin(Math.PI * e2);
      return {
        x: lerp(sa, sb, e2) * 2.55, y: -2.9 + dip * 0.4, s: 0.44 * (1 - 0.45 * dip),
        rx: lerp(a.pose.rx, b.pose.rx, e), ry: lerp(a.pose.ry, b.pose.ry, e),
      };
    }
    const sm = small() ? 0.62 : 1;
    return {
      x: lerp(a.x, b.x, e) * (small() ? 0.35 : 1), y: lerp(a.y, b.y, e) + (small() ? -2.2 : 0), s: lerp(a.s, b.s, e) * sm,
      rx: lerp(a.pose.rx, b.pose.rx, e), ry: lerp(a.pose.ry, b.pose.ry, e),
    };
  }

  /* ---------- loop ---------- */
  const clock = new THREE.Clock();
  let spin = 0, mouse = { x: 0, y: 0 }, running = true, entrance = 0;
  document.addEventListener("visibilitychange", () => { running = !document.hidden; if (running) { clock.getDelta(); tick(); } });

  function tick() {
    if (!running) return;
    if (AR.paused) { clock.getDelta(); if (!RM) requestAnimationFrame(tick); return; } // a reel is open on top: save the battery
    const raw = clock.getDelta(), dt = Math.min(raw, 0.05);
    watchSpeed(raw);
    const time = clock.elapsedTime;
    const v = AR.velocity || 0;
    mouse.x = lerp(mouse.x, AR.mouse.x, 0.05);
    mouse.y = lerp(mouse.y, AR.mouse.y, 0.05);
    if (AR.ready) entrance = Math.min(1, entrance + dt * 0.7);
    const ent = 1 - Math.pow(1 - entrance, 4);

    // reel glides to the section's spot
    const tp = targetPose();
    for (let i = 0; i < KEYS.length; i++) cur[KEYS[i]] = lerp(cur[KEYS[i]], tp[KEYS[i]], 0.06);
    spin += dt * (0.35 + Math.min(Math.abs(v) * 0.06, 3)) * (v < -0.2 ? -1 : 1);
    reel.position.set(cur.x + mouse.x * 0.4, cur.y + mouse.y * 0.3 + Math.sin(time * 0.8) * 0.12, 0);
    reel.scale.setScalar(cur.s * ent + 0.0001);
    reel.rotation.set(cur.rx + mouse.y * 0.25, cur.ry + mouse.x * 0.35 + (1 - ent) * 2.5, 0);
    front.rotation.z = back.rotation.z = rimRing.rotation.z = -spin;
    film.rotation.y = hub.rotation.y = spin;

    // film strip waves through the scene, running out of the reel (hidden on phones, so skip the work there)
    const isPhone = phone();
    strip.visible = !isPhone; // too busy over text on a narrow screen
    if (!isPhone) {
      const p = stripGeo.attributes.position.array;
      for (let i = 0; i < p.length; i += 3) {
        const x0 = stripBase[i], y0 = stripBase[i + 1];
        const u = x0 / LEN + 0.5;
        p[i] = x0;
        p[i + 1] = y0 + Math.sin(x0 * 0.22 + time * 0.9) * 1.6 + Math.sin(x0 * 0.07 + time * 0.3) * 1.2 - 0.4;
        p[i + 2] = Math.cos(x0 * 0.18 + time * 0.7) * 2.2 - 2.5 + u * 0.5;
      }
      stripGeo.attributes.position.needsUpdate = true;
      stripGeo.computeVertexNormals();
      stripTex.offset.x -= dt * (0.05 + Math.min(Math.abs(v) * 0.01, 0.5));
      strip.rotation.set(-0.35 + mouse.y * 0.1, 0, -0.18 + mouse.x * 0.05);
      strip.position.set(0, cur.y * 0.3, 0);
      strip.material.opacity = ent;
    }

    // floaters bob, spin and drift against the mouse (parallax by depth)
    const fs = (isPhone ? 0.45 : small() ? 0.6 : 1) * ent + 0.0001;
    floaters.forEach((m) => {
      const d = m.userData;
      const depth = 1 + d.base.z * -0.12;
      m.position.x = d.base.x - mouse.x * 0.6 * depth;
      m.position.y = d.base.y + Math.sin(time * d.speed + d.phase) * 0.35 - mouse.y * 0.4 * depth + Math.sin(scrollY * 0.0012 * d.speed + d.phase) * 1.2;
      m.rotation.x += d.spin.x + v * 0.0006;
      m.rotation.y += d.spin.y + 0.004;
      m.rotation.z += d.spin.z;
      m.scale.setScalar(fs);
    });

    // dust drifts up, scroll pushes it
    dust.rotation.y = time * 0.02 + mouse.x * 0.05;
    dust.position.y = ((scrollY * 0.003) % 6) - 3 + Math.sin(time * 0.2) * 0.3;
    dustMat.opacity = 0.75 * ent;

    glow.position.set(mouse.x * 8, mouse.y * 5, 6);
    const dark = document.body.classList.contains("theme-dark");
    glow.intensity = lerp(glow.intensity, dark ? 70 : 35, 0.05);
    dustMat.color.lerp(dark ? DUST_DARK : DUST_LIGHT, 0.05);

    camera.position.x = mouse.x * 0.6;
    camera.position.y = mouse.y * 0.4;
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
    if (!RM) requestAnimationFrame(tick);
  }
  // if the phone is struggling (under ~40 fps for a few seconds), render at a slightly lower resolution.
  // Only ever steps down, so it can't flicker back and forth.
  let frames = 0, slow = 0, warm = 0;
  function watchSpeed(raw) {
    if (warm < 3) { warm += raw; return; } // ignore the loading seconds
    if (raw > 0.5 || quality <= 0.6) return; // tab switch or already lowest
    frames++; if (raw > 1 / 40) slow++;
    if (frames >= 120) {
      if (slow / frames > 0.5) { quality -= 0.2; renderer.setPixelRatio(dpr()); renderer.setSize(innerWidth, innerHeight, false); }
      frames = slow = 0;
    }
  }

  tick();
  if (RM) setInterval(() => requestAnimationFrame(tick), 500); // still frames, gently updated

  // phones fire "resize" every time the address bar slides in or out while scrolling;
  // rebuilding the canvas then causes a visible hitch, so only react to real size changes
  const touch = matchMedia("(pointer: coarse)").matches;
  let lastW = innerWidth, lastH = innerHeight;
  addEventListener("resize", () => {
    measure();
    if (touch && innerWidth === lastW && Math.abs(innerHeight - lastH) < 160) return;
    lastW = innerWidth; lastH = innerHeight;
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(dpr());
    renderer.setSize(innerWidth, innerHeight, false);
  });
})();
