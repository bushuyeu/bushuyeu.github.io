// Drop zone and gallery for /digital-twin-capture (bushuyeu/bushuyeu.github.io#121).
// The page is static; uploads go to the capture app's API (data-api on #try), which runs the pipeline.
const root = document.getElementById("try");
const API = root?.dataset.api || "";
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} },
};

async function api(path, opts = {}) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), opts.timeout || 15000);
  try {
    const r = await fetch(API + path, { ...opts, signal: ctl.signal });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(body.error || `HTTP ${r.status}`);
    return body;
  } finally { clearTimeout(t); }
}

// ---------------------------------------------------------------- online / offline
async function online() {
  try { await api("/api/health", { timeout: 6000 }); return true; } catch (e) { return false; }
}

// ---------------------------------------------------------------- upload
function setupUpload() {
  const drop = $("drop"), input = $("drop-file"), go = $("drop-go");
  let file = null;
  const pick = (f) => {
    if (!f) return;
    file = f;
    $("drop-chosen").textContent = `${f.name} (${(f.size / 1e6).toFixed(1)} MB)`;
    go.disabled = false;
  };
  drop.addEventListener("click", () => input.click());
  drop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); } });
  input.addEventListener("change", () => pick(input.files[0]));
  ["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("drop--over"); }));
  ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("drop--over"); }));
  drop.addEventListener("drop", (e) => pick(e.dataTransfer.files[0]));
  go.addEventListener("click", () => {
    if (!file) return;
    if (!/\.zip$/i.test(file.name)) { $("drop-msg").textContent = "Upload the .zip that Stray Scanner exports."; return; }
    if (file.size > 200 * 1024 * 1024) { $("drop-msg").textContent = "The zip is larger than 200 MB."; return; }
    const fd = new FormData();
    fd.append("file", file);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", API + "/api/upload");
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) $("drop-msg").textContent = `Uploading… ${Math.round(100 * e.loaded / e.total)} %`; };
    xhr.onload = () => {
      let body = {};
      try { body = JSON.parse(xhr.responseText); } catch (e) {}
      if (xhr.status !== 200) { $("drop-msg").textContent = body.error || `Upload failed (HTTP ${xhr.status}).`; go.disabled = false; return; }
      const link = `${location.origin}${location.pathname}?job=${encodeURIComponent(body.id)}#try-it`;
      $("drop-msg").innerHTML = `Uploaded. To come back to it later, keep this link: <a href="${esc(link)}">${esc(link)}</a>`;
      store.set("dt-job", body.id);
      follow(body.id);
    };
    xhr.onerror = () => { $("drop-msg").textContent = "Upload failed: the server did not answer."; go.disabled = false; };
    go.disabled = true;
    xhr.send(fd);
  });
}

// ---------------------------------------------------------------- one upload's progress and the confirm step
let timer = null, confirmShown = false;

function checksTable(rows) {
  if (!rows?.length) return "";
  return `<div class="scroll"><table><thead><tr><th>Check</th><th>Value</th><th>Limit</th><th>Result</th></tr></thead><tbody>${
    rows.map((r) => `<tr><td>${esc(r.rule)}</td><td>${esc(r.value)}</td><td>${esc(r.limit)}</td><td>${r.status === "warn" ? `<b>warn</b><br><span class="aside">${esc(r.advice)}</span>` : esc(r.status)}</td></tr>`).join("")
  }</tbody></table></div>`;
}

function confirmForm(j) {
  const m = j.mass?.estimate, g = j.mass?.geometry_check_g, jt = j.joint;
  const massVal = Math.round(m?.mass_g || 0) || "";
  const joint = jt && jt.joint_type !== "none"
    ? `<p><b>Moving part:</b> ${esc(jt.part_name)}, ${esc(jt.joint_type)} joint, ${esc(jt.range_deg?.join("–"))}°.</p>
       ${jt.preview ? `<img src="${API + jt.preview}" alt="Three views of the object's points; the proposed moving part in orange and the hinge in red." loading="lazy">` : ""}
       <p class="aside">${esc(jt.reasoning).slice(0, 600)}</p>
       <label><input type="radio" name="dt-joint" value="ok" checked> Looks right</label>
       <label><input type="radio" name="dt-joint" value="none"> No moving part</label>`
    : `<p><b>Moving part:</b> Claude found none. The object becomes one rigid body.</p><input type="hidden" name="dt-joint" value="none">`;
  return `<h3>Mass and moving part</h3>
    <p class="aside">The physics step uses Claude’s estimate unless you correct it. If you weighed the object, or the moving part is wrong, change it here; the physics step then runs again.</p>
    ${m ? `<p><b>Claude’s estimate:</b> ${esc(m.object)}. ${esc(m.materials.map((x) => `${x.material} (${x.part})`).join("; "))}.
      ${m.hollow ? `Hollow, walls about ${esc(m.wall_thickness_mm)} mm.` : "Solid."} About <b>${massVal} g</b>
      (range ${esc(Math.round(m.mass_range_g[0]))}–${esc(Math.round(m.mass_range_g[1]))} g); from the measured size and the material: ${esc(Math.round(g))} g.</p>` : `<p>Claude’s estimate is not available; type the mass.</p>`}
    <div class="form-row"><label for="dt-mass">Mass (g)</label><input id="dt-mass" type="number" min="5" max="500000" step="1" value="${massVal}">
      <label><input id="dt-weighed" type="checkbox"> I weighed it</label></div>
    <div class="form-row"><label for="dt-weight">Weight sits</label><select id="dt-weight">
      ${["even", "bottom", "solid"].map((w) => `<option value="${w}"${m?.weight === w ? " selected" : ""}>${{ even: "evenly (a shell)", bottom: "towards the base", solid: "throughout (solid)" }[w]}</option>`).join("")}
    </select></div>
    ${joint}
    <div class="form-row"><button id="dt-confirm" type="button">Save and rerun the physics</button><span id="dt-confirm-msg" class="aside"></span></div>`;
}

async function follow(id) {
  $("job").hidden = false;
  clearInterval(timer);
  confirmShown = false;
  const tick = async () => {
    let j;
    try { j = await api(`/api/jobs/${encodeURIComponent(id)}`); } catch (e) { $("job-step").textContent = `Cannot reach the server: ${e.message}`; return; }
    $("job-title").textContent = `${j.label || "Your object"}: ${j.status}`;
    $("job-step").textContent = j.step || "";
    $("job-events").textContent = (j.events || []).slice(-8).join("\n");
    $("job-checks").innerHTML = checksTable(j.checks);
    if (j.proposals_ready && !j.confirmed && !confirmShown) {
      confirmShown = true;
      $("job-confirm").innerHTML = confirmForm(j);
      $("dt-confirm").addEventListener("click", async () => {
        const body = { mass_g: Number($("dt-mass").value), weight: $("dt-weight").value,
                       joint: (document.querySelector('input[name="dt-joint"]:checked') || document.querySelector('input[name="dt-joint"]')).value,
                       mass_source: $("dt-weighed").checked ? "weighed" : "estimate" };
        try {
          await api(`/api/jobs/${encodeURIComponent(id)}/confirm`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
          $("job-confirm").innerHTML = `<p><b>Confirmed:</b> ${Math.round(body.mass_g)} g, ${esc(body.weight)}, ${body.joint === "ok" ? "with the moving part" : "one rigid body"}. The physics step runs again with these values.</p>`;
          setTimeout(() => follow(id), 1500);
        } catch (e) { $("dt-confirm-msg").textContent = e.message; }
      });
    }
    if (j.confirmed && !confirmShown) $("job-confirm").innerHTML = `<p><b>Confirmed:</b> ${Math.round(j.confirmed.mass_g)} g (${esc(j.confirmed.mass_source)}).</p>`;
    if (j.status === "done" || j.status === "waiting") {
      $("job-done").innerHTML = `${j.status === "done" ? "All stages are done" : "The shape is ready"}: <a href="/digital-twin-capture-object?id=${encodeURIComponent(id)}">see every step</a>, or <a href="/digital-twin-capture-vr?c=${encodeURIComponent(id)}">view it in VR</a>.`;
      loadGallery();
    }
    if (j.status === "done" || j.status === "failed") { clearInterval(timer); if (j.status === "done") store.set("dt-job", null); }
  };
  await tick();
  timer = setInterval(tick, 4000);
}

// ---------------------------------------------------------------- gallery
async function loadGallery() {
  const box = $("gallery-items");
  let items;
  try { items = (await api("/api/gallery")).items; } catch (e) { box.innerHTML = `<p class="aside">The gallery is offline right now.</p>`; return; }
  if (!items.length) { box.innerHTML = `<p class="aside">Nothing here yet: be the first.</p>`; return; }
  box.innerHTML = items.map((it) => {
    const f = it.files || {}, u = (k) => API + f[k];
    const nums = [it.height_mm && `${Math.round(it.height_mm)} mm high`,
                  it.footprint_mm && `${Math.round(it.footprint_mm[0])} × ${Math.round(it.footprint_mm[1])} mm`,
                  it.mass_g && `${Math.round(it.mass_g)} g (${esc(it.mass_source || "")})`,
                  it.psnr_db && `splats ${it.psnr_db} dB`,
                  it.gate_pass != null && `Isaac Sim check: ${it.gate_pass ? "pass" : "fail"}`].filter(Boolean).join(" · ");
    return `<article class="g-item" id="g-${esc(it.id)}">
      <h3>${esc(it.label)} <span class="aside">${esc((it.uploaded || "").replace("T", " ").slice(0, 16))}</span></h3>
      <div class="g-media">
        ${f["original.mp4"] ? `<video controls muted playsinline preload="none" poster="${u("original_poster.jpg")}"><source src="${u("original.mp4")}" type="video/mp4"></video>` : ""}
        ${f["object.mp4"] ? `<video controls muted playsinline preload="none" poster="${u("object_poster.jpg")}"><source src="${u("object.mp4")}" type="video/mp4"></video>` : ""}
      </div>
      <p>${nums || "Processing…"}</p>
      ${it.checks?.length ? `<p class="aside">Capture warnings: ${esc(it.checks.join(", "))}</p>` : ""}
      <p class="g-links"><a href="/digital-twin-capture-object?id=${encodeURIComponent(it.id)}"><b>See all steps</b></a>
        ${f["original.mp4"] ? `<a href="${u("original.mp4")}">original recording (MP4)</a>` : ""}
        ${f["object.mp4"] ? `<a href="${u("object.mp4")}">background removed (MP4)</a>` : ""}
        ${f["web.glb"] ? `<a href="/digital-twin-capture-vr?c=${encodeURIComponent(it.id)}">view in 3D / VR</a>` : ""}</p>
    </article>`;
  }).join("");
}

// ---------------------------------------------------------------- start
(async () => {
  if (!root) return;
  if (!API || !(await online())) {
    $("try-offline").hidden = false;
    $("gallery-items").innerHTML = `<p class="aside">The gallery is offline right now: it lives on the processing server.</p>`;
    return;
  }
  $("try-online").hidden = false;
  setupUpload();
  loadGallery();
  const last = new URLSearchParams(location.search).get("job") || store.get("dt-job");
  if (last) follow(last);
})();
