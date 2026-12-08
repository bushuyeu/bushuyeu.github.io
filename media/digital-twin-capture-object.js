// One upload, step by step (/digital-twin-capture-object?id=...; bushuyeu/bushuyeu.github.io#121).
// The 3D views come from digital-twin-capture.js (window.DT_BASE); this script fills in the rest from the API.
const API = window.DT_API, ID = window.DT_ID;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
let timer = null;

function table(head, rows) {
  if (!rows?.length) return "";
  return `<div class="scroll"><table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${
    rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

function video(el, dl, files, name, poster, label) {
  const v = $(el);
  if (files[name] && !v.dataset.set) {
    v.dataset.set = "1";
    if (files[poster]) v.poster = API + files[poster];
    v.innerHTML = `<source src="${API + files[name]}" type="video/mp4">`;
    v.load();
    $(dl).innerHTML = `<a href="${API + files[name]}">${esc(label)} (MP4)</a>`;
  } else if (!files[name]) {
    $(dl).textContent = "Not ready yet.";
  }
}

async function load() {
  let j;
  try {
    const r = await fetch(`${API}/api/jobs/${encodeURIComponent(ID)}`);
    j = await r.json();
    if (!r.ok) throw new Error(j.error || r.status);
  } catch (e) {
    $("obj-offline").hidden = false;
    $("obj-offline").textContent = ID ? `This upload cannot be shown: ${e.message}. The processing server runs on Pavel’s computer; try again later.` : "No upload given (?id=).";
    clearInterval(timer);
    return;
  }
  const f = j.files || {}, n = j.numbers || {}, ph = j.physics || {};
  $("obj-title").textContent = j.label || "An uploaded object";
  document.title = `${j.label || "An uploaded object"}, step by step — Pavel Bushuyeu`;
  $("obj-date").textContent = (j.events?.[0] || "").slice(0, 5) ? `Uploaded ${ID.slice(0, 10)}` : "";
  $("obj-status").textContent = j.status === "done" ? "All stages done" : `Status: ${j.status}`;
  $("obj-vr").href = `/digital-twin-capture-vr?c=${encodeURIComponent(ID)}`;
  const busy = j.status !== "done" && j.status !== "failed";
  $("obj-progress").hidden = !busy && j.status !== "failed";
  $("obj-progress").textContent = j.status === "failed" ? `This run failed: ${j.step}` : `Still running: ${j.step}`;
  if (j.status === "failed") $("obj-progress").hidden = false;

  video("v-original", "dl-original", f, "original.mp4", "original_poster.jpg", "Original recording");
  video("v-object", "dl-object", f, "object.mp4", "object_poster.jpg", "Background removed");
  video("v-isaac", "dl-isaac", f, "isaac.mp4", "isaac_poster.jpg", "Isaac Sim clip");

  $("obj-checks").innerHTML = table(["Check", "Value", "Limit", "Result"], (j.checks || []).map((r) =>
    [esc(r.rule), esc(r.value), esc(r.limit), r.status === "warn" ? `<b>warn</b><br><span class="aside">${esc(r.advice)}</span>` : esc(r.status)]));
  $("obj-shape").textContent = n.object_height_mm
    ? `${Math.round(n.object_height_mm)} mm high, ${Math.round(n.object_footprint_mm[0])} × ${Math.round(n.object_footprint_mm[1])} mm footprint.` : "";
  const jt = j.joint;
  $("obj-joint").textContent = jt ? (jt.joint_type === "none" ? "Claude found no moving part: one rigid body."
    : `Claude proposed: ${jt.part_name}, a ${jt.joint_type} joint, ${(jt.range_deg || []).join("–")}°.`) : "";
  $("obj-splats").textContent = n.splat_gaussians
    ? `${n.splat_gaussians.toLocaleString("en-US")} Gaussians${n.splat_psnr_test_db ? `, ${n.splat_psnr_test_db} dB PSNR on held-out frames` : ""}.` : "";
  const m = j.mass?.estimate;
  $("obj-mass").innerHTML = ph.mass_g
    ? `The asset: ${Math.round(ph.mass_g)} g (${esc(ph.mass_source)}), weight ${esc(ph.weight)}, ${ph.jointed ? "with its moving part" : "one rigid body"}. Isaac Sim drops it on a floor, drives the joint to 90 % of its range and back, and pushes it to read back the mass.`
    : (m ? `Claude estimates ${Math.round(m.mass_g)} g (${Math.round(m.mass_range_g[0])}–${Math.round(m.mass_range_g[1])} g); the physics asset is being built.` : "The physics asset comes after the splats.");
  $("obj-gate").innerHTML = table(["Test", "Result", "Numbers"], (ph.gate_rows || []).map((r) => r.map(esc)));
  $("obj-confirm").innerHTML = `Know the real mass, or is the moving part wrong? <a href="/digital-twin-capture?job=${encodeURIComponent(ID)}#try-it">Confirm or correct it</a>; the physics step then runs again.`;
  if (!busy) clearInterval(timer);
}

load();
timer = setInterval(load, 10000);
