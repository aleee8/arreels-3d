/* ARreels Studio: a private editor on top of the real site.
   Open /studio/ (or add ?studio to the address), type the password, then:
   - tap any text to change it (English + Arabic)
   - tap a reel to rename, move, replace or delete it; "+ Reel" adds one from Photos
   - every Save publishes straight to GitHub; the public site updates in about a minute.

   How the password works: a GitHub key that can only change this one repo is stored
   scrambled (AES-GCM) in studio/key.json. Only the password unscrambles it, on the phone itself. */
(() => {
  "use strict";
  const REPO = "aleee8/arreels-3d";
  const BRANCH = "main";
  const API = `https://api.github.com/repos/${REPO}`;
  const KEY_FILE = "studio/key.json";
  const ITER = 600000;

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const AR = window.AR3D || {};
  const lang = document.documentElement.lang === "ar" ? "ar" : "en";
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  const meta = document.createElement("meta");
  meta.name = "robots"; meta.content = "noindex, nofollow";
  document.head.append(meta);
  const css = document.createElement("link");
  css.rel = "stylesheet"; css.href = "css/studio.css?v=2";
  document.head.append(css);

  let token = null;
  let site = clone(window.SITE);
  let editing = true;

  /* ------------------------------------------------------------------ small UI helpers */
  const ui = document.createElement("div");
  ui.className = "st-root";
  ui.setAttribute("data-lenis-prevent", "");
  document.body.append(ui);

  function toast(msg, kind = "") {
    let t = $(".st-toast", ui);
    if (!t) { t = document.createElement("div"); t.className = "st-toast"; ui.append(t); }
    t.className = "st-toast is-on " + kind;
    t.innerHTML = msg;
    clearTimeout(t._h);
    if (kind !== "busy") t._h = setTimeout(() => t.classList.remove("is-on"), kind === "bad" ? 7000 : 3600);
  }

  function sheet(title, bodyHTML, { wide = false } = {}) {
    closeSheet();
    const s = document.createElement("div");
    s.className = "st-sheet-wrap";
    s.innerHTML = `<div class="st-sheet${wide ? " wide" : ""}" role="dialog" aria-modal="true">
        <div class="st-grab"></div>
        <header><h3>${esc(title)}</h3><button class="st-x" type="button" aria-label="Close">✕</button></header>
        <div class="st-body">${bodyHTML}</div>
      </div>`;
    ui.append(s);
    requestAnimationFrame(() => s.classList.add("is-on"));
    $(".st-x", s).onclick = closeSheet;
    s.addEventListener("click", (e) => { if (e.target === s && !s.dataset.busy) closeSheet(); });
    AR.lenis && AR.lenis.stop();
    return s;
  }
  function closeSheet() {
    const s = $(".st-sheet-wrap", ui);
    if (!s || s.dataset.busy) return;
    s.classList.remove("is-on");
    setTimeout(() => s.remove(), 320);
    AR.lenis && AR.lenis.start();
  }

  /* ------------------------------------------------------------------ crypto (password <-> key) */
  const enc = new TextEncoder(), dec = new TextDecoder();
  const toB64 = (buf) => { let s = ""; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
  const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function deriveKey(pw, salt, iter) {
    const base = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  async function seal(secret, pw) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(pw, salt, ITER);
    const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(secret));
    return { v: 1, iter: ITER, salt: toB64(salt), iv: toB64(iv), data: toB64(data) };
  }
  async function unseal(box, pw) {
    const key = await deriveKey(pw, fromB64(box.salt), box.iter);
    return dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(box.iv) }, key, fromB64(box.data)));
  }

  /* ------------------------------------------------------------------ GitHub */
  async function gh(path, opt = {}) {
    const r = await fetch(API + path, {
      ...opt,
      headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...(opt.body ? { "Content-Type": "application/json" } : {}), ...(opt.headers || {}) },
    });
    if (r.status === 401) throw new Error("The GitHub key has expired or was removed. Open “Set up the key” on the lock screen and add a new one.");
    if (!r.ok) throw new Error(`GitHub said ${r.status}: ${(await r.text()).slice(0, 160)}`);
    if (r.status === 204) return null;
    const raw = /\.raw/.test((opt.headers && opt.headers.Accept) || ""); // a file's own text (its type still says "json")
    return raw ? r.text() : r.json();
  }
  // upload a big file with a progress bar (fetch can't report upload progress)
  function uploadBlob(b64, onProg) {
    return new Promise((res, rej) => {
      const x = new XMLHttpRequest();
      x.open("POST", API + "/git/blobs");
      x.setRequestHeader("Authorization", "Bearer " + token);
      x.setRequestHeader("Accept", "application/vnd.github+json");
      x.setRequestHeader("Content-Type", "application/json");
      x.upload.onprogress = (e) => e.lengthComputable && onProg && onProg(e.loaded / e.total);
      x.onload = () => (x.status < 300 ? res(JSON.parse(x.responseText))
        : rej(new Error(x.status === 401 ? "The GitHub key has expired or was removed. Open “Set up the key” on the lock screen and add a new one." : `Upload failed (${x.status})`)));
      x.onerror = () => rej(new Error("Upload failed: check the internet connection."));
      x.send(JSON.stringify({ content: b64, encoding: "base64" }));
    });
  }
  const blobToB64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(blob); });

  // one commit with several files: [{path, text} | {path, blob} | {path, remove: true}]
  let queue = Promise.resolve();
  function commit(files, message, onProg) {
    const run = async () => {
      const tree = [];
      const big = files.filter((f) => f.blob);
      let done = 0;
      for (const f of files) {
        if (f.remove) { tree.push({ path: f.path, mode: "100644", type: "blob", sha: null }); continue; }
        if (f.blob) {
          const b = await uploadBlob(await blobToB64(f.blob), (p) => onProg && onProg((done + p) / big.length));
          done++;
          tree.push({ path: f.path, mode: "100644", type: "blob", sha: b.sha });
        } else {
          const b = await gh("/git/blobs", { method: "POST", body: JSON.stringify({ content: f.text, encoding: "utf-8" }) });
          tree.push({ path: f.path, mode: "100644", type: "blob", sha: b.sha });
        }
      }
      for (let attempt = 0; attempt < 3; attempt++) {
        const ref = await gh(`/git/ref/heads/${BRANCH}`);
        const parent = await gh(`/git/commits/${ref.object.sha}`);
        const t = await gh("/git/trees", { method: "POST", body: JSON.stringify({ base_tree: parent.tree.sha, tree }) });
        const c = await gh("/git/commits", { method: "POST", body: JSON.stringify({ message: message + "\n\n(via ARreels Studio)", tree: t.sha, parents: [ref.object.sha] }) });
        try { await gh(`/git/refs/heads/${BRANCH}`, { method: "PATCH", body: JSON.stringify({ sha: c.sha }) }); return; }
        catch (e) { if (attempt === 2) throw e; await wait(800); } // someone else saved at the same moment: try again on top
      }
    };
    const p = queue.then(run);
    queue = p.catch(() => {});
    return p;
  }

  /* ------------------------------------------------------------------ content.js read / write */
  const HEADER = "/* Site text & media. Edited with ARreels Studio (/studio/) or by hand. */\n";
  const noDraft = (k, v) => (k === "_new" ? undefined : v); // never save a half-filled "new reel" form
  const contentFile = (s) => HEADER + "window.SITE = " + JSON.stringify(s, noDraft, 2) + ";\n";
  function parseContent(text) {
    const m = text.match(/window\.SITE\s*=\s*(\{[\s\S]*\})\s*;?\s*$/);
    return m ? JSON.parse(m[1]) : null;
  }
  function remember() {
    delete site._new;
    window.SITE = clone(site);
    try { localStorage.setItem("arreels3d-studio-site", JSON.stringify({ t: Date.now(), site })); } catch (e) { /* storage full: fine */ }
  }
  async function saveSite(message, extraFiles = [], onProg) {
    toast("Publishing…", "busy");
    await commit([...extraFiles, { path: "js/content.js", text: contentFile(site) }], message, onProg);
    remember();
    toast("Saved ✓ &nbsp;The public site updates in about a minute.", "good");
  }
  function reloadHere() {
    sessionStorage.setItem("arreels3d-studio-y", String(Math.round(scrollY)));
    sessionStorage.setItem("arreels3d-quick", "1");
    location.reload();
  }

  /* ------------------------------------------------------------------ lock screen */
  const KEEP = "arreels3d-studio-token";
  function lockScreen(mode = "unlock", note = "") {
    document.body.classList.add("st-locked");
    let l = $(".st-lock", ui);
    if (!l) { l = document.createElement("div"); l.className = "st-lock"; ui.append(l); }
    const setup = mode === "setup";
    l.innerHTML = `<form class="st-lock-card" autocomplete="off">
        <div class="st-logo"><span>AR</span>reels <em>Studio</em></div>
        ${setup ? `<p class="st-p">One-time setup. Paste a GitHub key (fine-grained token) that can change <b>${REPO}</b> (Contents: read &amp; write), then choose the password you'll use to edit the site.</p>
          <label>GitHub key<input name="tok" type="password" required placeholder="github_pat_…" autocapitalize="off" spellcheck="false"></label>
          <label>New password<input name="pw" type="password" required minlength="10" placeholder="10+ characters"></label>
          <label>Same password again<input name="pw2" type="password" required minlength="10"></label>`
        : `<p class="st-p">This page is private. Enter the password to edit the site.</p>
          <label>Password<input name="pw" type="password" required autofocus autocomplete="current-password"></label>
          <label class="st-check"><input name="keep" type="checkbox"> Keep me signed in on this phone</label>`}
        <p class="st-err" role="alert">${esc(note)}</p>
        <button class="st-btn st-primary" type="submit">${setup ? "Save key & password" : "Unlock"}</button>
        <div class="st-lock-links">
          ${setup ? `<a href="#" data-go="unlock">Back</a>` : `<a href="#" data-go="setup">Set up the key</a>`}
          <a href="./">View the public site</a>
        </div>
      </form>`;
    const f = $("form", l), err = $(".st-err", l), btn = $("button[type=submit]", l);
    $$("[data-go]", l).forEach((a) => (a.onclick = (e) => { e.preventDefault(); lockScreen(a.dataset.go); }));
    f.onsubmit = async (e) => {
      e.preventDefault();
      err.textContent = ""; btn.disabled = true; btn.textContent = setup ? "Checking the key…" : "Unlocking…";
      try {
        if (setup) {
          if (f.pw.value !== f.pw2.value) throw new Error("The two passwords are different.");
          token = f.tok.value.trim();
          const repo = await gh("");
          if (!repo.permissions || !repo.permissions.push) throw new Error("This key can't change the repo. Give it Contents: read and write.");
          await commit([{ path: KEY_FILE, text: JSON.stringify(await seal(token, f.pw.value), null, 2) + "\n" }], "Studio: set the editor password");
          sessionStorage.setItem(KEEP, token);
          toast("Key saved ✓ &nbsp;From now on only the password is needed.", "good");
        } else {
          const r = await fetch(KEY_FILE + "?t=" + Date.now(), { cache: "no-store" });
          if (!r.ok) throw new Error("No key is set up yet. Tap “Set up the key”.");
          try { token = await unseal(await r.json(), f.pw.value); } catch (x) { throw new Error("Wrong password."); }
          (f.keep.checked ? localStorage : sessionStorage).setItem(KEEP, token);
        }
        l.remove(); document.body.classList.remove("st-locked");
        start();
      } catch (x) {
        token = null;
        err.textContent = x.message || String(x);
        btn.disabled = false; btn.textContent = setup ? "Save key & password" : "Unlock";
      }
    };
  }

  /* ------------------------------------------------------------------ what can be edited */
  // a field: {type, label, path, ...}; types: text, i18n, i18n-long, rich, list, paras
  const get = (path) => path.reduce((o, k) => (o == null ? o : o[k]), site);
  const set = (path, v) => { let o = site; path.slice(0, -1).forEach((k, i) => { if (o[k] == null) o[k] = typeof path[i + 1] === "number" ? [] : {}; o = o[k]; }); o[path[path.length - 1]] = v; };
  const idx = (el, sel) => $$(sel).indexOf(el);
  const L = (o) => (o == null ? "" : typeof o === "string" ? o : o[lang] ?? o.en ?? "");

  function resolve(t) {
    let el;
    if (t.closest(".st-root, #langBtn, .lightbox, .reel, #ringStage .ring")) return null;
    if ((el = t.closest("#heroBadge"))) return { el, title: "Views badge", reload: true, fields: [
      { type: "text", label: "Number", path: ["heroBadge", "value"] },
      { type: "i18n", label: "Text under it", path: ["heroBadge", "label"] }] };
    if ((el = t.closest("#phone, #heroStage"))) return { el, title: "Hero video", video: "showreel" };
    if ((el = t.closest(".card"))) { const i = idx(el, ".card"); return { el, title: `Package ${i + 1}`, reload: true, fields: [
      { type: "i18n", label: "Name", path: ["services", i, "name"] },
      { type: "i18n", label: "Price", path: ["services", i, "price"] },
      { type: "i18n-long", label: "Description", path: ["services", i, "desc"] },
      { type: "list", label: "What's included (one per line)", path: ["services", i, "features"] },
      { type: "check", label: "Highlight as “Most popular”", path: ["services", i, "featured"] }] }; }
    if ((el = t.closest(".step"))) { const i = idx(el, ".step"); return { el, title: `Step ${i + 1}`, reload: true, fields: [
      { type: "i18n", label: "Title", path: ["process", i, "title"] },
      { type: "i18n-long", label: "Text", path: ["process", i, "text"] }] }; }
    if ((el = t.closest(".stat"))) { const i = idx(el, ".stat"); return { el, title: `Number ${i + 1}`, reload: true, fields: [
      { type: "text", label: "Number (like 100K+)", path: ["stats", i, "value"] },
      { type: "i18n", label: "Label", path: ["stats", i, "label"] }] }; }
    if ((el = t.closest(".bts-card"))) { const i = el.classList.contains("bts-empty") ? -1 : idx(el, ".bts-card"); return { el, open: () => openBts(i) }; }
    if ((el = t.closest("#aboutText"))) return { el, title: "About text", reload: true, fields: [
      { type: "paras", label: "Text (leave an empty line between paragraphs)", path: ["about", "text"] }] };
    if ((el = t.closest(".owner-first"))) return { el, title: "First name", reload: true, fields: [{ type: "i18n", label: "First name", path: ["firstName"] }] };
    if ((el = t.closest(".owner-name, .owner-loc"))) return { el, title: "Name & place", reload: true, fields: [
      { type: "i18n", label: "Full name", path: ["ownerName"] }, { type: "i18n", label: "Location", path: ["location"] }] };
    if ((el = t.closest("#aboutPhoto"))) return { el, open: openPhoto };
    if ((el = t.closest("[data-html]"))) return { el, title: "Headline", reload: true, fields: [
      { type: "rich", label: "Headline", path: ["wording", el.dataset.html], hint: "Put *stars* around words to make them brown. A new line makes a line break." }] };
    if ((el = t.closest("[data-t]"))) { const k = el.dataset.t; return { el, title: "Text", live: true, fields: [
      { type: (W(k).length > 60 ? "i18n-long" : "i18n"), label: "Text", path: ["wording", k] }] }; }
    return null;
  }
  const W = (k) => L(site.wording && site.wording[k]);
  const EDITABLE = "[data-t], [data-html], .card, .step, .stat, .bts-card, #aboutPhoto, #heroBadge, #phone, #aboutText, .owner-first, .owner-name, .owner-loc";

  // rich headline <-> simple text with *stars*
  const richToText = (h) => { const d = document.createElement("div"); d.innerHTML = String(h || "").replace(/&nbsp;/g, " ").replace(/<br\s*\/?>/gi, "\n").replace(/<\/?em>/gi, "*"); return d.textContent; };
  const textToRich = (s) => esc(s.trim()).replace(/\*([^*]+)\*/g, "<em>$1</em>").replace(/\n/g, "<br>");

  function fieldHTML(f, n) {
    const v = get(f.path);
    const two = (a, b, long) => `<div class="st-two">
        <label><span>English</span>${long ? `<textarea name="en${n}" rows="${long}">${esc(a)}</textarea>` : `<input name="en${n}" value="${esc(a)}">`}</label>
        <label class="ar"><span>عربي</span>${long ? `<textarea name="ar${n}" rows="${long}" dir="rtl">${esc(b)}</textarea>` : `<input name="ar${n}" dir="rtl" value="${esc(b)}">`}</label></div>`;
    const head = `<div class="st-field"><p class="st-label">${esc(f.label)}</p>${f.hint ? `<p class="st-hint">${esc(f.hint)}</p>` : ""}`;
    if (f.type === "text") return head + `<input name="v${n}" value="${esc(v ?? "")}"></div>`;
    if (f.type === "check") return `<div class="st-field"><label class="st-check"><input type="checkbox" name="c${n}"${v ? " checked" : ""}> ${esc(f.label)}</label></div>`;
    if (f.type === "i18n") return head + two(v?.en, v?.ar, 0) + "</div>";
    if (f.type === "i18n-long") return head + two(v?.en, v?.ar, 3) + "</div>";
    if (f.type === "paras") return head + two(v?.en, v?.ar, 9) + "</div>";
    if (f.type === "rich") return head + two(richToText(v?.en), richToText(v?.ar), 3) + "</div>";
    if (f.type === "list") return head + two((v?.en || []).join("\n"), (v?.ar || []).join("\n"), 5) + "</div>";
    return "";
  }
  function readField(f, n, form) {
    const g = (k) => (form[k] ? form[k].value : "");
    if (f.type === "text") return g("v" + n).trim();
    if (f.type === "check") return form["c" + n].checked;
    if (f.type === "rich") return { en: textToRich(g("en" + n)), ar: textToRich(g("ar" + n)) };
    if (f.type === "list") { const sp = (s) => s.split("\n").map((x) => x.trim()).filter(Boolean); return { en: sp(g("en" + n)), ar: sp(g("ar" + n)) }; }
    if (f.type === "paras") return { en: g("en" + n).trim(), ar: g("ar" + n).trim() };
    return { en: g("en" + n).trim(), ar: g("ar" + n).trim() };
  }

  function openEditor(target) {
    if (target.video) return openVideo(target.video);
    if (target.open) return target.open();
    const s = sheet(target.title, `<form class="st-form">${target.fields.map(fieldHTML).join("")}
        <div class="st-actions"><button class="st-btn" type="button" data-cancel>Cancel</button><button class="st-btn st-primary" type="submit">Save &amp; publish</button></div></form>`);
    const form = $("form", s);
    $("[data-cancel]", s).onclick = closeSheet;
    form.onsubmit = async (e) => {
      e.preventDefault();
      const before = clone(site);
      target.fields.forEach((f, n) => set(f.path, readField(f, n, form)));
      if (JSON.stringify(before) === JSON.stringify(site)) return closeSheet();
      lockSheet(s, true);
      try {
        await saveSite(`Studio: edit ${target.title.toLowerCase()}`);
        lockSheet(s, false); closeSheet();
        if (target.live) target.el.textContent = L(get(target.fields[0].path)); else reloadHere();
      } catch (x) { site = before; lockSheet(s, false); toast(esc(x.message), "bad"); }
    };
  }
  function lockSheet(s, on) {
    if (on) s.dataset.busy = "1"; else delete s.dataset.busy;
    $$("button, input, textarea", s).forEach((b) => (b.disabled = on));
  }

  /* ------------------------------------------------------------------ video: shrink on the phone, then upload */
  function pickMime() {
    if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return null;
    return ['video/mp4;codecs="avc1.4d002a,mp4a.40.2"', "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4;codecs=avc1", "video/mp4"].find((m) => MediaRecorder.isTypeSupported(m)) || null;
  }
  function loadVideo(file, box) {
    return new Promise((res, rej) => {
      const v = document.createElement("video");
      v.playsInline = true; v.preload = "auto"; v.src = URL.createObjectURL(file);
      v.setAttribute("playsinline", "");
      box.innerHTML = ""; box.append(v);
      v.onloadedmetadata = () => res(v);
      v.onerror = () => rej(new Error("This video can't be opened here. Try another one."));
    });
  }
  // Plays the video once (in real time) onto a 720p canvas and records it as an MP4. Must start from a tap.
  function shrinkVideo(v, onProg, opts = {}) {
    const len = Math.min(v.duration || 1, opts.maxSec || Infinity); // only the first maxSec seconds are kept
    const mime = pickMime();
    if (!mime) return Promise.reject(new Error("This browser can't convert videos. Use Safari on iPhone or the latest Chrome."));
    const AC = window.AudioContext || window.webkitAudioContext;
    const ac = new AC();
    ac.resume();
    v.muted = false; v.currentTime = 0;
    const first = v.play(); // inside the tap, so the phone allows sound
    return (async () => {
      await first; v.pause(); v.currentTime = 0;
      await new Promise((r) => (v.readyState >= 2 && !v.seeking ? r() : v.addEventListener("seeked", r, { once: true })));
      const W0 = v.videoWidth, H0 = v.videoHeight, k = Math.min(1, 720 / Math.min(W0, H0));
      const w = Math.round((W0 * k) / 2) * 2, h = Math.round((H0 * k) / 2) * 2;
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const ctx = c.getContext("2d");
      const stream = c.captureStream(30);
      if (opts.audio !== false) try { const src = ac.createMediaElementSource(v), dest = ac.createMediaStreamDestination(); src.connect(dest); dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t)); } catch (e) { /* no sound track: fine */ }
      else v.muted = true;
      // quality: 3 Mbps, but lower for long videos so every file stays under ~20 MB (the host's limit is 25 MB a file)
      const vbps = Math.max(700000, Math.min(3000000, Math.floor((20 * 8 * 1048576) / Math.max(1, len)) - 128000));
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: vbps, ...(opts.audio !== false ? { audioBitsPerSecond: 128000 } : {}) });
      const chunks = []; rec.ondataavailable = (e) => e.data && e.data.size && chunks.push(e.data);
      let cover = null, stopped = false, frames = 0;
      const grabCover = () => new Promise((r) => c.toBlob((b) => r(b), "image/jpeg", 0.82));
      const draw = () => {
        if (stopped) return;
        ctx.drawImage(v, 0, 0, w, h);
        frames++;
        if (!cover && v.currentTime >= Math.min(1, len / 3)) { cover = "pending"; grabCover().then((b) => (cover = b)); }
        v.requestVideoFrameCallback ? v.requestVideoFrameCallback(draw) : requestAnimationFrame(draw);
      };
      const done = new Promise((res, rej) => {
        rec.onstop = () => res(new Blob(chunks, { type: "video/mp4" }));
        rec.onerror = (e) => rej(e.error || new Error("Recording failed."));
      });
      // switching apps mid-way: pause the recording too (otherwise it records a frozen picture), then carry on
      const onVis = () => {
        if (stopped || v.ended) return;
        if (document.hidden) { v.pause(); if (rec.state === "recording") rec.pause(); }
        else { if (rec.state === "paused") rec.resume(); v.play().catch(() => {}); }
      };
      document.addEventListener("visibilitychange", onVis);
      const fail = (msg) => { stopped = true; document.removeEventListener("visibilitychange", onVis); try { rec.stop(); } catch (e) { /* already stopped */ } v.pause(); ac.close && ac.close(); return new Error(msg); };
      rec.start(1000);
      draw();
      await v.play();
      let last = -1, still = 0;
      while (!v.ended && v.currentTime < len) {
        await wait(opts.maxSec ? 120 : 400);
        onProg && onProg(Math.min(1, v.currentTime / len));
        if (v.currentTime === last && !document.hidden) { if (++still > 25) throw fail("The video stopped playing. Try again and keep this page open."); } else still = 0;
        last = v.currentTime;
        // the phone is too busy (or the page isn't on screen): the result would be choppy, so stop and say so
        if (v.currentTime > 3 && frames / v.currentTime < 12) throw fail("The phone couldn't keep up, so the video would look choppy. Close other apps, keep this page on screen and try again.");
      }
      if (!v.ended) v.pause();
      ctx.drawImage(v, 0, 0, w, h);
      await wait(250);
      stopped = true; rec.stop();
      document.removeEventListener("visibilitychange", onVis);
      const out = await done;
      if (!(cover instanceof Blob)) cover = await grabCover();
      ac.close && ac.close();
      return { video: out, cover };
    })();
  }
  const slug = (s) => (String(s || "reel").normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "reel") + "-" + Date.now().toString(36);
  const fmt = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
  const usedElsewhere = (path) => JSON.stringify(site).split(JSON.stringify(path)).length > 1;

  // the common "pick a video, then convert & publish" block
  function videoPicker(s, onReady, opts = {}) {
    const zone = $(".st-pick", s), box = $(".st-preview", s), info = $(".st-vinfo", s);
    const input = $("input[type=file]", s);
    let v = null, file = null;
    zone.onclick = () => input.click();
    input.onchange = async () => {
      file = input.files[0];
      if (!file) return;
      info.textContent = "Opening the video…";
      try {
        v = await loadVideo(file, box);
        box.classList.add("is-on");
        info.textContent = `${file.name} · ${fmt(v.duration)} · ${(file.size / 1048576).toFixed(0)} MB`;
        if (opts.maxSec && v.duration > opts.maxSec) info.textContent += ` · only the first ${opts.maxSec} seconds will be used`;
        else if (v.duration > 180) info.textContent += " · long video: converting takes as long as the video";
        onReady(true);
      } catch (x) { info.textContent = x.message; onReady(false); }
    };
    return {
      // call from the button tap
      run(onProg) {
        if (!v) return Promise.reject(new Error("Pick a video first."));
        const small = /\.mp4$/i.test(file.name) && file.size < 15 * 1048576 && Math.min(v.videoWidth, v.videoHeight) <= 1080 && (!opts.maxSec || v.duration <= opts.maxSec + 0.5);
        if (small) { // already web-sized: upload as it is, only make a picture
          v.muted = true; v.currentTime = Math.min(1, v.duration / 3);
          return new Promise((r) => v.addEventListener("seeked", r, { once: true })).then(() => {
            const k = Math.min(1, 720 / Math.min(v.videoWidth, v.videoHeight)), c = document.createElement("canvas");
            c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
            c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
            return new Promise((r) => c.toBlob((b) => r({ video: file, cover: b }), "image/jpeg", 0.82));
          });
        }
        return shrinkVideo(v, onProg, opts);
      },
    };
  }
  const pickBlock = `<div class="st-field"><p class="st-label">Video</p>
      <button type="button" class="st-pick">＋ Choose a video from your phone</button>
      <input type="file" accept="video/*" hidden>
      <div class="st-preview"></div><p class="st-vinfo st-hint"></p></div>`;
  const progBlock = `<div class="st-prog"><p class="st-prog-txt"></p><div class="st-bar"><i></i></div></div>`;
  function progress(s, txt, p) {
    const pr = $(".st-prog", s); pr.classList.add("is-on");
    $(".st-prog-txt", pr).textContent = txt;
    $(".st-bar i", pr).style.transform = `scaleX(${Math.max(0.02, Math.min(1, p))})`;
  }

  // add a new reel (i = -1) or replace the video of reel i, or the hero showreel ("showreel")
  function openVideo(which) {
    const isHero = which === "showreel", isNew = which === -1;
    const r = isHero || isNew ? null : site.reels[which];
    const fields = isHero ? [] : [
      { type: "i18n", label: "Title", path: ["_new", "title"] },
      { type: "i18n", label: "Category (like Food, Fashion)", path: ["_new", "category"] },
      { type: "i18n", label: "Client (optional)", path: ["_new", "client"] }];
    if (!isHero) site._new = clone(r ? { title: r.title, category: r.category, client: r.client } : { title: { en: "", ar: "" }, category: { en: "", ar: "" }, client: { en: "", ar: "" } });
    const title = isHero ? "Replace the hero video" : isNew ? "Add a reel" : "Replace this reel's video";
    const s = sheet(title, `<form class="st-form">${pickBlock}${isNew ? fields.map(fieldHTML).join("") : ""}
        ${isNew ? `<div class="st-field"><label class="st-check"><input type="checkbox" name="first" checked> Show it first</label></div>` : ""}
        <p class="st-hint">The video is made smaller right here on the phone (it plays once, so it takes as long as the video), then published. Keep this page open.</p>
        ${progBlock}
        <div class="st-actions"><button class="st-btn" type="button" data-cancel>Cancel</button><button class="st-btn st-primary" type="submit" disabled>${isNew ? "Add & publish" : "Replace & publish"}</button></div></form>`);
    const form = $("form", s), go = $("button[type=submit]", s);
    $("[data-cancel]", s).onclick = () => { delete site._new; closeSheet(); };
    const picker = videoPicker(s, (ok) => (go.disabled = !ok));
    form.onsubmit = (e) => {
      e.preventDefault();
      let meta = null;
      if (isNew) {
        fields.forEach((f, n) => set(f.path, readField(f, n, form)));
        meta = site._new;
        if (!meta.title.en && !meta.title.ar) { toast("Give the reel a title first.", "bad"); return; }
      }
      const before = clone(site); delete before._new;
      lockSheet(s, true); $(".st-x", s).disabled = true;
      progress(s, "Making the video smaller… 0%", 0);
      picker.run((p) => progress(s, `Making the video smaller… ${Math.round(p * 100)}%`, p)).then(async ({ video, cover }) => {
        if (video.size > 24 * 1048576) throw new Error("The video is too long for the site (max about 3 minutes). Trim it and try again.");
        const base = slug(isHero ? "showreel" : (meta || r).title.en || (meta || r).title.ar);
        const vPath = `assets/videos/${base}.mp4`, cPath = `assets/images/${base}.jpg`;
        const files = [{ path: vPath, blob: video }, { path: cPath, blob: cover }];
        delete site._new;
        let old = [];
        if (isHero) { old = [site.showreel]; site.showreel = vPath; }
        else if (isNew) {
          const reel = { video: vPath, cover: cPath, title: meta.title, client: meta.client, category: meta.category };
          form.first.checked ? site.reels.unshift(reel) : site.reels.push(reel);
        } else { old = [r.video, r.cover]; site.reels[which] = { ...r, video: vPath, cover: cPath }; }
        old.filter((p) => p && p.startsWith("assets/") && !usedElsewhere(p)).forEach((p) => files.push({ path: p, remove: true }));
        progress(s, "Uploading… 0%", 0);
        await saveSite(isHero ? "Studio: replace the hero video" : isNew ? "Studio: add a reel" : "Studio: replace a reel video", files, (p) => progress(s, `Uploading… ${Math.round(p * 100)}%`, p));
        progress(s, "Published ✓", 1);
        lockSheet(s, false); closeSheet(); setTimeout(reloadHere, 600);
      }).catch((x) => {
        site = before;
        lockSheet(s, false); $(".st-x", s).disabled = false;
        $(".st-prog", s).classList.remove("is-on");
        toast(esc(x.message || String(x)), "bad");
      });
    };
  }

  /* ------------------------------------------------------------------ reels list */
  function openReels(focus = -1) {
    const list = site.reels || [];
    const s = sheet("Reels", `<button type="button" class="st-btn st-primary st-add">＋ Add a reel</button>
      <ol class="st-reels">${list.map((r, i) => `<li data-i="${i}"${i === focus ? ' class="is-focus"' : ""}>
          <img src="${esc(r.cover || "")}" alt="" loading="lazy">
          <div class="st-reel-txt"><b>${esc(L(r.title) || "Untitled")}</b><span>${esc(L(r.category))}${L(r.client) ? " · " + esc(L(r.client)) : ""}</span></div>
          <div class="st-reel-btns">
            <button type="button" data-a="up" aria-label="Move up"${i === 0 ? " disabled" : ""}>↑</button>
            <button type="button" data-a="down" aria-label="Move down"${i === list.length - 1 ? " disabled" : ""}>↓</button>
            <button type="button" data-a="edit">Edit</button>
            <button type="button" data-a="video">Video</button>
            <button type="button" data-a="del" class="st-danger" aria-label="Delete">✕</button>
          </div></li>`).join("")}</ol>`, { wide: true });
    $(".st-add", s).onclick = () => openVideo(-1);
    const f = $(".is-focus", s); if (f) setTimeout(() => f.scrollIntoView({ block: "center", behavior: "smooth" }), 350);
    $$(".st-reels button", s).forEach((b) => (b.onclick = async () => {
      const i = +b.closest("li").dataset.i, a = b.dataset.a;
      if (a === "edit") return openReelText(i);
      if (a === "video") return openVideo(i);
      const before = clone(site);
      let files = [], msg = "";
      if (a === "up" || a === "down") { const j = a === "up" ? i - 1 : i + 1; [site.reels[i], site.reels[j]] = [site.reels[j], site.reels[i]]; msg = "Studio: reorder reels"; }
      if (a === "del") {
        if (!confirmInline(b)) return;
        const [gone] = site.reels.splice(i, 1);
        [gone.video, gone.cover].filter((p) => p && p.startsWith("assets/") && !usedElsewhere(p)).forEach((p) => files.push({ path: p, remove: true }));
        msg = "Studio: delete a reel";
      }
      lockSheet(s, true);
      try { await saveSite(msg, files); lockSheet(s, false); closeSheet(); setTimeout(reloadHere, 400); }
      catch (x) { site = before; lockSheet(s, false); toast(esc(x.message), "bad"); }
    }));
  }
  // delete needs a second tap on the same button (no pop-up dialogs)
  function confirmInline(b) {
    if (b.dataset.sure) return true;
    b.dataset.sure = "1"; b.textContent = "Sure?"; b.classList.add("is-sure");
    setTimeout(() => { delete b.dataset.sure; b.textContent = "✕"; b.classList.remove("is-sure"); }, 3000);
    return false;
  }
  function openReelText(i) {
    openEditor({ title: `Reel ${i + 1}`, reload: true, fields: [
      { type: "i18n", label: "Title", path: ["reels", i, "title"] },
      { type: "i18n", label: "Category", path: ["reels", i, "category"] },
      { type: "i18n", label: "Client", path: ["reels", i, "client"] }] });
  }

  /* ------------------------------------------------------------------ behind-the-scenes clips (about.bts) */
  const BTS_MAX = 15; // seconds kept from each clip (they loop silently on the site)
  const btsList = () => { site.about = site.about || {}; site.about.bts = (site.about.bts || []).filter((b) => b && (b.video || b.photo)); return site.about.bts; };
  function openBts(focus = -1) {
    const list = btsList();
    const s = sheet("Behind the scenes", `<button type="button" class="st-btn st-primary st-add">＋ Add a clip</button>
      <p class="st-hint">Short clips from your shoots. They play on a loop without sound; only the first ${BTS_MAX} seconds of each are used.</p>
      <ol class="st-reels">${list.map((b, i) => `<li data-i="${i}"${i === focus ? ' class="is-focus"' : ""}>
          <img src="${esc(b.photo || "")}" alt="" loading="lazy">
          <div class="st-reel-txt"><b>${esc(L(b.caption) || "No caption")}</b><span>Clip ${i + 1}</span></div>
          <div class="st-reel-btns">
            <button type="button" data-a="up" aria-label="Move up"${i === 0 ? " disabled" : ""}>↑</button>
            <button type="button" data-a="down" aria-label="Move down"${i === list.length - 1 ? " disabled" : ""}>↓</button>
            <button type="button" data-a="text">Caption</button>
            <button type="button" data-a="video">Video</button>
            <button type="button" data-a="del" class="st-danger" aria-label="Delete">✕</button>
          </div></li>`).join("")}</ol>`, { wide: true });
    $(".st-add", s).onclick = () => openBtsVideo(-1);
    const f = $(".is-focus", s); if (f) setTimeout(() => f.scrollIntoView({ block: "center", behavior: "smooth" }), 350);
    $$(".st-reels button", s).forEach((b) => (b.onclick = async () => {
      const i = +b.closest("li").dataset.i, a = b.dataset.a;
      if (a === "text") return openEditor({ title: `Clip ${i + 1}`, reload: true, fields: [{ type: "i18n", label: "Caption", path: ["about", "bts", i, "caption"] }] });
      if (a === "video") return openBtsVideo(i);
      const before = clone(site);
      const L2 = btsList();
      let files = [], msg = "";
      if (a === "up" || a === "down") { const j = a === "up" ? i - 1 : i + 1; [L2[i], L2[j]] = [L2[j], L2[i]]; msg = "Studio: reorder behind-the-scenes clips"; }
      if (a === "del") {
        if (!confirmInline(b)) return;
        const [gone] = L2.splice(i, 1);
        [gone.video, gone.photo].filter((p) => p && p.startsWith("assets/") && !usedElsewhere(p)).forEach((p) => files.push({ path: p, remove: true }));
        msg = "Studio: delete a behind-the-scenes clip";
      }
      lockSheet(s, true);
      try { await saveSite(msg, files); lockSheet(s, false); closeSheet(); setTimeout(reloadHere, 400); }
      catch (x) { site = before; lockSheet(s, false); toast(esc(x.message), "bad"); }
    }));
  }
  // add a clip (i = -1) or replace the video of clip i
  function openBtsVideo(which) {
    const isNew = which < 0;
    const old = isNew ? null : btsList()[which];
    const fields = [{ type: "i18n", label: "Caption (like “Studio shoot”)", path: ["_new", "caption"] }];
    site._new = { caption: clone((old && old.caption) || { en: "", ar: "" }) };
    const s = sheet(isNew ? "Add a clip" : "Replace this clip", `<form class="st-form">${pickBlock}${isNew ? fields.map(fieldHTML).join("") : ""}
        ${isNew ? `<div class="st-field"><label class="st-check"><input type="checkbox" name="first" checked> Show it first</label></div>` : ""}
        <p class="st-hint">The clip is made smaller right here on the phone, without sound, and only the first ${BTS_MAX} seconds are kept. Keep this page open.</p>
        ${progBlock}
        <div class="st-actions"><button class="st-btn" type="button" data-cancel>Cancel</button><button class="st-btn st-primary" type="submit" disabled>${isNew ? "Add & publish" : "Replace & publish"}</button></div></form>`);
    const form = $("form", s), go = $("button[type=submit]", s);
    $("[data-cancel]", s).onclick = () => { delete site._new; closeSheet(); };
    const picker = videoPicker(s, (ok) => (go.disabled = !ok), { audio: false, maxSec: BTS_MAX });
    form.onsubmit = (e) => {
      e.preventDefault();
      if (isNew) fields.forEach((f, n) => set(f.path, readField(f, n, form)));
      const caption = site._new.caption;
      const before = clone(site); delete before._new;
      lockSheet(s, true); $(".st-x", s).disabled = true;
      progress(s, "Making the clip smaller… 0%", 0);
      picker.run((p) => progress(s, `Making the clip smaller… ${Math.round(p * 100)}%`, p)).then(async ({ video, cover }) => {
        if (video.size > 24 * 1048576) throw new Error("The clip is too big for the site. Try a shorter one.");
        const base = slug(caption.en || caption.ar || "clip");
        const vPath = `assets/bts/${base}.mp4`, cPath = `assets/bts/${base}.jpg`;
        const files = [{ path: vPath, blob: video }, { path: cPath, blob: cover }];
        delete site._new;
        const list = btsList();
        let gone = [];
        if (isNew) { const clip = { video: vPath, photo: cPath, caption }; form.first.checked ? list.unshift(clip) : list.push(clip); }
        else { gone = [old.video, old.photo]; list[which] = { ...old, video: vPath, photo: cPath }; }
        gone.filter((p) => p && p.startsWith("assets/") && !usedElsewhere(p)).forEach((p) => files.push({ path: p, remove: true }));
        progress(s, "Uploading… 0%", 0);
        await saveSite(isNew ? "Studio: add a behind-the-scenes clip" : "Studio: replace a behind-the-scenes clip", files, (p) => progress(s, `Uploading… ${Math.round(p * 100)}%`, p));
        progress(s, "Published ✓", 1);
        lockSheet(s, false); closeSheet(); setTimeout(reloadHere, 600);
      }).catch((x) => {
        site = before;
        lockSheet(s, false); $(".st-x", s).disabled = false;
        $(".st-prog", s).classList.remove("is-on");
        toast(esc(x.message || String(x)), "bad");
      });
    };
  }

  /* ------------------------------------------------------------------ the About photo */
  // make a phone photo web-sized (the phone already turns HEIC into JPEG when it is picked)
  function shrinkPhoto(file, maxSide = 1400) {
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement("canvas");
        c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(img.src);
        c.toBlob((b) => (b ? res(b) : rej(new Error("This photo can't be used. Try another one."))), "image/jpeg", 0.86);
      };
      img.onerror = () => rej(new Error("This photo can't be opened here. Try another one."));
      img.src = URL.createObjectURL(file);
    });
  }
  function openPhoto() {
    site.about = site.about || {};
    const cur = site.about.photo || "", pos = site.about.photoPos || "50% 50%";
    const POS = [["50% 15%", "Top"], ["50% 50%", "Middle"], ["50% 85%", "Bottom"]];
    const near = POS.reduce((a, b) => (Math.abs(parseFloat(b[0].split(" ")[1]) - parseFloat(pos.split(" ")[1])) < Math.abs(parseFloat(a[0].split(" ")[1]) - parseFloat(pos.split(" ")[1])) ? b : a))[0];
    const s = sheet("About photo", `<form class="st-form">
        <div class="st-field"><p class="st-label">Photo</p>
          <div class="st-photo"><img alt="" src="${esc(cur)}"${cur ? "" : " hidden"} style="object-position:${esc(pos)}"></div>
          <button type="button" class="st-pick">＋ Choose a photo from your phone</button>
          <input type="file" accept="image/*" hidden><p class="st-hint st-pinfo"></p></div>
        <div class="st-field"><p class="st-label">Which part of the photo to show</p>
          <div class="st-seg">${POS.map(([v, l]) => `<label><input type="radio" name="pos" value="${v}"${v === near ? " checked" : ""}> ${l}</label>`).join("")}</div></div>
        ${progBlock}
        <div class="st-actions"><button class="st-btn" type="button" data-cancel>Cancel</button><button class="st-btn st-primary" type="submit">Save &amp; publish</button></div></form>`);
    const form = $("form", s), img = $(".st-photo img", s), input = $("input[type=file]", s), info = $(".st-pinfo", s);
    let file = null;
    $("[data-cancel]", s).onclick = closeSheet;
    $(".st-pick", s).onclick = () => input.click();
    input.onchange = () => {
      file = input.files[0];
      if (!file) return;
      img.src = URL.createObjectURL(file); img.hidden = false;
      info.textContent = `${file.name} · ${(file.size / 1048576).toFixed(1)} MB`;
    };
    $$("input[name=pos]", s).forEach((r) => (r.onchange = () => (img.style.objectPosition = r.value)));
    form.onsubmit = async (e) => {
      e.preventDefault();
      const newPos = form.pos.value;
      if (!file && newPos === pos) return closeSheet();
      const before = clone(site);
      lockSheet(s, true); $(".st-x", s).disabled = true;
      try {
        const files = [];
        if (file) {
          progress(s, "Making the photo smaller…", 0.1);
          const blob = await shrinkPhoto(file);
          const path = `assets/photos/${slug("photo")}.jpg`;
          files.push({ path, blob });
          site.about.photo = path;
          if (cur && cur.startsWith("assets/") && !usedElsewhere(cur)) files.push({ path: cur, remove: true });
        }
        site.about.photoPos = newPos;
        progress(s, "Uploading… 0%", 0);
        await saveSite("Studio: change the About photo", files, (p) => progress(s, `Uploading… ${Math.round(p * 100)}%`, p));
        progress(s, "Published ✓", 1);
        lockSheet(s, false); closeSheet(); setTimeout(reloadHere, 500);
      } catch (x) {
        site = before;
        lockSheet(s, false); $(".st-x", s).disabled = false;
        $(".st-prog", s).classList.remove("is-on");
        toast(esc(x.message || String(x)), "bad");
      }
    };
  }

  /* ------------------------------------------------------------------ settings */
  function openSettings() {
    const fields = [
      { type: "text", label: "WhatsApp number (with country code, like 96181278818)", path: ["whatsappNumber"] },
      { type: "i18n-long", label: "Message that WhatsApp starts with", path: ["whatsappMessage"] },
      { type: "text", label: "Instagram username", path: ["instagram"] },
      { type: "i18n", label: "Full name", path: ["ownerName"] },
      { type: "i18n", label: "Location", path: ["location"] }];
    const s = sheet("Settings", `<form class="st-form">${fields.map(fieldHTML).join("")}
        <div class="st-actions"><button class="st-btn" type="button" data-pw>Change password</button><button class="st-btn" type="button" data-hero>Replace hero video</button></div>
        <div class="st-actions"><button class="st-btn" type="button" data-bts>Behind-the-scenes clips</button><button class="st-btn" type="button" data-photo>About photo</button></div>
        <div class="st-actions"><button class="st-btn" type="button" data-cancel>Cancel</button><button class="st-btn st-primary" type="submit">Save &amp; publish</button></div></form>`);
    const form = $("form", s);
    $("[data-cancel]", s).onclick = closeSheet;
    $("[data-hero]", s).onclick = () => openVideo("showreel");
    $("[data-pw]", s).onclick = openPassword;
    $("[data-bts]", s).onclick = () => openBts();
    $("[data-photo]", s).onclick = openPhoto;
    form.onsubmit = async (e) => {
      e.preventDefault();
      const before = clone(site);
      fields.forEach((f, n) => set(f.path, readField(f, n, form)));
      site.whatsappNumber = String(site.whatsappNumber).replace(/\D/g, "");
      site.instagram = String(site.instagram).replace(/^@/, "").trim();
      if (JSON.stringify(before) === JSON.stringify(site)) return closeSheet();
      lockSheet(s, true);
      try { await saveSite("Studio: edit settings"); lockSheet(s, false); closeSheet(); setTimeout(reloadHere, 400); }
      catch (x) { site = before; lockSheet(s, false); toast(esc(x.message), "bad"); }
    };
  }
  function openPassword() {
    const s = sheet("Change password", `<form class="st-form">
        <div class="st-field"><p class="st-label">New password</p><input name="pw" type="password" minlength="10" required placeholder="10+ characters"></div>
        <div class="st-field"><p class="st-label">Same password again</p><input name="pw2" type="password" minlength="10" required></div>
        <div class="st-actions"><button class="st-btn" type="button" data-cancel>Cancel</button><button class="st-btn st-primary" type="submit">Save</button></div></form>`);
    const form = $("form", s);
    $("[data-cancel]", s).onclick = closeSheet;
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (form.pw.value !== form.pw2.value) return toast("The two passwords are different.", "bad");
      lockSheet(s, true);
      try {
        await commit([{ path: KEY_FILE, text: JSON.stringify(await seal(token, form.pw.value), null, 2) + "\n" }], "Studio: change the editor password");
        lockSheet(s, false); closeSheet(); toast("Password changed ✓", "good");
      } catch (x) { lockSheet(s, false); toast(esc(x.message), "bad"); }
    };
  }

  /* ------------------------------------------------------------------ the editor bar + tap-to-edit */
  function start() {
    const dock = document.createElement("div");
    dock.className = "st-dock";
    dock.innerHTML = `<span class="st-badge"><i></i>Studio</span>
      <button type="button" data-d="edit" class="is-on" aria-pressed="true">✎ <span>Edit</span></button>
      <button type="button" data-d="reels">🎞 <span>Reels</span></button>
      <button type="button" data-d="add" class="st-plus">＋ <span>Reel</span></button>
      <button type="button" data-d="settings" aria-label="Settings">⚙</button>
      <button type="button" data-d="lock" aria-label="Lock">🔒</button>`;
    ui.append(dock);
    document.body.classList.add("st-editing");
    $$("[data-d]", dock).forEach((b) => (b.onclick = () => {
      const d = b.dataset.d;
      if (d === "edit") {
        editing = !editing;
        b.classList.toggle("is-on", editing); b.setAttribute("aria-pressed", String(editing));
        document.body.classList.toggle("st-editing", editing);
        toast(editing ? "Edit mode: tap any text or reel to change it." : "Preview mode: the site works like for visitors.");
      }
      if (d === "reels") openReels();
      if (d === "add") openVideo(-1);
      if (d === "settings") openSettings();
      if (d === "lock") { sessionStorage.removeItem(KEEP); localStorage.removeItem(KEEP); token = null; location.href = "./"; }
    }));
    $$(EDITABLE).forEach((el) => el.classList.add("st-ed"));

    // tap-to-edit (capture phase, so links and buttons don't fire while editing)
    document.addEventListener("click", (e) => {
      if (!editing || e.target.closest(".st-root")) return;
      const t = resolve(e.target);
      if (!t) { if (e.target.closest("main a, .fab")) { e.preventDefault(); e.stopPropagation(); toast("Links are off while editing. Tap ✎ to switch to preview."); } return; }
      e.preventDefault(); e.stopPropagation();
      openEditor(t);
    }, true);
    AR.onReel = (i) => { if (!editing) return false; openReels(i); return true; };

    toast("Unlocked ✓ &nbsp;Tap any text or reel to change it.", "good");
    syncFromGitHub();
  }

  // if the site was changed somewhere else (another phone, or by hand), load that first
  async function syncFromGitHub() {
    try {
      const text = await gh(`/contents/js/content.js?ref=${BRANCH}`, { headers: { Accept: "application/vnd.github.raw+json" } });
      const latest = parseContent(text);
      if (latest && JSON.stringify(latest) !== JSON.stringify(window.SITE) && !sessionStorage.getItem("arreels3d-studio-synced")) {
        site = latest; remember();
        sessionStorage.setItem("arreels3d-studio-synced", "1");
        return reloadHere();
      }
      sessionStorage.removeItem("arreels3d-studio-synced");
    } catch (x) { toast(esc(x.message), "bad"); }
  }

  /* ------------------------------------------------------------------ go */
  // come back to the same spot after a save reloads the page
  const y = +sessionStorage.getItem("arreels3d-studio-y");
  sessionStorage.removeItem("arreels3d-studio-y");
  if (y) {
    const back = () => (AR.ready ? setTimeout(() => (AR.lenis ? AR.lenis.scrollTo(y, { immediate: true }) : scrollTo(0, y)), 300) : setTimeout(back, 100));
    back();
  }
  token = sessionStorage.getItem(KEEP) || localStorage.getItem(KEEP);
  if (token) start(); else lockScreen();
})();
