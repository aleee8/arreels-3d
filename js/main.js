/* ARreels 3D: builds the page from window.SITE (js/content.js) and runs every animation.
   Works without GSAP / Lenis (they come from a CDN); you just get fewer animations. */
(() => {
  "use strict";
  const S = window.SITE;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const gsap = window.gsap;
  const ST = window.ScrollTrigger;
  const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const FINE = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const ANIM = !!(gsap && ST) && !RM;
  // "data saver" or a slow connection: show reel pictures, don't auto-download previews
  const NET = navigator.connection || {};
  const SAVE = !!(NET.saveData || /(^|-)2g$/.test(NET.effectiveType || ""));
  if (ANIM) gsap.registerPlugin(ST);

  // shared with scene.js
  const AR = (window.AR3D = { velocity: 0, mouse: { x: 0, y: 0 }, ready: false });

  /* ---------------------------------------------------------------- language */
  const params = new URLSearchParams(location.search);
  const autoLang = (navigator.language || "").toLowerCase().startsWith("ar") ? "ar" : "en";
  let lang = params.get("lang") || localStorage.getItem("arreels3d-lang") ||
    (S.defaultLanguage && S.defaultLanguage !== "auto" ? S.defaultLanguage : autoLang);
  if (!["en", "ar"].includes(lang)) lang = "en";
  const AR_ = lang === "ar";
  document.documentElement.lang = lang;
  document.documentElement.dir = AR_ ? "rtl" : "ltr";

  const t = (v) => (v == null ? "" : typeof v === "string" ? v : v[lang] ?? v.en ?? "");
  const W = (k) => t(S.wording[k]);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const L = AR_
    ? { drag: "اسحب", play: "شاهد", marquee: ["تصوير فيديو", "تصوير فوتوغرافي", "مونتاج", "ريلز", "تلوين", "صوت"] }
    : { drag: "DRAG", play: "PLAY", marquee: ["Videography", "Photography", "Editing", "Reels", "Color", "Sound"] };

  const ICON = {
    wa: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z"/></svg>',
    ig: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor"/></svg>',
  };

  /* ---------------------------------------------------------------- fill text */
  document.title = W("pageTitle") || document.title;
  if (!FINE) $$('[data-t="workHint"]').forEach((el) => (el.dataset.t = "workHintTouch")); // phones can't hover
  $$("[data-t]").forEach((el) => (el.textContent = W(el.dataset.t)));
  $$("[data-html]").forEach((el) => (el.innerHTML = W(el.dataset.html))); // own content file
  $$("[data-icon]").forEach((el) => (el.innerHTML = ICON[el.dataset.icon] || ""));
  const waHref = `https://wa.me/${String(S.whatsappNumber || "").replace(/\D/g, "")}?text=${encodeURIComponent(t(S.whatsappMessage))}`;
  $$(".wa-link").forEach((a) => (a.href = waHref));
  $$(".ig-link").forEach((a) => (a.href = `https://instagram.com/${String(S.instagram || "").replace(/^@/, "")}`));
  $$(".ig-handle").forEach((el) => (el.textContent = S.instagram || "ar.reels1"));
  $$(".owner-first").forEach((el) => (el.textContent = t(S.firstName) + (AR_ ? "" : ".")));
  $$(".owner-name").forEach((el) => (el.textContent = t(S.ownerName)));
  $$(".owner-loc").forEach((el) => (el.textContent = t(S.location)));
  $("#year").textContent = new Date().getFullYear();
  $("#langBtn").textContent = AR_ ? "EN" : "عربي";
  $("#langBtn").setAttribute("aria-label", W("switchTo"));

  /* hero */
  const heroVideo = $("#heroVideo");
  heroVideo.src = S.showreel;
  heroVideo.play().catch(() => {});
  if (S.heroBadge) {
    $("#heroBadge strong").textContent = S.heroBadge.value;
    $("#heroBadge span").textContent = t(S.heroBadge.label);
  } else $("#heroBadge").remove();

  /* marquee */
  $$("[data-marquee]").forEach((track) => {
    const words = track.dataset.marquee === "1" ? L.marquee : [...L.marquee].reverse();
    const one = words.map((w) => `<span>${esc(w)}<i>✦</i></span>`).join("");
    track.innerHTML = one + one + one + one;
  });

  /* stats */
  $("#stats").innerHTML = (S.stats || []).map((s) =>
    `<div class="stat"><strong data-count="${esc(s.value)}">${esc(s.value)}</strong><span>${esc(t(s.label))}</span></div>`).join("");

  /* services */
  const pad2 = (n) => String(n).padStart(2, "0");
  $("#cards").innerHTML = (S.services || []).map((s, i) => {
    const feats = (s.features && (s.features[lang] || s.features.en)) || [];
    const ask = `https://wa.me/${String(S.whatsappNumber || "").replace(/\D/g, "")}?text=${encodeURIComponent(t(S.whatsappMessage) + " (" + t(s.name) + ")")}`;
    return `<article class="card${s.featured ? " featured" : ""}">
      ${s.featured ? `<span class="badge">${esc(W("mostPopular"))}</span>` : ""}
      <span class="card-num">${pad2(i + 1)}</span>
      <h3>${esc(t(s.name))}</h3>
      <span class="price">${esc(t(s.price))}</span>
      <p>${esc(t(s.desc))}</p>
      <ul>${feats.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>
      <a class="btn ${s.featured ? "btn-light" : "btn-dark"} btn-sm magnetic" href="${ask}" target="_blank" rel="noopener">${esc(W("askAbout"))} <span>→</span></a>
    </article>`;
  }).join("");

  /* process */
  const steps = S.process || [];
  $("#processTrack").innerHTML = steps.map((p, i) => `<article class="step">
      <span class="step-frame">${steps.map((_, j) => `<i class="${j <= i ? "on" : ""}"></i>`).join("")}</span>
      <span class="step-num">${pad2(i + 1)}</span>
      <h3>${esc(t(p.title))}</h3><p>${esc(t(p.text))}</p></article>`).join("");

  /* about: one span per word (scroll reveals them) */
  const aboutParas = t(S.about && S.about.text).split(/\n\s*\n/);
  $("#aboutText").innerHTML = aboutParas.map((p) =>
    `<p>${p.split(/\s+/).filter(Boolean).map((w) => `<span class="wd">${esc(w)}</span>`).join(" ")}</p>`).join("");
  const tags = [...new Set((S.reels || []).map((r) => t(r.category)).filter(Boolean)), "Instagram", "TikTok"];
  $("#aboutTags").innerHTML = tags.map((x) => `<span>${esc(x)}</span>`).join("");

  /* about: his photo */
  const aboutPhoto = $("#aboutPhoto");
  if (S.about && S.about.photo) {
    const img = $("img", aboutPhoto);
    img.src = S.about.photo;
    if (S.about.photoPos) img.style.objectPosition = S.about.photoPos;
    img.alt = `${t(S.ownerName) || t(S.firstName)} ${AR_ ? "في موقع التصوير" : "on set"}`;
    aboutPhoto.hidden = false;
    $("#about").classList.add("has-photo");
  } else if (window.AR3D_STUDIO) { // editor only: a spot to tap to add one
    $("img", aboutPhoto).remove();
    aboutPhoto.classList.add("is-empty");
    aboutPhoto.insertAdjacentHTML("afterbegin", "<p>＋ Tap to add your photo</p>");
    aboutPhoto.hidden = false;
    $("#about").classList.add("has-photo");
  }

  /* behind the scenes: short clips that play silently while on screen */
  const btsList = ((S.about && S.about.bts) || []).filter((b) => b && (b.video || b.photo));
  if (!btsList.length && window.AR3D_STUDIO) $("#btsRow").innerHTML = '<figure class="bts-card bts-empty"><div class="bts-media"><p>＋ Tap to add a clip</p></div></figure>';
  else if (!btsList.length) $("#bts").remove();
  else {
    $("#btsRow").innerHTML = btsList.map((b, i) => `<figure class="bts-card" style="--tilt:${[-3, 2, -2, 3][i % 4]}deg">
      <div class="bts-media">${b.video
        ? `<video muted loop playsinline preload="none"${b.photo ? ` poster="${esc(b.photo)}"` : ""} data-src="${esc(b.video)}" aria-label="${esc(t(b.caption))}"></video>`
        : `<img src="${esc(b.photo)}" alt="${esc(t(b.caption))}" loading="lazy">`}
        <span class="bts-rec"><i></i>BTS</span></div>
      <figcaption>${esc(t(b.caption))}</figcaption></figure>`).join("");
    const playBts = new IntersectionObserver((entries) => entries.forEach((en) => {
      const v = en.target;
      if (en.isIntersecting && !SAVE) {
        if (!v.src) v.src = v.dataset.src;
        const p = v.play(); if (p && p.catch) p.catch(() => {});
      } else v.pause();
    }), { threshold: 0.35 });
    $$("#btsRow video").forEach((v) => playBts.observe(v));
  }

  /* ---------------------------------------------------------------- split text */
  // English: word masks with letters inside. Arabic: whole words (splitting would break the joined letters).
  function split(el) {
    if (el.dataset.splitDone) return;
    el.dataset.splitDone = "1";
    const walk = (node) => {
      [...node.childNodes].forEach((n) => {
        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment();
          n.textContent.split(/( +|\n)/).forEach((part) => {
            if (!part) return;
            if (/^( +|\n)$/.test(part)) { frag.append(" "); return; }
            const mask = document.createElement("span");
            mask.className = "mask w";
            if (AR_) {
              const wi = document.createElement("span");
              wi.className = "wi";
              wi.textContent = part;
              mask.append(wi);
            } else {
              [...part].forEach((ch) => {
                const c = document.createElement("span");
                c.className = "c";
                c.textContent = ch;
                mask.append(c);
              });
            }
            frag.append(mask);
          });
          n.replaceWith(frag);
        } else if (n.nodeType === 1 && n.tagName !== "BR") walk(n);
      });
    };
    walk(el);
  }
  $$(".split").forEach(split);
  split($("#contactTitle"));
  const pieces = (el) => $$(".c, .wi", el);

  /* ---------------------------------------------------------------- 3D reel ring */
  const reels = S.reels || [];
  const ring = $("#ring");
  ring.innerHTML = reels.map((r, i) => `<button class="reel" type="button" data-i="${i}" aria-label="${esc(t(r.title))}">
      <video muted loop playsinline preload="none"${r.cover ? ` poster="${esc(r.cover)}"` : ""} src="${esc(r.video)}"></video>
      <span class="reel-num">${pad2(i + 1)}</span><span class="reel-play">▶</span>
      <span class="reel-meta"><span class="reel-cat">${esc(t(r.category))}</span><span class="reel-title">${esc(t(r.title))}</span></span>
    </button>`).join("");
  const cards = $$(".reel", ring);
  const N = cards.length || 1;
  const STEP = 360 / N;
  let hoverRing = false, radius = 300, angle = 0, vel = 0, snap = 0, dragging = false, front = -1, lastInteract = 0, workVisible = false, lastUser = 0;
  // the front reel's preview only downloads and plays while the reels are on screen
  const playFront = () => cards.forEach((c, j) => {
    const v = $("video", c);
    if (j === front && workVisible && !lb.open && !SAVE) { v.preload = "auto"; v.play().catch(() => {}); } else v.pause();
  });

  function layoutRing() {
    const cw = ring.offsetWidth || 240;
    radius = Math.round(cw / 2 / Math.tan(Math.PI / N) + cw * 0.42);
    cards.forEach((c, i) => (c.style.transform = `rotateY(${i * STEP}deg) translateZ(${radius}px)`));
  }
  layoutRing();
  const norm = (a) => ((a % 360) + 540) % 360 - 180;

  function setFront(i) {
    if (i === front) return;
    const was = front;
    front = i;
    cards.forEach((c, j) => c.classList.toggle("is-front", j === i));
    playFront();
    // a tiny tick under the finger when a reel lands in front (Android; iPhones don't allow it)
    if (!FINE && was !== -1 && navigator.vibrate && performance.now() - lastUser < 1500) navigator.vibrate(8);
    const r = reels[i] || {};
    $("#ringCount").textContent = `${pad2(i + 1)} / ${pad2(N)}`;
    $("#ringTitle").textContent = t(r.title);
    $("#ringClient").textContent = t(r.client);
    if (ANIM) gsap.fromTo(".ring-info > *", { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: 0.45, stagger: 0.05, ease: "expo.out" });
  }

  function ringTick() {
    if (!dragging) {
      if (Math.abs(vel) > 0.15) { angle += vel; vel *= 0.93; snap = Math.round(angle / STEP) * STEP; }
      else { vel = 0; angle += (snap - angle) * 0.075; }
      if (workVisible && !hoverRing && !lb.open && performance.now() - lastInteract > 4500) { snap -= STEP; lastInteract = performance.now(); }
    }
    ring.style.transform = `translateZ(${-radius}px) rotateY(${angle}deg)`;
    let best = 0, bestD = 999;
    cards.forEach((c, i) => {
      const rel = norm(i * STEP + angle);
      const d = Math.abs(rel);
      if (d < bestD) { bestD = d; best = i; }
      c.style.filter = `brightness(${(1 - (d / 180) * 0.72).toFixed(3)})`;
      c.style.zIndex = String(1000 - Math.round(d));
    });
    setFront(best);
    requestAnimationFrame(ringTick);
  }
  requestAnimationFrame(ringTick);

  const stage = $("#ringStage");
  stage.addEventListener("pointerenter", () => (hoverRing = true));
  stage.addEventListener("pointerleave", () => { hoverRing = false; lastInteract = performance.now(); });
  // A tap opens a reel, a sideways drag spins the ring. Fingers wobble, so a tap may move a little
  // before it counts as a drag, and the ring only starts turning once it is clearly a drag.
  const TAP = FINE ? 6 : 16;
  let downX = 0, downY = 0, lastX = 0, moved = 0, downT = 0, spinning = false;
  stage.addEventListener("pointerdown", (e) => {
    if (e.button > 0) return;
    dragging = true; spinning = false; moved = 0; vel = 0;
    downX = lastX = e.clientX; downY = e.clientY; downT = lastInteract = lastUser = performance.now();
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    moved = Math.max(moved, Math.hypot(e.clientX - downX, e.clientY - downY));
    if (!spinning) {
      if (Math.abs(e.clientX - downX) < TAP) return;
      spinning = true; lastX = e.clientX;
    }
    const dx = e.clientX - lastX;
    lastX = e.clientX;
    angle += dx * 0.28;
    vel = dx * 0.28;
    lastUser = performance.now();
  });
  const endDrag = (e, lifted) => {
    if (!dragging) return;
    dragging = false; lastInteract = performance.now();
    if (spinning) { snap = Math.round((angle + vel * 8) / STEP) * STEP; return; }
    // a tap (finger lifted, not taken over by the page scroll): open what was tapped,
    // or the front reel when the phone couldn't tell which card is under the finger (3D hit-testing)
    if (lifted && moved < TAP && performance.now() - downT < 800) {
      // work out the card ourselves: the closest-facing card whose outline holds the finger
      let el = null, bestD = 999;
      cards.forEach((c, i) => {
        const d = Math.abs(norm(i * STEP + angle)), r = c.getBoundingClientRect();
        if (d < 80 && d < bestD && downX >= r.left && downX <= r.right && downY >= r.top && downY <= r.bottom) { bestD = d; el = c; }
      });
      el = el || cards[front] || cards[0];
      const i = +el.dataset.i;
      snap = angle + norm(-(i * STEP) - angle); vel = 0; // bring the tapped card to the front...
      if (AR.onReel && AR.onReel(i)) return;              // (admin studio: edit it instead)
      openLightbox(i, e.clientX, e.clientY);              // ...and play it
    }
  };
  stage.addEventListener("pointerup", (e) => endDrag(e, true));
  stage.addEventListener("pointercancel", (e) => endDrag(e, false)); // the browser took it for a scroll
  // keyboard: Enter / Space on a reel opens it too
  ring.addEventListener("click", (e) => {
    const el = e.target.closest(".reel");
    if (el && e.detail === 0 && !(AR.onReel && AR.onReel(+el.dataset.i))) openLightbox(+el.dataset.i);
  });
  const nudge = (dir) => { vel = 0; snap = Math.round(angle / STEP) * STEP + dir * STEP; lastInteract = lastUser = performance.now(); };
  $("#ringPrev").addEventListener("click", () => nudge(AR_ ? -1 : 1));
  $("#ringNext").addEventListener("click", () => nudge(AR_ ? 1 : -1));
  new IntersectionObserver(([en]) => { workVisible = en.isIntersecting; playFront(); }, { threshold: 0.2 }).observe($("#work"));
  // the showreel in the hero phone also rests when it's off screen
  let heroVisible = true;
  new IntersectionObserver(([en]) => {
    heroVisible = en.isIntersecting;
    if (heroVisible && !lb.open) heroVideo.play().catch(() => {}); else heroVideo.pause();
  }).observe($("#heroStage"));

  /* ---------------------------------------------------------------- lightbox */
  const lb = { el: $("#lightbox"), open: false, i: 0 };
  function fillLightbox(i) {
    const r = reels[i];
    lb.i = i;
    $("#lbStage").innerHTML = `<video controls autoplay playsinline${r.cover ? ` poster="${esc(r.cover)}"` : ""} src="${esc(r.video)}"></video>`;
    $("#lbMeta").innerHTML = `<span>${esc(t(r.category))}${r.client && t(r.client) ? " · " + esc(t(r.client)) : ""}</span><strong>${esc(t(r.title))}</strong>`;
  }
  function openLightbox(i, x = innerWidth / 2, y = innerHeight / 2) {
    cards.forEach((c) => $("video", c).pause());
    heroVideo.pause();
    fillLightbox(i);
    lb.el.style.setProperty("--ox", x + "px");
    lb.el.style.setProperty("--oy", y + "px");
    lb.el.classList.add("is-open");
    lb.el.setAttribute("aria-hidden", "false");
    lb.open = true;
    AR.paused = true; // the 3D scene rests while a reel is playing
    document.body.classList.add("lb-open");
    lenis && lenis.stop();
    if (ANIM) gsap.set("#lbStage", { x: 0, rotateY: 0, opacity: 1 });
    if (!FINE) { // show the swipe hint the first two times
      const n = +(localStorage.getItem("arreels3d-lbhint") || 0);
      if (n < 2) { localStorage.setItem("arreels3d-lbhint", n + 1); $("#lbHint").classList.add("is-on"); setTimeout(() => $("#lbHint").classList.remove("is-on"), 3200); }
    }
    if (ANIM) {
      gsap.fromTo(lb.el, { clipPath: `circle(0px at ${x}px ${y}px)` }, { clipPath: `circle(150% at ${x}px ${y}px)`, duration: 0.8, ease: "expo.inOut" });
      gsap.fromTo("#lbStage", { scale: 0.82, rotateX: 14, y: 40 }, { scale: 1, rotateX: 0, y: 0, duration: 1, ease: "expo.out", delay: 0.2 });
    } else lb.el.style.clipPath = "none";
    $("#lbClose").focus({ preventScroll: true });
  }
  function closeLightbox() {
    if (!lb.open) return;
    const done = () => {
      lb.el.classList.remove("is-open");
      lb.el.setAttribute("aria-hidden", "true");
      $("#lbStage").innerHTML = "";
      lb.open = false;
      AR.paused = false;
      document.body.classList.remove("lb-open");
      front = -1; // restart the front card's preview
      if (heroVisible) heroVideo.play().catch(() => {});
      lenis && lenis.start();
    };
    const v = $("#lbStage video");
    v && v.pause();
    if (ANIM) gsap.to(lb.el, { clipPath: `circle(0px at 50% 50%)`, duration: 0.55, ease: "expo.in", onComplete: done });
    else done();
  }
  function stepLightbox(d) {
    const i = (lb.i + d + N) % N;
    if (ANIM) {
      gsap.to("#lbStage", { x: -d * 60, opacity: 0, duration: 0.22, ease: "power2.in", onComplete: () => {
        fillLightbox(i);
        gsap.fromTo("#lbStage", { x: d * 60, opacity: 0 }, { x: 0, opacity: 1, duration: 0.45, ease: "expo.out" });
      } });
    } else fillLightbox(i);
  }
  $("#lbClose").addEventListener("click", closeLightbox);
  $("#lbPrev").addEventListener("click", () => stepLightbox(-1));
  $("#lbNext").addEventListener("click", () => stepLightbox(1));
  lb.el.addEventListener("click", (e) => { if (e.target === lb.el) closeLightbox(); });
  addEventListener("keydown", (e) => {
    if (!lb.open) return;
    if (e.key === "Escape") closeLightbox();
    if (e.key === "ArrowRight") stepLightbox(AR_ ? -1 : 1);
    if (e.key === "ArrowLeft") stepLightbox(AR_ ? 1 : -1);
  });

  // touch: the reel follows your finger; swipe sideways for the next one, swipe down to close
  {
    const st = $("#lbStage");
    const put = (o) => (ANIM ? gsap.set(st, o) : null);
    let sx = 0, sy = 0, dx = 0, dy = 0, on = false, axis = null;
    lb.el.addEventListener("touchstart", (e) => {
      if (!lb.open || e.touches.length !== 1 || e.target.closest("button")) return;
      const p = e.touches[0], v = $("video", st), r = v && v.getBoundingClientRect();
      if (r && p.clientY > r.bottom - 70 && p.clientY < r.bottom + 10) return; // leave the video's seek bar alone
      on = true; axis = null; sx = p.clientX; sy = p.clientY; dx = dy = 0;
    }, { passive: true });
    lb.el.addEventListener("touchmove", (e) => {
      if (!on) return;
      const p = e.touches[0];
      dx = p.clientX - sx; dy = p.clientY - sy;
      if (!axis && Math.hypot(dx, dy) > 10) axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      if (axis === "x") put({ x: dx, rotateY: dx * 0.05, opacity: 1 - Math.min(Math.abs(dx) / 600, 0.5) });
      if (axis === "y") put({ y: Math.max(dy, dy * 0.2), scale: 1 - Math.min(Math.max(dy, 0) / 1400, 0.25) });
    }, { passive: true });
    const end = () => {
      if (!on) return;
      on = false;
      if (axis === "x" && Math.abs(dx) > 60) { stepLightbox((dx < 0 ? 1 : -1) * (AR_ ? -1 : 1)); if (ANIM) gsap.set(st, { rotateY: 0 }); }
      else if (axis === "y" && dy > 110) closeLightbox();
      else if (ANIM) gsap.to(st, { x: 0, y: 0, rotateY: 0, scale: 1, opacity: 1, duration: 0.5, ease: "expo.out" });
    };
    lb.el.addEventListener("touchend", end);
    lb.el.addEventListener("touchcancel", end);
  }

  /* ---------------------------------------------------------------- smooth scroll */
  let lenis = null;
  if (window.Lenis && !RM) {
    lenis = new window.Lenis({ lerp: 0.09, wheelMultiplier: 1, smoothWheel: true });
    if (ANIM) {
      lenis.on("scroll", ST.update);
      gsap.ticker.add((time) => lenis.raf(time * 1000));
      gsap.ticker.lagSmoothing(0);
    } else {
      const raf = (time) => { lenis.raf(time); requestAnimationFrame(raf); };
      requestAnimationFrame(raf);
    }
    lenis.stop(); // until the loader is gone
    AR.lenis = lenis;
  }
  $$("[data-scroll]").forEach((a) => a.addEventListener("click", (e) => {
    const id = a.getAttribute("href");
    const target = id === "#top" ? 0 : $(id);
    if (target == null) return;
    e.preventDefault();
    if (lenis) lenis.scrollTo(target, { duration: 1.6, easing: (x) => 1 - Math.pow(1 - x, 4) });
    else (target === 0 ? scrollTo({ top: 0, behavior: "smooth" }) : target.scrollIntoView({ behavior: "smooth" }));
  }));

  /* ---------------------------------------------------------------- nav, progress, timecode, velocity */
  const nav = $("#nav"), navTc = $("#navTc"), navProg = $("#navProgress");
  const tc = (sec, fps = 25) => {
    const f = Math.floor((sec % 1) * fps), s = Math.floor(sec) % 60, m = Math.floor(sec / 60) % 60, h = Math.floor(sec / 3600);
    return [h, m, s, f].map(pad2).join(":");
  };
  let lastY = scrollY, lastT = performance.now();
  // floating WhatsApp button (phones): appears after the hero, steps aside at the contact section
  const fab = $("#fab");
  let contactVisible = false;
  new IntersectionObserver(([en]) => { contactVisible = en.isIntersecting; onScroll(); }, { threshold: 0.15 }).observe($("#contact"));
  // page height, kept up to date without measuring on every scroll event
  let maxScroll = document.documentElement.scrollHeight - innerHeight, lastTc = "";
  const remeasure = () => { maxScroll = document.documentElement.scrollHeight - innerHeight; };
  if (window.ResizeObserver) new ResizeObserver(remeasure).observe(document.body);
  addEventListener("resize", remeasure);
  function onScroll() {
    const y = scrollY, max = maxScroll;
    const p = max > 0 ? y / max : 0;
    const now = performance.now();
    AR.velocity = lenis ? lenis.velocity : ((y - lastY) / Math.max(1, now - lastT)) * 16;
    nav.classList.toggle("is-scrolled", y > 40);
    nav.classList.toggle("is-hidden", y > lastY && y > 400 && !lb.open);
    navProg.style.transform = `scaleX(${p})`;
    const t = tc(p * 95);
    if (t !== lastTc) { lastTc = t; navTc.textContent = t; }
    fab.classList.toggle("is-on", y > innerHeight * 0.85 && !contactVisible && !lb.open);
    lastY = y; lastT = now;
  }
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* theme follows the section in the middle of the screen */
  const themeMeta = $('meta[name="theme-color"]');
  const io = new IntersectionObserver((entries) => entries.forEach((en) => {
    if (!en.isIntersecting) return;
    const dark = en.target.dataset.theme === "dark";
    document.body.classList.toggle("theme-dark", dark);
    themeMeta.setAttribute("content", dark ? "#15120f" : "#f3ece1");
  }), { rootMargin: "-50% 0px -50% 0px" });
  $$("section[data-theme]").forEach((s) => io.observe(s));

  /* clocks */
  const clock = $("#clock"), recTc = $("#recTc");
  setInterval(() => {
    const d = new Date();
    clock.textContent = [d.getHours(), d.getMinutes(), d.getSeconds()].map(pad2).join(":");
    const s = Math.floor(heroVideo.currentTime || 0);
    recTc.textContent = `${pad2(Math.floor(s / 60))}:${pad2(s % 60)}`;
  }, 250);

  /* ---------------------------------------------------------------- cursor */
  const cursor = $("#cursor"), ring_ = $(".cursor-ring"), dot = $(".cursor-dot"), label = $("#cursorLabel");
  let mx = innerWidth / 2, my = innerHeight / 2, rx = mx, ry = my;
  let gyro = false;
  addEventListener("pointermove", (e) => {
    mx = e.clientX; my = e.clientY;
    if (gyro) return; // tilting the phone drives the 3D instead
    AR.mouse.x = (mx / innerWidth) * 2 - 1;
    AR.mouse.y = -(my / innerHeight) * 2 + 1;
  }, { passive: true });

  /* phones: tilt the phone to move the 3D reel and the hero phone (iPhone asks once, on the first tap) */
  const DOE = window.DeviceOrientationEvent;
  if (!FINE && !RM && DOE) {
    let base = null;
    const clamp = (v) => Math.max(-1, Math.min(1, v));
    const onTilt = (e) => {
      if (e.gamma == null || e.beta == null) return;
      gyro = true;
      const land = Math.abs((screen.orientation && screen.orientation.angle) || window.orientation || 0) === 90;
      const lr = land ? e.beta : e.gamma, fb = land ? e.gamma : e.beta;
      if (base === null) base = fb;
      base += (fb - base) * 0.004; // slowly re-centres to however they hold the phone
      AR.mouse.x = clamp(lr / 28);
      AR.mouse.y = clamp(-(fb - base) / 22);
    };
    const start = () => addEventListener("deviceorientation", onTilt);
    if (typeof DOE.requestPermission === "function") {
      const ask = (e) => {
        if (e.target.closest("a, button, video, .reel, #ringStage")) return;
        removeEventListener("touchend", ask);
        DOE.requestPermission().then((s) => s === "granted" && start()).catch(() => {});
      };
      addEventListener("touchend", ask, { passive: true });
    } else start();
  }
  if (FINE) {
    document.body.classList.add("has-cursor");
    const loop = () => {
      rx += (mx - rx) * 0.18; ry += (my - ry) * 0.18;
      dot.style.transform = `translate(${mx}px, ${my}px) translate(-50%, -50%)`;
      ring_.style.transform = `translate(${rx}px, ${ry}px) translate(-50%, -50%)`;
      requestAnimationFrame(loop);
    };
    loop();
    const setCursor = (e) => {
      const reel = e.target.closest(".reel");
      const st = e.target.closest("#ringStage");
      const link = e.target.closest("a, button");
      cursor.classList.toggle("is-label", !!(reel || st));
      label.textContent = reel ? L.play : st ? L.drag : "";
      cursor.classList.toggle("is-link", !!link && !reel && !st);
    };
    document.addEventListener("pointerover", setCursor);
    stage.addEventListener("pointermove", setCursor);
    addEventListener("pointerdown", () => cursor.classList.add("is-down"));
    addEventListener("pointerup", () => cursor.classList.remove("is-down"));
  }

  /* ---------------------------------------------------------------- magnetic buttons */
  if (FINE && ANIM) {
    $$(".magnetic").forEach((el) => {
      const xTo = gsap.quickTo(el, "x", { duration: 0.5, ease: "power3.out" });
      const yTo = gsap.quickTo(el, "y", { duration: 0.5, ease: "power3.out" });
      el.addEventListener("pointermove", (e) => {
        const r = el.getBoundingClientRect();
        xTo((e.clientX - (r.left + r.width / 2)) * 0.32);
        yTo((e.clientY - (r.top + r.height / 2)) * 0.32);
      });
      el.addEventListener("pointerleave", () => {
        gsap.to(el, { x: 0, y: 0, duration: 0.9, ease: "elastic.out(1, 0.35)" });
      });
    });
  }

  /* ---------------------------------------------------------------- touch press feedback */
  // no hover on phones, so things squash a little under the finger and spring back
  if (!FINE && ANIM) {
    const PRESS = ".btn, .round, .lang, .fab, .card, .stat, .about-tags span, .logo";
    let held = null;
    const release = () => {
      if (!held) return;
      gsap.to(held, { scale: 1, duration: 0.6, ease: "elastic.out(1, 0.45)", overwrite: "auto" });
      held = null;
    };
    addEventListener("pointerdown", (e) => {
      const el = e.target.closest(PRESS);
      if (!el) return;
      held = el;
      const big = el.matches(".card, .step, .stat");
      gsap.to(el, { scale: big ? 0.975 : 0.93, duration: 0.14, ease: "power2.out", overwrite: "auto" });
    }, { passive: true });
    ["pointerup", "pointercancel"].forEach((ev) => addEventListener(ev, release, { passive: true }));
  }

  /* ---------------------------------------------------------------- hero phone tilt */
  const phone = $("#phone");
  if (!RM) {
    let pr = { x: 0, y: 0 };
    const tilt = () => {
      pr.x += (AR.mouse.x - pr.x) * 0.06;
      pr.y += (AR.mouse.y - pr.y) * 0.06;
      const ty = Math.sin(performance.now() / 1400) * 10; // ambient float
      phone.style.transform = `translateY(${ty}px) rotateY(${-18 + pr.x * 16}deg) rotateX(${8 + pr.y * 10}deg) rotateZ(${2 - pr.x * 2}deg)`;
      phone.style.setProperty("--glare", `${pr.x * 30}%`);
      requestAnimationFrame(tilt);
    };
    tilt();
  }

  /* ---------------------------------------------------------------- service card tilt */
  $$(".card").forEach((card) => {
    if (!FINE || RM) return;
    card.addEventListener("pointermove", (e) => {
      const r = card.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width, ny = (e.clientY - r.top) / r.height;
      card.classList.add("is-tilting");
      card.style.setProperty("--ry", `${(nx - 0.5) * 18}deg`);
      card.style.setProperty("--rx", `${(0.5 - ny) * 14}deg`);
      card.style.setProperty("--gx", `${nx * 100}%`);
      card.style.setProperty("--gy", `${ny * 100}%`);
    });
    card.addEventListener("pointerleave", () => {
      card.classList.remove("is-tilting");
      card.style.setProperty("--rx", "0deg");
      card.style.setProperty("--ry", "0deg");
    });
  });

  /* ---------------------------------------------------------------- marquees (speed follows scrolling) */
  const tracks = $$("[data-marquee]").map((el) => ({ el, dir: +el.dataset.marquee, x: 0 }));
  let scrollDir = 1;
  if (!RM) {
    const mq = () => {
      const v = AR.velocity || 0;
      if (Math.abs(v) > 0.3) scrollDir = v > 0 ? 1 : -1;
      tracks.forEach((tr) => {
        const half = tr.el.scrollWidth / 2 || 1;
        tr.x -= (0.6 + Math.min(Math.abs(v) * 0.35, 18)) * tr.dir * scrollDir;
        if (tr.x <= -half) tr.x += half;
        if (tr.x > 0) tr.x -= half;
        tr.el.style.transform = `translate3d(${tr.x}px,0,0)`;
      });
      requestAnimationFrame(mq);
    };
    mq();
  }

  /* ---------------------------------------------------------------- scroll animations */
  function scrollAnimations() {
    if (!ANIM) { $$(".about-text .wd").forEach((w) => (w.style.opacity = 1)); $("#contactTitle").classList.add("is-ready"); return; }

    // section titles: letters roll up in 3D
    $$(".section-title, .about-hi .split").forEach((el) => {
      gsap.from(pieces(el), {
        yPercent: 115, rotateX: -85, opacity: 0, duration: 1, ease: "expo.out", stagger: { amount: 0.45 },
        scrollTrigger: { trigger: el, start: "top 86%" },
      });
    });
    gsap.from(".bts-card", { y: 90, rotate: (i) => [-10, 8, -6][i % 3], opacity: 0, duration: 1.1, ease: "expo.out", stagger: 0.12, scrollTrigger: { trigger: "#btsRow", start: "top 88%" } });
    gsap.from("#aboutPhoto", { y: 80, rotate: 9, opacity: 0, duration: 1.2, ease: "expo.out", scrollTrigger: { trigger: "#about", start: "top 70%" } });
    $$(".section-head .eyebrow, .section-hint, .about .eyebrow, .contact > .eyebrow, .contact-lede, .contact-ctas, .about-tags, .ring-controls").forEach((el) => {
      gsap.from(el, { y: 36, opacity: 0, duration: 0.9, ease: "expo.out", scrollTrigger: { trigger: el, start: "top 90%" } });
    });

    // ring tilts up as it arrives
    gsap.fromTo("#ringTilt", { rotateX: 28, scale: 0.78, y: 60 }, {
      rotateX: -4, scale: 1, y: 0, ease: "none",
      scrollTrigger: { trigger: "#work", start: "top bottom", end: "center center", scrub: 1 },
    });

    // stats flip in, then count up
    $$(".stat").forEach((el, i) => {
      gsap.from(el, { rotateX: -80, y: 50, opacity: 0, duration: 1, delay: i * 0.08, ease: "expo.out", transformOrigin: "50% 100%", scrollTrigger: { trigger: "#stats", start: "top 85%" } });
      const strong = $("strong", el);
      const m = strong.dataset.count.match(/^([^\d]*)([\d.,]+)(.*)$/);
      if (!m) return;
      const num = parseFloat(m[2].replace(/,/g, "")), dec = (m[2].split(".")[1] || "").length, o = { v: 0 };
      strong.textContent = m[1] + (0).toFixed(dec) + m[3];
      gsap.to(o, { v: num, duration: 2, delay: 0.2 + i * 0.08, ease: "power3.out", scrollTrigger: { trigger: "#stats", start: "top 85%" },
        onUpdate: () => (strong.textContent = m[1] + o.v.toFixed(dec) + m[3]) });
    });

    // service cards swing in
    // (side by side: one trigger with a stagger; stacked on phones: each card swings in as it arrives)
    const wideCards = innerWidth > 960;
    $$(".card").forEach((c, i) => gsap.from(c, {
      y: wideCards ? 110 : 70, rotateY: (AR_ ? 1 : -1) * (wideCards ? 28 : 16), rotateX: 14, opacity: 0, duration: 1.2,
      delay: wideCards ? i * 0.12 : 0, ease: "expo.out",
      scrollTrigger: { trigger: wideCards ? "#cards" : c, start: wideCards ? "top 82%" : "top 90%" },
    }));

    // process: pinned horizontal film strip on wide screens
    const mm = gsap.matchMedia();
    mm.add("(min-width: 901px)", () => {
      const track = $("#processTrack"), pin = $(".process-pin");
      const dist = () => Math.max(0, track.scrollWidth - pin.clientWidth + parseFloat(getComputedStyle(pin).paddingLeft) * 2);
      const tween = gsap.to(track, {
        x: () => (AR_ ? dist() : -dist()), ease: "none",
        scrollTrigger: { trigger: "#process", pin: pin, start: "top top", end: () => "+=" + (dist() + innerHeight * 0.4), scrub: 1, invalidateOnRefresh: true },
      });
      gsap.fromTo("#filmFill", { scaleX: 0 }, { scaleX: 1, ease: "none", scrollTrigger: { trigger: "#process", start: "top top", end: () => "+=" + (dist() + innerHeight * 0.4), scrub: 1, invalidateOnRefresh: true } });
      $$(".step").forEach((s) => {
        gsap.from(s, { rotateY: AR_ ? -35 : 35, z: -200, opacity: 0.15, transformPerspective: 1200, ease: "none",
          scrollTrigger: { trigger: s, containerAnimation: tween, start: AR_ ? "right 0%" : "left 100%", end: AR_ ? "right 45%" : "left 55%", scrub: true } });
      });
    });
    mm.add("(max-width: 900px)", () => {
      // phones: the steps are a swipeable 3D carousel; the film line fills as you swipe
      const track = $("#processTrack"), steps_ = $$(".step", track), fill = $("#filmFill");
      gsap.from(track, { x: AR_ ? -90 : 90, opacity: 0, duration: 1.1, ease: "expo.out", scrollTrigger: { trigger: track, start: "top 88%" } });
      gsap.from(".process-swipe", { opacity: 0, y: 14, duration: 0.8, ease: "expo.out", scrollTrigger: { trigger: track, start: "top 88%" } });
      let raf = 0, lastStep = 0;
      const update = () => {
        raf = 0;
        // measure everything first, then change styles (mixing the two makes the phone re-measure for every card)
        const tr = track.getBoundingClientRect(), mid = tr.left + tr.width / 2;
        const centers = steps_.map((s) => { const r = s.getBoundingClientRect(); return r.left + r.width / 2; });
        const max = track.scrollWidth - track.clientWidth, sl = Math.abs(track.scrollLeft);
        let best = 0, bestD = 1e9;
        steps_.forEach((s, i) => {
          const d = (centers[i] - mid) / tr.width; // -1 … 1
          const a = Math.min(Math.abs(d), 1);
          s.style.transform = `perspective(900px) rotateY(${(-d * 32).toFixed(2)}deg) scale(${(1 - a * 0.1).toFixed(3)})`;
          s.style.opacity = (1 - a * 0.45).toFixed(3);
          if (Math.abs(d) < bestD) { bestD = Math.abs(d); best = i; }
        });
        const p = max > 0 ? sl / max : 0;
        fill.style.transform = `scaleX(${((1 + p * (steps_.length - 1)) / steps_.length).toFixed(3)})`;
        if (best !== lastStep) { lastStep = best; if (navigator.vibrate && !FINE) navigator.vibrate(6); }
      };
      const onSwipe = () => { if (!raf) raf = requestAnimationFrame(update); };
      track.addEventListener("scroll", onSwipe, { passive: true });
      addEventListener("resize", onSwipe);
      update();
      return () => { // back to a wide screen: undo
        track.removeEventListener("scroll", onSwipe);
        removeEventListener("resize", onSwipe);
        steps_.forEach((s) => { s.style.transform = ""; s.style.opacity = ""; });
        fill.style.transform = "";
      };
    });

    // about: words light up as you read, giant AR drifts
    gsap.to(".about-text .wd", { opacity: 1, stagger: 0.04, ease: "none",
      scrollTrigger: { trigger: "#aboutText", start: "top 82%", end: "bottom 50%", scrub: true } });
    gsap.fromTo(".about-mono", { y: 120, rotate: -4 }, { y: -160, rotate: 4, ease: "none", scrollTrigger: { trigger: "#about", start: "top bottom", end: "bottom top", scrub: true } });
    gsap.from(".about-tags span", { y: 30, opacity: 0, rotate: () => gsap.utils.random(-12, 12), duration: 0.8, stagger: 0.05, ease: "back.out(2)", scrollTrigger: { trigger: "#aboutTags", start: "top 92%" } });

    // contact headline drops in letter by letter
    gsap.from(pieces($("#contactTitle")), { yPercent: -120, rotateX: 90, opacity: 0, duration: 1.1, ease: "expo.out", stagger: { amount: 0.5 },
      scrollTrigger: { trigger: "#contactTitle", start: "top 85%" },
      onComplete: () => { gsap.set(pieces($("#contactTitle")), { clearProps: "transform" }); $("#contactTitle").classList.add("is-ready"); } });

    // marquee bands tilt with scroll
    gsap.fromTo(".m1", { rotate: -6 }, { rotate: -1.5, ease: "none", scrollTrigger: { trigger: ".marquees", start: "top bottom", end: "bottom top", scrub: true } });
    gsap.fromTo(".m2", { rotate: 6 }, { rotate: 1, ease: "none", scrollTrigger: { trigger: ".marquees", start: "top bottom", end: "bottom top", scrub: true } });
  }

  /* ---------------------------------------------------------------- intro (after the loader) */
  function intro() {
    document.body.classList.remove("is-loading");
    lenis && lenis.start();
    AR.ready = true;
    if (!ANIM) return;
    const tl = gsap.timeline({ defaults: { ease: "expo.out" } });
    tl.from(".nav > *", { y: -40, opacity: 0, duration: 0.9, stagger: 0.06 }, 0)
      .from(pieces($("#heroTitle")), { yPercent: 120, rotateX: -90, opacity: 0, duration: 1.2, stagger: { amount: 0.5 } }, 0.05)
      .from(".hero-role", { x: AR_ ? 40 : -40, opacity: 0, duration: 0.9 }, 0.2)
      .from(".hero .reveal-up", { y: 40, opacity: 0, duration: 1, stagger: 0.1 }, 0.45)
      .from("#heroStage", { rotateY: AR_ ? 70 : -70, z: -600, x: AR_ ? -200 : 200, opacity: 0, duration: 1.6, ease: "expo.out" }, 0.1)
      .from(".chip", { scale: 0, opacity: 0, duration: 0.8, stagger: 0.12, ease: "back.out(2.2)" }, 0.9)
      .from(".scroll-hint", { opacity: 0, y: 20, duration: 0.8 }, 1.2);
  }

  /* ---------------------------------------------------------------- preloader */
  const quick = sessionStorage.getItem("arreels3d-quick") === "1";
  sessionStorage.removeItem("arreels3d-quick");
  const loader = $("#loader"), num = $("#loaderNum"), bar = $("#loaderBar"), ltc = $("#loaderTc");
  let loaded = document.readyState === "complete";
  addEventListener("load", () => (loaded = true));
  const t0 = performance.now(), minTime = quick ? 250 : 1700, maxTime = 4500;
  let shown = 0, finished = false;
  setTimeout(() => { if (!finished) { shown = 100; loaderTick(); } }, maxTime + 1500); // never get stuck
  function loaderTick() {
    if (finished) return;
    const el = performance.now() - t0;
    const goal = loaded || el > maxTime ? 100 : Math.min(92, (el / minTime) * 92);
    shown += (goal - shown) * (quick ? 0.4 : 0.09);
    if (goal === 100 && (100 - shown < 0.6 || shown >= 100) && el >= minTime) shown = 100;
    num.textContent = String(Math.round(shown)).padStart(3, "0");
    bar.style.width = shown + "%";
    ltc.textContent = tc(el / 1000);
    if (shown < 100) return requestAnimationFrame(loaderTick);
    finished = true;
    if (ANIM) {
      gsap.timeline()
        .to(".loader-count, .loader-tc, .loader-top", { y: -60, opacity: 0, duration: 0.5, ease: "expo.in", stagger: 0.04 })
        .to(loader, { clipPath: "inset(0 0 100% 0)", duration: 0.9, ease: "expo.inOut", onComplete: () => loader.remove() }, "-=0.15")
        .add(intro, "-=0.55");
    } else { loader.remove(); intro(); }
  }
  requestAnimationFrame(loaderTick);

  scrollAnimations();
  if (ANIM) {
    document.fonts && document.fonts.ready.then(() => { layoutRing(); ST.refresh(); });
    addEventListener("load", () => ST.refresh());
  }
  addEventListener("resize", layoutRing);

  /* ---------------------------------------------------------------- language switch (curtain + reload) */
  $("#langBtn").addEventListener("click", () => {
    const next = AR_ ? "en" : "ar";
    localStorage.setItem("arreels3d-lang", next);
    sessionStorage.setItem("arreels3d-quick", "1");
    const go = () => { const u = new URL(location.href); u.searchParams.delete("lang"); location.href = u.toString(); };
    if (ANIM) gsap.to("#curtain", { y: "0%", duration: 0.7, ease: "expo.inOut", onComplete: go });
    else go();
  });
})();
