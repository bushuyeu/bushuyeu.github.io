/* /sliceoflife album pages and /sliceoflife/all: tile retry, full-screen viewer, ?review, ?pick, ?results (issues #65, #165, #281). */
/* Retry a tile image that fails to load (for example a passing 503 from the GitHub Pages CDN): browsers do not
   retry a failed <img>, so the tile would show only its alt text until a reload. Two tries, after 1.5 s and 3 s. */
Array.prototype.forEach.call(document.querySelectorAll(".slice img"), function (im) {
  var tries = 0;
  im.addEventListener("error", function () {
    if (tries >= 2) return;
    tries++;
    var src = im.getAttribute("src").split("?")[0] + "?retry=" + tries;
    setTimeout(function () { im.src = src; }, 1500 * tries);
  });
});
/* Full-screen viewer: arrows, arrow keys, swipe, Esc; #n opens photo n. Without JS the links open the image file. */
(function () {
  var links = Array.prototype.slice.call(document.querySelectorAll(".slice a"));
  var lb = document.getElementById("lb"), img = document.getElementById("lb-img"), count = document.getElementById("lb-count");
  var vid = document.getElementById("lb-vid"), credit = document.getElementById("lb-credit");
  function isVid(i) { return /\.mp4$/i.test(links[i].getAttribute("href")); }
  function stopVid() { if (!vid.hidden) { vid.pause(); vid.removeAttribute("src"); vid.load(); vid.hidden = true; } }
  var cur = -1, opener = null, x0 = null;
  function preload(i) { i = (i + links.length) % links.length; if (isVid(i)) return; var p = new Image(); p.src = links[i].href; }
  /* Album pages (data-ends="stop", issue #281): the arrows stop at the first and last photo; /sliceoflife/all wraps. */
  var stopAtEnds = !!document.querySelector('.slice[data-ends="stop"]');
  var prevBtn = document.getElementById("lb-prev"), nextBtn = document.getElementById("lb-next");
  function show(i) {
    if (stopAtEnds && (i < 0 || i >= links.length)) return;
    cur = (i + links.length) % links.length;
    if (stopAtEnds) {
      prevBtn.hidden = cur === 0; nextBtn.hidden = cur === links.length - 1;
      var f = document.activeElement;
      if ((f === prevBtn || f === nextBtn) && f.hidden) (prevBtn.hidden ? (nextBtn.hidden ? document.getElementById("lb-close") : nextBtn) : prevBtn).focus();
    }
    var a = links[cur];
    if (isVid(cur)) {
      img.hidden = true; img.removeAttribute("src");
      vid.poster = a.querySelector("img").src; vid.src = a.href; vid.hidden = false;
    } else {
      stopVid(); img.hidden = false; img.src = a.href;
    }
    var c = a.getAttribute("data-credit");
    if (c) {
      credit.textContent = ""; var ca = document.createElement("a");
      ca.href = a.getAttribute("data-credit-href"); ca.rel = "noopener"; ca.target = "_blank"; ca.textContent = c;
      credit.appendChild(ca); credit.hidden = false;
    } else { credit.hidden = true; credit.textContent = ""; }
    count.textContent = (cur + 1) + " / " + links.length + tallyText(fileOf(cur), " · ");
    syncViewer(); syncPick();
    history.replaceState(null, "", "#" + (cur + 1));
    preload(cur + 1); preload(cur - 1);
  }
  function open(i) {
    opener = document.activeElement;
    lb.hidden = false; lb.classList.add("is-open");
    document.documentElement.style.overflow = "hidden";
    show(i);
    (nextBtn.hidden ? document.getElementById("lb-close") : nextBtn).focus();
  }
  function close() {
    stopVid(); lb.classList.remove("is-open"); lb.hidden = true; cur = -1;
    document.documentElement.style.overflow = "";
    history.replaceState(null, "", location.pathname + location.search);
    if (opener) opener.focus();
  }
  links.forEach(function (a, i) {
    a.addEventListener("click", function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault(); open(links.indexOf(a)); /* not i: ?results reorders the tiles */
    });
  });
  document.getElementById("lb-prev").addEventListener("click", function () { show(cur - 1); });
  document.getElementById("lb-next").addEventListener("click", function () { show(cur + 1); });
  document.getElementById("lb-close").addEventListener("click", close);
  lb.addEventListener("click", function (e) { if (e.target === lb) close(); });
  document.addEventListener("keydown", function (e) {
    if (cur < 0) return;
    if (e.key === "ArrowLeft") { e.preventDefault(); show(cur - 1); }
    else if (e.key === "ArrowRight") { e.preventDefault(); show(cur + 1); }
    else if (e.key === "Escape") { close(); }
    else if (review && (e.key === "x" || e.key === "X")) { e.preventDefault(); setMark(cur, !marked[fileOf(cur)]); }
    else if (pick && (e.key === "h" || e.key === "H")) { e.preventDefault(); toggleHeart(fileOf(cur)); }
    else if (pick && (e.key === "s" || e.key === "S")) { e.preventDefault(); toggleLead(fileOf(cur)); }
  });
  lb.addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; }, { passive: true });
  lb.addEventListener("touchend", function (e) {
    if (x0 === null) return;
    var dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(dx) > 40) show(cur + (dx < 0 ? 1 : -1));
  });
  /* Review mode: only with ?review in the URL. Marks are kept in this browser (localStorage). */
  var review = /[?&]review(=|&|$)/.test(location.search), KEY = "sliceoflife-remove";
  var marked = {}, boxes = [], lbLab = null, lbBox = null, countEl = null, noteEl = null;
  function fileOf(i) { return links[i].getAttribute("href").split("/").pop(); }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(Object.keys(marked))); } catch (e) {} }
  function listText() {
    var files = links.map(function (a, i) { return fileOf(i); }).filter(function (f) { return marked[f]; });
    return files.length ? "remove: " + files.join(", ") : "";
  }
  function update() { if (countEl) countEl.textContent = Object.keys(marked).length + " marked"; }
  function syncViewer() {
    if (!lbBox || cur < 0) return;
    lbBox.checked = !!marked[fileOf(cur)]; lbLab.classList.toggle("is-marked", lbBox.checked);
  }
  function setMark(i, on) {
    var f = fileOf(i);
    if (on) marked[f] = true; else delete marked[f];
    boxes[i].checked = on; links[i].parentNode.classList.toggle("is-marked", on);
    if (i === cur) syncViewer();
    if (noteEl) noteEl.textContent = "";
    save(); update();
  }
  if (review) {
    var saved = [];
    try { saved = JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) {}
    var onPage = {}; links.forEach(function (a, i) { onPage[fileOf(i)] = true; });
    saved.forEach(function (f) { if (onPage[f]) marked[f] = true; });
    var bar = document.createElement("div"); bar.className = "review-bar";
    bar.innerHTML = '<span id="rv-count"></span><button type="button" class="review-bar__copy" id="rv-copy">Copy list</button><button type="button" id="rv-clear">Clear</button><span class="review-bar__note" id="rv-note" aria-live="polite"></span>';
    var ul = document.querySelector(".slice"); ul.parentNode.insertBefore(bar, ul);
    countEl = document.getElementById("rv-count"); noteEl = document.getElementById("rv-note");
    links.forEach(function (a, i) {
      var lab = document.createElement("label"), box = document.createElement("input");
      lab.className = "rv-box"; box.type = "checkbox"; box.setAttribute("aria-label", "Remove photo " + (i + 1));
      lab.appendChild(box); lab.appendChild(document.createTextNode(String(i + 1)));
      a.parentNode.appendChild(lab); boxes.push(box);
      box.addEventListener("change", function () { setMark(i, box.checked); });
      if (marked[fileOf(i)]) { box.checked = true; a.parentNode.classList.add("is-marked"); }
    });
    lbLab = document.createElement("label"); lbBox = document.createElement("input");
    lbLab.className = "lb__mark"; lbBox.type = "checkbox";
    lbLab.appendChild(lbBox); lbLab.appendChild(document.createTextNode("Remove"));
    lb.appendChild(lbLab);
    lbBox.addEventListener("change", function () { if (cur >= 0) setMark(cur, lbBox.checked); });
    document.getElementById("rv-copy").addEventListener("click", function () {
      var t = listText();
      if (!t) { noteEl.textContent = "Nothing marked"; return; }
      var n = Object.keys(marked).length;
      function fallback() { window.prompt("Copy this list:", t); }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(t).then(function () { noteEl.textContent = "Copied " + n + " — paste it in the chat"; }, fallback);
      } else fallback();
    });
    document.getElementById("rv-clear").addEventListener("click", function () {
      var n = Object.keys(marked).length;
      if (!n || !window.confirm("Clear all " + n + " marks?")) return;
      links.forEach(function (a, i) { if (marked[fileOf(i)]) setMark(i, false); });
    });
    update();
  }
  /* Pick mode: only with ?pick in the URL. A visitor hearts photos and stars one lead photo (a star also hearts
     its photo; a new star moves it). Each tap goes to the hearts API at once (hearts-api/, issue #165). Anonymous:
     the browser keeps a random ID, so the same person can un-heart and cannot heart a photo twice. Votes are kept
     by file name, so adding or removing tiles later does not mix them up. Results mode (?results): the totals. */
  var API = "https://sliceoflife-hearts.vercel.app/api/";
  var pick = /[?&]pick(=|&|$)/.test(location.search), results = /[?&]results(=|&|$)/.test(location.search);
  var HEART = "♥︎", STAR = "★"; /* FE0E: the text heart, not the emoji, so CSS can colour it */
  var mine = { hearts: {}, lead: null }, voteClosed = false, voter = null, pkBtn = {}, tally = null;
  var lbHeart = null, lbLead = null, pkText = null, pkCount = null, pkNote = null, chain = Promise.resolve(), pending = 0;
  function load(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function store(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function newId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var s = "v"; for (var i = 0; i < 32; i++) s += Math.floor(Math.random() * 16).toString(16);
    return s;
  }
  function button(cls, text, label) {
    var b = document.createElement("button");
    b.type = "button"; b.className = cls; b.textContent = text; b.setAttribute("aria-label", label);
    b.setAttribute("aria-pressed", "false");
    return b;
  }
  function setMine(st) {
    mine = { hearts: {}, lead: st.lead || null };
    (st.hearts || []).forEach(function (f) { mine.hearts[f] = true; });
    if (st.closed) voteClosed = true;
    store("sliceoflife-picks", JSON.stringify({ hearts: Object.keys(mine.hearts), lead: mine.lead }));
    paintPick();
  }
  function paintPick() {
    links.forEach(function (a, i) {
      var f = fileOf(i), h = !!mine.hearts[f], l = mine.lead === f, b = pkBtn[f];
      a.parentNode.classList.toggle("is-hearted", h); a.parentNode.classList.toggle("is-lead", l);
      if (b) { b.heart.setAttribute("aria-pressed", String(h)); b.lead.setAttribute("aria-pressed", String(l)); }
    });
    syncPick();
    var n = Object.keys(mine.hearts).length;
    pkCount.textContent = n + " " + HEART + (mine.lead ? " · " + STAR + " set" : "");
    if (voteClosed) { pkText.textContent = "The vote is closed. Thank you!"; document.body.classList.add("pick-closed"); }
  }
  function syncPick() {
    if (!lbHeart || cur < 0) return;
    var f = fileOf(cur);
    lbHeart.setAttribute("aria-pressed", String(!!mine.hearts[f])); lbLead.setAttribute("aria-pressed", String(mine.lead === f));
  }
  function refresh() {
    return fetch(API + "hearts?voter=" + encodeURIComponent(voter))
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (st) { if (!pending) setMine(st); });
  }
  function act(f, action) {
    if (voteClosed) return;
    /* Show the change at once; the server's answer to the last tap in a row then replaces it. */
    var h = {}, lead = mine.lead;
    Object.keys(mine.hearts).forEach(function (k) { h[k] = true; });
    if (action === "heart") h[f] = true;
    else if (action === "unheart") { delete h[f]; if (lead === f) lead = null; }
    else if (action === "lead") { h[f] = true; lead = f; }
    else if (lead === f) lead = null;
    setMine({ hearts: Object.keys(h), lead: lead });
    pending++; pkNote.textContent = "Saving…";
    /* One request at a time, in tap order, so a slow answer cannot undo a later tap. */
    chain = chain.then(function () {
      return fetch(API + "hearts", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ voter: voter, file: f, action: action })
      }).then(function (r) {
        return r.json().then(function (st) { if (!r.ok && !st.closed) throw new Error(r.status); return st; });
      }).then(function (st) {
        pending--;
        if (!pending) { setMine(st); pkNote.textContent = st.closed ? "" : "Saved"; }
      }, function () {
        pending--;
        pkNote.textContent = "Not saved: check your connection and tap again";
        if (!pending) refresh().catch(function () {});
      });
    });
  }
  function toggleHeart(f) { act(f, mine.hearts[f] ? "unheart" : "heart"); }
  function toggleLead(f) { act(f, mine.lead === f ? "unlead" : "lead"); }
  function tallyText(f, sep) {
    var c = tally && tally[f];
    if (!c || !(c.hearts || c.leads)) return "";
    return sep + HEART + " " + c.hearts + (c.leads ? " · " + STAR + " " + c.leads : "");
  }
  function addBar(html) {
    var bar = document.createElement("div"); bar.className = "review-bar"; bar.innerHTML = html;
    var ul = document.querySelector(".slice"); ul.parentNode.insertBefore(bar, ul);
  }
  if (pick) {
    voter = load("sliceoflife-voter");
    if (!voter || !/^[A-Za-z0-9-]{8,64}$/.test(voter)) { voter = newId(); store("sliceoflife-voter", voter); }
    addBar('<span class="pick-bar__text" id="pk-text">Tap ♥️ on the photos you like best, and ⭐ on the one that should come first.</span>' +
      '<span class="pick-bar__status" id="pk-count"></span><span class="review-bar__note" id="pk-note" aria-live="polite"></span>');
    pkText = document.getElementById("pk-text"); pkCount = document.getElementById("pk-count"); pkNote = document.getElementById("pk-note");
    links.forEach(function (a, i) {
      var f = fileOf(i), box = document.createElement("div");
      var hb = button("pk__heart", HEART, "Heart photo " + (i + 1)), sb = button("pk__lead", STAR, "Star photo " + (i + 1) + " as the first photo");
      hb.addEventListener("click", function () { toggleHeart(f); });
      sb.addEventListener("click", function () { toggleLead(f); });
      box.className = "pk"; box.appendChild(hb); box.appendChild(sb); a.parentNode.appendChild(box);
      pkBtn[f] = { heart: hb, lead: sb };
    });
    var lbBox2 = document.createElement("div"); lbBox2.className = "lb__pick";
    lbHeart = button("pk__heart", HEART + " Like", "Heart this photo"); lbLead = button("pk__lead", STAR + " First", "Star this as the first photo");
    lbHeart.addEventListener("click", function () { if (cur >= 0) toggleHeart(fileOf(cur)); });
    lbLead.addEventListener("click", function () { if (cur >= 0) toggleLead(fileOf(cur)); });
    lbBox2.appendChild(lbHeart); lbBox2.appendChild(lbLead); lb.appendChild(lbBox2); lb.classList.add("is-pick");
    var cached = null;
    try { cached = JSON.parse(load("sliceoflife-picks")); } catch (e) {}
    setMine(cached || { hearts: [], lead: null });
    refresh().catch(function () { pkNote.textContent = "Can’t reach the server right now: your hearts may not save"; });
  }
  if (results) {
    addBar('<span class="pick-bar__text" id="pr-text">Loading the results…</span>');
    var prText = document.getElementById("pr-text");
    fetch(API + "results").then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (t) {
      tally = t.files || {};
      var open0 = cur >= 0 ? links[cur] : null, ul = document.querySelector(".slice");
      var rows = links.map(function (a, i) { return { a: a, i: i, c: tally[fileOf(i)] || { hearts: 0, leads: 0 } }; });
      /* Review mode keys its boxes by position, so it keeps the page order. */
      if (!review) rows.sort(function (x, y) { return (y.c.leads - x.c.leads) || (y.c.hearts - x.c.hearts) || (x.i - y.i); });
      rows.forEach(function (row, k) {
        var li = row.a.parentNode; links[k] = row.a; ul.appendChild(li);
        if (row.c.hearts || row.c.leads) {
          var b = document.createElement("span"); b.className = "pr"; b.textContent = tallyText(fileOf(k), "");
          li.appendChild(b);
        } else li.classList.add("is-unvoted");
      });
      if (open0) show(links.indexOf(open0));
      var n = t.voters || 0;
      prText.textContent = n + (n === 1 ? " person" : " people") + " voted" + (t.closed ? " (the vote is closed)" : "") +
        ". Sorted by ⭐ first photo, then ♥️.";
    }).catch(function () { prText.textContent = "The results are not available right now. Try again later."; });
  }
  var m = /^#(\d+)$/.exec(location.hash), n = m ? parseInt(m[1], 10) : 0;
  if (n >= 1 && n <= links.length) open(n - 1);
})();
