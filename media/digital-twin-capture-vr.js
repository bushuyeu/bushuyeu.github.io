// VR view of captured objects (haw-ai-i/heco#15): WebXR, real size, on a virtual table.
// Splats (Spark) on the left, the mesh with its moving part (three.js) on the right.
// Controllers: trigger on the moving part opens it about its hinge (within the joint range); grip or trigger on an
// object picks it up; A/X shows the next object; B/Y puts everything back. Desktop: orbit, the slider, the list.
// The object files are in the capture's frame: metres, Z up, origin on the table (export-web writes them).
// One scene per .vr-embed box on the page (its controls are found inside the box). A scene loads when it first
// comes into view and pauses while it is out of view, so two scenes on a page cost little more than one.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { VRButton } from "three/addons/webxr/VRButton.js";
import { XRControllerModelFactory } from "three/addons/webxr/XRControllerModelFactory.js";
import { SparkRenderer, SplatMesh, SplatFileType } from "@sparkjsdev/spark";

const TABLE_TOP = 0.74;                 // m
const TABLE_Z = -0.55;                  // in front of the viewer
const SPACING = 0.16;                   // between the two copies

function srgbToLinear(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }

function mountVR(box) {
  const $ = (name) => box.querySelector("." + name);
  const root = $("vr-root");
  const status = $("vr-status");
  const say = (t) => { if (status) { status.textContent = t; status.hidden = false; } };
  const done = () => { if (status) status.hidden = true; };

  // ---------------------------------------------------------------- scene
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType("local-floor");
  root.appendChild(renderer.domElement);
  const vrButton = VRButton.createButton(renderer);
    vrButton.removeAttribute("id");               // two scenes: no duplicate ids
    const slot = $("vr-button-slot");
  if (slot) {                                   // Enter VR only where immersive VR works (a headset); browsers
    slot.hidden = true;                         // without WebXR get no button and no "WebXR not available" note
    if (navigator.xr) {
      navigator.xr.isSessionSupported("immersive-vr").then((ok) => {
        if (ok) { slot.appendChild(vrButton); slot.hidden = false; }
      }).catch(() => {});
    }
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe9eaee);
  scene.add(new SparkRenderer({ renderer }));
  const camera = new THREE.PerspectiveCamera(50, 1, 0.01, 50);
  camera.position.set(0, 1.32, 0.3);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.target.set(0, TABLE_TOP + 0.06, TABLE_Z);
  orbit.update();
  orbit.enableZoom = false;                         // the page scrolls under the wheel until the scene is clicked
  orbit.addEventListener("start", () => { orbit.enableZoom = true; });

  scene.add(new THREE.HemisphereLight(0xffffff, 0x9a9a9a, 2.0));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(0.6, 2.2, 0.4);
  scene.add(sun);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(6, 48), new THREE.MeshStandardMaterial({ color: 0xd6d7db }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const grid = new THREE.GridHelper(12, 24, 0xb8b9bd, 0xc8c9cd);
  grid.position.y = 0.001;
  scene.add(grid);
  const table = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.04, 0.6), new THREE.MeshStandardMaterial({ color: 0xf7f7f5 }));
  table.position.set(0, TABLE_TOP - 0.02, TABLE_Z);
  scene.add(table);
  const legGeo = new THREE.CylinderGeometry(0.02, 0.02, TABLE_TOP - 0.04);
  for (const [x, z] of [[-0.4, -0.26], [0.4, -0.26], [-0.4, 0.26], [0.4, 0.26]]) {
    const leg = new THREE.Mesh(legGeo, new THREE.MeshStandardMaterial({ color: 0x8d8f94 }));
    leg.position.set(x, (TABLE_TOP - 0.04) / 2, TABLE_Z + z);
    scene.add(leg);
  }

  function label(text, x) {
    const font = "500 40px -apple-system, Inter, sans-serif";
    const c = document.createElement("canvas");
    let g = c.getContext("2d");
    g.font = font;
    c.width = Math.max(256, Math.ceil(g.measureText(text).width) + 48);   // the canvas fits the text
    c.height = 96;
    g = c.getContext("2d");
    g.fillStyle = "rgba(255,255,255,0.92)"; g.fillRect(0, 0, c.width, 96);
    g.fillStyle = "#1d1d1f"; g.font = font;
    g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, c.width / 2, 50);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
    s.scale.set(0.03 * c.width / 96, 0.03, 1);                           // 3 cm tall, as wide as the text
    s.position.set(x, TABLE_TOP + 0.21, TABLE_Z);
    s.renderOrder = 3;
    return s;
  }
  const help = label("Trigger on the lid: open it · Grip: pick up · A/X: next · B/Y: reset", 0);
  help.scale.multiplyScalar(1.6);
  help.position.set(0, TABLE_TOP + 0.33, TABLE_Z - 0.2);
  scene.add(help);

  // ---------------------------------------------------------------- objects
  let captures = [];
  let current = -1;
  let loaded = null;          // { group, holders: [...], lid: {pivot, axis, range, mesh} | null }

  function holder(x) {
    const h = new THREE.Group();
    h.position.set(x, TABLE_TOP, TABLE_Z);
    h.userData.home = h.position.clone();
    const z2y = new THREE.Group();              // capture frame (Z up) -> three.js (Y up)
    z2y.rotation.x = -Math.PI / 2;
    h.add(z2y);
    const proxy = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshBasicMaterial({ visible: false }));
    proxy.position.y = 0.08;
    proxy.userData.holder = h;
    h.add(proxy);
    h.userData.inner = z2y;
    h.userData.proxy = proxy;
    return h;
  }

  async function loadCapture(i) {
    if (!captures.length) return;
    current = (i + captures.length) % captures.length;
    const cap = captures[current];
    say(`Loading ${cap.label}…`);
    if (loaded) {
      scene.remove(loaded.group);
      loaded.group.traverse((o) => {
        o.geometry?.dispose?.();
        if (o instanceof SplatMesh) o.dispose();
      });
    }
    const pick = $("vr-pick");
    if (pick) pick.value = String(current);
    const group = new THREE.Group();
    scene.add(group);
    const hs = holder(-SPACING), hm = holder(SPACING);
    group.add(hs, hm, label(`${cap.label}: splats`, -SPACING), label("mesh + joint", SPACING));
    loaded = { group, holders: [hs, hm], lid: null };
    const v = cap.version ? `?v=${cap.version}` : "";

    const info = await fetch(`${cap.base}.json${v}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const tex = info && info.mesh && info.mesh.textured_glb;     // baked from the video frames (haw-ai-i/heco#25)
    const gltf = await new GLTFLoader().loadAsync(tex ? cap.base.replace(/[^/]*$/, "") + tex : `${cap.base}.glb${v}`);
    let minZ = Infinity;
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry;
      g.computeVertexNormals();
      g.computeBoundingBox();
      minZ = Math.min(minZ, g.boundingBox.min.z);
      const c = g.getAttribute("color");
      if (c) {
        const lin = new Float32Array(c.count * 3);
        for (let k = 0; k < c.count; k++) {
          lin[3 * k] = srgbToLinear(c.getX(k)); lin[3 * k + 1] = srgbToLinear(c.getY(k)); lin[3 * k + 2] = srgbToLinear(c.getZ(k));
        }
        g.setAttribute("color", new THREE.BufferAttribute(lin, 3));
      }
      const map = o.material && o.material.map;
      o.material = new THREE.MeshStandardMaterial({ map: map || null, vertexColors: !map && !!c,
                                                    color: map || c ? 0xffffff : 0xb8b8b8,
                                                    roughness: 0.6, metalness: 0.1, side: THREE.DoubleSide });
    });
    if (!isFinite(minZ)) minZ = 0;
    // rest the object on the table: its lowest point at the table top (the inner group is turned Z-up to Y-up)
    hs.userData.inner.position.y = -minZ;
    hm.userData.inner.position.y = -minZ;
    hm.userData.inner.add(gltf.scene);

    if (info && info.hinge) {
      let part = null;
      gltf.scene.traverse((o) => { if (o.isMesh && o.name === info.hinge.part) part = o; });
      if (part) {
        const pivot = new THREE.Group();
        pivot.position.fromArray(info.hinge.pivot);
        gltf.scene.add(pivot);
        part.position.sub(pivot.position);
        pivot.add(part);
        const axis = new THREE.Vector3().fromArray(info.hinge.axis).normalize();
        loaded.lid = { pivot, axis, range: info.hinge.range_deg, mesh: part, angle: 0 };
        part.userData.isLid = true;
      }
    }
    const lidRow = $("vr-lid-row");
    if (lidRow) lidRow.hidden = !loaded.lid;
    const slider = $("vr-lid");
    if (slider && loaded.lid) { slider.min = loaded.lid.range[0]; slider.max = loaded.lid.range[1]; slider.value = 0; }

    if (cap.splat !== false) {
      // a PLY keeps the view-dependent colour (SH 3): the metal's highlights move as you walk around (heco#25)
      const splat = cap.ply ? new SplatMesh({ url: `${cap.base}.ply${v}`, fileType: SplatFileType.PLY })
                            : new SplatMesh({ url: `${cap.base}.splat${v}`, fileType: SplatFileType.SPLAT });
      hs.userData.inner.add(splat);
      await splat.initialized;
    }
    done();
  }

  function setLid(deg) {
    if (!loaded?.lid) return;
    const l = loaded.lid;
    l.angle = THREE.MathUtils.clamp(deg, l.range[0], l.range[1]);
    l.pivot.quaternion.setFromAxisAngle(l.axis, THREE.MathUtils.degToRad(l.angle));
    const slider = $("vr-lid");
    if (slider) slider.value = l.angle;
    const out = $("vr-lid-out");
    if (out) out.textContent = `${Math.round(l.angle)}°`;
  }

  function resetAll() {
    if (!loaded) return;
    for (const h of loaded.holders) {
      loaded.group.attach(h);
      h.position.copy(h.userData.home);
      h.quaternion.identity();
    }
    setLid(0);
  }

  // ---------------------------------------------------------------- controllers
  const ray = new THREE.Raycaster();
  const tmpM = new THREE.Matrix4();
  const factory = new XRControllerModelFactory();

  function lidHinge() {           // the hinge's pivot and axis in world coordinates
    const l = loaded.lid;
    const P = l.pivot.getWorldPosition(new THREE.Vector3());
    const q = l.pivot.parent.getWorldQuaternion(new THREE.Quaternion());
    return { P, A: l.axis.clone().applyQuaternion(q).normalize() };
  }

  function planar(v, A) { return v.clone().sub(A.clone().multiplyScalar(v.dot(A))); }

  for (let i = 0; i < 2; i++) {
    const ctl = renderer.xr.getController(i);
    scene.add(ctl);
    const grip = renderer.xr.getControllerGrip(i);
    grip.add(factory.createControllerModel(grip));
    scene.add(grip);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]),
                                new THREE.LineBasicMaterial({ color: 0x0066cc }));
    line.scale.z = 0.6;
    ctl.add(line);
    ctl.userData.state = null;

    const pick = () => {
      tmpM.identity().extractRotation(ctl.matrixWorld);
      ray.ray.origin.setFromMatrixPosition(ctl.matrixWorld);
      ray.ray.direction.set(0, 0, -1).applyMatrix4(tmpM);
      const targets = [];
      if (loaded?.lid) targets.push(loaded.lid.mesh);
      for (const h of loaded?.holders || []) targets.push(h.userData.proxy);
      return ray.intersectObjects(targets, false)[0] || null;
    };
    const near = () => {           // grip: the object whose box is closest to the controller (within 12 cm)
      const p = new THREE.Vector3().setFromMatrixPosition(ctl.matrixWorld);
      let best = null, bd = 0.12;
      for (const h of loaded?.holders || []) {
        const c = h.userData.proxy.getWorldPosition(new THREE.Vector3());
        const d = c.distanceTo(p) - 0.1;
        if (d < bd) { bd = d; best = h; }
      }
      return best;
    };
    const startLid = () => {
      const { P, A } = lidHinge();
      const c = new THREE.Vector3().setFromMatrixPosition(ctl.matrixWorld);
      ctl.userData.state = { kind: "lid", v0: planar(c.sub(P), A), a0: loaded.lid.angle };
    };
    const startHold = (h) => { ctl.attach(h); ctl.userData.state = { kind: "hold", h }; };

    ctl.addEventListener("selectstart", () => {
      const hit = loaded && pick();
      if (!hit) return;
      if (hit.object.userData.isLid) startLid();
      else startHold(hit.object.userData.holder);
    });
    ctl.addEventListener("squeezestart", () => {
      const hit = loaded && pick();
      if (hit && hit.object.userData.isLid) { startLid(); return; }
      const h = loaded && (near() || hit?.object.userData.holder);
      if (h) startHold(h);
    });
    const end = () => {
      const s = ctl.userData.state;
      if (s?.kind === "hold") loaded.group.attach(s.h);
      ctl.userData.state = null;
    };
    ctl.addEventListener("selectend", end);
    ctl.addEventListener("squeezeend", end);
    ctl.addEventListener("connected", (e) => { ctl.userData.gamepad = e.data.gamepad; ctl.userData.prev = []; });
  }

  function updateControllers() {
    for (let i = 0; i < 2; i++) {
      const ctl = renderer.xr.getController(i);
      const s = ctl.userData.state;
      if (s?.kind === "lid" && loaded?.lid) {
        const { P, A } = lidHinge();
        const v = planar(new THREE.Vector3().setFromMatrixPosition(ctl.matrixWorld).sub(P), A);
        if (v.lengthSq() > 1e-6 && s.v0.lengthSq() > 1e-6) {
          const d = Math.atan2(A.dot(s.v0.clone().cross(v)), s.v0.dot(v));
          setLid(s.a0 + THREE.MathUtils.radToDeg(d));
        }
      }
      const gp = ctl.userData.gamepad;
      if (gp) {                                   // xr-standard mapping: 4 = A/X, 5 = B/Y
        const now = gp.buttons.map((b) => b.pressed);
        const prev = ctl.userData.prev || [];
        if (now[4] && !prev[4]) loadCapture(current + 1);
        if (now[5] && !prev[5]) resetAll();
        ctl.userData.prev = now;
      }
    }
  }

  // ---------------------------------------------------------------- desktop controls, loop
  function resize() {
    const w = root.clientWidth, h = root.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(root);
  resize();
  const frame = () => {
    if (!renderer.xr.isPresenting) orbit.update();
    updateControllers();
    renderer.render(scene, camera);
  };
  let started = false;
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting) {
      renderer.setAnimationLoop(frame);
      if (!started) { started = true; start(); }
    } else if (!renderer.xr.isPresenting) {
      renderer.setAnimationLoop(null);
    }
  }, { rootMargin: "200px" }).observe(box);

  $("vr-lid")?.addEventListener("input", (e) => setLid(Number(e.target.value)));
  $("vr-next")?.addEventListener("click", () => loadCapture(current + 1));
  $("vr-reset")?.addEventListener("click", resetAll);
  const pickList = $("vr-pick");

  async function start() {
    try {
      captures = window.CAPTURES_PROMISE ? await window.CAPTURES_PROMISE
        : window.CAPTURES || await (await fetch("captures.json", { cache: "no-store" })).json();
    } catch (e) { say("No captures found (captures.json)."); return; }
    if (pickList) {
      pickList.hidden = captures.length < 2;
      pickList.innerHTML = captures.map((c, k) => `<option value="${k}">${c.label}</option>`).join("");
      pickList.addEventListener("change", () => loadCapture(Number(pickList.value)));
    }
    const want = new URLSearchParams(location.search).get("c");
    const k = Math.max(0, captures.findIndex((c) => c.name === want));
    await loadCapture(k).catch((e) => { console.error(e); say("Could not load the object."); });
  }
}

for (const box of document.querySelectorAll(".vr-embed")) mountVR(box);
