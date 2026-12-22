// 오시는 길의 3D 동네 지도. 길과 건물 자리는 아래 숫자로 정한다. x 는 오른쪽, z 는 보는 사람 쪽이다.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Color, Group, Mesh, InstancedMesh, Object3D, Vector3, Matrix4, CanvasTexture, SRGBColorSpace, BufferAttribute,
  NeutralToneMapping, PCFShadowMap, MeshStandardMaterial, MeshBasicMaterial, BoxGeometry, PlaneGeometry, CylinderGeometry, ConeGeometry, IcosahedronGeometry, SphereGeometry, CapsuleGeometry, TorusGeometry,
  ExtrudeGeometry, Shape, HemisphereLight, DirectionalLight,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createTraffic, drive } from './traffic.src.js';

const PLACES = {
  cafe: [2.15, 3.55, 0.1], park: [-10.9, 1.9, -3.6], bus: [-3.75, 1.75, -5.2], metro: [-10.2, 1.8, 6.1], parking: [-0.85, 1.05, 0.3],
};
const WAYS = {
  bus: { by: 'walk', path: [[-3.95, -5.2], [-3.95, 1.75], [1.35, 1.75], [1.35, 1.45]], look: [-1.4, 0, -1.2], far: 25 },
  metro: { by: 'walk', path: [[-9.2, 6.1], [-7.95, 6.1], [-7.95, 1.2], [-4, 1.2], [-3.95, 1.75], [1.35, 1.75], [1.35, 1.45]], look: [-4.1, 0, 1.7], far: 30 },
  car: { by: 'car', path: [[-5.2, 9.2], [-5.2, 3.6], [-0.35, 3.6], [-0.35, 0.35]], look: [-1.6, 0, 3], far: 25 },
};

export function startMap(canvas, { sign = '', labels = {}, still = false, way = 'bus', onLost } = {}) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.toneMapping = NeutralToneMapping; renderer.toneMappingExposure = 1.02; renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene(), camera = new PerspectiveCamera(24, 1, 1, 90);
  scene.add(new HemisphereLight(0xffffff, 0xcdb68c, 2.1));
  const sun = new DirectionalLight(0xfff0d2, 2.7); sun.position.set(-9, 15, 9); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.03; sun.shadow.radius = 4;
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 15, bottom: -15, near: 1, far: 45 }); scene.add(sun);
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = (a) => a[Math.floor(rnd() * a.length)];

  /* 색을 꼭짓점에 넣고 한 덩어리로 합친다. 그래야 휴대폰에서도 가볍다. */
  const paintMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), o = new Object3D(), tone = new Color();
  const kit = () => {
    const parts = [];
    const put = (geometry, color, x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => {
      let g = geometry.index ? geometry.toNonIndexed() : geometry.clone(); g.clearGroups();
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      tone.set(color); const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) tone.toArray(c, i * 3);
      g.setAttribute('color', new BufferAttribute(c, 3)); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.scale.setScalar(s); o.updateMatrix(); parts.push(g.applyMatrix4(o.matrix));
    };
    return {
      put, box: (w, h, d, color, x, y, z, rx, ry, rz) => put(new BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz), soft: (w, h, d, color, x, y, z, r = 0.04) => put(new RoundedBoxGeometry(w, h, d, 2, r), color, x, y, z),
      done: (parent = scene, x = 0, z = 0) => { const m = new Mesh(mergeGeometries(parts), paintMat); parts.forEach((g) => g.dispose()); m.castShadow = m.receiveShadow = true; m.position.set(x, 0, z); parent.add(m); return m; },
    };
  };
  const decal = (w, d, x, z, px, draw, turn = 0) => {
    const c = document.createElement('canvas'); c.width = Math.round(w * px); c.height = Math.round(d * px); draw(c.getContext('2d'), c.width, c.height);
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
    const m = new Mesh(new PlaneGeometry(w, d), new MeshStandardMaterial({ map: t, transparent: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 })); m.rotation.set(-Math.PI / 2, 0, turn); m.position.set(x, 0.035, z); m.receiveShadow = true; scene.add(m); return m;
  };

  /* 땅, 길, 보도. 전체 크기 27 x 20 */
  const land = kit(), WALK = 0xe9ddc3, ROAD = 0x8f938e, EDGE = 0xcbbd9d;
  land.soft(27.4, 0.9, 20.4, 0xcdb68a, 0, -0.52, 0, 0.18); land.soft(27, 0.12, 20, ROAD, 0, -0.04, 0, 0.05);
  const plot = (x1, x2, z1, z2, color = WALK) => { land.soft(x2 - x1, 0.16, z2 - z1, EDGE, (x1 + x2) / 2, 0.02, (z1 + z2) / 2, 0.05); land.box(x2 - x1 - 0.14, 0.02, z2 - z1 - 0.14, color, (x1 + x2) / 2, 0.105, (z1 + z2) / 2); };
  plot(-13.4, -7.6, -9.9, 1.9); plot(-13.4, -7.6, 1.9, 9.9); plot(-4.4, 4, -9.9, 2.1); plot(5.3, 13.4, -9.9, 2.1); plot(-4.4, 13.4, 4.7, 9.9);
  const line = (x, z, w, d) => land.box(w, 0.012, d, 0xfaf5e6, x, 0.028, z);
  for (let z = -9.4; z < 9.8; z += 1.15) if (z < 0 || z > 2.3) line(-6, z, 0.09, 0.6);
  for (let x = -3.4; x < 13; x += 1.15) if (x < 0.7 || x > 4.3) line(x, 3.4, 0.6, 0.07);
  for (let x = -7.3; x < -4.5; x += 0.42) line(x, 1.2, 0.22, 1.15);
  for (let z = 2.35; z < 4.6; z += 0.4) line(3.2, z, 1, 0.2);
  line(-6.75, 0.37, 1.3, 0.14); line(-5.25, 2.03, 1.3, 0.14); line(2.4, 4.05, 0.14, 1.16); line(4, 2.75, 0.14, 1.16);   // 정지선
  // 주차 두 자리
  land.box(2.5, 0.014, 2.2, 0xaaa99f, -0.85, 0.122, 0.28); for (const x of [-2.05, -0.85, 0.35]) land.box(0.06, 0.012, 2.1, 0xfffaf0, x, 0.134, 0.28); land.box(2.46, 0.012, 0.06, 0xfffaf0, -0.85, 0.134, -0.8);
  land.box(2.5, 0.05, 0.75, 0xd8ccb0, -0.85, 0.09, 1.75);
  // 공원
  land.box(5.2, 0.03, 10.6, 0xa9c98a, -10.75, 0.12, -4.4); 
  land.box(0.75, 0.02, 10.6, 0xeadbb8, -9.75, 0.142, -4.4); land.box(5.2, 0.02, 0.75, 0xeadbb8, -10.75, 0.143, -1); land.box(5.2, 0.02, 0.6, 0xeadbb8, -10.75, 0.144, -7);
  land.put(new CylinderGeometry(1.28, 1.28, 0.05, 40), 0xe7dabb, -11.65, 0.13, -4); land.put(new CylinderGeometry(1.1, 1.1, 0.06, 40), 0x7fbfc4, -11.65, 0.14, -4);
  land.put(new CylinderGeometry(0.3, 0.36, 0.3, 18), 0xf2e8d2, -11.65, 0.28, -4); land.put(new CylinderGeometry(0.12, 0.08, 0.35, 12), 0xf2e8d2, -11.65, 0.5, -4); land.put(new SphereGeometry(0.14, 12, 10), 0xc8e6e6, -11.65, 0.73, -4);
  const bench = (x, z, turn) => { for (const [w, h, d, yy, zz] of [[0.75, 0.05, 0.26, 0.32, 0], [0.75, 0.2, 0.04, 0.48, -0.13]]) land.box(w, h, d, 0x9a6438, x + Math.sin(turn) * zz, yy, z + Math.cos(turn) * zz, 0, turn); land.box(0.6, 0.2, 0.18, 0x59524a, x, 0.21, z, 0, turn); };
  bench(-10.35, -3.1, -Math.PI / 2); bench(-10.35, -5, -Math.PI / 2); bench(-9.1, -2.4, -Math.PI / 2);
  const tree = (k, x, z, s = 1) => {
    k.put(new CylinderGeometry(0.05 * s, 0.08 * s, 0.7 * s, 7), 0x8a6242, x, 0.12 + 0.35 * s, z); const base = pick([0x5f9a58, 0x6fa85f, 0x4f8a55, 0x7fae5c]);
    if (rnd() > 0.76) { for (let i = 0; i < 3; i++) k.put(new ConeGeometry((0.5 - i * 0.12) * s, 0.62 * s, 9), 0x4a8157, x, (0.85 + i * 0.36) * s, z); return; }
    for (const [dx, y, dz, r] of [[0, 1.05, 0, 0.45], [0.24, 0.88, 0.1, 0.31], [-0.22, 0.92, 0.12, 0.33], [0.02, 0.95, -0.24, 0.32]]) k.put(new IcosahedronGeometry(r * s, 2), base, x + dx * s, 0.1 + y * s, z + dz * s, rnd(), rnd() * 3);
  };
  const wood = kit();
  for (const [x, z, s] of [[-12.9, -9.2, 1.2], [-11.6, -9.1, 1], [-10.7, -8.1, 1.1], [-12.6, -8, 1], [-8.7, -9.1, 1], [-8.75, -7.6, 1.15], [-12.9, -6, 1.2], [-10.9, -6, 0.9], [-8.7, -5.9, 1], [-8.75, -4.2, 1.1], [-12.95, -2.2, 1], [-11.3, -2, 1.05], [-8.75, -2.1, 0.85], [-12.7, 0.1, 1.1], [-11.4, 0.2, 0.95], [-8.8, 0.2, 0.9]]) tree(wood, x, z, s);
  for (const z of [-9.1, -7.3, -3.2, -1.3]) tree(wood, -4.05, z, 0.68);
  for (const x of [6.6, 8.6, 10.6, 12.6]) tree(wood, x, 1.75, 0.66); for (const x of [-3.4, -1.2, 1, 5.2, 7.4, 9.6, 11.8]) tree(wood, x, 5.05, 0.66); for (const z of [3.2, 8.6]) tree(wood, -7.95, z, 0.72); tree(wood, 0.62, -1.5, 0.75); tree(wood, 3.72, 1.62, 0.5);
  const post = (x, z) => { wood.put(new CylinderGeometry(0.025, 0.035, 1.5, 8), 0x38433f, x, 0.85, z); wood.put(new SphereGeometry(0.1, 12, 8), 0xfff1c4, x, 1.65, z); };
  post(-4.2, 0.4); post(-7.8, 0.35); post(5.55, 1.9); post(9.6, 1.9); post(-2.3, 4.95); post(4.2, 4.95); post(-4.2, -4);

  /* 건물 */
  const rising = [];
  const WIN = 0x6f8f99, house = (x, z, w, d, floors, wall, { roof = 'flat', shop, door = true } = {}) => {
    const k = kit(), F = 0.92, h = floors * F + 0.12;
    k.box(w, h, d, wall, 0, h / 2 + 0.1, 0); k.box(w + 0.06, 0.16, d + 0.06, 0x9d958a, 0, 0.18, 0);
    const face = (len, put) => { const n = Math.max(1, Math.floor((len - 0.24) / 0.62)), gap = len / n; for (let i = 0; i < n; i++) put(-len / 2 + gap * (i + 0.5)); };
    for (let f = 0; f < floors; f++) {
      const y = 0.1 + f * F + 0.55, low = f === 0 && shop;
      if (!low) face(w, (u) => { k.box(0.4, 0.52, 0.03, 0xfbf4e2, u, y, d / 2 + 0.01); k.box(0.31, 0.43, 0.04, WIN, u, y, d / 2 + 0.018); k.box(0.42, 0.04, 0.09, 0xfbf4e2, u, y - 0.27, d / 2 + 0.03); });
      for (const s of [-1, 1]) face(d, (u) => { k.box(0.03, 0.52, 0.4, 0xfbf4e2, s * (w / 2 + 0.01), y, u); k.box(0.04, 0.43, 0.31, WIN, s * (w / 2 + 0.018), y, u); });
      face(w, (u) => k.box(0.31, 0.43, 0.04, WIN, u, y, -d / 2 - 0.015));
      if (f) k.box(w + 0.05, 0.05, d + 0.05, 0xfbf4e2, 0, 0.12 + f * F, 0);
    }
    if (shop) {
      k.box(w - 0.16, 0.56, 0.04, 0x55747c, 0, 0.45, d / 2 + 0.015); k.box(w - 0.06, 0.2, 0.1, shop, 0, 0.93, d / 2 + 0.05);
      const n = Math.max(4, Math.round(w / 0.2)); for (let i = 0; i < n; i++) k.box(w / n, 0.03, 0.42, i % 2 ? 0xfff8e8 : shop, -w / 2 + (w / n) * (i + 0.5), 0.76, d / 2 + 0.22, 0.4);
      for (let i = 1; i < 4; i++) k.box(0.035, 0.56, 0.06, 0xfbf4e2, -w / 2 + (w * i) / 4, 0.45, d / 2 + 0.02);
    } else if (door) { k.box(0.36, 0.62, 0.05, 0x7a5136, w * 0.22, 0.41, d / 2 + 0.025); k.box(0.52, 0.05, 0.26, 0xfbf4e2, w * 0.22, 0.79, d / 2 + 0.12); }
    if (roof === 'flat') {
      k.box(w + 0.1, 0.1, d + 0.1, 0xf4ead3, 0, h + 0.14, 0); k.box(w - 0.12, 0.02, d - 0.12, 0xb9b7a6, 0, h + 0.195, 0);
      k.box(0.42, 0.3, 0.34, 0xe5e2d8, -w * 0.2, h + 0.34, -d * 0.15); k.put(new CylinderGeometry(0.12, 0.12, 0.02, 14), 0x7d8582, -w * 0.2, h + 0.5, -d * 0.15);
      if (rnd() > 0.45) { k.put(new CylinderGeometry(0.22, 0.22, 0.4, 16), pick([0x7aa7b5, 0xf0c25c]), w * 0.22, h + 0.39, -d * 0.18); k.put(new CylinderGeometry(0.06, 0.22, 0.1, 16), 0xe9e4d6, w * 0.22, h + 0.64, -d * 0.18); } else for (let i = 0; i < 4; i++) k.put(new IcosahedronGeometry(0.12, 1), 0x6fa85f, w * 0.1 + i * 0.16, h + 0.27, d * 0.24);
    } else {
      const s = new Shape(); s.moveTo(-d / 2 - 0.16, 0).lineTo(d / 2 + 0.16, 0).lineTo(0, d * 0.42).closePath(); k.put(new ExtrudeGeometry(s, { depth: w + 0.24, bevelEnabled: false }), roof, -w / 2 - 0.12, h + 0.1, 0, 0, Math.PI / 2);
      k.box(w + 0.3, 0.08, 0.1, 0xfbf4e2, 0, h + 0.1 + d * 0.42, 0); k.box(0.2, 0.5, 0.2, 0xb0705a, -w * 0.25, h + d * 0.34, -d * 0.16);
    }
    const m = k.done(scene, x, z); m.userData.at = Math.hypot(x - 2, z) * 0.07; rising.push(m);
  };
  const R = 0xc06a4c, B = 0x6c8791, G = 0x7b8f6a;
  house(-2.4, -8.3, 2.4, 2.2, 3, 0xe9c9a5); house(0.4, -8.4, 2.2, 2, 2, 0xf3e3c4, { roof: R }); house(2.6, -8.3, 1.7, 2.2, 3, 0xc7d3c5);
  house(-2.5, -5.4, 1.9, 1.9, 2, 0xf0d9b8, { roof: B }); house(0.1, -5.5, 2.1, 2, 3, 0xdfa98a); house(2.7, -5.4, 1.8, 2, 2, 0xf5ead0, { roof: R });
  house(-2.45, -2.7, 2, 1.9, 3, 0xcfd9d2, { shop: 0xb8574a }); house(2.4, -3.05, 2.1, 1.5, 2, 0xeed4ae, { roof: G });
  house(6.8, 0.1, 2.1, 1.9, 2, 0xf3dfbd, { shop: 0x3d7d9a }); house(9.2, 0.2, 2, 1.8, 3, 0xd9b08e, { shop: 0xd2923b }); house(11.7, 0.1, 2.2, 1.9, 2, 0xe9e2cc, { roof: R });
  house(6.9, -3, 2.3, 2.1, 3, 0xc9d5d6); house(9.5, -3, 2, 2, 2, 0xf4e2bf, { roof: G }); house(12, -3, 1.9, 2.1, 3, 0xe4b998);
  house(6.8, -6.8, 2.2, 3, 2, 0xf0d6b1, { roof: B }); house(9.4, -6.6, 2, 2.6, 4, 0xd3ddd0); house(12, -6.8, 2, 2.9, 3, 0xefddbb);
  house(-2.5, 7.1, 2.5, 2, 2, 0xf1dcb9, { roof: R }); house(0.6, 7.2, 2.3, 2.1, 1, 0xd2dbcf); house(3.6, 7.2, 2.1, 2.1, 2, 0xe8bd9a, { roof: B }); house(6.4, 7.3, 2.3, 2.2, 1, 0xf4e8cd); house(9.2, 7.2, 2.1, 2, 2, 0xcbd7d8); house(11.9, 7.3, 1.9, 2.2, 2, 0xefd3ac, { roof: G });
  house(-11.9, 8.2, 2.2, 2.1, 2, 0xe6c7a4); house(-11.9, 3.7, 2.1, 2, 2, 0xf3e4c6, { roof: R });

  /* 모퉁이커피 */
  {
    const k = kit(), GR = 0x1f6a4e, DK = 0x123c2e, CR = 0xf6e8c9, w = 2.3, d = 2.3;
    k.box(w + 0.3, 0.06, d + 0.5, 0xcfc2a2, 0, 0.13, 0.12); k.box(w, 1.12, d, GR, 0, 0.7, 0); k.box(w + 0.1, 0.1, d + 0.1, DK, 0, 1.3, 0); k.box(w - 0.04, 0.95, d - 0.04, CR, 0, 1.82, 0);
    k.box(1.36, 0.56, 0.04, 0xffd488, 0.36, 0.72, d / 2 + 0.01); for (const x of [-0.32, 0.13, 0.58, 1.04]) k.box(0.045, 0.6, 0.06, DK, x, 0.72, d / 2 + 0.02); k.box(1.4, 0.05, 0.12, DK, 0.36, 0.43, d / 2 + 0.03);
    k.box(0.42, 0.84, 0.05, 0xc98d3f, -0.76, 0.58, d / 2 + 0.02); k.box(0.28, 0.42, 0.06, 0xffd488, -0.76, 0.72, d / 2 + 0.025);
    k.box(0.04, 0.56, 1.5, 0xffd488, w / 2 + 0.01, 0.72, 0.2); for (const z of [-0.55, -0.05, 0.45, 0.95]) k.box(0.06, 0.6, 0.045, DK, w / 2 + 0.02, 0.72, z);
    for (let i = 0; i < 9; i++) { k.box(0.165, 0.03, 0.52, i % 2 ? CR : GR, -0.3 + i * 0.165, 1.05, d / 2 + 0.24, 0.42); k.box(0.52, 0.03, 0.165, i % 2 ? CR : GR, w / 2 + 0.24, 1.05, -0.5 + i * 0.165, 0, 0, -0.42); k.box(0.165, 0.09, 0.02, i % 2 ? CR : GR, -0.3 + i * 0.165, 0.91, d / 2 + 0.475); }
    for (const x of [-0.72, 0, 0.72]) { k.box(0.32, 0.46, 0.04, 0xffffff, x, 1.86, d / 2); k.box(0.24, 0.38, 0.05, 0xffd488, x, 1.86, d / 2 + 0.005); for (const s of [-1, 1]) k.box(0.13, 0.46, 0.05, GR, x + s * 0.24, 1.86, d / 2 + 0.01); k.box(0.4, 0.08, 0.1, 0x9a5236, x, 1.59, d / 2 + 0.06); for (let i = 0; i < 4; i++) k.put(new IcosahedronGeometry(0.05, 1), pick([0x5f9a58, 0xe37b5b, 0xf0c25c]), x - 0.14 + i * 0.095, 1.66, d / 2 + 0.07); }
    for (const z of [-0.5, 0.5]) { k.box(0.04, 0.46, 0.32, 0xffffff, w / 2, 1.86, z); k.box(0.05, 0.38, 0.24, 0xffd488, w / 2 + 0.005, 1.86, z); for (const s of [-1, 1]) k.box(0.05, 0.46, 0.13, GR, w / 2 + 0.01, 1.86, z + s * 0.24); }
    const gable = new Shape(); gable.moveTo(-d / 2, 0).lineTo(d / 2, 0).lineTo(0, 0.86).closePath(); k.put(new ExtrudeGeometry(gable, { depth: w - 0.04, bevelEnabled: false }), CR, -w / 2 + 0.02, 2.29, 0, 0, Math.PI / 2);
    const slope = Math.hypot(d / 2, 0.86), a = Math.atan2(0.86, d / 2);
    for (const s of [1, -1]) for (let r = 0; r < 7; r++) for (let c = 0; c < 13; c++) { const t = -0.14 + (r / 6) * (slope + 0.08); tone.set(0xb4553d).offsetHSL((rnd() - 0.5) * 0.02, 0, (rnd() - 0.5) * 0.09); k.box(0.198, 0.045, 0.26, tone.getHex(), -1.2 + c * 0.2, 2.35 + t * Math.sin(a), s * (d / 2 - t * Math.cos(a)), s * (a - 0.1)); }
    k.box(w + 0.32, 0.09, 0.13, 0x8f4030, 0, 3.23, 0); k.box(0.26, 0.6, 0.26, 0x9a5b46, -0.6, 3.1, -0.4); k.box(0.33, 0.07, 0.33, 0x70402f, -0.6, 3.42, -0.4);
    k.box(1.7, 0.3, 0.06, DK, 0.1, 1.45, d / 2 + 0.07);
    for (const [x, c] of [[0.35, CR]]) { k.put(new CylinderGeometry(0.17, 0.17, 0.03, 20), c, x, 0.42, 1.55); k.box(0.03, 0.3, 0.03, 0x38433f, x, 0.27, 1.55); for (const s of [-1, 1]) { k.box(0.16, 0.03, 0.16, 0xd58a3c, x + s * 0.32, 0.29, 1.55); k.box(0.03, 0.34, 0.16, 0xd58a3c, x + s * 0.39, 0.4, 1.55); k.box(0.12, 0.17, 0.12, 0xb97631, x + s * 0.32, 0.19, 1.55); } }
    for (const x of [-1.15, 1.16]) { k.put(new CylinderGeometry(0.11, 0.08, 0.2, 12), 0xa95c3c, x, 0.24, 1.42); k.put(new IcosahedronGeometry(0.16, 2), 0x4a8a57, x, 0.46, 1.42); }
    const m = k.done(scene, 2.15, 0.12); m.userData.at = 0; rising.push(m);
    const c = document.createElement('canvas'); c.width = 768; c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#fff0c9'; g.font = '700 98px Hahmlet,Batang,serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(sign, 384, 68, 740);
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; const s = new Mesh(new PlaneGeometry(1.6, 0.267), new MeshBasicMaterial({ map: t, transparent: true })); s.position.set(0.1, 1.45, d / 2 + 0.105); m.add(s);
  }

  /* 정류장, 지하철 입구 */
  {
    const k = kit(); k.box(0.62, 0.06, 1.9, 0x2f6f86, 0, 1.28, 0); for (const z of [-0.85, 0.85]) k.box(0.05, 1.2, 0.05, 0x38433f, 0.24, 0.68, z); k.box(0.03, 0.85, 1.7, 0xb8d5da, 0.25, 0.75, 0); k.box(0.24, 0.05, 1.2, 0x9a6438, 0.08, 0.42, 0); k.box(0.12, 0.3, 1, 0x59524a, 0.12, 0.26, 0);
    k.box(0.04, 1.75, 0.04, 0x38433f, -0.2, 0.95, 1.15); k.put(new CylinderGeometry(0.24, 0.24, 0.05, 24), 0x2f6f86, -0.2, 1.88, 1.15, Math.PI / 2, 0, 0); k.box(0.24, 0.15, 0.06, 0xffffff, -0.2, 1.89, 1.155);
    const m = k.done(scene, -3.85, -5.4); m.userData.at = 0.5; rising.push(m);
    const s = kit(); s.box(2, 0.05, 1.25, 0x4a4f4d, 0, 0.13, 0); for (let i = 0; i < 7; i++) s.box(0.24, 0.02, 1, [0xd9cfb8, 0xb5ac98][i % 2], 0.75 - i * 0.24, 0.17 - i * 0.004, 0); for (const z of [-0.62, 0.62]) { s.box(2.1, 0.5, 0.07, 0xf4ead3, 0, 0.35, z); s.box(2.1, 0.06, 0.1, 0x38433f, 0, 0.63, z); } s.box(0.07, 0.5, 1.3, 0xf4ead3, -1.02, 0.35, 0);
    s.box(1.3, 0.05, 1.4, 0x3f7d5e, -0.4, 1.35, 0); for (const z of [-0.6, 0.6]) for (const x of [-0.95, 0.15]) s.box(0.045, 0.75, 0.045, 0x38433f, x, 0.98, z); s.box(0.05, 1.7, 0.05, 0x38433f, 1.15, 0.95, 0.72); s.box(0.5, 0.5, 0.06, 0x3f7d5e, 1.15, 1.95, 0.72); s.box(0.3, 0.09, 0.08, 0xffffff, 1.15, 2.04, 0.72); s.box(0.09, 0.3, 0.08, 0xffffff, 1.15, 1.92, 0.72);
    const n = s.done(scene, -10.3, 6.1); n.userData.at = 0.7; rising.push(n);
  }
  land.done().castShadow = false; const woods = wood.done(); woods.userData.at = 0.35; rising.push(woods);
  const ink = (text, size) => (g, w, h) => { g.fillStyle = 'rgba(255,250,236,.95)'; g.font = `700 ${size}px "Pretendard Variable",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2); };
  decal(3, 0.8, 9.2, 2.72, 110, ink(labels.lane || '', 72)); decal(2, 0.9, -5.25, -2.6, 110, ink(labels.road || '', 78), Math.PI / 2);
  for (const x of [-1.45, -0.25]) decal(0.6, 0.6, x, 0.3, 120, ink('P', 66)).position.y = 0.145;

  /* 다니는 차와 사람 */
  const car = (color, long) => {
    const k = kit(), L = long ? 2.5 : 1.15, H = long ? 0.78 : 0.3; k.soft(0.58, H, L, color, 0, 0.14 + H / 2, 0, 0.07);
    if (long) { k.box(0.6, 0.27, L - 0.36, 0x46626b, 0, 0.62, 0); k.box(0.48, 0.3, 0.02, 0x46626b, 0, 0.6, L / 2); k.box(0.59, 0.08, L - 0.02, 0xfff5dc, 0, 0.36, 0); } else { k.soft(0.5, 0.26, 0.62, 0x46626b, 0, 0.52, -0.05, 0.07); k.soft(0.48, 0.04, 0.5, color, 0, 0.655, -0.05, 0.02); }
    for (const x of [-0.27, 0.27]) for (const z of [-L * 0.31, L * 0.31]) k.put(new CylinderGeometry(0.115, 0.115, 0.09, 14), 0x2e2b29, x, 0.13, z, 0, 0, Math.PI / 2); for (const x of [-0.18, 0.18]) { k.box(0.1, 0.07, 0.02, 0xfff3c2, x, 0.32, L / 2 + 0.005); k.box(0.1, 0.06, 0.02, 0xc04a38, x, 0.32, -L / 2 - 0.005); }
    return k.done();
  };
  // 움직이는 것은 고정된 그림자에서 빼고, 발밑에 따라다니는 옅은 그늘을 단다. 그러지 않으면 떠난 자리에 그림자가 얼룩처럼 남는다
  const spotted = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 6, 32, 32, 32); r.addColorStop(0, 'rgba(40,36,34,.42)'); r.addColorStop(0.6, 'rgba(40,36,34,.3)'); r.addColorStop(1, 'rgba(40,36,34,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }); })();
  const mover = (m, w, d) => { m.traverse((x) => { x.castShadow = false; }); const s = new Mesh(new PlaneGeometry(w, d), spotted); s.rotation.x = -Math.PI / 2; s.position.y = 0.022; m.add(s); return m; };
  const HALF = 10.5, MINE = 1.22, cars = [[mover(car(0x2f7d94, true), 0.9, 2.8), -6.75, 1, 0.9, -8.5], [mover(car(0xd9604a), 0.9, 1.5), -6.75, 1, 1.25, 2.5], [mover(car(0xf2c14e), 0.9, 1.5), -5.25, -1, 1.35, -4.5], [mover(car(0xf7f2e6), 0.9, 1.5), -5.25, -1, 1.1, 5.5]];
  const traffic = createTraffic({ half: HALF, zone: [0.55, 1.85], lines: { 1: 0.26, [-1]: -2.14 }, cars: cars.map(([, , dir, speed, s], i) => ({ dir, speed, s, len: i ? 1.18 : 2.53 })) }), inLane = ([x]) => x < -4.2;
  const parked = car(0x86a7a0); parked.position.set(-1.45, 0.13, 0.25); const mine = mover(car(0x1f6a4e), 0.9, 1.5);
  const person = new Group(); scene.add(person);
  { const k = kit(); k.put(new CapsuleGeometry(0.11, 0.26, 6, 12), 0xd9604a, 0, 0.47, 0); k.put(new SphereGeometry(0.115, 16, 12), 0xf0c39b, 0, 0.79, 0); k.put(new SphereGeometry(0.122, 16, 10, 0, 6.3, 0, 1.45), 0x3a2a22, 0, 0.805, -0.015); k.box(0.19, 0.24, 0.1, 0xf2c14e, 0, 0.5, -0.13); k.done(person); }
  const legs = [-0.055, 0.055].map((x) => { const g = new Group(); g.position.set(x, 0.32, 0); person.add(g); const k = kit(); k.put(new CylinderGeometry(0.042, 0.038, 0.28, 8), 0x33454f, 0, -0.14, 0); k.box(0.08, 0.05, 0.14, 0x2e2b29, 0, -0.27, 0.025); k.done(g); return g; });
  person.scale.setScalar(1.25); mover(person, 0.5, 0.5);

  /* 길 안내 점선 */
  const dotsMat = new MeshBasicMaterial({ color: 0xd8432b }), dots = new InstancedMesh(new CylinderGeometry(0.1, 0.1, 0.03, 16), dotsMat, 90); dots.frustumCulled = false; scene.add(dots);
  const goal = new Mesh(new TorusGeometry(0.3, 0.05, 10, 32), dotsMat); goal.rotation.x = Math.PI / 2; scene.add(goal);
  const routes = {};
  for (const [name, w] of Object.entries(WAYS)) {
    let p = w.path.map((a) => a.slice());
    for (let n = 0; n < 3; n++) { const q = [p[0]]; for (let i = 0; i < p.length - 1; i++) { const [a, b] = [p[i], p[i + 1]], len = Math.hypot(b[0] - a[0], b[1] - a[1]), cut = Math.min(0.25, 0.45 / len / (n + 1)); if (i) q.push([a[0] + (b[0] - a[0]) * cut, a[1] + (b[1] - a[1]) * cut]); if (i < p.length - 2) q.push([b[0] - (b[0] - a[0]) * cut, b[1] - (b[1] - a[1]) * cut]); } q.push(p[p.length - 1]); p = q; }
    const at = [0]; for (let i = 1; i < p.length; i++) at.push(at[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    routes[name] = { ...w, length: at[at.length - 1], point(s) { let i = 1; while (i < at.length - 1 && at[i] < s) i++; const t = Math.max(0, Math.min(1, (s - at[i - 1]) / (at[i] - at[i - 1] || 1))), a = p[i - 1], b = p[i]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, Math.atan2(b[0] - a[0], b[1] - a[1])]; } };
    // 사람이 차도를 건너는 구간
    const r = routes[name], on = []; if (w.by === 'walk') for (let s = 0; s < r.length; s += 0.05) { const [x, z] = r.point(s); if (x > -7.6 && x < -4.4) on.push(s); } r.cross = on.length ? [on[0] - 0.12, on[on.length - 1] + 0.1] : null;
  }
  const ground = (x, z) => ((x > -7.6 && x < -4.4) || (z > 2.1 && z < 4.7 && x > -4.4) ? 0.05 : 0.15);

  /* 이름표: 글자는 HTML 로 얹어 또렷하게 보인다 */
  const tags = Object.entries(PLACES).filter(([k]) => labels[k]).map(([k, p]) => { const el = document.createElement('span'); el.className = 'tag tag-' + k; el.textContent = labels[k]; canvas.parentNode.appendChild(el); return { el, k, at: new Vector3(...p) }; });

  let now = routes[way] || routes.bus, name = way, walked = 0, rest = 0, speed = 0, entered = false, shown = 0, age = still ? 9 : 0, time = 0, yaw = 0, pitch = 0, wantYaw = 0, wantPitch = 0, W = 1, H = 1, last = 0, frame = 0, visible = true, dead = false;
  const look = new Vector3(...now.look); let far = now.far;
  const v = new Vector3(), m4 = new Matrix4();
  const step = (dt) => {
    age += dt; time += dt; const k = still ? 1 : 1 - Math.exp(-dt * 3.2), quick = still ? 1 : 1 - Math.exp(-dt * 8);
    look.lerp(v.set(...now.look), k); far += (now.far - far) * k; yaw += (wantYaw - yaw) * quick; pitch += (wantPitch - pitch) * quick;
    for (const m of rising) { const t = Math.max(0, Math.min(1, (age - 0.15 - m.userData.at) / 0.75)), e = t >= 1 ? 1 : 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2); m.scale.y = Math.max(0.001, e); m.visible = t > 0; }
    if (age < 3) renderer.shadowMap.needsUpdate = true;
    const reveal = age > 1.5 || still; shown = still ? now.length : reveal ? Math.min(now.length, shown + dt * 7) : 0;
    // 사람은 차가 설 수 있을 때 건너고, 길 안내 차는 다른 차들 사이에 끼어 간다
    const spot = now.point(walked), guest = !still && now.by === 'car' && entered && inLane(spot) ? { dir: -1, s: -spot[1], len: MINE } : null, asked = !still && !!now.cross && reveal && walked > now.cross[0] - 1.4 && walked < now.cross[1];
    if (!still) traffic.step(dt, asked, guest);
    let moving = false;
    if (still) walked = now.length * 0.55; else if (reveal) {
      if (walked >= now.length) { if ((rest += dt) > 2) { walked = rest = speed = 0; entered = false; } }
      else if (now.by === 'car') { if (!entered && traffic.free(-1, -now.point(0)[1], MINE)) { entered = true; speed = 1; mine.rotation.y = spot[2]; } if (entered) { let go; [speed, go] = drive(speed, 2.1, guest ? traffic.room(guest) : 99, dt); walked += go; } }
      else { let next = walked + dt * 1.15; if (now.cross && walked <= now.cross[0] && next > now.cross[0] && !traffic.clear()) next = now.cross[0]; moving = next > walked; walked = next; }
    }
    const count = Math.min(90, Math.floor(shown / 0.36)); dots.count = count;
    for (let i = 0; i < count; i++) { const [x, z] = now.point((i + 0.5) * 0.36), s = still ? 1 : 0.86 + 0.24 * Math.max(0, Math.sin(time * 4 - i * 0.55)); dots.setMatrixAt(i, m4.makeScale(s, 1, s).setPosition(x, ground(x, z) + 0.02, z)); } dots.instanceMatrix.needsUpdate = true;
    const [gx, gz] = now.point(now.length), beat = still ? 1 : 1 + Math.sin(time * 3.4) * 0.12; goal.position.set(gx, 0.2, gz); goal.scale.set(beat, beat, 1); goal.visible = shown >= now.length;
    const [x, z, dir] = now.point(Math.min(walked, now.length)), walk = now.by === 'walk'; person.visible = walk && reveal; mine.visible = !walk && reveal && (still || entered); if (mine.visible) mine.scale.setScalar(1.06 * (still ? 1 : Math.min(1, (walked + 0.1) / 0.8)));
    const mover = walk ? person : mine; mover.position.set(x, ground(x, z) - 0.02, z); let turn = dir - mover.rotation.y; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); mover.rotation.y += turn * (still ? 1 : 1 - Math.exp(-dt * 9));
    if (walk) { const sw = moving ? Math.sin(time * 9) : 0.15; legs[0].rotation.x = sw * 0.6; legs[1].rotation.x = -sw * 0.6; person.position.y += Math.abs(sw) * 0.03; }
    cars.forEach(([m, lane, sign2], i) => { const c = traffic.cars[i], z2 = c.s; m.position.set(lane, 0.02, z2 * sign2); m.rotation.y = sign2 > 0 ? 0 : Math.PI; const edge = Math.min(1, (10.4 - Math.abs(z2)) / 0.9); m.scale.setScalar(Math.max(0.001, edge)); m.visible = !c.out; });
  };
  const draw = () => {
    const a = -0.2 + yaw, p = 0.79 + pitch, narrow = W / H < 1.15, r = far * (narrow ? 1.22 : 1);
    camera.position.set(look.x + Math.sin(a) * Math.cos(p) * r, look.y + Math.sin(p) * r, look.z + Math.cos(a) * Math.cos(p) * r); camera.lookAt(look); renderer.render(scene, camera);
    for (const t of tags) { v.copy(t.at).project(camera); const px = (v.x * 0.5 + 0.5) * W, half = (t.wide ||= t.el.offsetWidth) / 2 + 8, x = Math.max(half, Math.min(W - half, px)), y = (-v.y * 0.5 + 0.5) * H, ok = age > 1.3 && px > 0 && px < W && y > 34 && y < H - 6; t.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`; t.el.style.opacity = ok ? 1 : 0; }
  };
  const resize = () => { W = canvas.clientWidth; H = canvas.clientHeight; if (!W || !H) return; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(W, H, false); camera.aspect = W / H; camera.fov = W / H < 1.15 ? 32 : 26; camera.updateProjectionMatrix(); draw(); };
  const loop = (n) => { frame = 0; const dt = Math.min(0.05, (n - last) / 1000 || 0.016); last = n; step(dt); draw(); wake(); };
  const wake = () => { if (!still && visible && !dead && !document.hidden && !frame) frame = requestAnimationFrame(loop); };
  const settle = () => { if (still) { step(0.05); draw(); } else wake(); };
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, yaw: wantYaw, pitch: wantPitch, id: e.pointerId }; if (e.pointerType === 'mouse') canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (!drag || drag.id !== e.pointerId) return; wantYaw = Math.max(-0.75, Math.min(0.95, drag.yaw - (e.clientX - drag.x) / W * 2)); if (e.pointerType === 'mouse') wantPitch = Math.max(-0.3, Math.min(0.55, drag.pitch + (e.clientY - drag.y) / H * 1.1)); if (still) settle(); });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, () => { drag = null; });
  canvas.addEventListener('webglcontextlost', () => { dead = true; tags.forEach((t) => t.el.remove()); if (onLost) onLost(); });
  document.addEventListener('visibilitychange', () => { last = performance.now(); wake(); });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; last = performance.now(); wake(); }).observe(canvas);
  new ResizeObserver(resize).observe(canvas);
  renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
  step(0); resize(); settle();
  return { go(next) { if (!routes[next] || next === name) return; name = next; now = routes[next]; walked = rest = shown = speed = 0; entered = false; person.rotation.y = mine.rotation.y = now.point(0)[2]; settle(); }, get frames() { return renderer.info.render.frame; }, get calls() { return renderer.info.render.calls; },
    // 차가 겹치거나 사람 앞에서 안 서는지 시험할 때 쓴다
    get now() { const p = now.point(Math.min(walked, now.length)); return { cars: cars.map(([m], i) => ({ x: m.position.x, z: m.position.z, size: m.scale.x, ...traffic.cars[i] })), mine: mine.visible ? [p[0], p[1]] : null, person: person.visible ? [p[0], p[1]] : null }; } };
}
