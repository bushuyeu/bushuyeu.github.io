// Viewers for /digital-twin-capture: Gaussian splats (Spark) and the mesh with its lid on the real hinge (three.js).
// The files are in the object frame of the capture: metres, Z up, origin on the table.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { SparkRenderer, SplatMesh, SplatFileType } from "@sparkjsdev/spark";

// The object to show: the moka pot of the study, or an upload (window.DT_BASE, set by /digital-twin-capture-object).
const V = window.DT_BASE ? "" : "?v=1";
const BASE = window.DT_BASE || "/media/capture-moka-pot";

function failed(box, msg) {
  box.classList.add("viewer--failed");
  const p = box.querySelector(".viewer__status");
  if (p) p.textContent = msg;
}

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function background(box) {
  return new THREE.Color(getComputedStyle(box).backgroundColor);
}

// One viewer: renderer, camera (Z up), orbit controls, theme-aware background, renders only while on screen.
function makeView(box) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.domElement.setAttribute("aria-hidden", "true");
  box.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = background(box);
  const camera = new THREE.PerspectiveCamera(32, 4 / 3, 0.005, 10);
  camera.up.set(0, 0, 1);
  camera.position.set(0.24, -0.27, 0.19);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0, 0.075);
  controls.enableDamping = true;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 1.2;
  controls.minDistance = 0.12;
  controls.maxDistance = 1.2;
  controls.enableZoom = false;                     // the page scrolls under the wheel until the viewer is clicked
  controls.addEventListener("start", () => { controls.autoRotate = false; controls.enableZoom = true; });
  controls.update();

  const resize = () => {
    const w = box.clientWidth, h = box.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(box);
  resize();

  const repaint = () => { scene.background = background(box); };
  new MutationObserver(repaint).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", repaint);

  const loop = () => { controls.update(); renderer.render(scene, camera); };
  new IntersectionObserver(([e]) => renderer.setAnimationLoop(e.isIntersecting ? loop : null)).observe(box);
  return { renderer, scene, camera, controls };
}

// Frame the object when the capture's info says where it is and how big (newer captures); else the default camera.
let infoP = null;
const info = () => (infoP ||= fetch(`${BASE}.json${V}`).then((r) => r.json()).catch(() => ({})));
async function frameObject(camera, controls) {
  const v = (await info()).view;
  if (!v) return;
  const t = new THREE.Vector3().fromArray(v.target);
  const dir = new THREE.Vector3(0.24, -0.27, 0.115).normalize();      // the default viewing direction
  const vh = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const d = 1.12 * Math.max(v.height / 2 / vh, v.width / 2 / (vh * camera.aspect));
  controls.target.copy(t);
  camera.position.copy(t).addScaledVector(dir, d);
  controls.minDistance = 0.4 * d;
  controls.update();
}

function onFirstView(box, start) {
  const io = new IntersectionObserver(([e]) => {
    if (e.isIntersecting) { io.disconnect(); start(); }
  }, { rootMargin: "300px" });
  io.observe(box);
}

async function splatViewer(box) {
  const { renderer, scene, camera, controls } = makeView(box);
  await frameObject(camera, controls);
  scene.add(new SparkRenderer({ renderer }));
  // a PLY with spherical harmonics keeps the shine that changes with the view angle; older captures have .splat only
  let ply = false;
  ply = !!((await info()).splat || {}).ply;
  const splat = ply ? new SplatMesh({ url: `${BASE}.ply${V}`, fileType: SplatFileType.PLY })
                    : new SplatMesh({ url: `${BASE}.splat${V}`, fileType: SplatFileType.SPLAT });
  scene.add(splat);
  await splat.initialized;
  box.classList.add("viewer--ready");
}

async function meshViewer(box) {
  const { renderer, scene, camera, controls } = makeView(box);
  await frameObject(camera, controls);
  const info = await (await fetch(`${BASE}.json${V}`)).json();
  // a mesh with a texture baked from the video frames, when there is one (haw-ai-i/heco#25)
  const tex = info.mesh && info.mesh.textured_glb;
  const gltf = await new GLTFLoader().loadAsync(tex ? BASE.replace(/[^/]*$/, "") + tex : `${BASE}.glb${V}`);
  // Soft light from all around, as in Isaac Sim, plus a weak key light. The vertex colours are what the camera saw,
  // so the light is set to show the object as bright as in the photos (calibrated on take 4, haw-ai-i/heco#18).
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 1.7;
  const sun = new THREE.DirectionalLight(0xffffff, 1.36);
  sun.position.set(0.4, -0.6, 1.0);                // Z is up in this frame
  scene.add(sun);

  const lidName = info.hinge ? info.hinge.part : null;
  let lid = null;
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry;
    const c = g.getAttribute("color");               // the GLB stores sRGB colours; glTF reads them as linear
    if (c) {
      const lin = new Float32Array(c.count * 3);
      for (let i = 0; i < c.count; i++) {
        lin[3 * i] = srgbToLinear(c.getX(i));
        lin[3 * i + 1] = srgbToLinear(c.getY(i));
        lin[3 * i + 2] = srgbToLinear(c.getZ(i));
      }
      g.setAttribute("color", new THREE.BufferAttribute(lin, 3));
    }
    // Sharp edges keep their shading: each corner averages only the faces within 60 degrees of its own (as in the
    // USD asset, Ablation 11), instead of one smooth normal per vertex. toCreasedNormals matches vertices on a
    // 0.01-unit grid, which is 1 cm here, so it runs in millimetres.
    g.scale(1000, 1000, 1000);
    o.geometry = toCreasedNormals(g, THREE.MathUtils.degToRad(60)).scale(0.001, 0.001, 0.001);
    const map = o.material && o.material.map;       // the baked texture keeps its colour space (sRGB)
    o.material = new THREE.MeshStandardMaterial({ map: map || null, vertexColors: !map, roughness: 0.6,
                                                  metalness: 0.1, side: THREE.DoubleSide });
    if (o.name === lidName) lid = o;
  });
  scene.add(gltf.scene);
  if (!info.hinge) {                               // no moving part: one rigid body, no lid controls
    const row = document.querySelector(".lid-controls");
    if (row) row.hidden = true;
    box.classList.add("viewer--ready");
    return;
  }

  // The lid turns about the hinge line: a pivot group at the hinge point, rotated about the hinge axis.
  const pivot = new THREE.Group();
  pivot.position.fromArray(info.hinge.pivot);
  gltf.scene.add(pivot);
  if (lid) {
    lid.position.sub(pivot.position);
    pivot.add(lid);
  }
  const axis = new THREE.Vector3().fromArray(info.hinge.axis).normalize();
  const p = new THREE.Vector3().fromArray(info.hinge.pivot);
  const pin = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([p.clone().addScaledVector(axis, -0.04), p.clone().addScaledVector(axis, 0.04)]),
    new THREE.LineBasicMaterial({ color: 0xd70015, depthTest: false }));
  pin.renderOrder = 2;
  scene.add(pin);

  const slider = document.getElementById("lid-angle");
  const out = document.getElementById("lid-angle-out");
  const tint = document.getElementById("lid-tint");
  const [lo, hi] = info.hinge.range_deg;
  slider.min = lo; slider.max = hi; slider.disabled = false; tint.disabled = false;
  const set = () => {
    const deg = Number(slider.value);
    pivot.quaternion.setFromAxisAngle(axis, THREE.MathUtils.degToRad(deg));
    out.textContent = `${deg}°`;
  };
  // "Open and close": the lid swings between closed and 90 % of its range until stopped or the slider is moved
  const play = document.getElementById("lid-play");
  let anim = null;
  const stop = () => { if (anim) { cancelAnimationFrame(anim); anim = null; if (play) play.textContent = "Open and close"; } };
  slider.addEventListener("input", () => { stop(); set(); });
  if (play) {
    play.disabled = false;
    play.addEventListener("click", () => {
      if (anim) { stop(); return; }
      play.textContent = "Stop";
      const t0 = performance.now();
      const tick = (t) => {
        const ph = ((t - t0) / 3000) % 1;                 // one open-close cycle every 3 s
        slider.value = Math.round(lo + 0.9 * (hi - lo) * (1 - Math.cos(2 * Math.PI * ph)) / 2);
        set();
        anim = requestAnimationFrame(tick);
      };
      anim = requestAnimationFrame(tick);
    });
  }
  tint.addEventListener("change", () => {
    if (lid) lid.material.emissive.set(tint.checked ? 0x9a4a00 : 0x000000);
  });
  set();
  box.classList.add("viewer--ready");
}

async function pointsViewer(box) {
  const { scene, camera, controls } = makeView(box);
  await frameObject(camera, controls);
  const buf = await (await fetch(`${BASE}-points.bin${V}`)).arrayBuffer();
  const f32 = new Float32Array(buf), u8 = new Uint8Array(buf);
  const n = buf.byteLength / 16;                   // per point: x, y, z (float32), r, g, b, pad (uint8)
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    pos[3 * i] = f32[4 * i]; pos[3 * i + 1] = f32[4 * i + 1]; pos[3 * i + 2] = f32[4 * i + 2];
    for (let k = 0; k < 3; k++) col[3 * i + k] = srgbToLinear(u8[16 * i + 12 + k] / 255);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 0.0016, vertexColors: true })));
  box.classList.add("viewer--ready");
}

function start(id, fn) {
  const box = document.getElementById(id);
  if (!box) return;
  const gl = document.createElement("canvas").getContext("webgl2");
  if (!gl) { failed(box, "This browser has no WebGL 2, so the 3D view cannot run here."); return; }
  onFirstView(box, () => fn(box).catch((e) => { console.error(e); failed(box, "The 3D view could not load."); }));
}

start("points-view", pointsViewer);
start("splat-view", splatViewer);
start("mesh-view", meshViewer);
