// 첫 화면의 3D 골목 카페. 모양은 모두 코드로 만들고 바깥 모델 파일은 쓰지 않는다.
// 고친 뒤에는 src 폴더에서 npm install, npm run build 를 실행한다. 결과는 www/scene.js 이다.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Color, Fog, Group, Mesh, InstancedMesh, Object3D, Vector3, CanvasTexture, SRGBColorSpace,
  ACESFilmicToneMapping, PCFShadowMap, MeshStandardMaterial, MeshBasicMaterial, SpriteMaterial, Sprite, AdditiveBlending, DoubleSide,
  BoxGeometry, PlaneGeometry, CylinderGeometry, SphereGeometry, ConeGeometry, TorusGeometry, CapsuleGeometry, ExtrudeGeometry, Shape, TubeGeometry, CatmullRomCurve3,
  HemisphereLight, DirectionalLight, PointLight,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
export { startMap } from './map.src.js';

const C = { green: 0x1f6a4e, deep: 0x123c2e, cream: 0xf3e6c8, wood: 0x8a5a34, dark: 0x2a2320, roof: 0x8f4a36, stone: 0x8d8a80, warm: 0xffc36b };
// 간판 이름은 index.html 의 data-sign 값을 쓴다.

export function start(canvas, { sign = '', still = false, onLost } = {}) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene();
  const camera = new PerspectiveCamera(27, 1, 0.5, 90);
  scene.fog = new Fog(0x4b4745, 21, 44);

  const mats = new Map();
  const mat = (color, roughness = 0.85, extra) => {
    const key = color + '/' + roughness + JSON.stringify(extra || 0);
    if (!mats.has(key)) mats.set(key, new MeshStandardMaterial({ color, roughness, ...extra }));
    return mats.get(key);
  };
  const add = (geometry, material, x, y, z, parent = scene, cast = true) => {
    const m = new Mesh(geometry, material);
    m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m;
  };
  const box = (w, h, d, color, x, y, z, parent, cast) => add(new BoxGeometry(w, h, d), typeof color === 'number' ? mat(color) : color, x, y, z, parent, cast);
  const soft = (w, h, d, color, x, y, z, parent, r = 0.04) => add(new RoundedBoxGeometry(w, h, d, 2, r), typeof color === 'number' ? mat(color) : color, x, y, z, parent);
  const paint = (w, h, draw) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t;
  };
  const glow = paint(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,.42)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  });
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  /* 하늘 */
  scene.background = paint(16, 512, (g, w, h) => {
    const r = g.createLinearGradient(0, 0, 0, h);
    r.addColorStop(0, '#0e2630'); r.addColorStop(0.3, '#2b4a52'); r.addColorStop(0.5, '#a4694f'); r.addColorStop(0.6, '#5b4a45'); r.addColorStop(1, '#2a2f2e');
    g.fillStyle = r; g.fillRect(0, 0, w, h);
  });
  scene.add(new HemisphereLight(0x8fb6c9, 0x4a3a30, 1.15));
  const dusk = new DirectionalLight(0xffb184, 1.5);
  dusk.position.set(9, 9, 4); dusk.castShadow = true; dusk.shadow.mapSize.set(2048, 2048); dusk.shadow.radius = 5; dusk.shadow.bias = -0.0006; dusk.shadow.normalBias = 0.03;
  Object.assign(dusk.shadow.camera, { left: -11, right: 11, top: 11, bottom: -9, far: 34 });
  scene.add(dusk);

  /* 켜고 끄는 불. at 은 켜지기 시작하는 시각(초) */
  const lamps = [];
  const lamp = (at, apply) => { const l = { at, level: 0, apply }; lamps.push(l); apply(0); return l; };
  const shine = (color, power, extra) => { const m = new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0, roughness: 0.6, ...extra }); return [m, (v) => { m.emissiveIntensity = power * v; }]; };
  const halo = (x, y, z, size, color, parent = scene) => {
    const s = new Sprite(new SpriteMaterial({ map: glow, color, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: false }));
    s.position.set(x, y, z); s.scale.setScalar(size); parent.add(s); return s.material;
  };
  const pool = (x, z, w, d) => {
    const m = new MeshBasicMaterial({ map: glow, color: 0xffa44a, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: false });
    const p = new Mesh(new PlaneGeometry(w, d), m); p.rotation.x = -Math.PI / 2; p.position.set(x, 0.165, z); scene.add(p); return m;
  };

  /* 바닥: 돌길과 보도 */
  add(new PlaneGeometry(120, 120), mat(0x4a4643, 1), 0, -0.05, 0, scene, false).rotation.x = -Math.PI / 2;
  const stones = [];
  for (let x = -13; x < 14; x += 0.62) for (let z = -9; z < 13; z += 0.42) {
    if (x > -4.7 && x < 4.75 && z > -9 && z < 4.2) continue;
    stones.push([x + (Math.round(z / 0.42) % 2 ? 0.31 : 0), z]);
  }
  const cobble = new InstancedMesh(new RoundedBoxGeometry(0.57, 0.14, 0.37, 1, 0.05), mat(0xffffff, 0.72), stones.length);
  cobble.receiveShadow = true;
  const o = new Object3D(), tint = new Color();
  stones.forEach(([x, z], i) => {
    o.position.set(x, -0.03 + rnd() * 0.035, z); o.rotation.set((rnd() - 0.5) * 0.05, (rnd() - 0.5) * 0.09, 0); o.updateMatrix(); cobble.setMatrixAt(i, o.matrix);
    cobble.setColorAt(i, tint.setHSL(0.08 + rnd() * 0.04, 0.07, 0.27 + rnd() * 0.12));
  });
  scene.add(cobble);
  soft(9.4, 0.3, 13, 0x9b9283, 0, 0, -2.3, scene, 0.06);
  for (let i = -4; i < 5; i++) box(0.02, 0.01, 1.7, 0x6f685c, i * 1.02, 0.155, 3.3, scene, false);
  for (let i = -3; i < 4; i++) box(1.7, 0.01, 0.02, 0x6f685c, 3.8, 0.155, i * 1.02, scene, false);

  /* 카페 */
  const cafe = new Group(); cafe.position.y = 0.15; scene.add(cafe);
  const W = 3.1, D = 2.5, H1 = 3.1;
  const inside = mat(0xd9a566, 0.9);
  box(6.1, 0.06, 4.9, 0x7a4e2e, 0, 0.03, 0, cafe);
  box(6.1, H1, 0.12, inside, 0, H1 / 2, -D, cafe);
  box(0.12, H1, 5, inside, -W, H1 / 2, 0, cafe);
  box(6.32, 0.2, 5.12, C.deep, 0, H1 + 0.1, 0, cafe);
  // 앞면: 문과 큰 창, 옆면: 창
  const wall = mat(C.green, 0.62), trim = mat(C.deep, 0.6);
  box(3.95, 0.72, 0.16, wall, 1.05, 0.36, D, cafe);
  box(6.2, 0.62, 0.18, wall, 0, H1 - 0.31, D, cafe);
  box(0.32, H1, 0.2, wall, W - 0.13, H1 / 2, D, cafe); box(0.24, H1, 0.2, wall, -W + 0.09, H1 / 2, D, cafe); box(0.24, H1, 0.2, wall, -1.03, H1 / 2, D, cafe);
  box(0.18, 0.72, 5, wall, W, 0.36, 0, cafe); box(0.18, 0.62, 5, wall, W, H1 - 0.31, 0, cafe);
  box(0.2, H1, 1.1, wall, W, H1 / 2, -D + 0.5, cafe); box(0.2, H1, 0.32, wall, W, H1 / 2, D - 0.13, cafe);
  for (const x of [-0.28, 0.62, 1.52, 2.4]) soft(0.72, 0.42, 0.05, trim, x, 0.37, D + 0.09, cafe, 0.02);
  for (const z of [-0.9, 0, 0.9, 1.75]) soft(0.05, 0.42, 0.7, trim, W + 0.09, 0.37, z, cafe, 0.02);
  soft(3.95, 0.09, 0.34, trim, 1.05, 0.75, D + 0.05, cafe); soft(0.34, 0.09, 3.75, trim, W + 0.05, 0.75, 0.55, cafe);
  for (const x of [0.28, 1.58]) box(0.07, 1.76, 0.1, trim, x, 1.63, D, cafe);
  for (const z of [-0.2, 1.05]) box(0.1, 1.76, 0.07, trim, W, 1.63, z, cafe);
  box(3.8, 0.05, 0.08, trim, 1.05, 2.08, D, cafe); box(0.08, 0.05, 3.7, trim, W, 2.08, 0.5, cafe);
  const glass = new MeshStandardMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.1, roughness: 0.08, metalness: 0.2, depthWrite: false });
  add(new PlaneGeometry(3.8, 1.76), glass, 1.05, 1.63, D + 0.01, cafe, false);
  add(new PlaneGeometry(3.7, 1.76), glass, W + 0.01, 1.63, 0.5, cafe, false).rotation.y = Math.PI / 2;
  // 문
  const door = new Group(); door.position.set(-2.02, 0, D); cafe.add(door);
  box(1.62, 0.14, 0.5, 0x9b9283, 0, 0.05, 0.22, cafe).position.x = -2.02;
  for (const x of [-0.72, 0.72]) box(0.16, 2.48, 0.12, 0xc98d3f, x, 1.24, 0, door);
  box(1.6, 0.16, 0.12, 0xc98d3f, 0, 2.4, 0, door); box(1.3, 0.8, 0.09, 0xc98d3f, 0, 0.5, 0, door); box(1.3, 0.09, 0.1, 0xc98d3f, 0, 1.55, 0, door);
  add(new PlaneGeometry(1.3, 1.5), glass, 0, 1.65, 0.02, door, false);
  add(new CapsuleGeometry(0.025, 0.34, 4, 8), mat(0xe3bd6b, 0.3, { metalness: 0.8 }), 0.55, 1.2, 0.1, door);
  const plate = add(new PlaneGeometry(0.5, 0.22), new MeshBasicMaterial({ map: paint(256, 112, (g, w, h) => { g.fillStyle = '#fbf6ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#1c5a43'; g.font = '700 58px "Pretendard Variable",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('영업 중', w / 2, h / 2 + 3); }) }), 0, 1.86, 0.07, door, false);
  plate.rotation.z = -0.03;

  // 안쪽: 바, 선반, 의자, 매달린 등
  soft(3.6, 1.05, 0.7, 0x9c6636, 0.6, 0.55, -0.9, cafe); soft(3.8, 0.08, 0.86, C.cream, 0.6, 1.1, -0.9, cafe);
  soft(0.95, 0.5, 0.5, mat(0xc9ccc8, 0.28, { metalness: 0.7 }), 1.5, 1.4, -0.9, cafe, 0.06);
  add(new CylinderGeometry(0.15, 0.1, 0.34, 16), mat(0x3a2a22, 0.4), 0.65, 1.32, -0.9, cafe);
  for (const y of [1.65, 2.25]) {
    box(4.6, 0.06, 0.34, 0x70441f, 0.3, y, -2.25, cafe);
    for (let i = 0; i < 17; i++) {
      const h = 0.14 + rnd() * 0.24, color = [C.cream, 0xb5573a, 0x2f7a5b, 0xe0b04f, 0x5b3a26][Math.floor(rnd() * 5)];
      add(new CylinderGeometry(0.055 + rnd() * 0.035, 0.07, h, 10), mat(color, 0.5), -1.85 + i * 0.27, y + 0.03 + h / 2, -2.25, cafe, false);
    }
  }
  const stool = (x, z) => { add(new CylinderGeometry(0.2, 0.2, 0.08, 18), mat(C.wood), x, 0.76, z, cafe); add(new CylinderGeometry(0.03, 0.16, 0.72, 10), mat(C.dark, 0.5), x, 0.38, z, cafe); };
  [-0.6, 0.4, 1.4, 2.2].forEach((x) => stool(x, 0));
  const table = (x, z, parent, top = C.wood) => {
    add(new CylinderGeometry(0.42, 0.42, 0.06, 28), mat(top, 0.6), x, 0.78, z, parent); add(new CylinderGeometry(0.035, 0.035, 0.75, 10), mat(C.dark, 0.5), x, 0.39, z, parent); add(new CylinderGeometry(0.24, 0.27, 0.04, 20), mat(C.dark, 0.5), x, 0.03, z, parent);
    add(new CylinderGeometry(0.075, 0.05, 0.1, 16), mat(C.cream, 0.4), x + 0.1, 0.87, z + 0.08, parent); add(new CylinderGeometry(0.11, 0.09, 0.02, 18), mat(C.cream, 0.4), x + 0.1, 0.82, z + 0.08, parent);
  };
  table(2, 1.5, cafe); table(0.5, 1.6, cafe);
  const [bulbMat, bulbSet] = shine(0xffe2ae, 3.4);
  const pendants = [[0, 1.5], [1.3, 1.5], [2.5, 1.2], [2.5, -0.3]].map(([x, z]) => {
    box(0.02, 0.75, 0.02, C.dark, x, 2.75, z, cafe, false);
    add(new ConeGeometry(0.24, 0.24, 24, 1, true), mat(C.deep, 0.4, { side: DoubleSide }), x, 2.36, z, cafe, false);
    add(new SphereGeometry(0.085, 14, 10), bulbMat, x, 2.25, z, cafe, false);
    return halo(x, 2.24, z, 1.1, 0xffb55c, cafe);
  });
  const room = new PointLight(C.warm, 0, 9, 1.5); room.position.set(1, 2.3, 0.7); cafe.add(room);
  const spill = new PointLight(0xffa64d, 0, 7.5, 1.6); spill.position.set(1.4, 1.7, 3.9); scene.add(spill);
  const spill2 = new PointLight(0xffa64d, 0, 6.5, 1.6); spill2.position.set(4.6, 1.7, 0.6); scene.add(spill2);
  const [backMat, backSet] = shine(0xffb765, 0.42); box(5.8, 2.9, 0.02, backMat, 0, 1.55, -D + 0.08, cafe, false); 
  const pools = [pool(1.1, 3.9, 6.4, 3.4), pool(4.6, 0.5, 3.4, 6)];
  lamp(0.9, (v) => { room.intensity = 26 * v; spill.intensity = 9 * v; spill2.intensity = 7 * v; bulbSet(v); backSet(v); pendants.forEach((m) => { m.opacity = 0.6 * v; }); pools.forEach((m) => { m.opacity = 0.4 * v; }); });

  // 줄무늬 차양
  const awning = (length, parent) => {
    const n = Math.round(length / 0.34), w = length / n;
    for (let i = 0; i < n; i++) {
      const m = mat(i % 2 ? C.cream : C.green, 0.85, { side: DoubleSide }), x = -length / 2 + w * (i + 0.5);
      const s = box(w, 0.035, 1.12, m, x, 0, 0.5, parent); s.rotation.x = 0.42;
      const flap = add(new CylinderGeometry(w / 2, w / 2, 0.035, 14, 1, false, Math.PI / 2, Math.PI), m, x, -0.29, 1.02, parent); flap.rotation.x = Math.PI / 2;
      box(w, 0.1, 0.035, m, x, -0.245, 1.02, parent);
    }
  };
  const front = new Group(); front.position.set(1.05, 2.62, D + 0.08); cafe.add(front); awning(4.08, front);
  const side = new Group(); side.position.set(W + 0.08, 2.62, 0.5); side.rotation.y = Math.PI / 2; cafe.add(side); awning(3.74, side);

  // 간판
  const signTex = (w, h, size, bg) => paint(w, h, (g) => { if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); } g.fillStyle = '#fff0c9'; g.font = `700 ${size}px Hahmlet,Batang,serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(sign, w / 2, h / 2 + size * 0.04, w * 0.92); });
  soft(3.3, 0.66, 0.1, C.deep, 0.35, H1 + 0.42, D + 0.12, cafe, 0.05);
  const signMap = signTex(1024, 192, 142);
  const signMat = new MeshBasicMaterial({ map: signMap, transparent: true, color: 0x8a8068 });
  add(new PlaneGeometry(3.1, 0.58), signMat, 0.35, H1 + 0.42, D + 0.18, cafe, false);
  const signHalo = halo(0.35, H1 + 0.42, D + 0.3, 3.4, 0xff9f45, cafe); 
  lamp(1.7, (v) => { signMat.color.setRGB(0.32 + 1.5 * v, 0.29 + 1.3 * v, 0.22 + 0.95 * v); signHalo.opacity = 0.2 * v; });
  // 모서리의 컵 간판
  const blade = new Group(); blade.position.set(W + 0.15, H1 + 0.62, D + 0.15); blade.rotation.y = Math.PI / 4; cafe.add(blade);
  box(0.9, 0.05, 0.05, C.dark, 0.42, 0.52, 0, blade);
  const swing = new Group(); swing.position.set(0.55, 0.5, 0); blade.add(swing);
  const [cupMat, cupSet] = shine(0xffd98a, 1.15);
  for (const x of [-0.17, 0.17]) box(0.015, 0.2, 0.015, C.dark, x, -0.1, 0, swing);
  add(new CylinderGeometry(0.4, 0.4, 0.07, 36), mat(C.deep, 0.5), 0, -0.56, 0, swing).rotation.x = Math.PI / 2;
  add(new TorusGeometry(0.4, 0.028, 8, 40), cupMat, 0, -0.56, 0.03, swing, false);
  add(new CylinderGeometry(0.19, 0.13, 0.22, 24), cupMat, -0.02, -0.6, 0, swing, false).scale.z = 0.35;
  add(new TorusGeometry(0.07, 0.022, 8, 18), cupMat, 0.19, -0.58, 0.02, swing, false); box(0.42, 0.03, 0.1, cupMat, -0.02, -0.74, 0, swing, false);
  const cupHalo = halo(0, -0.56, 0.1, 1.9, 0xffa850, swing);
  lamp(2.1, (v) => { cupSet(v); cupHalo.opacity = 0.35 * v; });

  // 2층과 지붕
  const up = new Group(); up.position.y = H1 + 0.2; cafe.add(up);
  const H2 = 2.15, plaster = mat(0xe4d2ae, 0.95);
  const bodyShape = new Shape(); bodyShape.moveTo(-D, 0).lineTo(D, 0).lineTo(D, H2).lineTo(0, H2 + 1.9).lineTo(-D, H2).closePath();
  const body = add(new ExtrudeGeometry(bodyShape, { depth: 6.1, bevelEnabled: false }), plaster, -3.05, 0, 0, up); body.rotation.y = Math.PI / 2;
  const windows = [];
  const pane = (parent, x, y, w, h, at) => {
    const g = new Group(); g.position.set(x, y, 0); parent.add(g);
    const [m, set] = shine(0xffc877, 1.25); m.color.set(0x35464a); box(w, h, 0.03, m, 0, 0, 0.02, g, false);
    const f = mat(0xfaf2dd, 0.7);
    for (const s of [-1, 1]) { box(0.07, h + 0.1, 0.1, f, s * w / 2, 0, 0.04, g); box(w + 0.1, 0.07, 0.1, f, 0, s * h / 2, 0.04, g); const sh = box(w * 0.46, h + 0.08, 0.05, wall, s * (w * 0.76), 0, 0.05, g); sh.rotation.y = -s * 0.12; for (let i = -3; i < 4; i++) box(w * 0.36, 0.02, 0.03, trim, s * (w * 0.76), i * h / 7.6, 0.085, g, false); }
    box(0.045, h, 0.08, f, 0, 0, 0.04, g); box(w, 0.045, 0.08, f, 0, h * 0.12, 0.04, g);
    // 창가 화분
    soft(w + 0.24, 0.17, 0.24, 0x9a5236, 0, -h / 2 - 0.06, 0.2, g, 0.03);
    for (let i = 0; i < 9; i++) add(new SphereGeometry(0.075 + rnd() * 0.05, 8, 6), mat([0x4d8a57, 0x3d7449, 0xe37b5b, 0xf0c25c][Math.floor(rnd() * 4)], 0.9), (rnd() - 0.5) * (w + 0.1), -h / 2 + 0.07 + rnd() * 0.07, 0.2 + (rnd() - 0.5) * 0.12, g);
    lamp(at, set);
  };
  const upFront = new Group(); upFront.position.z = D; up.add(upFront);
  pane(upFront, -1.95, 1.27, 0.72, 1.05, 3.1); pane(upFront, 0.02, 1.34, 0.72, 0.95, 99); pane(upFront, 1.95, 1.27, 0.72, 1.05, 2.8);
  const upSide = new Group(); upSide.position.x = 3.05; upSide.rotation.y = Math.PI / 2; up.add(upSide);
  pane(upSide, -1.05, 1.27, 0.7, 1.05, 99); pane(upSide, 1.05, 1.27, 0.7, 1.05, 3.4);
  const [atticMat, atticSet] = shine(0xffc877, 1.3); atticMat.color.set(0x35464a);
  add(new CylinderGeometry(0.3, 0.3, 0.05, 30), atticMat, 0, 2.95, 0.02, upSide, false).rotation.x = Math.PI / 2; add(new TorusGeometry(0.31, 0.05, 8, 32), mat(0xfaf2dd), 0, 2.95, 0.04, upSide); box(0.6, 0.04, 0.05, 0xfaf2dd, 0, 2.95, 0.05, upSide); box(0.04, 0.6, 0.05, 0xfaf2dd, 0, 2.95, 0.05, upSide);
  lamp(3.7, atticSet);
  // 기와
  const slope = Math.hypot(D, 1.9), angle = Math.atan2(1.9, D), rows = 11, cols = 21;
  const tile = new InstancedMesh(new RoundedBoxGeometry(0.325, 0.075, 0.42, 1, 0.03), mat(0xffffff, 0.85), rows * cols * 2); tile.castShadow = tile.receiveShadow = true;
  let n = 0;
  for (const s of [1, -1]) for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const t = -0.32 + (r / (rows - 1)) * (slope + 0.22);
    o.position.set(-3.3 + c * 0.33 + (r % 2 ? 0.08 : -0.08), H2 + t * Math.sin(angle) + 0.09 + rnd() * 0.012, s * (D - t * Math.cos(angle)));
    o.rotation.set(s * (angle - 0.1), 0, 0); o.updateMatrix(); tile.setMatrixAt(n, o.matrix);
    tile.setColorAt(n++, tint.set(C.roof).offsetHSL((rnd() - 0.5) * 0.025, 0, (rnd() - 0.5) * 0.09));
  }
  up.add(tile); soft(7, 0.16, 0.24, 0x7b3d2d, 0, H2 + 2.03, 0, up, 0.06);
  for (const s of [1, -1]) { const e = box(0.1, 0.2, slope + 0.35, C.cream, 3.36, H2 + 0.86, s * 1.3, up); e.rotation.x = s * angle; }
  const chimney = new Vector3(-1.7, H2 + 2.05, -0.75);
  soft(0.62, 1.7, 0.62, 0x9a5b46, chimney.x, chimney.y - 0.1, chimney.z, up); soft(0.78, 0.14, 0.78, 0x70402f, chimney.x, chimney.y + 0.75, chimney.z, up);

  /* 가게 앞 */
  const pot = (x, z, k = 1) => {
    add(new CylinderGeometry(0.24 * k, 0.17 * k, 0.42 * k, 18), mat(0xa95c3c), x, 0.15 + 0.21 * k, z);
    for (let i = 0; i < 16; i++) { const a = rnd() * 6.28, r = rnd() * 0.24 * k; add(new SphereGeometry((0.12 + rnd() * 0.07) * k, 8, 7), mat([0x3f7a4d, 0x2f6641, 0x57935a][i % 3], 0.95), x + Math.cos(a) * r, 0.15 + (0.5 + rnd() * 0.42) * k, z + Math.sin(a) * r); }
  };
  pot(-3.05, 3.05, 1.25); pot(-0.98, 3.02, 0.95); pot(3.72, 2.7, 1.1); pot(3.66, -1.75, 1.3);
  const out = new Group(); out.position.set(0, 0.15, 0); scene.add(out);
  const chair = (x, z, turn) => {
    const g = new Group(); g.position.set(x, 0, z); g.rotation.y = turn; out.add(g); const c = mat(0xd58a3c, 0.6);
    soft(0.42, 0.05, 0.42, c, 0, 0.46, 0, g, 0.02); for (const a of [-1, 1]) { box(0.035, 0.46, 0.035, c, a * 0.17, 0.23, 0.17, g); box(0.035, 0.98, 0.035, c, a * 0.17, 0.49, -0.18, g); } for (const y of [0.66, 0.79, 0.92]) soft(0.38, 0.07, 0.03, c, 0, y, -0.18, g, 0.01);
  };
  table(1.9, 3.35, out, C.cream); chair(1.15, 3.4, 1.4); chair(2.62, 3.5, -1.75);
  // 메뉴 입간판
  const easel = new Group(); easel.position.set(-0.35, 0.15, 3.6); easel.rotation.y = 0.35; scene.add(easel);
  for (const s of [1, -1]) { const b = box(0.62, 0.98, 0.045, 0x7a4a26, 0, 0.5, s * 0.14, easel); b.rotation.x = -s * 0.24; }
  const chalk = add(new PlaneGeometry(0.52, 0.84), new MeshStandardMaterial({ roughness: 1, map: paint(260, 420, (g, w, h) => { g.fillStyle = '#26312d'; g.fillRect(0, 0, w, h); g.fillStyle = '#f7ecd0'; g.textAlign = 'center'; g.font = '700 50px Hahmlet,serif'; g.fillText('오늘', w / 2, 88); g.font = '600 36px "Pretendard Variable",sans-serif'; ['생강라떼', '당근 케이크', '버터 스콘'].forEach((t, i) => g.fillText(t, w / 2, 190 + i * 74)); g.fillStyle = '#ffd98a'; g.fillRect(90, 116, 80, 5); }) }), 0, 0.51, 0.168, easel, false); chalk.rotation.x = -0.24;
  // 고양이
  const cat = new Group(); cat.position.set(3.72, 0.15, 3.55); cat.rotation.y = 0.75; cat.scale.setScalar(1.15); scene.add(cat);
  const fur = mat(0xe09a4f, 0.95), white = mat(0xfbf0da, 0.95), black = mat(0x201a18, 0.4);
  const torso = add(new SphereGeometry(0.17, 18, 14), fur, 0, 0.2, 0, cat); torso.scale.set(0.9, 1.25, 1.05); add(new SphereGeometry(0.105, 14, 12), white, 0, 0.23, 0.095, cat).scale.set(0.8, 1.2, 0.8);
  const head = new Group(); head.position.set(0, 0.48, 0.06); cat.add(head);
  add(new SphereGeometry(0.135, 18, 14), fur, 0, 0, 0, head).scale.set(1.06, 0.9, 0.95);
  for (const s of [-1, 1]) { const e = add(new ConeGeometry(0.05, 0.1, 4), fur, s * 0.085, 0.125, 0, head); e.rotation.z = -s * 0.22; add(new SphereGeometry(0.016, 8, 8), black, s * 0.05, 0.015, 0.123, head, false); add(new CapsuleGeometry(0.035, 0.13, 4, 8), white, s * 0.06, 0.08, 0.13, cat); }
  add(new SphereGeometry(0.045, 10, 8), white, 0, -0.035, 0.105, head).scale.set(1.2, 0.75, 0.8); add(new SphereGeometry(0.013, 8, 8), mat(0xb5573a), 0, -0.01, 0.145, head, false);
  const tail = new Group(); tail.position.set(0, 0.07, -0.13); cat.add(tail);
  add(new TubeGeometry(new CatmullRomCurve3([new Vector3(0, 0, 0), new Vector3(0.14, -0.02, -0.12), new Vector3(0.28, 0.02, -0.06), new Vector3(0.34, 0.1, 0.03)]), 18, 0.034, 8), fur, 0, 0, 0, tail);

  // 가로등
  const post = new Group(); post.position.set(-4.35, 0.15, 3.75); scene.add(post);
  const iron = mat(0x1d2b28, 0.45, { metalness: 0.4 });
  add(new CylinderGeometry(0.05, 0.075, 3.7, 12), iron, 0, 1.85, 0, post); add(new CylinderGeometry(0.15, 0.2, 0.4, 14), iron, 0, 0.2, 0, post); add(new CylinderGeometry(0.2, 0.1, 0.12, 6), iron, 0, 3.72, 0, post);
  const [lampMat, lampSet] = shine(0xffd596, 2.6); add(new CylinderGeometry(0.21, 0.15, 0.42, 6), lampMat, 0, 4, 0, post, false); add(new ConeGeometry(0.3, 0.26, 6), iron, 0, 4.33, 0, post);
  const lampHalo = halo(0, 4, 0, 3.2, 0xffa950, post), lampPool = pool(-4.3, 4, 5, 4.4), lampLight = new PointLight(0xffb45e, 0, 10, 1.5); lampLight.position.set(-4.1, 3.9, 4.1); scene.add(lampLight);
  lamp(0.25, (v) => { lampSet(v); lampHalo.opacity = 0.7 * v; lampPool.opacity = 0.3 * v; lampLight.intensity = 20 * v; });

  // 골목에 걸린 전구
  const wires = [[new Vector3(-4.35, 4.5, 3.75), new Vector3(3.2, 5.55, 2.8)], [new Vector3(3.3, 5.55, 2.7), new Vector3(9.4, 5.1, 1.6)]];
  const [stringMat, stringSet] = shine(0xffdc9c, 3); const dots = [];
  for (const [a, b] of wires) {
    const curve = new CatmullRomCurve3([0, 0.25, 0.5, 0.75, 1].map((t) => a.clone().lerp(b, t).add(new Vector3(0, -Math.sin(t * Math.PI) * 0.42, 0))));
    add(new TubeGeometry(curve, 40, 0.012, 5), iron, 0, 0, 0, scene, false);
    for (let i = 1; i < 11; i++) { const p = curve.getPoint(i / 11); add(new SphereGeometry(0.06, 10, 8), stringMat, p.x, p.y - 0.08, p.z, scene, false); dots.push(halo(p.x, p.y - 0.08, p.z, 0.62, 0xffb35c)); }
  }
  lamp(2.5, (v) => { stringSet(v); dots.forEach((m) => { m.opacity = 0.62 * v; }); });

  /* 이웃집: 어둡고 단순하게 */
  const house = (x, z, w, d, h, color, turn = 0) => {
    const g = new Group(); g.position.set(x, 0, z); g.rotation.y = turn; scene.add(g); box(w, h, d, color, 0, h / 2, 0, g);
    const s = new Shape(); s.moveTo(-d / 2 - 0.25, 0).lineTo(d / 2 + 0.25, 0).lineTo(0, d * 0.36).closePath();
    const r = add(new ExtrudeGeometry(s, { depth: w + 0.4, bevelEnabled: false }), mat(0x4a332d), -w / 2 - 0.2, h, 0, g); r.rotation.y = Math.PI / 2;
    const [m, set] = shine(0xffb86a, 0.75); m.color.set(0x2c3a3e);
    for (let y = 1.4; y < h - 0.8; y += 2.1) for (let i = 0; i * 1.7 < w - 1.2; i++) { const on = rnd() > 0.62; box(0.72, 1, 0.06, on ? m : 0x2c3a3e, -w / 2 + 1 + i * 1.7, y, d / 2, g, false); }
    for (let y = 1.4; y < h - 0.8; y += 2.1) for (let i = 0; i * 1.7 < d - 1.2; i++) box(0.06, 1, 0.72, rnd() > 0.7 ? m : 0x2c3a3e, w / 2, y, -d / 2 + 1 + i * 1.7, g, false);
    lamp(3.2 + rnd() * 1.6, set);
  };
  house(-7.6, -1.6, 4.6, 6, 6.2, 0x6d6258); house(-1.5, -9.3, 7, 5, 7.2, 0x5f6460); house(6.8, -12, 6, 5, 6.4, 0x6f5d52); house(12.4, -3.2, 5.4, 6, 6.6, 0x5c6764, -0.1); house(-13, -6, 5, 6, 8, 0x5a5550);

  /* 굴뚝의 김 */
  const puffs = Array.from({ length: 9 }, (_, i) => { const s = new Sprite(new SpriteMaterial({ map: glow, color: 0xd9cfc6, transparent: true, depthWrite: false, opacity: 0, fog: false })); s.userData.t = i / 9; up.add(s); return s; });

  /* 움직이지 않는 부품은 재질별로 한 덩어리로 합쳐 휴대폰의 부담을 줄인다. */
  scene.updateMatrixWorld(true);
  const moving = new Set([swing, tail, head]), groups = new Map();
  const collect = (node) => {
    if (moving.has(node)) return;
    if (node.isMesh && !node.isInstancedMesh && !node.material.transparent) {
      const key = node.material.uuid + node.castShadow; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(node);
    }
    node.children.forEach(collect);
  };
  collect(scene);
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const parts = list.map((m) => { const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); g.clearGroups(); return g.applyMatrix4(m.matrixWorld); });
    const whole = new Mesh(mergeGeometries(parts), list[0].material); whole.castShadow = list[0].castShadow; whole.receiveShadow = true; scene.add(whole);
    list.forEach((m) => { m.removeFromParent(); m.geometry.dispose(); }); parts.forEach((g) => g.dispose());
  }
  renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;

  /* 카메라와 손동작 */
  const target = new Vector3(0, 3.3, 0.4), base = 0.62;
  let yaw = 0, pitch = 0, wantYaw = 0, wantPitch = 0, hoverX = 0, hoverY = 0, intro = still ? 1 : 0, wide = true;
  const place = () => {
    const ease = 1 - Math.pow(1 - intro, 3), a = base + yaw - (1 - ease) * 0.42, p = 0.2 + pitch + (1 - ease) * 0.12, r = (wide ? 24 : 23.5) + (1 - ease) * 4;
    camera.position.set(target.x + Math.sin(a) * Math.cos(p) * r, target.y + Math.sin(p) * r, target.z + Math.cos(a) * Math.cos(p) * r);
    camera.lookAt(target);
  };
  let on = true, clock = still ? 60 : 0, time = 0, last = 0, frame = 0, visible = true, dead = false;
  const step = (dt) => {
    clock += dt; time += dt; intro = Math.min(1, intro + dt / 2.6);
    const k = 1 - Math.exp(-dt * 6);
    yaw += (wantYaw + hoverX * 0.07 - yaw) * k; pitch += (wantPitch + hoverY * 0.03 - pitch) * k;
    for (const l of lamps) {
      const goal = on && l.at < 90 && clock > l.at ? 1 : 0;
      if (l.level === goal) continue;
      l.level = still || Math.abs(goal - l.level) < 0.004 ? goal : l.level + (goal - l.level) * (1 - Math.exp(-dt * (goal ? 5 : 8)));
      // 켜지는 순간 한두 번 깜박인다.
      const since = clock - l.at, flick = goal && since < 0.34 && Math.sin(since * 46) > 0.2 ? 0.35 : 1;
      l.apply(l.level * flick);
    }
    swing.rotation.x = Math.sin(time * 1.1) * 0.05; tail.rotation.y = Math.sin(time * 1.5) * 0.35; head.rotation.y = Math.sin(time * 0.45) * 0.4; head.rotation.z = Math.sin(time * 0.3) * 0.06;
    for (const s of puffs) { const t = (s.userData.t + time * 0.085) % 1; s.position.set(chimney.x + Math.sin(t * 5 + s.userData.t * 9) * 0.22 * t + t * 0.9, chimney.y + 0.85 + t * 2.3, chimney.z); s.scale.setScalar(0.45 + t * 1.5); s.material.opacity = Math.sin(Math.PI * Math.min(1, t * 1.05)) * 0.2; }
  };
  const draw = () => { place(); renderer.render(scene, camera); };
  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    wide = w / h > 1.05;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, wide ? 1.75 : 2)); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.fov = wide ? 27 : Math.min(48, 2 * Math.atan(Math.tan(0.235) * Math.max(1, 0.86 / (w / h))) * 180 / Math.PI);
    // 글자 자리를 비우려고 가게를 넓은 화면에서는 오른쪽, 좁은 화면에서는 위로 옮긴다.
    camera.setViewOffset(w, h, wide ? -w * 0.2 : 0, wide ? -h * 0.02 : h * 0.17, w, h); camera.updateProjectionMatrix(); draw();
  };
  const loop = (now) => { frame = 0; const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; step(dt); draw(); wake(); };
  const wake = () => { if (!still && visible && !dead && !document.hidden && !frame) frame = requestAnimationFrame(loop); };
  const settle = () => { if (still) { for (let i = 0; i < 40; i++) step(0.05); draw(); } else wake(); };

  let drag = null;
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, yaw: wantYaw, pitch: wantPitch, id: e.pointerId }; if (e.pointerType === 'mouse') canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    if (drag && drag.id === e.pointerId) {
      wantYaw = Math.max(-0.5, Math.min(0.62, drag.yaw - (e.clientX - drag.x) / r.width * 1.7));
      if (e.pointerType === 'mouse') wantPitch = Math.max(-0.12, Math.min(0.3, drag.pitch + (e.clientY - drag.y) / r.height * 0.7));
      if (still) settle();
    } else if (e.pointerType === 'mouse' && !still) { hoverX = -((e.clientX - r.left) / r.width - 0.5) * 2; hoverY = ((e.clientY - r.top) / r.height - 0.5) * 2; }
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, () => { drag = null; });
  canvas.addEventListener('webglcontextlost', () => { dead = true; if (onLost) onLost(); });
  document.addEventListener('visibilitychange', () => { last = performance.now(); wake(); });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; last = performance.now(); wake(); }).observe(canvas);
  new ResizeObserver(resize).observe(canvas);
  resize(); settle();
  return {
    toggle() { on = !on; if (on && !still) clock = 0; settle(); return on; },
    get frames() { return renderer.info.render.frame; }, get calls() { return renderer.info.render.calls; },
  };
}
