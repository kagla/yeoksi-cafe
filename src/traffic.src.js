// 지도 속 차의 움직임. 앞차와 간격을 지키고, 건너려는 사람이 있으면 정지선에 선다. 화면과 상관없이 계산만 한다.
// 자리 s 는 차가 가는 쪽으로 잰다. 가는 쪽(dir)이 1 이면 s = 길의 좌표, -1 이면 s = -좌표.
const SPEEDUP = 1.5, BRAKE = 2.4, GAP = 0.42;

/** 앞에 남은 거리(room)에 맞춰 빠르기를 정한다. 돌려주는 값은 [새 빠르기, 이번에 갈 거리] */
export function drive(v, speed, room, dt) {
  const left = Math.max(0, room), next = Math.min(speed, v + SPEEDUP * dt, Math.sqrt(2 * BRAKE * left));
  return [next, Math.min(next * dt, left)];
}

/** half 길의 반 길이, zone 횡단보도 [시작, 끝], lines 가는 쪽마다 정지선 자리(s), cars [{ dir, speed, s, len }] */
export function createTraffic({ half, zone, lines, cars }) {
  for (const c of cars) { c.v = c.speed; c.out = false; c.held = false; }
  const front = (c) => c.s + c.len / 2, back = (c) => c.s - c.len / 2, end = (dir) => (dir > 0 ? zone[1] : -zone[0]);
  const canStop = (c) => front(c) <= lines[c.dir] + 0.01 && c.v * c.v / (2 * BRAKE) <= lines[c.dir] - front(c) + 0.03;
  const others = (dir, guest, me) => { const a = cars.filter((c) => c !== me && !c.out && c.dir === dir); if (guest && guest.dir === dir && guest !== me) a.push(guest); return a; };
  const room = (me, guest) => Math.min(...others(me.dir, guest, me).filter((c) => c.s > me.s).map((c) => back(c) - front(me) - GAP), 99);
  const free = (dir, s, len, guest, me) => others(dir, guest, me).every((c) => back(c) - GAP > s + len / 2 || front(c) + GAP < s - len / 2);
  return {
    cars, room, free,
    /** 횡단보도에 차가 없고, 오는 차가 모두 서기로 했을 때만 건넌다 */
    clear: () => cars.every((c) => c.out || back(c) > end(c.dir) || c.held),
    /** asked: 사람이 건너는 중이거나 곧 건널 때. guest: 길 안내를 하는 차가 같은 길에 있을 때 */
    step(dt, asked, guest) {
      for (const c of [...cars].sort((a, b) => b.s - a.s)) {
        if (c.out) { if (!free(c.dir, -half, c.len, guest, c)) continue; c.out = false; c.v = c.speed * 0.6; }
        c.held = asked && (c.held || canStop(c));   // 한번 서기로 하면 다 건널 때까지 바꾸지 않는다
        let left = room(c, guest); if (c.held) left = Math.min(left, lines[c.dir] - front(c));
        let go; [c.v, go] = drive(c.v, c.speed, left, dt); c.s += go;
        if (c.s >= half) { c.s = -half; c.out = true; }   // 길 끝에서 사라지고, 들어올 자리가 비면 다시 나온다
      }
    },
  };
}
