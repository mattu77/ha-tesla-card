/*
 * Tesla card for Home Assistant.
 * A 3D Model 3 you can orbit, showing the car's state (doors, windows, trunk, frunk and charge
 * port open, wheels turning while driving), with battery, charging, climate, tires and location.
 * Reads the entities TeslaMate publishes over MQTT (…_door_driver_front, …_battery, …).
 *
 *   type: custom:tesla-card
 *   title: My car            # optional (default: the car's device name)
 *   prefix: my_car           # optional, found automatically from …_door_driver_front
 *   model: /local/tesla_card/model3.glb   # optional, the prepared 3D model (see README)
 *   range: rated             # optional: rated, ideal or estimated
 *   rhd: false               # optional, right-hand drive (driver doors on the right)
 *   wheels: silver           # optional: silver, graphite, original or a colour like "#b0b4b8"
 *   height: 260              # optional, height of the 3D view in px
 *   scale: 1.1               # optional size factor
 *   language: pl             # optional: en or pl (default: Home Assistant's language)
 *
 * Part of ha-tesla-card, GPL-3.0. Three.js is MIT licensed (vendor/three-LICENSE.txt).
 */
const THREE_URL = new URL("./vendor/three-0.188.0-2.min.js", import.meta.url).href;
const DEFAULT_MODEL = "/local/tesla_card/model3.glb";
const OPEN_TIME = 4.0; // seconds into the model's animation where everything is open
const MOVE_SECONDS = 1.1; // time a door / window / lid takes to open or close
const WHEEL_RADIUS = 0.335; // m
const MAX_WHEEL_REV = 2.2; // rev/s shown at most (faster just strobes)
const LAMP_COLOR = "#c4c7cb";
const WHEEL_FINISHES = { silver: "#6e7277", graphite: "#3a3d42" };
const BAD = new Set(["unavailable", "unknown", "none", ""]);
const PAINT_MATERIALS = ["Pearl White", "Pearl White - Rough", "Pearl_White", "Pearl_White_-_Rough"];

// Paint presets (approximate colours of Model 3 paints)
const PAINTS = [
  ["Pearl White", "#e9e9e6"], ["Solid Black", "#0d0e10"], ["Midnight Silver", "#4a4f55"], ["Stealth Grey", "#3d4045"],
  ["Silver Metallic", "#b4b7ba"], ["Quicksilver", "#a5a9ad"], ["Deep Blue", "#1d3a6d"], ["Red Multi-Coat", "#8e1018"],
  ["Ultra Red", "#a8121b"],
];

// Animated parts: key -> node names of the model whose animation tracks move it
const PARTS = {
  door_lf: ["Door_LF_Spatial"], door_lr: ["Door_LR_Spatial"], door_rf: ["Door_RF_Spatial"], door_rr: ["Door_RR_Spatial"],
  window_lf: ["Window_LF_Spatial"], window_lr: ["Window_LR_Spatial"], window_rf: ["Window_RF_Spatial"], window_rr: ["Window_RR_Spatial"],
  frunk: ["Hood_Spatial"], trunk: ["Trunk_Spatial", "Trunk_Bracket_Main_Spatial", "Trunk_Bracket2_Spatial"],
  port: ["Charge_Cap_Spatial"],
};
const WHEELS = ["Wheel_LF_Spin", "Wheel_LR_Spin", "Wheel_RF_Spin", "Wheel_RR_Spin"];

// TeslaMate MQTT entities: key -> entity id suffix (after the prefix)
const KEYS = {
  state: "sensor.%_state", battery: "sensor.%_battery", usable_battery: "sensor.%_usable_battery",
  charge_limit: "sensor.%_charge_limit", range_rated: "sensor.%_range_rated", range_ideal: "sensor.%_range_ideal",
  range_estimated: "sensor.%_range_estimated", odometer: "sensor.%_odometer", charging_state: "sensor.%_charging_state",
  charger_power: "sensor.%_charger_power", charger_current: "sensor.%_charger_current", charger_phases: "sensor.%_charger_phases",
  charger_voltage: "sensor.%_charger_voltage", time_to_full: "sensor.%_charging_time_remaining", energy_added: "sensor.%_energy_added",
  t_inside: "sensor.%_temperature_inside", t_outside: "sensor.%_temperature_outside", speed: "sensor.%_speed",
  shift: "sensor.%_shift_state", geofence: "sensor.%_geofence", location: "device_tracker.%",
  p_fl: "sensor.%_tire_pressure_front_left", p_fr: "sensor.%_tire_pressure_front_right",
  p_rl: "sensor.%_tire_pressure_rear_left", p_rr: "sensor.%_tire_pressure_rear_right",
  soft_fl: "binary_sensor.%_tire_soft_front_left", soft_fr: "binary_sensor.%_tire_soft_front_right",
  soft_rl: "binary_sensor.%_tire_soft_rear_left", soft_rr: "binary_sensor.%_tire_soft_rear_right",
  lock: "binary_sensor.%_lock", sentry: "binary_sensor.%_sentry_mode", climate: "binary_sensor.%_climate",
  plug: "binary_sensor.%_plug", port: "binary_sensor.%_charge_port", charging: "binary_sensor.%_charging",
  doors: "binary_sensor.%_doors", windows: "binary_sensor.%_windows", frunk: "binary_sensor.%_frunk", trunk: "binary_sensor.%_trunk",
  door_df: "binary_sensor.%_door_driver_front", door_dr: "binary_sensor.%_door_driver_rear",
  door_pf: "binary_sensor.%_door_passenger_front", door_pr: "binary_sensor.%_door_passenger_rear",
  window_df: "binary_sensor.%_window_driver_front", window_dr: "binary_sensor.%_window_driver_rear",
  window_pf: "binary_sensor.%_window_passenger_front", window_pr: "binary_sensor.%_window_passenger_rear",
  user: "binary_sensor.%_user", update: "update.%_update",
};

const COLORS = {
  ok: "var(--success-color, #43a047)", warn: "var(--warning-color, #ffa600)", bad: "var(--error-color, #db4437)",
  info: "var(--info-color, #039be5)", idle: "var(--secondary-text-color)",
};

const TEXTS = {
  pl: {
    asleep: "Uśpiony", online: "Online", offline: "Offline", driving: "Jazda", charging: "Ładowanie", updating: "Aktualizacja",
    suspended: "Zawieszony", start: "Start",
    Locked: "Zamknięty", Unlocked: "Otwarty", Sentry: "Straż", Climate: "Klima", Doors: "Drzwi", Windows: "Okna",
    Frunk: "Frunk", Trunk: "Bagażnik", Port: "Port", Plug: "Wtyczka", Battery: "Bateria", Range: "Zasięg",
    Location: "Lokalizacja", Odometer: "Przebieg", Inside: "Wewnątrz", Outside: "Na zewnątrz", Tires: "Opony",
    Charging: "Ładowanie", Speed: "Prędkość", "Time to full": "Do pełna", Added: "Dodano", Limit: "Limit",
    Paint: "Lakier", Custom: "Własny", "Reset view": "Widok domyślny", home: "Dom", not_home: "Poza domem",
    "Loading 3D model…": "Wczytywanie modelu 3D…",
    "3D model not found at {u}. See the card's README.": "Nie znaleziono modelu 3D pod {u}. Zobacz README karty.",
    "No TeslaMate entities found. Set <code>prefix</code> in the card.": "Nie znaleziono encji TeslaMate. Ustaw <code>prefix</code> w karcie.",
    "WebGL is not available.": "WebGL jest niedostępny.",
    Charging_: "Ładowanie", Complete: "Naładowano", Stopped: "Zatrzymane", Disconnected: "Odłączone", NoPower: "Brak zasilania",
    Starting: "Rozpoczynanie",
    soft: "niskie ciśnienie",
  },
  en: {
    asleep: "Asleep", online: "Online", offline: "Offline", driving: "Driving", charging: "Charging", updating: "Updating",
    suspended: "Suspended", start: "Starting", home: "Home", not_home: "Away",
    Charging_: "Charging", Complete: "Complete", Stopped: "Stopped", Disconnected: "Disconnected", NoPower: "No power",
    Starting: "Starting", soft: "low pressure",
  },
};

const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const fix = (v, d) => Number(v).toFixed(d);

// ---------------------------------------------------------------------------------------------
// 3D view
// ---------------------------------------------------------------------------------------------
let threeModule = null;
const loadThree = () => (threeModule = threeModule || import(THREE_URL));
const gltfCache = new Map(); // url -> Promise<gltf>, shared by every card on the page

class CarView {
  constructor(host, onStatus) {
    this.host = host;
    this.onStatus = onStatus;
    this.open = {}; // part key -> wanted open (0/1)
    this.wheelSpeed = 0; // rad/s
    this.plugged = false;
    this.charging = false;
    this.lights = false;
    this.color = null;
    this._raf = 0;
    this._visible = true;
  }

  async init(modelUrl) {
    const T = (this.T = await loadThree());
    const canvas = document.createElement("canvas");
    this.host.appendChild(canvas);
    let renderer;
    try {
      renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
    } catch (e) {
      throw new Error("webgl");
    }
    this.renderer = renderer;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;
    const scene = (this.scene = new T.Scene());
    const pmrem = new T.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new T.RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.camera = new T.PerspectiveCamera(28, 1, 0.1, 100);

    if (!gltfCache.has(modelUrl)) {
      gltfCache.set(modelUrl, new Promise((resolve, reject) => new T.GLTFLoader().load(modelUrl, resolve, undefined, reject)));
    }
    let gltf;
    try {
      gltf = await gltfCache.get(modelUrl);
    } catch (e) {
      gltfCache.delete(modelUrl);
      throw new Error("model");
    }
    if (this.disposed) return;
    const root = (this.root = gltf.scene.clone(true));
    scene.add(root);
    root.updateMatrixWorld(true);

    // orientation from the wheels: front = front axle - rear axle, left = left wheels - right wheels
    const pos = (n) => {
      const o = root.getObjectByName(n);
      return o ? o.getWorldPosition(new T.Vector3()) : null;
    };
    const lf = pos("Wheel_LF_Spin"), lr = pos("Wheel_LR_Spin"), rf = pos("Wheel_RF_Spin");
    const box = new T.Box3().setFromObject(root);
    const center = box.getCenter(new T.Vector3());
    root.position.sub(new T.Vector3(center.x, box.min.y, center.z)); // centre on the ground at the origin
    root.updateMatrixWorld(true);
    this.front = lf && lr ? lf.clone().sub(lr).setY(0).normalize() : new T.Vector3(1, 0, 0);
    this.left = lf && rf ? lf.clone().sub(rf).setY(0).normalize() : new T.Vector3(0, 0, -1);
    const size = box.getSize(new T.Vector3());
    this.length = Math.max(size.x, size.z);
    this.height = size.y;
    // framing box: the car, centred, with room above the roof for the open trunk lid
    this.fitBox = new T.Box3(new T.Vector3(-size.x / 2, 0, -size.z / 2), new T.Vector3(size.x / 2, size.y * 1.2, size.z / 2));

    // contact shadow: the car's footprint, blurred a little and darker under the wheels
    const SH_W = 512, SH_H = 256, SH_L = 1.12, SH_B = 1.3; // canvas size; plane size vs the car
    const c = document.createElement("canvas");
    c.width = SH_W;
    c.height = SH_H;
    const g = c.getContext("2d");
    const blob = (w, h, r, blur, alpha) => {
      // drawn off-canvas and cast back by its shadow, which blurs it in every browser
      g.save();
      g.shadowColor = `rgba(0,0,0,${alpha})`;
      g.shadowBlur = blur;
      g.shadowOffsetX = SH_W * 2;
      g.beginPath();
      g.roundRect((SH_W - w) / 2 - SH_W * 2, (SH_H - h) / 2, w, h, r);
      g.fill();
      g.restore();
    };
    const fw = SH_W / SH_L, fh = SH_H / SH_B; // the footprint in canvas pixels
    blob(fw * 0.97, fh * 0.9, fh * 0.3, 14, 0.55);
    blob(fw * 0.8, fh * 0.86, fh * 0.2, 6, 0.45);
    const shadow = new T.Mesh(new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.rotation.z = Math.atan2(this.front.z, this.front.x) * -1;
    shadow.scale.set(this.length * SH_L, Math.min(size.x, size.z) * SH_B, 1);
    shadow.position.y = 0.002;
    scene.add(shadow);

    // animated parts: one paused action per part, positioned by time
    this.mixer = new T.AnimationMixer(root);
    const clip = gltf.animations[0];
    this.parts = {};
    if (clip) {
      for (const [key, nodes] of Object.entries(PARTS)) {
        const tracks = clip.tracks.filter((t) => nodes.includes(t.name.slice(0, t.name.lastIndexOf("."))));
        if (!tracks.length) continue;
        const action = this.mixer.clipAction(new T.AnimationClip(key, clip.duration, tracks));
        action.play();
        action.paused = true;
        action.time = 0;
        this.parts[key] = { action, t: 0 };
      }
      this.mixer.update(0);
    }
    this.wheels = WHEELS.map((n) => root.getObjectByName(n)).filter(Boolean);
    // wheel axle in each wheel's own space: the car's left direction
    this.axles = this.wheels.map((w) => {
      const inv = w.parent.matrixWorld.clone().invert();
      return this.left.clone().transformDirection(inv).normalize();
    });
    // every card gets its own materials (the loaded model is shared by all cards on the page);
    // textures stay shared
    const own = new Map();
    root.traverse((o) => {
      if (!o.isMesh) return;
      const swap = (m) => {
        if (!own.has(m)) own.set(m, m.clone());
        return own.get(m);
      };
      o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
    });
    const mats = (this.mats = [...own.values()]);
    this.paint = mats.filter((m) => PAINT_MATERIALS.includes(m.name));
    this.lamps = mats.filter((m) => /emissive/i.test(m.name));
    // the lamp inserts are black and only show when lit: colour them with their own light
    // pattern (white headlights, red tail lights, amber indicators) as unlit lamps look
    for (const m of this.lamps) {
      if (m.emissiveMap) {
        m.map = m.emissiveMap;
        m.color.set("#ffffff");
      } else {
        m.color.set(LAMP_COLOR);
      }
      m.metalness = 0.5;
      m.roughness = 0.25;
      m.needsUpdate = true;
    }
    // the lamp lenses are a dark tint at half opacity: make them clear glass
    for (const m of mats.filter((x) => /^Glass_Lights/.test(x.name))) m.opacity = Math.min(m.opacity, 0.12);
    this.rims = mats.filter((m) => m.name === "Wheels");
    this.lampBase = this.lamps.map((m) => m.emissiveIntensity);
    this.setWheelFinish(this.wheelFinish);
    if (this.color) this.setColor(this.color);
    this.setLights(this.lights);
    this._buildCable(root);

    // camera and orbit controls
    const controls = (this.controls = new T.OrbitControls(this.camera, canvas));
    controls.enablePan = false;
    controls.enableDamping = true;
    controls.dampingFactor = 0.12;
    controls.addEventListener("start", () => { this._touched = true; });
    controls.minPolarAngle = 0.15;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.rotateSpeed = 0.7;
    controls.addEventListener("change", () => this.kick());
    // one-finger vertical drags keep scrolling the page; horizontal ones orbit
    canvas.style.touchAction = "pan-y";
    // the mouse wheel scrolls the page unless Ctrl is held
    this.host.addEventListener("wheel", (e) => { if (!e.ctrlKey) e.stopPropagation(); }, { capture: true });
    canvas.addEventListener("dblclick", () => this.resetView());
    this.resetView();

    this._resize = new ResizeObserver(() => this.resize());
    this._resize.observe(this.host);
    this._io = new IntersectionObserver((ents) => {
      this._visible = ents.some((e) => e.isIntersecting);
      if (this._visible) this.kick();
    });
    this._io.observe(this.host);
    this.resize();
    this.ready = true;
    this.kick();
  }

  resetView() {
    if (!this.controls) return;
    const T = this.T;
    this._touched = false;
    const box = this.fitBox;
    const target = box.getCenter(new T.Vector3());
    // front-left three-quarter view, slightly from above
    const elev = 0.3;
    const dir = this.front.clone().multiplyScalar(0.62).add(this.left.clone().multiplyScalar(0.78)).normalize()
      .multiplyScalar(Math.cos(elev)).add(new T.Vector3(0, Math.sin(elev), 0));
    // closest distance at which the whole car (open trunk included) fits in the view
    const corners = [];
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) corners.push(new T.Vector3(x, y, z));
    const cam = this.camera;
    const fits = (d) => {
      cam.position.copy(target).addScaledVector(dir, d);
      cam.lookAt(target);
      cam.updateMatrixWorld(true);
      return corners.every((c) => {
        const p = c.clone().project(cam);
        return Math.abs(p.x) <= 1.02 && Math.abs(p.y) <= 0.97;
      });
    };
    let lo = this.length * 0.4, hi = this.length * 6;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    fits(hi);
    this.controls.target.copy(target);
    this.controls.minDistance = hi * 0.55;
    this.controls.maxDistance = hi * 1.6;
    this.controls.update();
    this.kick();
  }

  resize() {
    if (!this.renderer) return;
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (!this._touched) this.resetView(); // keep the car framed until the user orbits
    this.kick();
  }

  setOpen(key, on) {
    this.open[key] = on ? 1 : 0;
    this.kick();
  }

  // Plug in the charge port with a cable that runs to the ground and fades out; blue waves run
  // along it towards the car while charging.
  _buildCable(root) {
    const T = this.T;
    const port = root.getObjectByName("ChargePort");
    const callout = root.getObjectByName("ChargePortCalloutMarker");
    const cap = root.getObjectByName("Charge_Cap");
    let at, out;
    if (port) {
      at = port.getWorldPosition(new T.Vector3());
      out = callout ? callout.getWorldPosition(new T.Vector3()).sub(at) : this.left.clone();
    } else if (cap) {
      at = new T.Box3().setFromObject(cap).getCenter(new T.Vector3());
      out = this.left.clone();
    } else {
      return;
    }
    out.normalize();
    const up = new T.Vector3(0, 1, 0);
    const side = new T.Vector3().crossVectors(up, out).normalize();
    const upO = new T.Vector3().crossVectors(out, side).normalize();
    // plug frame: z = out of the port, y = up
    const plug = (this.plug = new T.Group());
    plug.matrix.makeBasis(side, upO, out).setPosition(at);
    plug.matrix.decompose(plug.position, plug.quaternion, plug.scale);
    const plastic = new T.MeshStandardMaterial({ color: 0x1c1d20, roughness: 0.45, metalness: 0.1 });
    const trim = new T.MeshStandardMaterial({ color: 0x8a8d92, roughness: 0.3, metalness: 1 });
    const along = (geo, from, to) => {
      // mesh from a Y-axis geometry, stretched between two points of the plug frame
      const m = new T.Mesh(geo, geo === this._trimGeo ? trim : plastic);
      const a = new T.Vector3(...from), b = new T.Vector3(...to);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      return m;
    };
    const nose = new T.CylinderGeometry(0.034, 0.034, 0.06, 28);
    this._trimGeo = new T.CylinderGeometry(0.037, 0.037, 0.008, 28);
    const grip = new T.CapsuleGeometry(0.027, 0.13, 6, 16);
    const A = [0, 0, 0.045], B = [0, -0.1, 0.15];
    plug.add(along(nose, [0, 0, -0.012], [0, 0, 0.048]));
    plug.add(along(this._trimGeo, [0, 0, 0.044], [0, 0, 0.052]));
    plug.add(along(grip, A, B));
    plug.visible = false;
    this.scene.add(plug);
    this.root.updateMatrixWorld(true);
    plug.updateMatrixWorld(true);
    // cable: from the end of the grip, down to the ground and away from the car
    const start = new T.Vector3(...B).applyMatrix4(plug.matrixWorld);
    const dir = new T.Vector3(...B).sub(new T.Vector3(...A)).normalize().transformDirection(plug.matrixWorld);
    const flat = out.clone().setY(0).normalize();
    const back = this.front.clone().negate();
    const ground = (o, b) => at.clone().setY(0.014).addScaledVector(flat, o).addScaledVector(back, b);
    const curve = new T.CatmullRomCurve3([
      start,
      start.clone().addScaledVector(dir, 0.1),
      ground(0.36, 0.08).setY(0.2),
      ground(0.55, 0.18),
      ground(0.95, 0.4),
      ground(1.45, 0.75),
      ground(2.0, 1.05),
    ], false, "centripetal");
    const mat = new T.MeshStandardMaterial({ color: 0x1c1d20, roughness: 0.5, metalness: 0.05, transparent: true });
    this.cableTime = { value: 0 };
    this.cableFlow = { value: 0 };
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.cableTime;
      sh.uniforms.uFlow = this.cableFlow;
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying float vAlong;")
        .replace("#include <uv_vertex>", "#include <uv_vertex>\nvAlong = uv.x;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying float vAlong;\nuniform float uTime;\nuniform float uFlow;")
        .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.a *= 1.0 - smoothstep(0.35, 1.0, vAlong);")
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
          float wave = fract(vAlong * 8.0 + uTime * 0.9);
          float pulse = smoothstep(0.0, 0.18, wave) * (1.0 - smoothstep(0.18, 0.55, wave));
          totalEmissiveRadiance += vec3(0.12, 0.5, 1.0) * pulse * uFlow * 3.0;`);
    };
    mat.customProgramCacheKey = () => "tesla-card-cable";
    const cable = new T.Mesh(new T.TubeGeometry(curve, 180, 0.0135, 10, false), mat);
    cable.renderOrder = 1;
    plug.attach(cable);
    this._cableParts = [plastic, trim, mat, nose, this._trimGeo, grip, cable.geometry];
  }

  setPlug(plugged, charging) {
    this.plugged = !!plugged;
    this.charging = !!(plugged && charging);
    this.kick();
  }

  setWheelSpeed(radPerSec) {
    this.wheelSpeed = radPerSec;
    this.kick();
  }

  setColor(hex) {
    this.color = hex;
    if (!this.paint) return;
    for (const m of this.paint) m.color.set(hex);
    this.kick();
  }

  // rim finish: "silver", "graphite" or "original" (the model's own texture), or any CSS colour
  setWheelFinish(finish) {
    this.wheelFinish = finish || "silver";
    if (!this.rims) return;
    for (const m of this.rims) {
      if (!m.userData.orig) m.userData.orig = { map: m.map, color: m.color.clone(), roughness: m.roughness, metalness: m.metalness };
      const o = m.userData.orig;
      if (this.wheelFinish === "original") {
        m.map = o.map;
        m.color.copy(o.color);
        m.roughness = o.roughness;
        m.metalness = o.metalness;
      } else {
        m.map = null;
        m.color.set(WHEEL_FINISHES[this.wheelFinish] || this.wheelFinish);
        m.metalness = 1;
        m.roughness = this.wheelFinish === "graphite" ? 0.4 : 0.28;
      }
      m.needsUpdate = true;
    }
    this.kick();
  }

  setLights(on) {
    this.lights = on;
    if (!this.lamps) return;
    this.lamps.forEach((m, i) => { m.emissiveIntensity = on ? this.lampBase[i] || 1 : 0; });
    this.kick();
  }

  // render until nothing moves any more
  // There is only ever one render loop: a kick while a frame is being drawn (the orbit controls
  // fire "change" from inside it) just asks that frame to schedule the next one.
  kick() {
    if (!this.ready || this.disposed) return;
    if (this._inFrame) {
      this._again = true;
      return;
    }
    if (this._raf) return;
    this._last = performance.now();
    this._raf = requestAnimationFrame((t) => this._frame(t));
  }

  _frame(now) {
    this._raf = 0;
    if (this.disposed) return;
    this._inFrame = true;
    this._again = false;
    try {
      this._draw(now);
    } finally {
      this._inFrame = false;
    }
  }

  _draw(now) {
    const dt = Math.min(0.1, (now - this._last) / 1000);
    this._last = now;
    let busy = false;
    for (const [key, p] of Object.entries(this.parts)) {
      const want = (this.open[key] || 0) * OPEN_TIME;
      if (Math.abs(p.t - want) > 1e-4) {
        const step = (OPEN_TIME / MOVE_SECONDS) * dt;
        p.t = p.t < want ? Math.min(want, p.t + step) : Math.max(want, p.t - step);
        p.action.time = p.t;
        busy = true;
      }
    }
    if (busy) this.mixer.update(0);
    if (this.plug) {
      // the plug goes in once the port door is (nearly) open
      const port = this.parts.port;
      const doorOpen = port ? port.t / OPEN_TIME : 1;
      this.plug.visible = this.plugged && doorOpen > 0.85;
      const flow = this.cableFlow;
      const want = this.charging ? 1 : 0;
      if (flow.value !== want) {
        flow.value = want > flow.value ? Math.min(want, flow.value + dt * 2) : Math.max(want, flow.value - dt * 2);
        busy = true;
      }
      if (flow.value > 0 && this.plug.visible) {
        this.cableTime.value = (this.cableTime.value + dt) % (100 / 0.9); // whole wave periods (0.9 Hz)
        busy = true;
      }
    }
    if (this.wheelSpeed) {
      const a = this.wheelSpeed * dt;
      this.wheels.forEach((w, i) => w.rotateOnAxis(this.axles[i], a));
      busy = true;
    }
    if (this.controls.update()) busy = true;
    this.renderer.render(this.scene, this.camera);
    if ((busy || this._again) && this._visible && !this._raf) {
      this._raf = requestAnimationFrame((t) => this._frame(t));
    }
  }

  dispose() {
    this.disposed = true;
    if (this._raf) cancelAnimationFrame(this._raf);
    if (this._resize) this._resize.disconnect();
    if (this._io) this._io.disconnect();
    if (this.controls) this.controls.dispose();
    if (this.mats) this.mats.forEach((m) => m.dispose());
    if (this._cableParts) this._cableParts.forEach((x) => x.dispose());
    if (this.scene && this.scene.environment) this.scene.environment.dispose();
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
    }
  }
}

// ---------------------------------------------------------------------------------------------
// card
// ---------------------------------------------------------------------------------------------
const STYLE = `
  :host { display: block; }
  ha-card { font-size: calc(100% * var(--k)); padding: calc(16px * var(--k)); overflow: hidden; }
  .head { display: flex; align-items: center; gap: calc(8px * var(--k)); flex-wrap: wrap; }
  .title { font-size: 1.25em; font-weight: 500; flex: 1 1 auto; min-width: 0; }
  .chip { display: inline-flex; align-items: center; gap: calc(4px * var(--k)); padding: 2px calc(10px * var(--k));
          border-radius: 999px; font-size: 0.85em; line-height: 1.8; white-space: nowrap; cursor: pointer;
          background: var(--secondary-background-color); color: var(--primary-text-color); }
  .chip ha-icon { --mdc-icon-size: calc(16px * var(--k)); }
  .chip.on { color: #fff; font-weight: 500; background: var(--c); }
  .chip[hidden] { display: none; }

  .view { position: relative; height: calc(var(--h) * var(--k)); margin: calc(4px * var(--k)) calc(-16px * var(--k)) 0; }
  .view canvas { width: 100%; height: 100%; display: block; outline: none; cursor: grab; }
  .view canvas:active { cursor: grabbing; }
  .msg { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; text-align: center;
         padding: 0 calc(24px * var(--k)); color: var(--secondary-text-color); font-size: 0.9em; pointer-events: none; }
  .msg[hidden] { display: none; }
  .tools { position: absolute; top: calc(4px * var(--k)); right: calc(12px * var(--k)); display: flex; gap: calc(6px * var(--k)); }
  .tools button { all: unset; cursor: pointer; width: calc(30px * var(--k)); height: calc(30px * var(--k)); border-radius: 50%;
                  display: flex; align-items: center; justify-content: center; color: var(--secondary-text-color);
                  background: color-mix(in srgb, var(--card-background-color, #fff) 75%, transparent); }
  .tools button:hover { color: var(--primary-text-color); }
  .tools ha-icon { --mdc-icon-size: calc(18px * var(--k)); }
  .paints { position: absolute; top: calc(40px * var(--k)); right: calc(12px * var(--k)); z-index: 2; display: grid;
            grid-template-columns: repeat(5, auto); gap: calc(8px * var(--k)); padding: calc(10px * var(--k));
            border-radius: calc(12px * var(--k)); background: var(--card-background-color, #fff);
            box-shadow: 0 2px 10px rgba(0,0,0,.25); }
  .paints[hidden] { display: none; }
  .paints button { all: unset; cursor: pointer; width: calc(26px * var(--k)); height: calc(26px * var(--k)); border-radius: 50%;
                   background: var(--sw); box-shadow: inset 0 0 0 1px rgba(127,127,127,.5); }
  .paints button[aria-pressed="true"] { outline: 2px solid var(--primary-color); outline-offset: 2px; }
  .paints label { width: calc(26px * var(--k)); height: calc(26px * var(--k)); border-radius: 50%; overflow: hidden; cursor: pointer;
                  background: conic-gradient(red, yellow, lime, cyan, blue, magenta, red); position: relative; }
  .paints input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
  button:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }

  .batt { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: calc(10px * var(--k));
          margin-top: calc(6px * var(--k)); cursor: pointer; }
  .batt .soc { font-size: 1.35em; font-weight: 600; white-space: nowrap; }
  .batt .rng { color: var(--secondary-text-color); white-space: nowrap; text-align: right; }
  .batt .rng b { color: var(--primary-text-color); font-weight: 600; }
  .bar { position: relative; height: calc(10px * var(--k)); border-radius: 5px; background: var(--divider-color); }
  .bar .fill { position: absolute; inset: 0 auto 0 0; border-radius: 5px; background: var(--c); transition: width .6s; }
  .bar .lim { position: absolute; top: calc(-4px * var(--k)); bottom: calc(-4px * var(--k)); width: 2px; background: var(--primary-text-color); }
  .chg { margin-top: calc(4px * var(--k)); font-size: 0.88em; color: var(--secondary-text-color); text-align: center; min-height: 1.2em; }
  .chg b { color: var(--primary-text-color); font-weight: 500; }

  .icons { display: grid; grid-template-columns: repeat(auto-fit, minmax(calc(64px * var(--k)), 1fr));
           gap: calc(6px * var(--k)); margin-top: calc(12px * var(--k)); }
  .ic { display: flex; flex-direction: column; align-items: center; gap: 2px; font-size: 0.78em; color: var(--secondary-text-color);
        cursor: pointer; padding: calc(4px * var(--k)) 0; border-radius: calc(8px * var(--k)); text-align: center; }
  .ic:hover { background: color-mix(in srgb, var(--primary-text-color) 6%, transparent); }
  .ic ha-icon { --mdc-icon-size: calc(22px * var(--k)); color: var(--c, var(--secondary-text-color)); }
  .ic.on { color: var(--primary-text-color); font-weight: 500; }
  .ic[hidden] { display: none; }

  .tiles { margin-top: calc(10px * var(--k)); display: grid; gap: calc(8px * var(--k));
           grid-template-columns: repeat(auto-fill, minmax(calc(180px * var(--k)), 1fr)); }
  .tile.wide { grid-column: 1 / -1; }
  .tile.wide .rows { display: grid; grid-template-columns: repeat(auto-fit, minmax(calc(150px * var(--k)), 1fr)); column-gap: calc(16px * var(--k)); }
  .tile { border: 1px solid var(--divider-color); border-left: calc(4px * var(--k)) solid var(--c); border-radius: calc(8px * var(--k));
          padding: calc(8px * var(--k)) calc(10px * var(--k)); }
  .tile h4 { margin: 0 0 calc(4px * var(--k)); font-size: 1em; font-weight: 600; display: flex; align-items: center; gap: calc(6px * var(--k)); }
  .tile h4 ha-icon { --mdc-icon-size: calc(18px * var(--k)); color: var(--c); }
  .row { display: flex; justify-content: space-between; gap: calc(10px * var(--k)); font-size: 0.88em; padding: 1px 0; }
  .row[hidden] { display: none; }
  .row .k { color: var(--secondary-text-color); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .row .val { font-weight: 500; text-align: right; white-space: nowrap; flex: none; }
  .row .bad { color: ${COLORS.bad}; }
  [data-entity] { cursor: pointer; }
  .row[data-entity]:hover { background: color-mix(in srgb, var(--primary-text-color) 6%, transparent); border-radius: 3px; }
  .missing { padding: calc(8px * var(--k)); color: var(--secondary-text-color); }
`;

// status icons: [key, label, icon when on, icon when off, colour when on, on = "attention" or "active"]
const ICONS = [
  ["lock", "Locked", "mdi:lock-open-variant", "mdi:lock", COLORS.warn],
  ["doors", "Doors", "mdi:car-door", "mdi:car-door", COLORS.warn],
  ["windows", "Windows", "mdi:car-windshield-outline", "mdi:car-windshield", COLORS.warn],
  ["frunk", "Frunk", "mdi:car-select", "mdi:car-select", COLORS.warn],
  ["trunk", "Trunk", "mdi:car-back", "mdi:car-back", COLORS.warn],
  ["port", "Port", "mdi:ev-plug-type2", "mdi:ev-plug-type2", COLORS.info],
  ["plug", "Plug", "mdi:power-plug", "mdi:power-plug-off-outline", COLORS.info],
  ["sentry", "Sentry", "mdi:cctv", "mdi:cctv-off", COLORS.bad],
  ["climate", "Climate", "mdi:fan", "mdi:fan-off", COLORS.info],
];

class TeslaCard extends HTMLElement {
  static getStubConfig() {
    return {};
  }

  setConfig(config) {
    this._config = config || {};
    this._ids = null;
    this._built = false;
    if (this._hass) this._update();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (!this._ids || this._count !== Object.keys(hass.states).length) this._resolve();
    let changed = first || !this._built;
    for (const id of this._used) {
      if (this._seen.get(id) !== hass.states[id]) {
        this._seen.set(id, hass.states[id]);
        changed = true;
      }
    }
    if (changed) this._update();
  }

  getCardSize() {
    return 10;
  }

  connectedCallback() {
    if (this._disposeTimer) {
      clearTimeout(this._disposeTimer);
      this._disposeTimer = null;
    }
    if (this._built && !this._view) this._startView();
  }

  disconnectedCallback() {
    // HA moves cards around; only free the WebGL context when the card stays away
    this._disposeTimer = setTimeout(() => {
      this._disposeTimer = null;
      if (!this.isConnected && this._view) {
        this._view.dispose();
        this._view = null;
        const h = this._el && this._el.view;
        if (h) h.querySelectorAll("canvas").forEach((c) => c.remove());
      }
    }, 3000);
  }

  _resolve() {
    const hass = this._hass;
    const cfg = this._config || {};
    this._count = Object.keys(hass.states).length;
    let prefix = cfg.prefix;
    if (!prefix) {
      const hit = Object.keys(hass.states).sort().find((id) => /^binary_sensor\..+_door_driver_front$/.test(id));
      prefix = hit ? hit.slice("binary_sensor.".length, -"_door_driver_front".length) : null;
    }
    this._prefix = prefix;
    const ids = {};
    if (prefix) {
      for (const [k, pat] of Object.entries(KEYS)) {
        const id = pat.replace("%", prefix);
        if (hass.states[id]) ids[k] = id;
      }
    }
    const reg = hass.entities || {};
    ids.color = cfg.color_entity || Object.keys(reg).find((e) => e.startsWith("text.") && reg[e].platform === "tesla_card" && reg[e].translation_key === "body_color");
    Object.assign(ids, cfg.entities || {});
    this._ids = ids;
    this._used = new Set(Object.values(ids).filter(Boolean));
    this._seen = new Map();
  }

  tr(t) {
    const table = TEXTS[this._lang] || TEXTS.en;
    return (table && table[t]) || (TEXTS.en[t] !== undefined ? TEXTS.en[t] : t);
  }

  _st(k) {
    const id = this._ids[k];
    return id ? this._hass.states[id] : undefined;
  }

  state(k) {
    const s = this._st(k);
    return !s || BAD.has(String(s.state).toLowerCase()) ? null : String(s.state);
  }

  num(k) {
    const s = this.state(k);
    const v = Number(s);
    return s === null || !Number.isFinite(v) ? null : v;
  }

  on(k) {
    return this.state(k) === "on";
  }

  _carName() {
    const id = this._ids.state || this._ids.battery;
    const reg = id && this._hass.entities && this._hass.entities[id];
    const dev = reg && reg.device_id && this._hass.devices && this._hass.devices[reg.device_id];
    return (dev && (dev.name_by_user || dev.name)) || "Tesla";
  }

  // ---- build --------------------------------------------------------------
  _build() {
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
      this.shadowRoot.addEventListener("click", (ev) => this._click(ev));
      this.shadowRoot.addEventListener("input", (ev) => this._input(ev));
    }
    const cfg = this._config || {};
    const tile = (cls, title, icon, color, rows) => `<div class="tile ${cls}" style="--c:${color}"><h4><ha-icon icon="${icon}"></ha-icon>${esc(this.tr(title))}</h4><div class="rows">${rows
      .map((r) => `<div class="row" data-row="${r}"><span class="k"></span><span class="val"></span></div>`).join("")}</div></div>`;
    this.shadowRoot.innerHTML = `<style>${STYLE}</style>
      <ha-card>
        <div class="head">
          <div class="title" data-f="title"></div>
          <span class="chip" data-chip="state"><ha-icon icon="mdi:car-electric"></ha-icon><span></span></span>
          <span class="chip" data-chip="lock"><ha-icon icon="mdi:lock"></ha-icon><span></span></span>
        </div>
        <div class="view" data-f="view">
          <div class="msg" data-f="msg"></div>
          <div class="tools">
            <button data-act="reset" title="${esc(this.tr("Reset view"))}" aria-label="${esc(this.tr("Reset view"))}"><ha-icon icon="mdi:rotate-3d-variant"></ha-icon></button>
            <button data-act="paint" title="${esc(this.tr("Paint"))}" aria-label="${esc(this.tr("Paint"))}"><ha-icon icon="mdi:palette"></ha-icon></button>
          </div>
          <div class="paints" data-f="paints" hidden>${PAINTS.map(([n, hex]) => `<button data-paint="${hex}" title="${esc(n)}" aria-label="${esc(n)}" style="--sw:${hex}"></button>`).join("")}<label title="${esc(this.tr("Custom"))}"><input type="color" data-f="custom"></label></div>
        </div>
        <div class="batt" data-f="batt">
          <span class="soc" data-f="soc"></span>
          <div class="bar"><div class="fill" data-f="fill"></div><div class="lim" data-f="lim"></div></div>
          <span class="rng" data-f="range"></span>
        </div>
        <div class="chg" data-f="chg"></div>
        <div class="icons">${ICONS.map(([k, label]) => `<div class="ic" data-ic="${k}"><ha-icon></ha-icon><span>${esc(this.tr(label))}</span></div>`).join("")}</div>
        <div class="tiles">
          ${tile("", "Location", "mdi:map-marker", COLORS.info, ["loc", "odo", "speed"])}
          ${tile("", "Climate", "mdi:thermometer", COLORS.warn, ["tin", "tout"])}
          ${tile("wide", "Tires", "mdi:tire", "var(--primary-text-color)", ["tfl", "tfr", "trl", "trr"])}
        </div>
        <div class="missing" data-f="missing" hidden></div>
      </ha-card>`;
    const root = this.shadowRoot;
    this._el = {
      f: Object.fromEntries([...root.querySelectorAll("[data-f]")].map((e) => [e.dataset.f, e])),
      chip: Object.fromEntries([...root.querySelectorAll("[data-chip]")].map((e) => [e.dataset.chip, e])),
      ic: Object.fromEntries([...root.querySelectorAll("[data-ic]")].map((e) => [e.dataset.ic, e])),
      row: Object.fromEntries([...root.querySelectorAll("[data-row]")].map((e) => [e.dataset.row, e])),
    };
    this._el.view = this._el.f.view;
    this._built = true;
    if (this._view) {
      this._view.dispose();
      this._view = null;
    }
    this._startView();
  }

  _startView() {
    const cfg = this._config || {};
    const url = cfg.model || DEFAULT_MODEL;
    const msg = this._el.f.msg;
    msg.hidden = false;
    msg.textContent = this.tr("Loading 3D model…");
    const view = (this._view = new CarView(this._el.view));
    view.color = this._color();
    view.wheelFinish = cfg.wheels || "silver";
    view.init(url).then(() => {
      if (this._view !== view) return;
      msg.hidden = true;
      this._apply3d(true);
    }).catch((e) => {
      if (this._view !== view) return;
      msg.hidden = false;
      msg.textContent = e && e.message === "webgl" ? this.tr("WebGL is not available.")
        : this.tr("3D model not found at {u}. See the card's README.").replace("{u}", url);
    });
  }

  _color() {
    const c = this.state("color");
    return c && /^#[0-9a-f]{6}$/i.test(c) ? c : this._config.color || localStorage.getItem("tesla-card-color") || "#4a4f55";
  }

  // ---- 3D state -------------------------------------------------------------
  _apply3d() {
    const v = this._view;
    if (!v || !v.ready) return;
    const rhd = !!this._config.rhd;
    const side = (driver) => (driver !== rhd ? "l" : "r"); // driver side is left on a left-hand-drive car
    for (const [pos, d] of [["f", "df"], ["r", "dr"]]) {
      v.setOpen(`door_${side(true)}${pos}`, this.on(`door_${d}`));
      v.setOpen(`window_${side(true)}${pos}`, this.on(`window_${d}`));
    }
    for (const [pos, p] of [["f", "pf"], ["r", "pr"]]) {
      v.setOpen(`door_${side(false)}${pos}`, this.on(`door_${p}`));
      v.setOpen(`window_${side(false)}${pos}`, this.on(`window_${p}`));
    }
    v.setOpen("frunk", this.on("frunk"));
    v.setOpen("trunk", this.on("trunk"));
    const plugged = this.on("plug");
    v.setOpen("port", this.on("port") || plugged);
    v.setPlug(plugged, this.on("charging") || this.state("state") === "charging");
    const kmh = this.num("speed") || 0;
    const reverse = this.state("shift") === "R";
    const w = Math.min(kmh / 3.6 / WHEEL_RADIUS, MAX_WHEEL_REV * 2 * Math.PI);
    v.setWheelSpeed(kmh > 0.5 ? (reverse ? -w : w) : 0);
    v.setLights(this.state("state") === "driving");
    const col = this._color();
    if (col !== v.color) v.setColor(col);
  }

  // ---- actions --------------------------------------------------------------
  _click(ev) {
    const t = ev.target;
    if (!t || !t.closest) return;
    const act = t.closest("[data-act]");
    if (act) {
      if (act.dataset.act === "reset" && this._view) this._view.resetView();
      if (act.dataset.act === "paint") this._el.f.paints.hidden = !this._el.f.paints.hidden;
      return;
    }
    const sw = t.closest("[data-paint]");
    if (sw) {
      this._setColor(sw.dataset.paint);
      return;
    }
    if (t.closest(".paints")) return;
    if (!this._el.f.paints.hidden && !t.closest(".tools")) this._el.f.paints.hidden = true;
    const el = t.closest("[data-entity]");
    if (el) this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: el.dataset.entity }, bubbles: true, composed: true }));
  }

  _input(ev) {
    if (ev.target.matches("[data-f=custom]")) this._setColor(ev.target.value);
  }

  _setColor(hex) {
    hex = hex.toLowerCase();
    if (this._view) this._view.setColor(hex);
    localStorage.setItem("tesla-card-color", hex);
    if (this._ids.color) this._hass.callService("text", "set_value", { entity_id: this._ids.color, value: hex });
    this._paintMarks(hex);
  }

  _paintMarks(hex) {
    for (const b of this._el.f.paints.querySelectorAll("[data-paint]")) b.setAttribute("aria-pressed", String(b.dataset.paint === hex));
    if (this._el.f.custom.value !== hex) this._el.f.custom.value = hex;
  }

  // ---- update ---------------------------------------------------------------
  _set(el, text) {
    const t = text === null || text === undefined ? "" : String(text);
    if (el.textContent !== t) el.textContent = t;
  }

  _link(el, key) {
    const id = this._ids[key] || "";
    if ((el.dataset.entity || "") !== id) {
      if (id) el.dataset.entity = id;
      else delete el.dataset.entity;
    }
  }

  _row(name, label, value, key, bad) {
    const row = this._el.row[name];
    const hide = value === null || value === undefined;
    row.hidden = hide;
    if (hide) return;
    this._set(row.firstElementChild, label);
    this._set(row.lastElementChild, value);
    row.lastElementChild.classList.toggle("bad", !!bad);
    this._link(row, key);
  }

  _update() {
    if (!this._hass || !this._config) return;
    const cfg = this._config;
    const lang = String(cfg.language || (this._hass.locale && this._hass.locale.language) || this._hass.language || "en").slice(0, 2);
    if (lang !== this._lang) {
      this._lang = lang;
      this._built = false;
    }
    if (!this._built) this._build();
    const k = clamp(Number(cfg.scale || 1.1) || 1.1, 0.5, 3);
    this.style.setProperty("--k", String(k));
    this.style.setProperty("--h", `${clamp(Number(cfg.height) || 260, 120, 800)}px`);
    const el = this._el;
    const f = el.f;

    f.missing.hidden = !!this._prefix;
    if (!this._prefix) f.missing.innerHTML = this.tr("No TeslaMate entities found. Set <code>prefix</code> in the card.");
    this._set(f.title, cfg.title || this._carName());

    // chips
    const st = this.state("state");
    this._set(el.chip.state.lastElementChild, st ? this.tr(st) : "–");
    const stColor = st === "charging" ? COLORS.ok : st === "driving" ? COLORS.info : st === "online" ? COLORS.ok : null;
    el.chip.state.classList.toggle("on", !!stColor && st !== "online");
    if (stColor) el.chip.state.style.setProperty("--c", stColor);
    this._link(el.chip.state, "state");
    const unlocked = this.on("lock");
    el.chip.lock.hidden = this.state("lock") === null;
    this._set(el.chip.lock.lastElementChild, this.tr(unlocked ? "Unlocked" : "Locked"));
    el.chip.lock.firstElementChild.setAttribute("icon", unlocked ? "mdi:lock-open-variant" : "mdi:lock");
    el.chip.lock.classList.toggle("on", unlocked);
    el.chip.lock.style.setProperty("--c", COLORS.warn);
    this._link(el.chip.lock, "lock");

    // battery
    const soc = this.num("battery");
    const lim = this.num("charge_limit");
    const charging = this.on("charging") || st === "charging";
    this._set(f.soc, soc === null ? "–" : `${fix(soc, 0)} %`);
    f.fill.style.width = `${clamp(soc || 0, 0, 100)}%`;
    f.fill.style.setProperty("--c", soc !== null && soc <= 15 ? COLORS.bad : soc !== null && soc <= 30 ? COLORS.warn : COLORS.ok);
    f.lim.hidden = lim === null;
    if (lim !== null) f.lim.style.left = `${clamp(lim, 0, 100)}%`;
    f.lim.title = lim === null ? "" : `${this.tr("Limit")} ${fix(lim, 0)} %`;
    const rkey = `range_${cfg.range || "rated"}`;
    const range = this.num(rkey) ?? this.num("range_rated");
    f.range.innerHTML = range === null ? "" : `${esc(this.tr("Range"))} <b>${esc(fix(range, 0))} km</b>`;
    this._link(f.batt, "battery");
    // charging line
    let chg = "";
    if (this.on("plug") || charging) {
      const cs = this.state("charging_state");
      const parts = [];
      if (cs) parts.push(`<b>${esc(this.tr(cs === "Charging" ? "Charging_" : cs))}</b>`);
      if (charging) {
        const p = this.num("charger_power"), a = this.num("charger_current"), ph = this.num("charger_phases");
        if (p !== null) parts.push(`${fix(p, 0)} kW`);
        if (a !== null) parts.push(`${fix(a, 0)} A${ph ? ` × ${fix(ph, 0)}` : ""}`);
        const ttf = this.num("time_to_full");
        if (ttf !== null && ttf > 0) {
          const h = Math.floor(ttf), m = Math.round((ttf - h) * 60);
          parts.push(`${esc(this.tr("Time to full"))} ${h ? `${h} h ` : ""}${m} min`);
        }
      }
      const added = this.num("energy_added");
      if (added) parts.push(`${esc(this.tr("Added"))} ${fix(added, 1)} kWh`);
      chg = parts.join(" · ");
    }
    if (f.chg.innerHTML !== chg) f.chg.innerHTML = chg;

    // status icons
    for (const [key, , onIcon, offIcon, color] of ICONS) {
      const ic = el.ic[key];
      const s = this.state(key);
      ic.hidden = !this._ids[key];
      const active = s === "on";
      ic.classList.toggle("on", active);
      ic.style.setProperty("--c", active ? color : "");
      const icon = active ? onIcon : offIcon;
      const hi = ic.firstElementChild;
      if (hi.getAttribute("icon") !== icon) hi.setAttribute("icon", icon);
      if (key === "lock") this._set(ic.lastElementChild, this.tr(active ? "Unlocked" : "Locked"));
      this._link(ic, key);
    }

    // tiles
    const loc = this.state("geofence") || this.state("location");
    this._row("loc", this.tr("Location"), loc ? this.tr(loc) : null, this.state("geofence") ? "geofence" : "location");
    const odo = this.num("odometer");
    this._row("odo", this.tr("Odometer"), odo === null ? null : `${Math.round(odo).toLocaleString(this._lang === "pl" ? "pl-PL" : "en-GB")} km`, "odometer");
    const kmh = this.num("speed");
    this._row("speed", this.tr("Speed"), st === "driving" && kmh !== null ? `${fix(kmh, 0)} km/h` : null, "speed");
    const tin = this.num("t_inside"), tout = this.num("t_outside");
    this._row("tin", this.tr("Inside"), tin === null ? null : `${fix(tin, 1)} °C`, "t_inside");
    this._row("tout", this.tr("Outside"), tout === null ? null : `${fix(tout, 1)} °C`, "t_outside");
    const pl = this._lang === "pl";
    for (const [row, k, soft, label] of [["tfl", "p_fl", "soft_fl", pl ? "Przednia lewa" : "Front left"], ["tfr", "p_fr", "soft_fr", pl ? "Przednia prawa" : "Front right"],
      ["trl", "p_rl", "soft_rl", pl ? "Tylna lewa" : "Rear left"], ["trr", "p_rr", "soft_rr", pl ? "Tylna prawa" : "Rear right"]]) {
      const v = this.num(k);
      const low = this.on(soft);
      this._row(row, label, v === null ? null : `${fix(v, 1)} bar${low ? ` · ${this.tr("soft")}` : ""}`, k, low);
    }

    // paint swatches
    this._paintMarks(this._color());
    this._apply3d();
  }
}

if (!customElements.get("tesla-card")) {
  customElements.define("tesla-card", TeslaCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: "tesla-card",
    name: "Tesla",
    description: "3D Tesla Model 3 showing doors, windows, trunk, frunk and wheels live, with battery, charging and climate (TeslaMate).",
    preview: false,
  });
}
