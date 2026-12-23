/* Legend RPG 자동 사냥 · 궁수 / 네크로맨서 (2026.12.21 패치 대응판)
   - 페이지(게임)와 같은 자바스크립트 공간(world: MAIN)에서 돌아요. 게임 함수(statAdd, equip, skill …)와
     게임 화면의 버튼(포탈, 여행 안내인, 퀘스트, 대장간, 상점, 전직 교관)을 사람이 누르는 것처럼 사용해요.
   - 목표: 서버 최강. 레벨표대로 초원 → 고블린 숲 → 스켈레톤 → 골렘 → 용암 지대 → 산 → 바다 → 천공의 섬,
     2차 스킬(Lv.100) · 궁극기(Lv.300) 배우기, Q·E·R 스킬, 서서 쏘기 치명타, 신화 장비 장착·강화, 접속 보상·일일 퀘스트.
   - F8: 켜기/끄기. 화면 위 가운데 작은 창에 지금 하는 일이 나와요. */
(function () {
  "use strict";
  if (window.__ARCBOT) return;
  window.__ARCBOT = true;

  var tries = 0,
    boot = setInterval(function () {
      if (gameReady()) {
        clearInterval(boot);
        init();
      } else if (++tries > 240) clearInterval(boot); /* 2분 동안 게임이 안 보이면 이 페이지는 게임이 아님 */
    }, 500);

  function gameReady() {
    try {
      return (
        typeof P === "object" &&
        typeof mobs !== "undefined" &&
        typeof blocked === "function" &&
        typeof ZDEST !== "undefined" &&
        typeof statAdd === "function" &&
        typeof PORTALS !== "undefined" &&
        /* 게임 파일이 다 읽힌 뒤(main.js의 xpKills)에 시작: 그 전에는 산·바다·섬 사냥터가 아직 없음 */
        (typeof xpKills === "function" || tries > 60) &&
        document.getElementById("c")
      );
    } catch (e) {
      return false;
    }
  }

  /* ===== 설정 ===== */
  var JOBNM = { arc: "궁수", nec: "네크로맨서", war: "검사", mag: "마법사", hea: "힐러", ass: "암살자", grd: "수호기사" },
    JOBIC = { arc: "🏹", nec: "💀", war: "⚔", mag: "🔥", hea: "✚", ass: "🗡", grd: "🛡" };
  var LS = "arcbot_cfg_v1";
  /* 키울 직업: 서버 실행기(JOB=nec) 또는 localStorage "arcbot_job" (arc 궁수 · nec 네크로맨서). 이미 전직했으면 그 직업 */
  var PREF_JOB = (function () {
    var j = window.__botJob || localStorage.getItem("arcbot_job") || "arc";
    return JOBNM[j] ? j : "arc";
  })();
  function JOBK() {
    return P.job && JOBNM[P.job] ? P.job : PREF_JOB;
  }
  /* 근접으로 싸우는 직업 (마법사·궁수는 멀리서) */
  function meleeJ(j) {
    return j === "war" || j === "nec" || j === "grd" || j === "ass" || j === "hea";
  }
  var CFG = { on: true, smith: true, buy: true, learn: true, daily: true, boss: true, target: "auto", mode: "auto", askill: true, farm: true };
  try {
    var _c = JSON.parse(localStorage.getItem(LS) || "{}");
    for (var k in _c) CFG[k] = _c[k];
  } catch (e) {}
  function saveCfg() {
    try {
      localStorage.setItem(LS, JSON.stringify(CFG));
    } catch (e) {}
  }

  /* ===== 사냥터 목록 (레벨 순서) =====
     각 사냥터: t 몬스터 · n 이름 · lv 몬스터 레벨 · need 입장 레벨 · r 사냥터 사각형 · camp 야영지(쉬는 곳)
     · zd 여행 안내인 칸 번호 · hub "plaza"(광장에서 바로) / "lava"(용암 지대 제단) / 차원 입구 방 키(mh·oh·sk) */
  var ZL = [],
    zonesT = 0;
  var BASE_T = ["slime", "bslime", "rslime", "goblin", "gknife", "orc", "skel", "archer", "sgiant", "golem1", "golem2", "golem3"];
  var HUBS = {}; /* 차원 입구 방: 키 → {r 사각형, zd 여행 안내인 칸} */
  function campOf(r) {
    if (!(typeof CAMPS !== "undefined")) return null;
    var best = null;
    for (var k in CAMPS) {
      var c = CAMPS[k],
        cx = c.x + c.w / 2,
        cy = c.y + c.h / 2;
      if (cx < r.x || cx > r.x + r.w || cy < r.y || cy > r.y + r.h) continue;
      if (c.w > r.w * 0.6 && c.h > r.h * 0.6) continue; /* 사냥터 전체가 안전지대인 것(입구 방)은 빼기 */
      best = { x: cx, y: Math.min(cy, r.y + r.h - 80) };
      break;
    }
    return best;
  }
  function zdIdx(re) {
    for (var i = 0; i < ZDEST.length; i++) if (re.test(ZDEST[i].n)) return i;
    return -1;
  }
  function buildZones() {
    ZL = [];
    var O = [NA, SLB, SLR, NB, GKB, GOB, NC, SKA, SKG, GLD, GLA, GLN];
    BASE_T.forEach(function (t, i) {
      if (!MT[t] || !ZDEST[i]) return;
      var r = { x: O[i].x, y: O[i].y, w: NZ_W, h: NZ_H };
      ZL.push({ t: t, n: ZDEST[i].n, lv: ZDEST[i].lv, need: 0, r: r, camp: campOf(r) || { x: ZDEST[i].x, y: ZDEST[i].y }, zd: i, hub: "plaza", gate: null });
    });
    var lavaZd = zdIdx(/용암/);
    if ((typeof LVG !== "undefined"))
      LVG.forEach(function (q) {
        if (!MT[q.mt]) return;
        var r = { x: q.o.x, y: q.o.y, w: NZ_W, h: NZ_H };
        ZL.push({ t: q.mt, n: q.n, lv: q.lv, need: (ZDEST[lavaZd] && ZDEST[lavaZd].need) || 241, r: r, camp: campOf(r) || { x: q.o.x + 120, y: q.o.y + 420 }, zd: lavaZd, hub: "lava", k: q.k });
      });
    /* 산 · 바다 · 천공의 섬: 여행 안내인 → 입구 방(룬 타일 차원문) → 사냥터 */
    if ((typeof DFH !== "undefined"))
      DFH.forEach(function (h) {
        var zd = -1;
        for (var i = 0; i < ZDEST.length; i++) if (Math.hypot(ZDEST[i].x - h.inPt.x, ZDEST[i].y - h.inPt.y) < 300) zd = i;
        HUBS[h.k] = { r: { x: h.o.x, y: h.o.y, w: DFH_W, h: DFH_H }, zd: zd, d: h.sky ? "s" : h.d, n: h.n };
      });
    function addDim(Z, W, H, isSky) {
      for (var k in Z) {
        var z = Z[k];
        if (!z.mt || !MT[z.mt] || MT[z.mt].boss) continue;
        var d = isSky ? "s" : z.d,
          hk = null;
        for (var h in HUBS) if (HUBS[h].d === d) hk = h;
        if (!hk || HUBS[hk].zd < 0) continue;
        var r = { x: z.o.x, y: z.o.y, w: W, h: H };
        ZL.push({ t: z.mt, n: z.n, lv: z.lv, need: ZDEST[HUBS[hk].zd].need || 0, r: r, camp: campOf(r) || { x: z.o.x + 230, y: z.o.y + 830 }, zd: HUBS[hk].zd, hub: hk, k: k });
      }
    }
    if ((typeof DFZ !== "undefined")) addDim(DFZ, (typeof DF_W !== "undefined") ? DF_W : 2080, (typeof DF_H !== "undefined") ? DF_H : 1664, false);
    if ((typeof SKYZ !== "undefined")) addDim(SKYZ, (typeof SKY_W !== "undefined") ? SKY_W : 2080, (typeof SKY_H !== "undefined") ? SKY_H : 1664, true);
    ZL.sort(function (a, b) {
      return a.lv - b.lv;
    });
  }
  /* 그 사냥터로 들어가는 포탈 (용암 제단 · 입구 방의 룬 타일) */
  function gateOf(z) {
    for (var i = 0; i < PORTALS.length; i++) {
      var p = PORTALS[i];
      if (p.to && p.to[2] === z.n && p.t !== "귀환") return p;
    }
    return null;
  }
  function zoneOpen(z) {
    var d = ZDEST[z.zd];
    if (!d || d.off) return false;
    if (z.need && P.lv < z.need) return false;
    if (z.hub === "lava" && (((typeof LV_OPEN !== "undefined") && !LV_OPEN) || ((typeof ZONE_OFF !== "undefined") && ZONE_OFF[z.k]))) return false;
    if (z.hub !== "plaza") {
      var g = gateOf(z);
      if (!g || g.off || (g.need && P.lv < g.need)) return false;
    }
    return true;
  }
  function inRect(x, y, r, mg) {
    mg = mg || 0;
    return x >= r.x + mg && x < r.x + r.w - mg && y >= r.y + mg && y < r.y + r.h - mg;
  }
  function curZone() {
    for (var i = 0; i < ZL.length; i++) if (inRect(P.x, P.y, ZL[i].r)) return i;
    return -1;
  }
  function inPlaza() {
    return P.x >= 0 && P.x < 1800 && P.y > 940 && P.y < 3040;
  }
  /* 용암 지대 본관(성화 제단이 있는 곳)에 있는지 */
  function inLavaHub() {
    return (typeof LZX !== "undefined") && P.x >= LZX && P.x < LZX + 1056 && P.y >= LZY && P.y < LZY + 1760;
  }
  function curHub() {
    for (var h in HUBS) if (inRect(P.x, P.y, HUBS[h].r)) return h;
    return null;
  }
  function campPt(i) {
    return ZL[i].camp;
  }
  function QK(i) {
    var t = ZL[i].t;
    for (var k in QD) if (QD[k].mon.indexOf(t) >= 0) return k;
    return null;
  }
  function MTZ(i) {
    return MT[ZL[i].t];
  }

  /* 사냥터 고르기: 들어갈 수 있는 가장 높은 곳 → 한 마리에 12초 넘게 걸리거나 10분 안에 2번 죽으면 한 단계 아래 */
  var killT = {}, /* 사냥터 → 최근 처치 시간(초) */
    demote = {} /* 사냥터 → 내려간 레벨 */,
    demoteT = {},
    deaths = {},
    demoteWhy = "";
  /* 네크로맨서: 소환수 피해가 약해서 레벨이 아니라 "초당 경험치 × 안전"이 가장 좋은 사냥터 */
  function necZone() {
    var dps = Math.max(1, myDps()),
      dk = typeof defK === "function" ? defK() : 2,
      best = 0,
      bs = -1;
    for (var i = 0; i < ZL.length; i++) {
      var z = ZL[i];
      if (P.lv < (z.need || 0) || !zoneOpen(z)) continue;
      var T = MTZ(i);
      if (!T || !T.hp) continue;
      var hit = (T.dmg * 100) / (100 + defTot() * dk),
        risk = hit / Math.max(1, P.max),
        sc = T.xp / (T.hp / dps + 3);
      if (risk > 0.045) sc *= Math.pow(0.045 / risk, 2);
      if (T.hp / dps > 40) sc *= 0.3;
      if (sc > bs) {
        bs = sc;
        best = i;
      }
    }
    return best;
  }
  function baseZone() {
    var b = 0;
    if (!P.job) return 0; /* 전직 전에는 초록 슬라임 */
    if (P.job === "nec") return necZone(); /* 네크로맨서: 내 피해로 계산 (다른 직업은 레벨 맞춤 + 느리면 낮춤) */
    for (var i = 0; i < ZL.length; i++)
      if (P.lv >= Math.max(ZL[i].need || 0, ZL[i].lv - (ZL[i].hub === "plaza" ? 0 : 5)) && zoneOpen(ZL[i])) b = i;
    return b;
  }
  function avgKill(i) {
    var a = killT[i] || [];
    if (a.length < 5) return 0;
    var s = 0;
    for (var j = 0; j < a.length; j++) s += a[j];
    return s / a.length;
  }
  /* 초당 경험치 (처치 기록 5개 이상일 때만) */
  function xpRate(i) {
    var a = avgKill(i);
    return a > 0 ? MTZ(i).xp / a : 0;
  }
  function targetZone() {
    if (window.__arcbotForceZone >= 0) return window.__arcbotForceZone; /* 시험용 */
    var sel = CFG.target || "auto";
    if (sel.indexOf("z:") === 0 && P.job) {
      /* 사냥터 지정: 들어갈 수 있으면 그곳만 */
      for (var zi = 0; zi < ZL.length; zi++) if (ZL[zi].t === sel.slice(2) && zoneOpen(ZL[zi])) return zi;
    }
    var fp = farmPlan();
    if (fp && fp.zi >= 0) return fp.zi;
    var b = baseZone();
    while (b > 0) {
      if (demote[b] !== undefined) {
        if (P.lv >= demote[b] + 3 || performance.now() - demoteT[b] > 6 * 60000) {
          /* 3레벨 올랐거나 6분 지나면 다시 도전 */
          delete demoteT[b];
          delete demote[b];
          killT[b] = [];
        } else {
          b--;
          continue;
        }
      }
      var dl = (deaths[b] || []).filter(function (t) {
        return performance.now() - t < 10 * 60000;
      });
      deaths[b] = dl;
      /* 내려가는 조건: 10분 안에 두 번 죽음, 또는 한 마리에 12초 넘게 걸리는데
         아래 사냥터가 경험치가 더 잘 오르거나 아직 모를 때 (아래가 더 느리면 버팀) */
      var slow = avgKill(b) > 12 && (xpRate(b - 1) === 0 || xpRate(b - 1) > xpRate(b));
      if (slow || dl.length >= 2) {
        demoteWhy = ZL[b].n + " → " + ZL[b - 1].n + " (" + (dl.length >= 2 ? "10분 안에 2번 죽음" : "한 마리 평균 " + avgKill(b).toFixed(1) + "초") + ", Lv." + P.lv + ")";
        console.warn("[궁수 자동] 사냥터 내림: " + demoteWhy + " samples=" + JSON.stringify(killT[b]));
        deaths[b] = [];
        demote[b] = P.lv;
        demoteT[b] = performance.now();
        b--;
        continue;
      }
      break;
    }
    return b;
  }

  /* ===== 길찾기 (게임의 blocked()로 16px 격자 A*) ===== */
  var CELL = 16,
    PR = 14,
    wc = new Map();
  /* 실제로 걸려서 못 간 자리(지형 모서리 등): 15초 동안 막힌 곳으로 보고 돌아감 */
  var badCells = new Map();
  function badAt(x, y) {
    if (!badCells.size) return false;
    var k = Math.floor(x / CELL) * 8192 + Math.floor(y / CELL),
      t = badCells.get(k);
    if (t === undefined) return false;
    if (t < performance.now()) {
      badCells.delete(k);
      return false;
    }
    return true;
  }
  function markStuck(x, y, dx, dy) {
    var until = performance.now() + 15000;
    for (var s2 = 10; s2 <= 26; s2 += 8) {
      var bx = x + dx * s2,
        by = y + dy * s2;
      badCells.set(Math.floor(bx / CELL) * 8192 + Math.floor(by / CELL), until);
    }
    nav.path = null;
    nav.pt = 0;
    kiteGoal = null;
  }
  function walk(gx, gy) {
    if (badCells.size && badAt(gx * CELL + 8, gy * CELL + 8)) return false;
    var key = gx * 8192 + gy,
      v = wc.get(key);
    if (v === undefined) {
      v = !blocked(gx * CELL + 8, gy * CELL + 8, PR);
      if (wc.size > 300000) wc.clear();
      wc.set(key, v);
    }
    return v;
  }
  function clearLine(ax, ay, bx, by, r) {
    var d = Math.hypot(bx - ax, by - ay),
      n = Math.ceil(d / 6);
    for (var i = 1; i <= n; i++) {
      var t = i / n;
      var qx = ax + (bx - ax) * t,
        qy = ay + (by - ay) * t;
      if (blocked(qx, qy, r) || (badCells.size && badAt(qx, qy))) return false;
    }
    return true;
  }
  function findPath(sx, sy, tx, ty) {
    var s = [Math.floor(sx / CELL), Math.floor(sy / CELL)],
      g = [Math.floor(tx / CELL), Math.floor(ty / CELL)];
    if (!walk(g[0], g[1])) {
      var found = null;
      for (var rr = 1; rr <= 6 && !found; rr++)
        for (var dx = -rr; dx <= rr && !found; dx++)
          for (var dy = -rr; dy <= rr; dy++)
            if ((Math.abs(dx) === rr || Math.abs(dy) === rr) && walk(g[0] + dx, g[1] + dy)) {
              found = [g[0] + dx, g[1] + dy];
              break;
            }
      if (!found) return null;
      g = found;
      tx = g[0] * CELL + 8;
      ty = g[1] * CELL + 8;
    }
    var K = function (x, y) {
        return x * 8192 + y;
      },
      open = [],
      gs = new Map(),
      from = new Map(),
      closed = new Set();
    function h(x, y) {
      var a = Math.abs(x - g[0]),
        b = Math.abs(y - g[1]);
      return Math.max(a, b) + 0.414 * Math.min(a, b);
    }
    function push(n) {
      open.push(n);
      var i = open.length - 1;
      while (i > 0) {
        var p = (i - 1) >> 1;
        if (open[p][2] <= open[i][2]) break;
        var t = open[p];
        open[p] = open[i];
        open[i] = t;
        i = p;
      }
    }
    function pop() {
      var top = open[0],
        last = open.pop();
      if (open.length) {
        open[0] = last;
        var i = 0;
        for (;;) {
          var l = 2 * i + 1,
            r = l + 1,
            m = i;
          if (l < open.length && open[l][2] < open[m][2]) m = l;
          if (r < open.length && open[r][2] < open[m][2]) m = r;
          if (m === i) break;
          var t = open[m];
          open[m] = open[i];
          open[i] = t;
          i = m;
        }
      }
      return top;
    }
    gs.set(K(s[0], s[1]), 0);
    push([s[0], s[1], h(s[0], s[1])]);
    var it = 0,
      end = null,
      D = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
    while (open.length && it++ < 60000) {
      var c = pop(),
        ck = K(c[0], c[1]);
      if (closed.has(ck)) continue;
      closed.add(ck);
      if (c[0] === g[0] && c[1] === g[1]) {
        end = c;
        break;
      }
      var cg = gs.get(ck);
      for (var di = 0; di < 8; di++) {
        var nx = c[0] + D[di][0],
          ny = c[1] + D[di][1];
        if (!walk(nx, ny)) continue;
        if (D[di][2] > 1 && (!walk(c[0] + D[di][0], c[1]) || !walk(c[0], c[1] + D[di][1]))) continue;
        var nk = K(nx, ny),
          ng = cg + D[di][2];
        if (gs.has(nk) && gs.get(nk) <= ng) continue;
        gs.set(nk, ng);
        from.set(nk, ck);
        push([nx, ny, ng + h(nx, ny)]);
      }
    }
    if (!end) return null;
    var cells = [],
      cur = K(end[0], end[1]),
      sk = K(s[0], s[1]);
    while (cur !== undefined && cur !== sk) {
      cells.push({ x: Math.floor(cur / 8192) * CELL + 8, y: (cur % 8192) * CELL + 8 });
      cur = from.get(cur);
    }
    cells.reverse();
    if (cells.length) cells[cells.length - 1] = { x: tx, y: ty };
    /* 곧게 갈 수 있는 점은 건너뛰기 */
    var out = [],
      ax = sx,
      ay = sy,
      i = 0;
    while (i < cells.length) {
      var j = cells.length - 1;
      while (j > i && !clearLine(ax, ay, cells[j].x, cells[j].y, PR)) j--;
      out.push(cells[j]);
      ax = cells[j].x;
      ay = cells[j].y;
      i = j + 1;
    }
    return out;
  }

  var nav = { gx: null, gy: null, path: null, lx: 0, ly: 0, lt: 0, pt: 0, fails: 0 };
  function renameNick() {
    if (typeof myName === "undefined") return alert("게임을 시작한 뒤에 바꿀 수 있어요.");
    var nn = prompt("새 이름 (한글·영문·숫자 2~8자)", myName || "");
    if (nn === null) return;
    nn = String(nn).trim();
    if (!/^[가-힣A-Za-z0-9]{2,8}$/.test(nn)) return alert("한글·영문·숫자 2~8자로 정해 주세요.");
    if (typeof isDevName === "function" && isDevName(nn)) return alert("그 이름은 쓸 수 없어요.");
    if (nn === myName) return;
    /* 지금 접속 중인 다른 사람과 같은 이름이면 안 됨 */
    try {
      var pl = (typeof NET !== "undefined" && NET.players) || {};
      for (var id in pl)
        if (pl[id] && pl[id].name === nn) return alert("'" + nn + "'은(는) 지금 다른 사람이 쓰고 있어요.");
    } catch (e) {}
    var old = myName;
    myName = nn;
    try {
      if (typeof ls === "function" && typeof NK !== "undefined") ls(NK, nn);
      else localStorage.setItem("legendrpg_nick_v1", nn);
    } catch (e) {}
    try {
      if (typeof PARTY !== "undefined" && PARTY.names && typeof MY_ID !== "undefined") PARTY.names[MY_ID] = nn;
    } catch (e) {}
    try {
      if (typeof netTrack === "function") netTrack(); /* 접속자 목록·머리 위 이름 */
      if (typeof netLabel === "function") netLabel();
      else if ($id("net")) $id("net").textContent = nn;
    } catch (e) {}
    try {
      if (typeof saveNow === "function") saveNow(true); /* 계정 서버 기록(nick)에도 반영 */
    } catch (e) {}
    log("이름 변경: " + old + " → " + nn);
  }
  function stopMove() {
    P.tx = null;
    nav.path = null;
    nav.gx = null;
    nav.lt = performance.now();
    nav.lx = P.x;
    nav.ly = P.y;
  }
  /* (x,y)까지 걸어가기. 도착하면 true.
     곧게 갈 수 있으면 바로 가고, 막혀 있을 때만 길찾기 (0.6초에 한 번까지) */
  var meleeGo = true,
    necWait = false,
    joyPrev = null,
    joyStuck = 0;
  function goTo(x, y, tol) {
    tol = tol || 18;
    if (Math.hypot(P.x - x, P.y - y) <= tol) {
      stopMove();
      return true;
    }
    var now = performance.now();
    if (Math.hypot(P.x - x, P.y - y) < 500 && clearLine(P.x, P.y, x, y, PR)) {
      nav.path = null;
      nav.noPath = false;
      P.tx = x;
      P.ty = y;
    } else {
      if (!nav.path || ((Math.hypot(nav.gx - x, nav.gy - y) > 48 || !nav.path.length) && now - nav.pt > 600)) {
        nav.gx = x;
        nav.gy = y;
        nav.pt = now;
        nav.path = findPath(P.x, P.y, x, y);
        nav.noPath = !nav.path;
        if (!nav.path || !nav.path.length) nav.path = [{ x: x, y: y }];
      }
      /* 보이는 가장 먼 길목으로 (지그재그 줄이기) */
      while (nav.path.length > 1 && clearLine(P.x, P.y, nav.path[1].x, nav.path[1].y, PR)) nav.path.shift();
      /* 길목에 닿으면 다음 길목으로 (곧게 갈 수 있을 때만 일찍 넘어감: 좁은 길 입구 모서리를 깎지 않게) */
      while (nav.path.length > 1 && Math.hypot(P.x - nav.path[0].x, P.y - nav.path[0].y) < 8) nav.path.shift();
      var w = nav.path[0];
      P.tx = w.x;
      P.ty = w.y;
    }
    /* 막혔으면 길 다시 찾기 */
    if (now - nav.lt > 1200) {
      if (Math.hypot(P.x - nav.lx, P.y - nav.ly) < 8) {
        nav.fails++;
        nav.path = null;
        nav.pt = 0;
        if (nav.fails > 2) {
          nav.fails = 0;
          var a = Math.random() * 6.283;
          P.tx = P.x + Math.cos(a) * 80;
          P.ty = P.y + Math.sin(a) * 80;
        }
      } else nav.fails = 0;
      nav.lt = now;
      nav.lx = P.x;
      nav.ly = P.y;
    }
    return false;
  }

  /* ===== 화면 버튼 누르기 ===== */
  function $id(i) {
    return document.getElementById(i);
  }
  function shown(i) {
    var e = $id(i);
    return !!e && e.style.display === "block";
  }
  function press(el) {
    if (typeof el === "string") el = $id(el);
    if (el && !el.disabled) {
      el.click();
      return true;
    }
    return false;
  }
  var waitUntil = 0;
  function wait(ms) {
    waitUntil = performance.now() + ms;
  }

  /* ===== 능력치: 쓸 스킬 마나(Q · E · R)를 맞추고, 나머지 체력, 여유 있으면 이동속도 조금 ===== */
  /* 스킬 마나 (2026.12.22부터 스킬마다 다름: mpCost(0·1·2)) */
  function mpc(k) {
    if (typeof mpCost === "function") return mpCost(k);
    return k ? Math.round(skCost() * 1.5) : skCost();
  }
  function manaNeed() {
    if (!P.job) return 0;
    /* Q · E · R을 한 번씩 연달아 쓸 만큼 + Q 한 번 여유 */
    return 2 * mpc(0) + (P.j2 ? mpc(1) : 0) + (P.j3 ? mpc(2) : 0);
  }
  /* ===== 능력치 목표 (2026.12.22 새 능력치: 체력 8 · 공격력 0.3 · 마나 4 · 이동속도 0.4% · 재생력, 레벨당 2포인트) =====
     마나: 스킬을 쿨마다 계속 쓸 만큼(게임 mpKeep 식) · 직업 추천 비율(궁수 20% · 네크 40% · 검사 10%)까지 (Q·E·R 한 번씩은 늘 됨)
     재생력 100: 전투 밖 초당 회복 2% → 8% · 맞은 뒤 5초 → 3초부터 (쉬는 시간이 크게 줆)
     이동속도 100: +40%
     나머지: 공격(무기 + 레벨 공격 + 0.3 × 공격 포인트) × 최대 체력^w 가 가장 크게 (w = 0.5, 최근 30분에 2번 넘게 죽으면 0.8) */
  var statDeaths = [];
  function statTarget() {
    var SV = STAT,
      T = statMax(),
      t = { mp: 0, spd: 0, reg: 0, atk: 0, hp: 0 };
    var mpV = SV.mp.v;
    if (P.job) {
      var mr = typeof accSum === "function" ? accSum("mr") : 0,
        use = 0;
      if (typeof skCdMax === "function") use = mpc(0) / skCdMax(1) + (P.j2 ? mpc(1) / skCdMax(2) : 0) + (P.j3 ? mpc(2) / skCdMax(3) : 0);
      var mmKeep = use > 0 ? (0.95 * use - 3 * (1 + mr)) / (0.015 * (1 + mr) + 1 / 60) : 0,
        mm = Math.max(manaNeed(), mmKeep),
        tier = (typeof MP_TIER !== "undefined" && MP_TIER[P.job] ? MP_TIER[P.job][1] : 20) / 100;
      t.mp = Math.max(0, Math.min(Math.ceil((mm - 60) / mpV), Math.max(Math.floor(T * tier), Math.ceil((manaNeed() - 60) / mpV))));
    }
    var left = T - t.mp;
    t.reg = P.lv >= 10 ? Math.min(SV.reg.cap || 100, Math.floor(left * 0.15)) : 0;
    left -= t.reg;
    t.spd = P.lv >= 20 ? Math.min(SV.spd.cap || 100, Math.floor(left * 0.12)) : 0;
    left -= t.spd;
    var now = performance.now();
    statDeaths = statDeaths.filter(function (x) {
      return now - x < 30 * 60000;
    });
    var w = statDeaths.length >= 2 ? 0.8 : 0.5,
      W = 8.5 + atkB() + (typeof lvAtk === "function" ? lvAtk() : 0),
      H0 = 50 + (typeof setBon === "function" ? setBon("hp") : 0),
      av = SV.atk.v,
      hv = SV.hp.v,
      /* d/da ln(W + av·a) = w · d/dh ln(H0 + hv·h), a + h = left */
      aT = Math.round((H0 + hv * left - (w * hv * W) / av) / (hv * (1 + w)));
    t.atk = Math.max(0, Math.min(Math.floor(left * 0.6), aT)); /* 체력은 적어도 40% */
    t.hp = left - t.atk;
    return t;
  }
  function newStats() {
    return typeof STAT !== "undefined" && STAT.atk && "atk" in P.st && typeof statMax === "function";
  }
  function allocStats() {
    var a = statAvail();
    if (a <= 0) return;
    if (newStats()) {
      var t = statTarget(),
        order = ["mp", "reg", "spd", "atk", "hp"];
      for (var i = 0; i < order.length; i++) {
        var k = order[i],
          need = t[k] - (P.st[k] | 0);
        if (need > 0) return statAdd(k, Math.min(a, need));
      }
      return statAdd("hp", a);
    }
    var mpV = 8;
    if (P.job) {
      var needMp = Math.max(0, Math.ceil((manaNeed() - 60) / mpV));
      if (P.st.mp < needMp) {
        statAdd("mp", Math.min(a, needMp - P.st.mp));
        return;
      }
    }
    if (P.lv >= 100 && P.st.spd < Math.min(100, Math.floor(P.lv / 10)) && P.st.hp >= 60) {
      statAdd("spd", 1);
      return;
    }
    statAdd("hp", a);
  }
  /* 목표와 많이 다르게 찍혀 있나 (예전에 체력만 찍음 · 새 스킬로 마나 모자람 · 죽음이 늘어 체력 비중 바뀜) */
  function statOff() {
    if (!newStats()) return false;
    var t = statTarget(),
      T = statMax(),
      tol = Math.max(12, Math.round(T * 0.06)),
      off = 0;
    for (var k in t) off += Math.abs((P.st[k] | 0) - t[k]);
    return off / 2 > tol || (P.job && (P.st.mp | 0) < t.mp * 0.85 - 2);
  }

  /* 마나 포인트가 많이 모자라면(새 스킬을 배워서) 능력치 초기화 후 다시 찍기 (비용 레벨 × 30G) */
  var resetT = -1e9;
  function statFix() {
    if (!P.job || performance.now() - resetT < 30 * 60000 || !(P.safe || inPlaza())) return false;
    if (newStats()) {
      if (!statOff()) return false;
    } else {
      var needMp = Math.max(0, Math.ceil((manaNeed() - 60) / 8));
      if (P.st.mp >= needMp * 0.85 || statAvail() > 0) return false;
    }
    var rc = typeof resetCost === "function" ? resetCost() : P.lv * 30;
    if (P.gold < rc + goldKeep()) return false;
    if (!shown("stat")) {
      press("statbtn");
      return true;
    }
    askMine = performance.now();
    if (!press("streset")) {
      resetT = performance.now();
      $id("stat").style.display = "none";
      return false;
    }
    resetT = performance.now();
    setTimeout(function () {
      var e = $id("stat");
      if (e) e.style.display = "none";
    }, 1500);
    log("능력치 다시 찍기 (효율 분배)");
    return true;
  }

  /* ===== 장비: 무기 > 반지 > 방어구 세트 > 목걸이. 신화(6등급) 장비도 강화 수치(게임 enhStat)로 그대로 비교 ===== */
  /* ===== 장비 고르기: +0(기본) 수치가 더 높은 것을 키워서 씀 (전설·신화 등급 구분 없음) =====
     지금 수치만 보면 많이 강화한 옛 장비를 계속 씀 → 새 지역 전설·신화 템을 못 키움.
     그래서 ① 끝까지 키웠을 때 수치(천장)가 더 높고 ② 가방 재료·골드로 지금 바로 강화해서 지금 장비와 비슷해질 수 있으면 바꿈.
     (강화는 장착한 장비에만 되니까 바꾼 뒤 대장간에서 바로 강화) */
  function fullGoal(k, id) {
    return 10; /* 전설 · 신화 모두 +10까지 (유저 요청 2026.12.22) */
  }
  function slotOf(id) {
    var it = ITEMS[id];
    return it.t === "w" ? "w" : it.slot;
  }
  /* 가방 재료 · 골드로 기대값 기준 어디까지 강화되나 (확률 110-10n%: 실패하면 재료가 사라지니 재료 × 100/확률로 셈) */
  function readyLv(id, l0, cap, pool) {
    if (typeof smMats !== "function" || !CFG.smith) return l0;
    var inv = pool || {},
      g = (pool && pool.$g) || P.gold - goldKeep(),
      l = l0;
    for (var n = l0 + 1; n <= Math.min(10, cap); n++) {
      var ch = Math.min(100, 110 - 10 * n) / 100,
        m = smMats(id, n),
        ok = true,
        cost = ((100 + 50 * (n - 1)) * 10) / ch;
      for (var q in m) {
        var have = (q in inv ? inv[q] : (P.inv[q] | 0) - keepFor(q)),
          need = Math.ceil(m[q] / ch);
        if (have < need) ok = false;
      }
      if (!ok || g < cost) break;
      for (q in m) inv[q] = (q in inv ? inv[q] : (P.inv[q] | 0) - keepFor(q)) - Math.ceil(m[q] / ch);
      g -= cost;
      l = n;
    }
    if (pool) pool.$g = g;
    return l;
  }
  /* 지금 장비보다 천장이 높은(더 키울 가치가 있는) 장비가 가방에 있는지 → 있으면 지금 장비에 더 투자 안 함 */
  var betterCache = { at: 0, v: {} };
  function hasBetter(k, id) {
    var now = performance.now();
    if (now - betterCache.at > 5000) betterCache = { at: now, v: {} };
    var key = k + ":" + id;
    if (key in betterCache.v) return betterCache.v[key];
    var f = k === "w" ? "b" : k === "ring" ? "ak" : k === "neck" ? "mr" : "df",
      cap = enhStat(id, f, 0),
      r = false;
    for (var c in P.inv) {
      var it = ITEMS[c];
      if (!it || c === id || slotOf(c) !== k || !canUse(it)) continue;
      if (k === "w" && P.job && it.cls && it.cls !== P.job && (typeof wJob !== "function" || it.cls !== wJob(P.job))) continue;
      if (k !== "w" && it.t !== "a" && it.t !== "x") continue;
      if (enhStat(c, f, 0) > cap* 1.03) {
        r = true;
        break;
      }
    }
    return (betterCache.v[key] = r);
  }
  var lastEq = 0;
  function equipBest() {
    var now = performance.now();
    if (now - lastEq < 3000) return;
    lastEq = now;
    var id, it;
    var bw = null,
      bv = atkB(),
      curV = bv,
      curCap = P.eqW && ITEMS[P.eqW] ? enhStat(P.eqW, "b", 0) : 0,
      bCap = curCap,
      /* 지금 무기도 가방 재료로 바로 키울 수 있는 만큼 쳐 줌 (방금 바꾼 새 무기를 옛 무기로 되돌리지 않게) */
      curSoon = P.eqW && ITEMS[P.eqW] && !hasBetter("w", P.eqW) ? enhStat(P.eqW, "b", readyLv(P.eqW, P.enh[P.eqW] | 0, fullGoal("w", P.eqW))) : curV;
    for (id in P.inv) {
      it = ITEMS[id];
      if (!it || it.t !== "w" || !canUse(it) || id === P.eqW) continue;
      if (P.job && it.cls && it.cls !== P.job && (typeof wJob !== "function" || it.cls !== wJob(P.job))) continue;
      var bl = bestCopy(id).l,
        v = enhStat(id, "b", bl),
        cap = enhStat(id, "b", 0),
        soon = enhStat(id, "b", readyLv(id, bl, fullGoal("w", id)));
      /* 지금 더 세거나, 천장이 8% 넘게 높고 가방 재료로 바로 키우면 지금 무기의 97% 이상 */
      if ((cap > curCap ? v > bv : v > Math.max(bv, curSoon * 1.03)) || (cap > bCap* 1.03 && soon >= curV && (bw === null || cap > bCap))) {
        bv = Math.max(v, bv);
        bCap = cap;
        bw = id;
      }
    }
    if (bw) {
      equip(bw, bestCopy(bw).k);
      townCD = smithCD = 0; /* 바꾼 장비 바로 강화하러 */
      log((enhStat(bw, "b", bestCopy(bw).l) >= curV ? "더 센 무기 장착: " : "더 키울 무기로 바꿈: ") + ITEMS[bw].n + (ITEMS[bw].r >= 6 ? " (신화)" : ""));
    }
    function best(slot, f, f2) {
      var cur = P.eq[slot],
        sc = function (id2, l) {
          return enhStat(id2, f, l) + (f2 ? 0.25 * enhStat(id2, f2, l) : 0);
        },
        cv = cur ? sc(cur) : -1,
        cur0 = cv,
        bCap = cur ? sc(cur, 0) : -1,
        cap0 = bCap,
        soon0 = cur && !hasBetter(slot, cur) ? sc(cur, readyLv(cur, P.enh[cur] | 0, fullGoal(slot, cur))) : cv,
        b = null;
      for (var id2 in P.inv) {
        var t = ITEMS[id2];
        if (!t || id2 === cur || t.slot !== slot || (t.t !== "a" && t.t !== "x") || !canUse(t)) continue;
        var l2 = bestCopy(id2).l,
          v2 = sc(id2, l2),
          cap2 = sc(id2, 0),
          soon2 = sc(id2, readyLv(id2, l2, fullGoal(slot, id2)));
        if ((cap2 > cap0 ? v2 > cv : v2 > Math.max(cv, soon0 * 1.03)) || (cap2 > bCap* 1.03 && soon2 >= cur0 && (b === null || cap2 > bCap))) {
          cv = Math.max(cv, v2);
          bCap = cap2;
          b = id2;
        }
      }
      if (b) {
        equip(b, bestCopy(b).k);
        townCD = smithCD = 0;
        log("장착: " + ITEMS[b].n);
      }
    }
    best("ring", "ak");
    best("neck", "mr", "hl");
    armorSets();
  }
  /* 가방의 같은 아이템 중 가장 많이 강화된 것 (칸 번호 k, 강화 l) */
  function bestCopy(id) {
    var a = P.enb[id] || [],
      n = P.inv[id] | 0,
      bl = 0,
      bk = n - 1;
    for (var k = 0; k < Math.min(a.length, n); k++)
      if ((a[k] | 0) > bl) {
        bl = a[k] | 0;
        bk = k;
      }
    return { k: bk, l: bl };
  }
  /* 방어구 세트 점수: 공격(세트 공격력·공속·치명타) × √(버티는 힘: 체력·받는 피해 감소·방어력) */
  function armorScore(sel, lava) {
    var df = 0,
      cnt = {},
      b = { hp: 0, sp: 0, dr: 0, ak: 0, cr: 0, as: 0, bi: 0, gd: 0 };
    ["head", "body", "feet"].forEach(function (sl) {
      var c = sel[sl];
      if (!c) return;
      df += enhStat(c.id, "df", c.l);
      var st = ITEMS[c.id].set;
      if (st) cnt[st] = (cnt[st] || 0) + 1;
    });
    for (var st in cnt) {
      var S = (typeof SETS !== "undefined") && SETS[st];
      if (!S) continue;
      [[2, S.b2], [3, S.b3]].forEach(function (q) {
        if (cnt[st] >= q[0] && q[1]) for (var k in q[1]) b[k] = (b[k] || 0) + q[1][k];
      });
    }
    var M = (typeof SET_MUL !== "undefined") ? SET_MUL : 1,
      hp = 50 + 15 * P.st.hp + b.hp * M,
      dr = Math.min(0.9, b.dr * M),
      ehp = ((hp / (1 - dr)) * (100 + df * 2)) / 100,
      /* 치명타는 5배라 세트 치명타가 큼 (서서 쏘면 50%라 그때는 덜 중요) */
      off = (1 + accSum("ak") + b.ak * M) * (1 + b.as * M) * (1 + 1.5 * b.cr * M);
    return off * Math.sqrt(ehp) * (1 + 0.3 * b.sp * M) * (1 + 0.2 * b.gd * M) * (lava && b.bi ? 1.3 : 1);
  }
  function armorSets() {
    var SL = ["head", "body", "feet"],
      C = {};
    SL.forEach(function (sl) {
      var l = [];
      var cur = P.eq[sl];
      if (cur) {
        var cl = P.enh[cur] | 0;
        l.push({ id: cur, l: hasBetter(sl, cur) ? cl : readyLv(cur, cl, fullGoal(sl, cur)), l0: cl, cur: true });
      }
      for (var id in P.inv) {
        var it = ITEMS[id];
        if (!it || it.t !== "a" || it.slot !== sl) continue;
        var bc = bestCopy(id);
        if (id === cur && bc.l <= (P.enh[cur] | 0)) continue;
        /* 점수는 가방 재료로 바로 키울 수 있는 강화로 셈 (천장이 지금 것보다 높을 때만) */
        var el = bc.l;
        if (cur && enhStat(id, "df", 0) > enhStat(cur, "df", 0)* 1.03)
          el = readyLv(id, bc.l, fullGoal(sl, id));
        l.push({ id: id, l: el, l0: bc.l, k: bc.k });
      }
      l.sort(function (a, b) {
        return enhStat(b.id, "df", b.l) - enhStat(a.id, "df", a.l);
      });
      /* 방어력 상위 + 세트 조각은 따로 챙김 */
      var top = l.slice(0, 10);
      l.slice(10).forEach(function (c) {
        if (ITEMS[c.id].set && top.length < 16) top.push(c);
      });
      C[sl] = top;
      if (!C[sl].length) C[sl] = [null];
    });
    var tz = targetZone(),
      lava = ZL[tz] && ZL[tz].hub === "lava",
      curSel = {};
    SL.forEach(function (sl) {
      curSel[sl] = C[sl].filter(function (c) {
        return c && c.cur;
      })[0];
    });
    var cs = armorScore(curSel, lava),
      best = null,
      bs = cs * 1.03;
    C.head.forEach(function (h) {
      C.body.forEach(function (bo) {
        C.feet.forEach(function (f) {
          var sel = { head: h, body: bo, feet: f },
            sc = armorScore(sel, lava);
          if (sc > bs) {
            bs = sc;
            best = sel;
          }
        });
      });
    });
    if (!best) return;
    SL.forEach(function (sl) {
      var c = best[sl];
      if (!c || c.cur) return;
      equip(c.id, c.k);
    });
    townCD = smithCD = 0;
    log("방어구 조합 바꿈: " + SL.map(function (sl) { var c = best[sl]; return c ? ITEMS[c.id].n + (c.l0 !== undefined && c.l > c.l0 ? " (+" + c.l + "까지 키움)" : c.l ? " +" + c.l : "") : "-"; }).join(" · "));
  }

  /* ===== 물약 (체력 · 공격력 · 공격 속도 · 마나) ===== */
  function potIds(k) {
    return Object.keys(ITEMS)
      .filter(function (id) {
        return ITEMS[id].t === "p" && ITEMS[id].k === k;
      })
      .sort(function (a, b) {
        return ITEMS[b].val - ITEMS[a].val;
      });
  }
  var PKS = ["hp", "at", "sp", "mp", "mv"];
  function fixPotSlots() {
    PKS.forEach(function (k) {
      if (!P.peq || (P.peq[k] && P.inv[P.peq[k]])) return;
      var l = potIds(k);
      for (var i = 0; i < l.length; i++)
        if (P.inv[l[i]]) {
          P.peq[k] = l[i];
          return;
        }
    });
  }
  function potReady(k) {
    return P.peq && P.peq[k] && P.inv[P.peq[k]] && performance.now() >= potCD[k];
  }
  function drink(k) {
    var i = PKS.indexOf(k);
    if (i >= 0 && potReady(k)) quickPotion(i);
  }

  /* ===== 강화 =====
     목표: 전설 · 신화 모두 +10 (+10은 그 지역 보스 재료가 있어야 함). 그 장비 사냥터가 지금보다 많이 낮으면 +3.
     +10은 보스 재료가 필요(있으면 함). 2차 스킬·궁극기 배울 골드는 남겨 둠. 주문서는 +7부터 씀 */
  function itemTier(id) {
    return smZoneIdx(id); /* 대장간 사냥터 번호 (SM_ZONE 순서 = 레벨 순서) */
  }
  function myTier() {
    var z = ZL[targetZone()];
    if (!z || !(typeof SM_ZONE !== "undefined")) return 0;
    for (var i = 0; i < SM_ZONE.length; i++) if (SM_ZONE[i][0] === z.t) return i;
    return 0;
  }
  function slotGoal(k, id) {
    var it = ITEMS[id];
    if (hasBetter(k, id)) return Math.min(P.enh[id] | 0, 10); /* +0 수치가 더 높은 장비가 가방에 있음 → 이건 그만 */
    if (it.r >= 6) return 10;
    /* 전설도 +10까지 (+10은 그 지역 보스 재료가 있어야 함). 지금 사냥터보다 한참 낮은 지역 장비는 곧 바뀌니 +3 */
    return itemTier(id) < myTier() - 2 ? 3 : 10;
  }
  function goldKeep() {
    var g = 1500;
    if (CFG.learn && P.job && !P.j2 && P.lv >= 85) g += J2C();
    else if (CFG.learn && P.j2 && !P.j3 && P.lv >= 260) g += J3C();
    return g;
  }
  function J2C() {
    return (typeof J2_COST !== "undefined") ? J2_COST : 100000;
  }
  function J3C() {
    return (typeof J3_COST !== "undefined") ? J3_COST : 500000;
  }
  var smithCD = 0,
    lastTown = null;
  var ENH_SLOTS = ["w", "ring", "body", "head", "feet", "neck"];
  function enhPlan() {
    if (!CFG.smith || performance.now() < smithCD) return null;
    for (var i = 0; i < ENH_SLOTS.length; i++) {
      var k = ENH_SLOTS[i],
        id = k === "w" ? P.eqW : P.eq[k];
      if (!id || !ITEMS[id]) continue;
      var l = P.enh[id] | 0,
        n = l + 1;
      if (l >= slotGoal(k, id) || n > 10) continue;
      var m = smMats(id, n),
        ok = true;
      for (var q in m) if ((P.inv[q] | 0) < m[q] || (P.inv[q] | 0) - m[q] < keepFor(q)) ok = false;
      if (!ok) continue;
      var cost = (100 + 50 * (n - 1)) * 10;
      if (P.gold < cost + goldKeep()) {
        if (k === "w") return null;
        continue;
      }
      return { slot: k, id: id, n: n, cost: cost };
    }
    return null;
  }
  /* 물약 사기: 체력 물약은 늘, 공격력·공속 대형은 고블린 숲(Lv.61)부터, 마나 물약은 2차 스킬부터 */
  function buyList() {
    if (!CFG.buy) return [];
    var L = [],
      z = ZL[targetZone()] || { lv: 1 },
      gold = P.gold - goldKeep();
    function want(k, n) {
      var cap = k === "hp" ? (P.lv < 41 ? 1 : P.lv < 121 ? 2 : 9) : 9; /* 초반엔 작은 체력 물약이면 충분 */
      var l = potIds(k).filter(function (id) {
        return ITEMS[id].pr && (+String(id).slice(-1) || 1) <= cap;
      });
      for (var i = 0; i < l.length; i++) {
        var have = P.inv[l[i]] | 0;
        if (have >= n) return;
        if (ITEMS[l[i]].pr * 2 <= gold) {
          L.push([l[i], n - have]);
          gold -= ITEMS[l[i]].pr * (n - have);
          return;
        }
      }
    }
    function cnt(k) {
      return potIds(k).reduce(function (s, id) {
        return s + (P.inv[id] | 0);
      }, 0);
    }
    /* 버프 물약은 비싸서(대형 1,350G) 골드가 넉넉할 때만: 가진 골드가 그 물약 40개 값보다 많을 때 */
    function afford(k) {
      var l = potIds(k).filter(function (id) {
        return ITEMS[id].pr;
      });
      return l.length && P.gold - goldKeep() > ITEMS[l[l.length - 1]].pr * 40;
    }
    /* 가게에 있을 때(shopping)는 목표 개수까지 채우고, 밖에서는 다 떨어졌을 때만 사러 감 */
    if (shopping || cnt("hp") < 3) want("hp", 10);
    if (z.lv >= 61) {
      if ((shopping || !cnt("at")) && afford("at")) want("at", 10);
      if ((shopping || !cnt("sp")) && afford("sp")) want("sp", 10);
    }
    if (P.j2 && (shopping || !cnt("mp")) && afford("mp")) want("mp", 10);
    return L;
  }
  /* 상점 활: 지금 활보다 세고 골드가 되면 */
  function shopBow() {
    if (!CFG.buy) return null;
    var cls = P.job ? (typeof wJob === "function" ? wJob(P.job) : P.job) : "war" /* 전직 전에는 상점이 검만 팔아요 · 힐러=지팡이 · 수호기사=검 */,
      best = null,
      bv = atkB();
    for (var id in ITEMS) {
      var it = ITEMS[id];
      if (it.t !== "w" || !it.pr || it.cls !== cls || P.inv[id]) continue;
      if (it.pr > P.gold - 500) continue;
      var v = enhStat(id, "b", 0);
      if (v > bv) {
        bv = v;
        best = id;
      }
    }
    return best;
  }
  var townCD = 0,
    shopping = false;
  function townJob() {
    if (P.lv >= 10 && !P.job) return "job";
    if (CFG.learn && P.job && !P.j2 && P.lv >= ((typeof J2_LV !== "undefined") ? J2_LV : 100) && P.gold >= J2C()) return "j2";
    if (CFG.learn && P.job && P.j2 && !P.j3 && P.lv >= ((typeof J3_LV !== "undefined") ? J3_LV : 300) && P.gold >= J3C()) return "j3";
    if (performance.now() < townCD) return null;
    if (shopBow()) return "bow";
    if (enhPlan()) return "smith";
    if (buyList().length) return "buy";
    return null;
  }

  /* ===== 접속 보상 · 일일 퀘스트 보상 (어디서나 받을 수 있음. 7일째 접속 보상 = 신화 장비) ===== */
  var dailyT = 0;
  function daily() {
    if (!CFG.daily || performance.now() - dailyT < 5000) return;
    dailyT = performance.now();
    try {
      if (typeof attCan === "function" && attCan()) {
        attClaim();
        lastEq = 0;
        log("접속 보상 받음");
      }
      if (typeof dqGet === "function" && typeof dqClaim === "function")
        dqGet().q.forEach(function (q, i) {
          if (!q.ok && q.c >= q.n) {
            dqClaim(i);
            log("일일 퀘스트 보상 받음");
          }
        });
    } catch (e) {}
  }

  /* ===== 로그 / 창 ===== */
  var ui, uiS, uiB, lastMsg = "";
  function log(s) {
    if (s === lastMsg) return;
    lastMsg = s;
    if (uiS) uiS.textContent = s;
  }
  var uiTab = null;
  function setHidden(h) {
    if (!ui) return;
    ui.style.display = h ? "none" : "flex";
    if (uiTab) {
      uiTab.style.display = h ? "block" : "none";
      uiTab.textContent = "🤖" + (CFG.on ? "" : " ⏸");
    }
    try {
      localStorage.setItem("arcbot_hide", h ? "1" : "0");
    } catch (e) {}
  }
  function buildUI() {
    ui = document.createElement("div");
    ui.style.cssText =
      "position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:99999;background:rgba(20,16,10,.82);color:#ffe9b0;font:12px/1.4 sans-serif;padding:6px 10px;border-radius:8px;border:1px solid #a07a3a;display:flex;gap:8px;align-items:center;pointer-events:auto;max-width:640px;flex-wrap:wrap;justify-content:center";
    uiB = document.createElement("button");
    uiB.style.cssText = "font:bold 12px sans-serif;border:0;border-radius:6px;padding:3px 8px;cursor:pointer";
    uiB.onclick = function () {
      toggle();
      uiB.blur();
    };
    uiS = document.createElement("span");
    var opt = document.createElement("span");
    opt.innerHTML =
      '<label style="cursor:pointer"><input type="checkbox" data-k="smith"> 강화</label> ' +
      '<label style="cursor:pointer"><input type="checkbox" data-k="buy"> 물약 구매</label> ' +
      '<label style="cursor:pointer"><input type="checkbox" data-k="learn"> 스킬 배우기</label> ' +
      '<label style="cursor:pointer"><input type="checkbox" data-k="daily"> 보상 받기</label> ' +
      '<label style="cursor:pointer"><input type="checkbox" data-k="boss"> 보스 자동</label> ' +
      '<label style="cursor:pointer"><input type="checkbox" data-k="askill"> 보조 때 스킬</label> ' +
      '<label style="cursor:pointer" title="보스 입장 재료가 모자라면 그 재료가 나오는 사냥터에서 사냥"><input type="checkbox" data-k="farm"> 재료 파밍</label>';
    opt.querySelectorAll("input").forEach(function (c) {
      c.checked = !!CFG[c.getAttribute("data-k")];
      c.onchange = function () {
        CFG[c.getAttribute("data-k")] = c.checked;
        saveCfg();
        c.blur();
      };
    });
    var row = document.createElement("span");
    row.style.cssText = "display:flex;gap:6px;align-items:center";
    selJ = document.createElement("select");
    selJ.innerHTML = Object.keys(JOBNM)
      .map(function (k) {
        return '<option value="' + k + '">' + JOBIC[k] + " " + JOBNM[k] + "</option>";
      })
      .join("");
    selJ.value = PREF_JOB;
    selJ.onchange = function () {
      PREF_JOB = JOBNM[selJ.value] ? selJ.value : "arc";
      try {
        localStorage.setItem("arcbot_job", PREF_JOB);
      } catch (e) {}
      selJ.blur();
      log(JOBNM[PREF_JOB] + "(으)로 키워요" + (P.job ? "" : " (Lv.10에 전직)"));
    };
    selM = document.createElement("select");
    selM.innerHTML = '<option value="auto">전체 자동</option><option value="assist">공격 보조 (이동은 내가)</option>';
    selT = document.createElement("select");
    [selJ, selM, selT].forEach(function (e) {
      e.style.cssText = "font:12px sans-serif;max-width:230px;border-radius:5px;padding:1px 2px";
      /* 고르는 동안 게임 키(WASD 등)가 안 먹게 */
      e.addEventListener("keydown", function (ev) {
        ev.stopPropagation();
      });
    });
    selM.onchange = function () {
      CFG.mode = selM.value;
      saveCfg();
      stopMove();
      atkHold = false;
      aimAt = null;
      endTarget(false);
      selM.blur();
      log(CFG.mode === "assist" ? "공격 보조 모드: 방향키로 움직이면 봇이 조준·공격해요" : "전체 자동 모드");
    };
    selT.onchange = function () {
      CFG.target = selT.value;
      saveCfg();
      endTarget(false);
      selT.blur();
    };
    /* 이름 바꾸기: 게임 html을 고치면 변조 검사(__TAMP)에 걸려 서버가 막히므로, 게임 안 변수로 바꿈 */
    var nmB = document.createElement("button");
    nmB.textContent = "✏ 이름";
    nmB.title = "닉네임 바꾸기";
    nmB.style.cssText = "font:12px sans-serif;border-radius:5px;padding:1px 6px;cursor:pointer";
    nmB.onclick = function () {
      nmB.blur();
      renameNick();
    };
    row.appendChild(selJ);
    row.appendChild(selM);
    row.appendChild(selT);
    row.appendChild(nmB);
    ui.appendChild(uiB);
    ui.appendChild(uiS);
    ui.appendChild(row);
    ui.appendChild(opt);
    /* 패널 숨기기: – 버튼 또는 F9. 숨겨도 봇은 계속 돌아가고, 위 가운데 작은 🤖 탭(또는 F9)으로 다시 열어요 */
    var hideB = document.createElement("button");
    hideB.textContent = "–";
    hideB.title = "패널 숨기기 (F9)";
    hideB.style.cssText = "font:bold 12px sans-serif;border:0;border-radius:5px;padding:1px 7px;cursor:pointer;background:#5a4626;color:#ffe9b0";
    hideB.onclick = function () {
      hideB.blur();
      setHidden(true);
    };
    ui.appendChild(hideB);
    uiTab = document.createElement("div");
    uiTab.style.cssText =
      "position:fixed;top:2px;left:50%;transform:translateX(-50%);z-index:99999;font:13px sans-serif;padding:0 6px;border-radius:0 0 6px 6px;cursor:pointer;background:rgba(20,16,10,.55);border:1px solid rgba(160,122,58,.6);border-top:0;opacity:.55;display:none;user-select:none";
    uiTab.title = "봇 패널 열기 (F9)";
    uiTab.onclick = function () {
      setHidden(false);
    };
    document.body.appendChild(uiTab);
    window.addEventListener(
      "keydown",
      function (ev) {
        if (ev.key === "F9") {
          ev.preventDefault();
          ev.stopPropagation();
          setHidden(ui.style.display !== "none");
        }
      },
      true
    );
    document.body.appendChild(ui);
    try {
      if (localStorage.getItem("arcbot_hide") === "1") setHidden(true);
    } catch (e) {}
    fillSel();
    paint();
  }
  function paint() {
    if (uiTab) uiTab.textContent = "🤖" + (CFG.on ? "" : " ⏸");
    uiB.textContent = CFG.on ? JOBIC[JOBK()] + " 자동 ON (F8)" : "자동 OFF (F8)";
    if (selJ) {
      var jj = JOBK();
      if (selJ.value !== jj) selJ.value = jj;
      selJ.disabled = !!P.job; /* 전직하면 그 직업으로 고정 */
      selJ.title = P.job ? "이미 전직한 직업으로 해요" : "Lv.10에 이 직업으로 전직해요";
    }
    uiB.style.background = CFG.on ? "#7fd67f" : "#bbb";
  }
  function toggle() {
    CFG.on = !CFG.on;
    saveCfg();
    paint();
    if (!CFG.on) {
      stopMove();
      atkHold = false;
      log("꺼짐");
    }
  }

  /* ===== 사냥 ===== */
  var lastShootT = 0,
    aimAt = null,
    tgt = null,
    tgtStart = 0,
    tgtFirstShot = 0,
    tgtZone = -1,
    ban = new Map(),
    resting = false;
  function othersHit(m) {
    if (!m.dmgBy) return false;
    for (var id in m.dmgBy) {
      if (id === MY_ID || !(m.dmgBy[id] > 0)) continue;
      if (typeof inMyParty === "function" && inMyParty(id)) continue;
      return true;
    }
    return false;
  }
  function zoneRect(i) {
    return SZ[MT[ZL[i].t].z] || ZL[i].r;
  }
  function apart(m) {
    return typeof aimOff === "function" && aimOff(m); /* 산: 절벽 위·아래(높이가 다름)는 서로 못 때림 */
  }
  function pickTarget(zi) {
    var z = zoneRect(zi),
      t = ZL[zi].t,
      best = null,
      bd = 1e9,
      now = performance.now();
    for (var i = 0; i < mobs.length; i++) {
      var m = mobs[i];
      if (m.type !== t || m.dead || m.hide || m.hp <= 0) continue;
      if (m.x < z.x || m.x > z.x + z.w || m.y < z.y || m.y > z.y + z.h) continue;
      if (inCampXY(m.x, m.y) || othersHit(m) || apart(m)) continue;
      if (ban.has(m) && ban.get(m) > now) continue;
      /* 가깝고, 주변에 다른 몬스터가 적은(무리 아닌) 것 */
      var d = Math.hypot(m.x - P.x, m.y - P.y),
        crowd = 0;
      for (var j = 0; j < mobs.length; j++) {
        var o = mobs[j];
        if (o !== m && !o.dead && !o.hide && Math.abs(o.x - m.x) < 160 && Math.abs(o.y - m.y) < 160) crowd++;
      }
      var sc = d + crowd * 180;
      if (sc < bd) {
        bd = sc;
        best = m;
      }
    }
    return best;
  }
  function myLoot() {
    if (typeof loot === "undefined") return null;
    var b = null,
      bd = 500;
    for (var i = 0; i < loot.length; i++) {
      var l = loot[i];
      if ((typeof lootMine === "function" ? !lootMine(l) : l.own && l.own !== MY_ID) || l.t < 0.8 + (l.d || 0)) continue;
      var d = Math.hypot(l.x - P.x, l.y - (P.y + 8));
      if (d < bd && !inCampXY(l.x, l.y)) {
        bd = d;
        b = l;
      }
    }
    return b;
  }
  var lastBoss = null;
  var deadMarked = false,
    lastZone = -1;
  function slowMark(zi, n) {
    if (zi < 1) return;
    var a = killT[zi] || (killT[zi] = []);
    while (n-- > 0) a.push(25);
    while (a.length > 8) a.shift();
  }
  var noKill = { z: -1, t: 0, last: 0 },
    lastXp = 0;
  function endTarget(killed) {
    if (killed && tgt) noKill.t = 0;
    if (tgt && killed && tgtFirstShot) {
      var a = killT[tgtZone] || (killT[tgtZone] = []);
      a.push((performance.now() - tgtFirstShot) / 1000);
      if (a.length > 8) a.shift();
    }
    tgt = null;
    tgtFirstShot = 0;
    aimAt = null;
    atkHold = false;
  }
  /* 나를 쫓아오는 몬스터 수 (가까운 순) */
  function chasers(r) {
    var n = 0;
    for (var i = 0; i < mobs.length; i++) {
      var m = mobs[i];
      if (m.dead || m.hide || (MT[m.type] && MT[m.type].boss) || apart(m)) continue;
      if (m.ch && Math.hypot(m.x - P.x, m.y - P.y) < r) n++;
    }
    return n;
  }
  /* 몬스터 반대쪽으로 갈 수 있는 곳 (막히면 옆으로 돌려 봄) */
  function inZoneRect(x, y, zi, mg) {
    var z = zoneRect(zi);
    return x > z.x + mg && x < z.x + z.w - mg && y > z.y + mg && y < z.y + z.h - mg;
  }
  /* 나한테 붙은(쫓아오는) 몬스터 중 가장 가까운 것: 이걸 먼저 잡는다 */
  function attacker(zi) {
    var b = null,
      bd = 170;
    for (var i = 0; i < mobs.length; i++) {
      var m = mobs[i];
      if (m.dead || m.hide || !m.ch || (MT[m.type] && MT[m.type].boss) || othersHit(m) || apart(m)) continue;
      if (!inZoneRect(m.x, m.y, zi, 0)) continue;
      var d = Math.hypot(m.x - P.x, m.y - P.y);
      if (d < bd) {
        bd = d;
        b = m;
      }
    }
    return b;
  }
  /* ===== 카이팅: 주변 위협을 한꺼번에 보고 가장 안전한 쪽으로 =====
     나(150px/초)가 몬스터(60~90px/초)보다 빠르니, 가까운 놈들 모두에게서 멀고·막히지 않고·
     사냥터 안쪽이며·날아오는 화살 길이 아닌 곳을 매번 다시 골라 쏘면서 움직인다.
     방금 고른 방향을 조금 더 좋게 쳐서 양쪽에서 올 때 왔다 갔다 하지 않게 한다. */
  var kiteDir = null,
    kiteT = 0;
  function threats(zi) {
    var L = [];
    for (var i = 0; i < mobs.length; i++) {
      var q = mobs[i];
      if (q.dead || q.hide || q.hp <= 0 || (MT[q.type] && MT[q.type].boss) || apart(q)) continue;
      var qd = Math.hypot(q.x - P.x, q.y - P.y);
      if (qd > 340) continue;
      if (!q.ch && qd > 120) continue; /* 안 쫓아오는 놈은 아주 가까울 때만 */
      L.push({ m: q, x: q.x, y: q.y, d: qd, sp: q.sp || (MT[q.type] && MT[q.type].sp) || 70, rg: q.type === "archer" });
    }
    return L;
  }
  function incomingShots() {
    var L = [];
    if (typeof shots === "undefined") return L;
    for (var i = 0; i < shots.length; i++) {
      var s = shots[i];
      if (!s || s.t <= 0 || !(s.vx || s.vy)) continue;
      var rx = P.x - s.x,
        ry = P.y - s.y;
      if (Math.hypot(rx, ry) > 360) continue;
      if (rx * s.vx + ry * s.vy <= 0) continue; /* 나한테서 멀어지는 중 */
      L.push(s);
    }
    return L;
  }
  /* 점 (x,y)가 앞으로 0.8초 안에 화살 길(반경 r)에 걸리는지 */
  function shotDanger(sl, x, y) {
    var dz = 0;
    for (var i = 0; i < sl.length; i++) {
      var s = sl[i],
        v = Math.hypot(s.vx, s.vy) || 1,
        ux = s.vx / v,
        uy = s.vy / v,
        rx = x - s.x,
        ry = y - s.y,
        along = rx * ux + ry * uy;
      if (along < 0 || along > v * Math.min(0.9, s.t)) continue;
      var off = Math.abs(rx * uy - ry * ux);
      if (off < 26) dz += (26 - off) * 40;
    }
    return dz;
  }
  /* 용암 몬스터 특기: 바닥 경고(m.lk) 범위 안이면 아주 위험 */
  function lavaDanger(x, y) {
    if (typeof LVM === "undefined") return 0;
    var dz = 0;
    for (var i = 0; i < mobs.length; i++) {
      var m = mobs[i];
      if (!m.lk || m.dead || !LVM[m.type]) continue;
      var S = LVM[m.type].s[m.lk - 1];
      if (!S || Math.hypot(m.x - x, m.y - y) > 500) continue;
      var M = 28,
        inside = false;
      if (S.k === "dive" || S.k === "erupt") inside = Math.hypot(x - m.lx, y - m.ly) < S.R + M;
      else if (S.k === "slam") inside = Math.hypot(x - m.x, y - m.y) < S.R + M;
      else if (S.k === "dash" || S.k === "breath" || S.k === "shot") {
        var L = S.L || 340,
          w = (S.w || 2 * (S.hr || 14)) / 2 + M,
          ux = Math.cos(m.la),
          uy = Math.sin(m.la),
          rx = x - m.x,
          ry = y - m.y,
          al = rx * ux + ry * uy;
        inside = al > -20 && al < L + 20 && Math.abs(rx * uy - ry * ux) < w;
      }
      if (inside) dz += 4000;
    }
    return dz;
  }
  function dangerAt(T, sl, x, y, t) {
    var dz = 0;
    for (var i = 0; i < T.length; i++) {
      var q = T[i],
        /* t초 뒤 그 몬스터는 이 점 쪽으로 sp*t 만큼 다가와 있다고 봄 */
        dd = Math.hypot(x - q.x, y - q.y) - (q.rg ? 0 : q.sp * t),
        R = q.rg ? 150 : 190;
      if (q.rg && dd < 120) dz += (120 - dd) * 3; /* 궁수 몬스터는 너무 붙지만 않으면 됨 */
      else if (!q.rg && dd < R) dz += (R - dd) * (R - dd) / 12;
    }
    return dz + shotDanger(sl, x, y) + lavaDanger(x, y);
  }
  /* 피할 자리를 한 번 고르면 닿거나(20 안) 그쪽이 훨씬 위험해질 때까지 그대로 감 (0.1초마다 방향을 바꾸지 않게) */
  var kiteGoal = null,
    kiteS = 0;
  function kitePoint(zi, tg) {
    var r0 = kitePoint0(zi, tg),
      now = performance.now();
    if (kiteGoal && kiteGoal.zi === zi && now - kiteGoal.t < 1400) {
      var g = kiteGoal,
        gd = Math.hypot(g.x - P.x, g.y - P.y);
      if (gd > 20 && inZoneRect(g.x, g.y, zi, 26) && clearLine(P.x, P.y, g.x, g.y, PR)) {
        var T = threats(zi),
          sl = incomingShots(),
          spd = 150 * (typeof spdMul === "function" ? spdMul() : 1),
          gs = -dangerAt(T, sl, g.x, g.y, gd / spd);
        /* 새 자리가 120점 넘게 더 안전할 때만 바꿈 */
        if (!r0.p || r0.best - gs < 120) {
          var l = gd || 1;
          return { p: { x: g.x, y: g.y, dx: (g.x - P.x) / l, dy: (g.y - P.y) / l }, gain: r0.gain, here: r0.here };
        }
      }
    }
    kiteGoal = r0.p ? { x: r0.p.x, y: r0.p.y, t: now, zi: zi } : null;
    return r0;
  }
  function kitePoint0(zi, tg) {
    var T = threats(zi),
      sl = incomingShots(),
      spd = 150 * (typeof spdMul === "function" ? spdMul() : 1),
      here = dangerAt(T, sl, P.x, P.y, 0.15),
      best = null,
      bs = -1e9,
      z = zoneRect(zi),
      steps = [70, 120, 170];
    for (var a = 0; a < 16; a++) {
      var ang = (a / 16) * 6.2832,
        cx = Math.cos(ang),
        cy = Math.sin(ang);
      for (var k = 0; k < steps.length; k++) {
        var st = steps[k],
          x = P.x + cx * st,
          y = P.y + cy * st;
        if (!inZoneRect(x, y, zi, 26) || inCampXY(x, y)) continue;
        if (!clearLine(P.x, P.y, x, y, PR)) continue;
        var t = st / spd,
          sc = -dangerAt(T, sl, x, y, t);
        /* 막다른 곳(사냥터 모서리)은 몰리기 쉬움 */
        var edge = Math.min(x - z.x, z.x + z.w - x, y - z.y, z.y + z.h - y);
        if (edge < 110) sc -= (110 - edge) * 1.5;
        /* 과녁을 계속 쏠 수 있는 거리 (90~260) */
        if (tg) {
          var td = Math.hypot(tg.x - x, tg.y - y);
          if (td > 260) sc -= (td - 260) * 2;
          else if (td < 90 && tg.type !== "archer") sc -= (90 - td);
          /* 나무·벽 뒤로 숨으면 못 쏨 */
          if (!clearLine(x, y - 4, tg.x, tg.y, 1)) sc -= 120;
        }
        /* 방금 가던 방향 유지 (왔다 갔다 방지) */
        if (kiteDir) {
          var kd = cx * kiteDir.x + cy * kiteDir.y,
            fresh = performance.now() - kiteT < 800;
          sc += (fresh ? 70 : 40) * kd;
          /* 방금 가던 쪽의 반대로 휙 도는 건 정말 위험할 때만 */
          if (fresh && kd < -0.4) sc -= 90;
        }
        sc -= st * 0.05;
        if (sc > bs) {
          bs = sc;
          best = { x: x, y: y, dx: cx, dy: cy };
        }
      }
    }
    return { p: best, gain: bs + here, here: here, best: best ? -dangerAt(T, sl, best.x, best.y, Math.hypot(best.x - P.x, best.y - P.y) / spd) : 0 };
  }
  /* 위협이 가까운지: 근접 몬스터가 150 안, 궁수 몬스터 110 안, 또는 화살이 날아오는 중 */
  var kiting = false;
  /* 최근 2초 동안 잃은 체력 비율 */
  var hpLog = [];
  function hpLoss() {
    var now = performance.now();
    hpLog.push([now, P.hp]);
    while (hpLog.length && now - hpLog[0][0] > 2000) hpLog.shift();
    var mx = 0;
    for (var i = 0; i < hpLog.length; i++) mx = Math.max(mx, hpLog[i][1]);
    return (mx - P.hp) / (P.max || 1);
  }
  /* 서서 쏘면 치명타 50%(피해 5배)라 피하면서 쏘는 것보다 훨씬 셈.
     그래서 체력이 넉넉하고 붙은 놈이 2마리 이하이며 체력이 빨리 안 빠지면 제자리에서 쏜다.
     용암 특기 범위·날아오는 화살은 늘 피함 */
  var kiteUntil = 0,
    kiteCool = 0;
  function needKite(zi) {
    var now = performance.now(),
      k = needKite0(zi);
    /* 흔들림 막기: 피하기 시작하면 0.7초는 계속, 멈추면 0.4초는 다시 안 피함 (용암 장판은 늘 바로 피함) */
    if (k && !kiting && now < kiteCool && lavaDanger(P.x, P.y) <= 0) k = false;
    if (k && !kiting) kiteUntil = now + 700;
    if (!k && kiting && now < kiteUntil) k = true;
    if (!k && kiting) kiteCool = now + 400;
    return (kiting = k);
  }
  function needKite0(zi) {
    var T = threats(zi),
      loss = hpLoss(),
      /* 한 번 피하기 시작하면 조금 더 멀어질 때까지 계속 (피하기↔다가가기 반복 방지) */
      R = kiting ? 175 : 125,
      close = 0;
    if (lavaDanger(P.x, P.y) > 0) return true;
    /* 날아오는 화살: 체력이 넉넉하면 그냥 맞고 서서 쏨 (서서 쏘기 치명타 50%가 더 이득) */
    var sl = incomingShots();
    if (sl.length > 0 && (P.hp < P.max * 0.75 || loss > 0.1) && shotDanger(sl, P.x, P.y) > 0) return true;
    for (var i = 0; i < T.length; i++) if (T[i].d < (T[i].rg ? 110 : R)) close++;
    var tank = P.hp > P.max * (kiting ? 0.75 : 0.6) && close <= 2 && loss < 0.12;
    return close > 0 && !tank;
  }
  /* ===== 스킬: Q 화살 난사 · E 거대 화살(꿰뚫음) · R 폭풍 화살(사방 32발 × 3번) =====
     스킬은 서서 쏘기 치명타가 안 붙으니 기본 공격 사이사이에. 마나가 모자라면 마나 물약 */
  function inCone(dx, dy, d, rr, cos) {
    var n = 0;
    for (var j = 0; j < mobs.length; j++) {
      var r = mobs[j];
      if (r.dead || r.hide || othersHit(r) || apart(r) || (MT[r.type] && MT[r.type].boss)) continue;
      var rx = r.x - P.x,
        ry = r.y - P.y,
        rd = Math.hypot(rx, ry) || 1;
      if (rd < rr && (rx * dx + ry * dy) / (rd * d) > cos) n++;
    }
    return n;
  }
  function ringCount(r0, r1) {
    var n = 0;
    for (var j = 0; j < mobs.length; j++) {
      var r = mobs[j];
      if (r.dead || r.hide || othersHit(r) || apart(r) || (MT[r.type] && MT[r.type].boss)) continue;
      var rd = Math.hypot(r.x - P.x, r.y - P.y);
      if (rd > r0 && rd < r1) n++;
    }
    return n;
  }
  /* 네크로맨서 스킬: Q 스켈레톤 3마리(8초, 쿨 10) · E 강화(스켈레톤 있을 때) · R 거대 해골(18초, 쿨 25)
     소환수는 내가 낫으로 때린 적만 공격 → 때린 뒤에 부르면 바로 달려감 */
  function necMarked(m) {
    return typeof necMarks !== "undefined" && necMarks.indexOf(m) >= 0;
  }
  function necSkills(m, d, isBoss) {
    var c = mpc(0),
      c15 = Math.max(mpc(1), mpc(2)),
      nS = typeof necS !== "undefined" ? necS.length : 0,
      gi = typeof necG !== "undefined" && !!necG,
      near = d < 260,
      big = isBoss || (m.max > 0 && m.hp > m.max * 0.3) || ringCount(0, 300) >= 2;
    if (P.mp < c15 && P.mm > 0) drink("mp");
    if (!near) return;
    if (P.j3 && !(P.sk3 > 0) && typeof skill3 === "function" && P.mp >= c15 && big && (necMarked(m) || d < 120)) {
      skill3();
      return;
    }
    if (P.sk <= 0 && P.mp >= c && (nS === 0 || (nS && necS[0].t < 1.5)) && (necMarked(m) || d < 120 || isBoss)) {
      skill();
      return;
    }
    if (P.j2 && !(P.sk2 > 0) && typeof skill2 === "function" && P.mp >= c15 && (nS >= 2 || gi) && big && necMarked(m)) skill2();
  }
  /* 검사 스킬: Q 전 방향 베기(내 둘레 약 90, ×2) · E 광분화(8초 공격력 ×1.3 · 공속 ×1.5) · R 대지 붕괴(둘레 210, ×30 + 3초 기절) */
  function nearCount(r) {
    var n = 0;
    for (var j = 0; j < mobs.length; j++) {
      var q = mobs[j];
      if (q.dead || q.hide || othersHit(q) || apart(q)) continue;
      if (Math.hypot(q.x - P.x, q.y - P.y) < r + (typeof mobBR === "function" ? mobBR(q) - 16 : 0)) n++;
    }
    return n;
  }
  function warSkills(m, d, isBoss) {
    var c = mpc(0),
      c15 = Math.max(mpc(1), mpc(2)),
      big = isBoss || (m.max > 0 && m.hp > m.max * 0.4),
      br = typeof mobBR === "function" ? mobBR(m) - 16 : 0;
    if (P.mp < c15 && P.mm > 0) drink("mp");
    if (P.j3 && !(P.sk3 > 0) && typeof skill3 === "function" && P.mp >= c15 && (nearCount(190) >= 3 || (big && d < 170 + br))) {
      skill3();
      return;
    }
    if (P.j2 && !(P.sk2 > 0) && !(P.bz > 0) && typeof skill2 === "function" && P.mp >= c15 && d < 120 + br && (big || nearCount(120) >= 2)) {
      skill2();
      return;
    }
    if (P.sk <= 0 && P.mp >= c && (nearCount(85) >= 2 || (big && d < 80 + br))) skill();
  }
  /* ===== 마법사 · 힐러 · 암살자 · 수호기사 스킬 ===== */
  function skOK(n) {
    return n === 1 ? P.sk <= 0 : n === 2 ? P.j2 && !(P.sk2 > 0) && typeof skill2 === "function" : P.j3 && !(P.sk3 > 0) && typeof skill3 === "function";
  }
  function bigOf(m, isBoss, f) {
    return isBoss || (m.max > 0 && m.hp > m.max * f);
  }
  /* 마법사: Q 화염 폭발(가까운 적 340 안, ×7.5 광역) · E 얼음 창(앞으로 꿰뚫는 굵은 창, 약 500) · R 메테오(내 둘레 250에 12개) */
  function magSkills(m, d, dx, dy, isBoss) {
    var big = bigOf(m, isBoss, 0.3);
    if (P.mp < Math.max(mpc(1), mpc(2)) && P.mm > 0) drink("mp");
    if (skOK(3) && P.mp >= mpc(2) && (nearCount(230) >= 3 || (big && d < 220))) {
      skill3();
      return;
    }
    if (skOK(2) && P.mp >= mpc(1) && d < 480 && (big || inCone(dx, dy, d, 500, 0.95) >= 2)) {
      P.face = { x: dx / d, y: dy / d };
      skill2();
      return;
    }
    if (skOK(1) && P.mp >= mpc(0) && d < 330 && (big || ringCount(0, 330) >= 2)) skill();
  }
  /* 힐러: Q 치유의 빛(둘레 200: 나 회복 + 적 ×2.4) · E 빛의 창(가까운 적 위 ×3.5) · R 축복의 날개(공격·공속 +30%) */
  function heaSkills(m, d, isBoss) {
    var big = bigOf(m, isBoss, 0.3),
      low = P.hp < P.max * 0.6;
    if (P.mp < Math.max(mpc(1), mpc(2)) && P.mm > 0) drink("mp");
    if (skOK(1) && P.mp >= mpc(0) && (low || (d < 190 && (big || nearCount(190) >= 2)))) {
      skill();
      return;
    }
    if (skOK(3) && P.mp >= mpc(2) && !(P.hb3 > 0) && d < 200 && (big || nearCount(200) >= 2)) {
      skill3();
      return;
    }
    if (skOK(2) && P.mp >= mpc(1) && d < 300 && (big || nearCount(300) >= 2)) skill2();
  }
  /* 암살자: Q 단검 난사(사방 12개, 튕김) · E 그림자 이동(앞으로 160 돌진, 지나간 길 ×7 + 다음 공격 ×2) · R 그림자 은신(몬스터가 못 봄 + 피해 ×) */
  function assSkills(m, d, dx, dy, isBoss) {
    var big = bigOf(m, isBoss, 0.35);
    if (P.mp < Math.max(mpc(1), mpc(2)) && P.mm > 0) drink("mp");
    if (skOK(3) && P.mp >= mpc(2) && !(P.hid3 > 0) && ((big && d < 140) || P.hp < P.max * 0.35 || nearCount(150) >= 4)) {
      skill3();
      return;
    }
    /* 돌진은 과녁이 앞 160 안, 그 너머 칸이 막히지 않았을 때만 (적 무리 한가운데로 뛰어들지 않게 과녁 바로 뒤까지) */
    if (skOK(2) && P.mp >= mpc(1) && d > 50 && d < 150 && (big || nearCount(200) >= 2) && !blocked(P.x + (dx / d) * 160, P.y + (dy / d) * 160, PR)) {
      P.face = { x: dx / d, y: dy / d };
      skill2();
      return;
    }
    if (skOK(1) && P.mp >= mpc(0) && d < 160 && (big || nearCount(170) >= 2)) skill();
  }
  /* 수호기사: Q 도발(둘레 190 끌어당김 ×4) · E 방패 막기(3.5초 피해 -70% 뒤 폭발) · R 수호의 성역(10초 피해 -30% + 안의 적 피해) */
  function grdSkills(m, d, isBoss) {
    var big = bigOf(m, isBoss, 0.4),
      n = nearCount(170);
    if (P.mp < Math.max(mpc(1), mpc(2)) && P.mm > 0) drink("mp");
    if (skOK(3) && P.mp >= mpc(2) && (nearCount(220) >= 3 || (big && d < 200))) {
      skill3();
      return;
    }
    if (skOK(2) && P.mp >= mpc(1) && (n >= 2 || (big && d < 130) || P.hp < P.max * 0.5)) {
      skill2();
      return;
    }
    if (skOK(1) && P.mp >= mpc(0) && (nearCount(185) >= 2 || (big && d < 170))) skill();
  }
  function useSkills(zi, m, d, dx, dy, isBoss) {
    if (P.job === "nec" && !P.safe && !(P.stun > 0)) return necSkills(m, d, isBoss);
    if (P.job === "war" && !P.safe && !(P.stun > 0)) return warSkills(m, d, isBoss);
    if (P.safe || P.stun > 0) return;
    if (P.job === "mag") return magSkills(m, d, dx, dy, isBoss);
    if (P.job === "hea") return heaSkills(m, d, isBoss);
    if (P.job === "ass") return assSkills(m, d, dx, dy, isBoss);
    if (P.job === "grd") return grdSkills(m, d, isBoss);
    if (P.job !== "arc") return;
    var big = isBoss || (m.max > 0 && m.hp > m.max * 0.35); /* 거의 다 잡은 놈에게는 아끼기 */
    var c = mpc(0),
      c15 = Math.max(mpc(1), mpc(2)),
      res = (P.j3 && !(P.sk3 >= 3) ? c15 : 0) + (P.j2 && !(P.sk2 >= 3) ? c15 : 0); /* 곧 쓸 E·R 마나는 남김 */
    if (P.mp < Math.max(c, res) && P.mm > 0) drink("mp");
    function face() {
      P.face = { x: dx / d, y: dy / d };
    }
    /* R 폭풍 화살: 화살이 몸에서 80 떨어진 곳부터 나가므로 80~400 안에 2마리 이상이거나 큰 놈 */
    if (P.j3 && !(P.sk3 > 0) && typeof skill3 === "function" && P.mp >= mpc(2)) {
      var ring = ringCount(85, 400);
      if (ring >= 3 || (ring >= 1 && big && d > 85)) {
        face();
        skill3();
        return;
      }
    }
    /* E 거대 화살: 꿰뚫고 멀리(약 450) 가니 과녁 쪽 일직선에 */
    if (P.j2 && !(P.sk2 > 0) && typeof skill2 === "function" && P.mp >= mpc(1) && d < 430 && (big || inCone(dx, dy, d, 440, 0.97) >= 2)) {
      face();
      skill2();
      return;
    }
    /* Q 화살 난사: 가까울수록 7발이 많이 맞음, 앞쪽 무리 */
    if (P.sk <= 0 && P.mp >= c + res && (d < 170 || (isBoss && d < 300) || inCone(dx, dy, d, 380, 0.9) >= 3) && (big || inCone(dx, dy, d, 380, 0.9) >= 2)) {
      face();
      skill();
    }
  }
  function hunt(zi) {
    var now = performance.now();
    if (tgt && (tgt.dead || tgt.hp <= 0 || mobs.indexOf(tgt) < 0)) endTarget(true);
    if (tgt && othersHit(tgt) && !tgtFirstShot) endTarget(false);
    if (tgt && tgtFirstShot && now - tgtFirstShot > 25000) {
      /* 25초 넘게 못 잡음 = 아직 이른 사냥터 (가이드: 한 마리에 10초 넘으면 이르다) */
      slowMark(zi, 1);
      ban.set(tgt, now + 30000);
      tgtFirstShot = 0;
      endTarget(false);
    }
    if (tgt && now - tgtStart > 40000) {
      ban.set(tgt, now + 20000);
      endTarget(false);
    }
    var atk = attacker(zi);
    /* 지금 과녁도 나를 쫓는 중이면 바꾸지 않음 (피해가 여러 마리로 나뉘지 않게). 훨씬 가까이 붙은 놈이 있을 때만 */
    if (
      atk &&
      tgt &&
      !tgt.dead &&
      tgt.ch &&
      Math.hypot(atk.x - P.x, atk.y - P.y) > 0.5 * Math.hypot(tgt.x - P.x, tgt.y - P.y)
    )
      atk = null;
    if (atk && atk !== tgt) {
      endTarget(false);
      tgt = atk;
      tgtStart = now;
      tgtZone = zi;
    }
    if (!tgt) {
      var l = myLoot();
      if (l && chasers(250) === 0 && Math.hypot(l.x - P.x, l.y - P.y) < 350) {
        aimAt = null;
        atkHold = false;
        log("아이템 줍는 중");
        goTo(l.x, l.y - 8, 6);
        return;
      }
      tgt = pickTarget(zi);
      tgtStart = now;
      tgtZone = zi;
      if (!tgt) {
        aimAt = null;
        atkHold = false;
        log(ZL[zi].n + " 다시 생기길 기다리는 중");
        var O = zoneRect(zi);
        goTo(O.x + O.w * 0.55, O.y + O.h * 0.5, 80);
        return;
      }
    }
    var m = tgt,
      dx = m.x - P.x,
      dy = m.y - P.y,
      d = Math.hypot(dx, dy) || 1,
      los = clearLine(P.x, P.y - 4, m.x, m.y, 1),
      aj = typeof atkJob === "function" ? atkJob() : P.job,
      ranged = aj === "arc" || aj === "mag"; /* 전직 전에도 활을 들면 쏨 */
    if (!ranged) {
      /* 근접 (전직 전 · 네크로맨서 낫) */
      /* 기본 공격 사거리: 검사·네크 74 · 수호기사 84(앞쪽) · 힐러 84(둘레 원, 위아래는 납작) · 암살자 60 */
      var reach = ({ war: 56, nec: 56, grd: 64, hea: 46, ass: 44 }[P.job] || 60) + (P.job ? Math.min(30, (typeof mobBR === "function" ? mobBR(m) : 16) - 16) : 0);
      aimAt = d < 120 ? m : null;
      atkHold = d < reach;
      var pets = P.job === "nec" && ((typeof necS !== "undefined" && necS.length && necS[0].t > 1) || (typeof necG !== "undefined" && necG));
      if (pets && necMarked(m) && !P.safe && inZoneRect(P.x, P.y, zi, 0) && (needKite(zi) || P.hp < P.max * 0.5)) {
        /* 표시한 적은 소환수가 잡음 → 나는 맞지 않게 피하기 (낫 피해는 0.3배라 작음) */
        if (P.hp < P.max * 0.5) drink("hp");
        var kp = kitePoint(zi, m);
        log(ZL[zi].n + " 소환수가 싸우는 중 · 피하는 중 · Lv." + P.lv);
        atkHold = false;
        if (kp.p) {
          kiteDir = { x: kp.p.dx, y: kp.p.dy };
          kiteT = now;
          nav.path = null;
          P.tx = kp.p.x;
          P.ty = kp.p.y;
        } else stopMove();
        useSkills(zi, m, d, dx, dy);
        return;
      }
      if (pets && necMarked(m) && d < 220 && !needKite(zi)) {
        /* 표시 끝, 쫓아오지 않음: 제자리에서 기다리며 소환수가 잡게 */
        log(ZL[zi].n + " 소환수가 싸우는 중 · Lv." + P.lv);
        atkHold = d < reach;
        /* 다가가기는 260 넘을 때부터, 멈추기는 170 안 (경계에서 들락날락 안 하게) */
        if (d > 260) necWait = true;
        else if (d < 170) necWait = false;
        if (necWait) goTo(m.x, m.y, 150);
        else stopMove();
        useSkills(zi, m, d, dx, dy);
        return;
      }
      log(ZL[zi].n + " 사냥 중 · Lv." + P.lv);
      /* 붙기: 몬스터 가운데가 아니라 칼끝 거리(reach-20) 자리로 · 멈춤/다시 걷기 사이에 여유(히스테리시스)를 둬서 한 걸음마다 멈췄다 가지 않게 */
      var standD = Math.max(24, reach - 20);
      var away = ((m.vx || 0) * dx + (m.vy || 0) * dy) / d; /* 몬스터가 멀어지는 빠르기 (뒷걸음 치는 궁수 해골 등) */
      if (d > reach - 4 || P.safe || !inZoneRect(P.x, P.y, zi, 6) || (away > 8 && d > reach - 12)) meleeGo = true;
      else if (d < reach - 16 && (away <= 8 || d < reach - 24)) meleeGo = false;
      if (meleeGo) {
        if (d > 140 || !clearLine(P.x, P.y, m.x, m.y, PR)) goTo(m.x, m.y, 20);
        else {
          /* 움직이는 몬스터는 0.4초 앞 자리로 (도착해서 멈췄다 다시 가는 것 없이 같이 걸음) */
          var lead = away > 8 ? 0.4 : 0.15;
          nav.path = null;
          P.tx = m.x - (dx / d) * standD + (m.vx || 0) * lead;
          P.ty = m.y - (dy / d) * standD + (m.vy || 0) * lead;
          if (Math.hypot(P.tx - P.x, P.ty - P.y) < 8 && away <= 8) {
            meleeGo = false;
            stopMove();
          }
        }
      } else stopMove();
      if (atkHold && !tgtFirstShot) tgtFirstShot = now;
      if (P.job) {
        useSkills(zi, m, d, dx, dy);
        if (ZL[zi].lv >= 61 && d < 200) {
          if (!P.buf.at) drink("at");
          if (!P.buf.sp) drink("sp");
        }
      }
      return;
    }
    /* 궁수: 사거리 안이면 쏘면서 움직이기 (무빙샷) */
    var inside = inZoneRect(P.x, P.y, zi, 6),
      canShoot = los && d < 300 && !P.safe && inside;
    aimAt = canShoot ? m : null;
    atkHold = canShoot;
    if (canShoot && !tgtFirstShot) tgtFirstShot = now;
    var kite = !P.safe && inZoneRect(P.x, P.y, zi, 0) && needKite(zi);
    /* 카이팅 ↔ 다가가기 바로 뒤집기 방지: 피하기 시작하면 0.6초는 이어서, 끝난 뒤 0.5초는 다가가지 않고 그 자리에서 쏨 */
    if (kite && now - kiteT > 300) kiteS = now; /* 새로 피하기 시작 */
    if (!kite && kiteGoal && now - kiteS < 600 && now - kiteT < 300 && !P.safe && inZoneRect(P.x, P.y, zi, 0)) kite = true;
    var kiteCool = !kite && now - kiteT < 1100;
    if (canShoot) lastShootT = now;
    if (!canShoot && now - Math.max(tgtStart, lastShootT) > 8000) {
      /* 8초 동안 쏠 자리를 못 잡음 (울타리 너머 등) → 다른 몬스터 */
      ban.set(m, now + 30000);
      endTarget(false);
      return;
    }
    if (kite) {
      /* 위협이 가까우면 쏘는 것보다 피하는 게 먼저 (쏘는 건 움직이면서 계속) */
      var kp = kitePoint(zi, m);
      log(ZL[zi].n + " 카이팅 · Lv." + P.lv);
      if (kp.p) {
        kiteDir = { x: kp.p.dx, y: kp.p.dy };
        kiteT = now;
        nav.path = null;
        P.tx = kp.p.x;
        P.ty = kp.p.y;
      } else stopMove();
    } else if (!inside && !P.safe) {
      /* 사냥터 가장자리 밖: 안쪽으로 (밖에서는 공격이 막힘) */
      var zr = zoneRect(zi),
        ix = Math.max(zr.x + 40, Math.min(zr.x + zr.w - 40, P.x)),
        iy = Math.max(zr.y + 40, Math.min(zr.y + zr.h - 40, P.y));
      log("사냥터 안쪽으로 들어가는 중");
      goTo(ix, iy, 10);
    } else if (!canShoot && kiteCool && d < 420) {
      log(ZL[zi].n + " 사냥 중 · Lv." + P.lv);
      stopMove();
    } else if (!canShoot) {
      log(ZL[zi].n + "에게 다가가는 중");
      /* 가까운데 나무·벽에 가려 못 쏘면 더 붙어서 각을 만든다 */
      goTo(m.x, m.y, d < 300 && !los ? 16 : 60);
      if (nav.noPath) {
        /* 길이 없는 곳의 몬스터 */
        ban.set(m, now + 30000);
        endTarget(false);
      }
    } else if (d > 250) {
      kiteDir = null;
      log(ZL[zi].n + " 사냥 중 · Lv." + P.lv);
      goTo(m.x, m.y, 200);
    } else {
      log(ZL[zi].n + " 사냥 중 · Lv." + P.lv);
      stopMove();
    }
    if (canShoot) useSkills(zi, m, d, dx, dy);
    /* 공격력·공속 물약 (고블린 숲 Lv.61부터 상시) */
    if (ZL[zi].lv >= 61 && canShoot) {
      if (!P.buf.at) drink("at");
      if (!P.buf.sp) drink("sp");
    }
  }

  /* ===== 다른 곳으로 이동 =====
     돌아가기: 가장 가까운 "귀환" 포탈을 차례로 (사냥터 → 입구 방/제단 → 차원의 유적 → 광장)
     가기: 광장 여행 안내인 → (용암 제단 · 산/바다/섬 입구 방이면) 그 사냥터 이름의 차원문 */
  function homePortal() {
    var b = null,
      bd = 3000,
      cz = curZone(),
      hb = curHub(),
      area = cz >= 0 ? ZL[cz].r : hb ? HUBS[hb].r : null; /* 지금 있는 곳 안의 포탈만 (옆 사냥터 포탈은 벽 너머) */
    PORTALS.forEach(function (p) {
      if (area && !inRect(p.x, p.y, { x: area.x - 40, y: area.y - 40, w: area.w + 80, h: area.h + 80 })) return;
      if (!p.to || p.off) return;
      if (p.t !== "귀환" && p.t !== "나가기" && !/광장/.test(p.to[2] || "")) return;
      if (/결투|대기실/.test((p.l || "") + (p.to[2] || ""))) return;
      var d = Math.hypot(p.x - P.x, p.y - P.y);
      if (d < bd) {
        bd = d;
        b = p;
      }
    });
    return b;
  }
  /* 포탈 p로 걸어가서 들어가기 (그 포탈 앞에서만 누름) */
  function usePortalP(p) {
    if (!p) return;
    if (nearPortal && (nearPortal === p || (nearPortal.to && p.to && nearPortal.to[2] === p.to[2] && Math.hypot(nearPortal.x - p.x, nearPortal.y - p.y) < 40))) {
      stopMove();
      press("ptbtn");
      wait(700);
      return;
    }
    goTo(p.x, p.y, 16);
  }
  var lostT = 0;
  function goPlaza() {
    atkHold = false;
    aimAt = null;
    var p = homePortal();
    log("마을 광장으로 가는 중" + (p && p.to ? " (" + p.to[2] + ")" : ""));
    if (!p) {
      /* 길을 잃음: 30초 넘으면 마을 귀환 (게임에 있는 기능이 있으면) */
      if (!lostT) lostT = performance.now();
      return;
    }
    lostT = 0;
    usePortalP(p);
  }
  function travelTo(zi) {
    atkHold = false;
    aimAt = null;
    var z = ZL[zi];
    if ((z.hub === "lava" && inLavaHub()) || (z.hub !== "plaza" && z.hub !== "lava" && curHub() === z.hub)) {
      log(z.n + " 차원문으로 가는 중");
      return usePortalP(gateOf(z));
    }
    if (!inPlaza()) return goPlaza();
    log(ZDEST[z.zd].n + "(으)로 가는 중 (여행 안내인)");
    if (!nearTravel) {
      goTo(900, 2240, 30);
      return;
    }
    stopMove();
    if (!shown("travel")) {
      press("trbtn");
      wait(300);
      return;
    }
    press(document.querySelector('#tbody .ent[data-i="' + z.zd + '"]'));
    wait(800);
  }

  /* ===== 퀘스트 (반복 퀘스트를 항상: 사냥터 레벨에서 한 번 깨면 1레벨) ===== */
  /* 퀘스트 (2026.12.22부터 한 번에 하나만 받음: P.qon = 맡은 퀘스트, 처치 수는 맡은 것만 셈)
     → 사냥하는 사냥터의 퀘스트를 안 맡았으면 받으러 가고, 다 잡으면 완료 + 다음 퀘스트 바로 수락 */
  function qNewSys() {
    return typeof qOnSet === "function" || typeof P.qon === "string";
  }
  var qTakeBan = {};
  function questReady(zi) {
    var k = QK(zi);
    if (!k) return false;
    var q = QD[k].list[qIdx(k)];
    if (qNewSys() && P.qon !== k) {
      /* 아직 안 맡음 → 받으러 (실패하면 2분 쉼) */
      return !QD[k].off && !(qTakeBan[k] > performance.now()) && zi === targetZone();
    }
    return q && qKills(k) >= q.n;
  }
  var qTry = { k: null, t: 0 };
  /* NPC 옆 설 자리: 펫 조련사(PTM)가 옆에 있으면 게임이 더 가까운 쪽과 대화하게 해서, 조련사 반대쪽에 섬 */
  function npcStand(npc) {
    var c = [];
    for (var a = 0; a < 8; a++) c.push({ x: npc.x + Math.cos((a / 8) * 6.283) * 34, y: npc.y + Math.sin((a / 8) * 6.283) * 34 });
    c.unshift({ x: npc.x, y: npc.y + 34 });
    var pt = typeof PTM !== "undefined" && PTM ? PTM : [],
      best = null,
      bs = -1e9;
    c.forEach(function (q, i) {
      if (typeof blocked === "function" && blocked(q.x, q.y)) return;
      var sc = (i === 0 ? 5 : 0) - Math.hypot(q.x - P.x, q.y - P.y) * 0.01;
      pt.forEach(function (p) {
        var dp = Math.hypot(q.x - p.x, q.y - p.y);
        if (dp < 70) sc -= dp <= 34 ? 100 : 30; /* 조련사가 NPC보다 가깝거나 비슷하면 안 됨 */
        sc += Math.min(dp, 150) * 0.1;
      });
      if (sc > bs) {
        bs = sc;
        best = q;
      }
    });
    return best || { x: npc.x, y: npc.y + 30 };
  }
  function doQuest(zi) {
    var k = QK(zi),
      npc = NPCS.filter(function (n) {
        return n.k === k;
      })[0],
      take = qNewSys() && P.qon !== k;
    atkHold = false;
    aimAt = null;
    log(take ? "퀘스트 받으러 가는 중" : "퀘스트 완료하러 가는 중");
    if (!npc) {
      qTakeBan[k] = performance.now() + 120000;
      return;
    }
    if (qTry.k !== k) qTry = { k: k, t: performance.now() };
    if (performance.now() - qTry.t > 40000) {
      /* 40초 넘게 못 함 (NPC에게 못 감 등) → 2분 뒤에 다시 */
      qTakeBan[k] = performance.now() + 120000;
      qTry = { k: null, t: 0 };
      return;
    }
    if (!(nearNpc && qctx === k)) {
      var sp = npcStand(npc);
      if (Math.hypot(P.x - sp.x, P.y - sp.y) > 12) goTo(sp.x, sp.y, 8);
      else {
        /* 섰는데도 대화가 안 됨 → NPC 쪽으로 조금 */
        nav.path = null;
        P.tx = P.x + (npc.x - P.x) * 0.5;
        P.ty = P.y + (npc.y - P.y) * 0.5;
      }
      return;
    }
    stopMove();
    var qt = $id("qtalk"),
      talk = qt && qt.style.display === "block";
    if (talk) {
      /* 수락/바꾸기 */
      if (press("qtyes")) log("퀘스트 받음");
      qTry = { k: null, t: 0 };
      wait(400);
      return;
    }
    if (!shown("quest")) {
      press("npcbtn");
      wait(300);
      return;
    }
    if (P.qon === k && press("qdone")) {
      log("퀘스트 완료!");
      wait(500); /* 게임이 다음 퀘스트 수락 창을 띄움 → 다음 차례에 수락 */
      return;
    }
    $id("quest").style.display = "none";
    qTry = { k: null, t: 0 };
    wait(400);
  }

  /* ===== 게임 확인 창(askYes): 봇이 연 것만 "예" ===== */
  var askMine = 0;
  function askOpen() {
    var w = $id("ask");
    return w && w.style.display === "flex";
  }
  function askYesNow() {
    if (askOpen() && performance.now() - askMine < 4000) {
      press("asky");
      askMine = 0;
      return true;
    }
    return false;
  }

  /* ===== 마을 일 (전직 · 2차 스킬 · 궁극기 · 강화 · 물약) ===== */
  var smTries = 0,
    smKey = "";
  function atJob(what) {
    if (!nearJob) {
      goTo(JOBX, JOBY + 30, 40);
      return false;
    }
    stopMove();
    if (!shown("job")) {
      press("jobbtn");
      wait(300);
      return false;
    }
    if (typeof renderJob === "function") renderJob();
    return true;
  }
  function doTown(job) {
    atkHold = false;
    aimAt = null;
    if (job === "job") {
      log(JOBNM[PREF_JOB] + "(으)로 전직하러 가는 중");
      if (!atJob()) return;
      var b = document.querySelector('#jbody .jb[data-j="' + PREF_JOB + '"]');
      if (b) {
        askMine = performance.now();
        b.click(); /* 확인 창이 뜨면 다음 차례에 "예" */
        wait(300);
        if (typeof askYes !== "function") {
          $id("job").style.display = "none";
        }
        return;
      }
      if (P.job) {
        log(JOBNM[P.job] + " 전직 완료!");
        paint();
      }
      $id("job").style.display = "none";
      wait(500);
      return;
    }
    if (job === "j2" || job === "j3") {
      var nm = { nec: ["2차 스킬(스켈레톤 강화)", "궁극기(거대 해골)"], war: ["2차 스킬(광분화)", "궁극기(대지 붕괴)"], arc: ["2차 스킬(거대 화살)", "궁극기(폭풍 화살)"], mag: ["2차 스킬(얼음 창)", "궁극기(메테오)"], hea: ["2차 스킬(빛의 창)", "궁극기(축복의 날개)"], ass: ["2차 스킬(그림자 이동)", "궁극기(그림자 은신)"], grd: ["2차 스킬(방패 막기)", "궁극기(수호의 성역)"] }[JOBK()][job === "j2" ? 0 : 1];
      log(nm + " 배우러 가는 중");
      if (!atJob()) return;
      var lb = document.querySelector(job === "j2" ? "#jbody [data-j2]" : "#jbody [data-j3]");
      if (lb && !lb.disabled) {
        askMine = performance.now();
        lb.click();
        wait(300);
        return;
      }
      if ((job === "j2" && P.j2) || (job === "j3" && P.j3)) log(nm + " 배움!");
      $id("job").style.display = "none";
      townCD = Math.max(townCD, performance.now() + 20000);
      wait(500);
      return;
    }
    if (job === "smith") {
      var pl = enhPlan();
      log("대장간에서 " + (pl ? ITEMS[pl.id].n + " 강화 (+" + pl.n + ")" : "강화"));
      if (!nearSmith) return goTo(SMX, SMY + 30, 40);
      stopMove();
      if (smBusy) return;
      if (pl) smSel = pl.slot;
      /* 강화 축복 주문서: +7부터 (+9·+10은 +10% 먼저) */
      if ((typeof SM_SCR !== "undefined") && pl) {
        var s10 = P.inv.sm_scr10 | 0,
          s5 = P.inv.sm_scr5 | 0;
        SM_SCR = pl.n >= 9 && s10 ? 10 : pl.n >= 7 && s5 ? 5 : pl.n >= 7 && s10 ? 10 : 0;
      }
      var key = pl ? pl.id + "+" + pl.n : "";
      if (key !== smKey) {
        smKey = key;
        smTries = 0;
      }
      if (!shown("smith")) {
        press("smbtn");
        wait(300);
        return;
      }
      if (typeof renderSmith === "function") renderSmith();
      if (!pl || smTries >= 12 || !press("smgo")) {
        smTries = 0;
        $id("smith").style.display = "none";
        townCD = performance.now() + 5 * 60000;
        return;
      }
      smTries++;
      wait(1900);
      return;
    }
    if (job === "bow") {
      var bw = shopBow();
      log("상점에서 무기 사는 중");
      if (nearShop !== "w") return goTo(SHOPX, SHOPY + 30, 40);
      stopMove();
      if (!shown("shop")) {
        press("shopbtn");
        wait(300);
        return;
      }
      if (!bw || !press(document.querySelector('#items button[data-id="' + bw + '"]'))) {
        shop.style.display = "none";
        townCD = performance.now() + 5 * 60000;
        return;
      }
      lastEq = 0;
      shop.style.display = "none";
      wait(300);
      return;
    }
    if (job === "buy") {
      log("물약 사는 중");
      if (nearShop !== "pot") return goTo(POTX, POTY + 30, 40);
      stopMove();
      if (!shown("shop")) {
        press("shopbtn");
        shopping = true;
        wait(300);
        return;
      }
      shopping = true;
      var L = buyList();
      if (!L.length || !press(document.querySelector('#items button[data-id="' + L[0][0] + '"]'))) {
        shopping = false;
        shop.style.display = "none";
        townCD = performance.now() + 3 * 60000;
        fixPotSlots();
        return;
      }
      wait(150);
    }
  }

  /* ===== 보스 =====
     킹 슬라임(Lv.60) · 고블린 족장(120) · 해골 왕(180) · 룬 골렘(240) · 용암 드래곤(400) · 서리 거인왕(750) · 크라켄(1000) · 천상의 수호룡(1250)
     - 자동: 살아 있고, 혼자 5분 안에 잡을 만큼 세고(내 DPS 어림), 한 방에 죽지 않을 체력이면 감. 보스에서 죽으면 30분 쉼
     - 고르기(보스 지정): 위 조건과 상관없이 살아 있으면 감. 죽어 있으면 그동안 사냥하다가 다시 생기면 감
     - 입장 재료(용암 드래곤 성화 열쇠 4종 · 산·바다 보스 재료 6종 · 수호룡 제단 재료 6종)가 있어야 감 (재료는 게임이 입장할 때 씀)
     - 싸우기: 보스에게서 230~300 떨어져 서서 쏨(치명타). 게임의 보스 위험 구역 목록(BHZ: 바닥 경고·날아오는 것)과
       보스 몸·공격 준비 동작을 보고 위험하면 가장 안전한 쪽으로 비킴. 드래곤 알·졸개가 있으면 먼저 */
  var BOSSES = [];
  function buildBosses() {
    BOSSES = [];
    Object.keys(MT).forEach(function (t) {
      var T = MT[t];
      if (!T.boss || t === "duelp") return;
      var p = null;
      for (var i = 0; i < PORTALS.length; i++) if (PORTALS[i].bt === t) p = PORTALS[i];
      if (!p && t !== "ldr") return;
      BOSSES.push({ t: t, n: (T.name || t).split(" · ")[0], lv: T.lv, p: p });
    });
    BOSSES.sort(function (a, b) {
      return a.lv - b.lv;
    });
  }
  function bossByT(t) {
    for (var i = 0; i < BOSSES.length; i++) if (BOSSES[i].t === t) return BOSSES[i];
    return null;
  }
  function bossMob(t, any) {
    for (var i = 0; i < mobs.length; i++) {
      var m = mobs[i];
      if (m.type === t && !m.dead && (any || !m.hide) && m.hp > 0) return m;
    }
    return null;
  }
  function bossAlive(t) {
    if (typeof netBossDead === "function" && netBossDead(t)) return null;
    return bossMob(t, true);
  }
  function bossRoom(t) {
    return SZ[MT[t].z];
  }
  function inBossRoom(t) {
    if (t === "ldr") return typeof lzInRoom === "function" && lzInRoom(P.x, P.y);
    var r = bossRoom(t);
    return !!r && inRect(P.x, P.y, r);
  }
  function curBossRoom() {
    for (var i = 0; i < BOSSES.length; i++) if (inBossRoom(BOSSES[i].t)) return BOSSES[i];
    return null;
  }
  /* 입장 재료 */
  function bossKeysOk(B) {
    if (B.t === "ldr") return (typeof LZ !== "undefined" && LZ.gate && LZ.gate.open) || (typeof lzMissing === "function" && !lzMissing().length);
    var p = B.p;
    if (!p) return false;
    if (p.off || (p.need && P.lv < p.need)) return false;
    if (p.sdk) return (typeof SD_PASS !== "undefined" && SD_PASS) || (typeof sdMissing === "function" && !sdMissing().length);
    if (p.dfk && typeof DFAZ !== "undefined") {
      var A = DFAZ[p.dfk];
      if (!A) return false;
      if (A.pass) return true;
      var nd = typeof DFB_NEED !== "undefined" ? DFB_NEED : 2;
      return A.need.every(function (k) {
        return (P.inv[k] | 0) >= nd;
      });
    }
    return true;
  }
  /* 내 피해 어림 (초당): 기본 공격(서서 쏘기 치명타 반쯤) + 스킬 조금 */
  function myDps() {
    if (P.job === "war" && typeof baseDmg === "function") {
      var wb = baseDmg(),
        j3c = typeof J3_CD !== "undefined" ? J3_CD : 30;
      return (wb / 0.73 + (2 * wb) / 5 + (P.j3 ? (30 * wb) / j3c : 0)) * (P.j2 ? 1.15 : 1);
    }
    if (JOBK() === "nec" && P.job === "nec" && typeof baseDmg === "function") {
      var b = baseDmg(),
        e = P.j2 ? 1.25 : 1;
      return b * 0.3 / 0.55 + (3 * b * 1.1 * e) / 0.8 * 0.75 + (P.j3 ? (b * 4.5 * e) / 1.4 * 0.7 : 0);
    }
    if (P.job && P.job !== "arc" && typeof baseDmg === "function" && typeof CLS !== "undefined" && CLS[P.job]) {
      /* 마법사·힐러·암살자·수호기사: 기본 공격 + 스킬 어림 (힐러·수호기사·검사 범위 공격은 여러 마리에) */
      var C = CLS[P.job],
        bd = (8.5 + atkB() + (typeof lvAtk === "function" ? lvAtk() : 0) + (typeof stAtk === "function" ? stAtk() : 0)) * atkMul() * C.dm;
      return (bd / C.cd) * ({ mag: 1.35, hea: 1.1, ass: 1.25, grd: 1.0 }[P.job] || 1) * (P.j3 ? 1.6 : P.j2 ? 1.35 : 1.15);
    }
    var shot = (8.5 + atkB() + (typeof lvAtk === "function" ? lvAtk() : 0)) * atkMul() * (CLS && CLS.arc ? CLS.arc.dm : 0.83);
    var cd = CLS && CLS.arc ? CLS.arc.cd : 0.42;
    return (shot * 2.2) / cd * (P.j3 ? 1.5 : P.j2 ? 1.3 : 1.15);
  }
  function bossHit(t) {
    var T = MT[t],
      k = typeof DEF_K_BOSS !== "undefined" ? DEF_K_BOSS : 6;
    return (T.dmg * 1.4 * 100) / (100 + defTot() * k);
  }
  var bossBan = {}; /* 보스 → 다시 시도할 시각 (죽었을 때) */
  var bossDeaths = {}; /* 보스 → 죽은 시각들 */
  function bossTooHard(t) {
    var a = (bossDeaths[t] || []).filter(function (x) {
      return performance.now() - x < 15 * 60000;
    });
    bossDeaths[t] = a;
    return a.length >= 3; /* 15분에 3번 죽으면 잠시 포기 */
  }
  function bossOk(B, forced) {
    if (!P.job) return false;
    /* 보스방 안이어도 보스가 없으면(이미 잡음 · 재등장 기다림) 줍을 전리품이 있을 때만 → 없으면 나감 (방 입구에서 들락날락 방지) */
    var inR = inBossRoom(B.t);
    if (!bossAlive(B.t) && !(inR && (bossMob(B.t, true) || myLoot()))) return false;
    if (!inR && !bossKeysOk(B)) return false;
    if (forced) return !bossTooHard(B.t);
    if (!CFG.boss) return false;
    if (bossBan[B.t] && performance.now() < bossBan[B.t]) return false;
    var m = bossMob(B.t),
      hp = m ? m.hp : MT[B.t].hp;
    if (B.t !== "ldr" && P.lv < B.lv - 30) return false;
    return hp / myDps() < 300 && P.max > bossHit(B.t) * 3;
  }
  /* ===== 보스 입장 재료 파밍 =====
     천상의 수호룡 = 천공의 섬 6곳 셋째 재료(_m3) 2개씩 · 서리 거인왕/크라켄 = 산/바다 6곳 셋째 재료 2개씩 (필드 몬스터 5%)
     용암 드래곤 = 킹 슬라임 왕관 · 고블린 족장 투구 · 해골 왕 해골 · 룬 골렘 수정 (보스 전리품)
     모자란 재료 → 게임 드랍표(DROPS)에서 나오는 몬스터 → 그 사냥터에서 사냥 (보스에게서 나오면 그 보스) */
  var dropSrc = null,
    dropN = -1;
  function dropsOf(k) {
    if (typeof DROPS === "undefined") return [];
    var n = Object.keys(DROPS).length;
    if (!dropSrc || n !== dropN) {
      dropSrc = {};
      dropN = n;
      for (var t in DROPS)
        (DROPS[t] || []).forEach(function (d) {
          if (!d || !d[0]) return;
          var a = (dropSrc[d[0]] = dropSrc[d[0]] || []);
          if (!a.some(function (x) { return x.t === t; })) a.push({ t: t, c: +d[1] || 0 });
        });
    }
    return dropSrc[k] || [];
  }
  /* 보스에 들어가는 데 필요한 재료 [{k, n}] (이미 열려 있으면 없음) */
  function bossNeeds(B) {
    try {
      if (B.t === "ldr") {
        if (typeof LZ === "undefined" || (LZ.gate && LZ.gate.open) || (LZ.flame && LZ.flame.lit) || typeof LZ_KEYS === "undefined") return [];
        return LZ_KEYS.map(function (k) { return { k: k, n: 1 }; });
      }
      var p = B.p;
      if (!p) return [];
      if (p.sdk && typeof SDK !== "undefined") {
        if (typeof SD_PASS !== "undefined" && SD_PASS) return [];
        var sn = typeof SD_NEED !== "undefined" ? SD_NEED : 2;
        return SDK.map(function (k) { return { k: k, n: sn }; });
      }
      if (p.dfk && typeof DFAZ !== "undefined" && DFAZ[p.dfk]) {
        var A = DFAZ[p.dfk];
        if (A.pass) return [];
        var dn = typeof DFB_NEED !== "undefined" ? DFB_NEED : 2;
        return A.need.map(function (k) { return { k: k, n: dn }; });
      }
    } catch (e) {}
    return [];
  }
  /* 재료를 모을 보스: 고른 보스 하나, 또는 자동이면 이길 만한 보스들 (센 보스부터) */
  function bossStrong(B) {
    if (!P.job) return false;
    if (B.t !== "ldr" && P.lv < B.lv - 30) return false;
    if (B.p && B.p.need && P.lv < B.p.need) return false;
    return MT[B.t].hp / myDps() < 300 && P.max > bossHit(B.t) * 3;
  }
  function farmGoals() {
    if (!CFG.farm || !P.job) return [];
    var sel = CFG.target || "auto";
    if (sel.indexOf("b:") === 0) {
      var B = bossByT(sel.slice(2));
      return B && !bossTooHard(B.t) && !(B.p && B.p.need && P.lv < B.p.need) ? [B] : [];
    }
    if (sel !== "auto" || !CFG.boss) return [];
    var g = [];
    for (var i = BOSSES.length - 1; i >= 0; i--) if (!(bossBan[BOSSES[i].t] > performance.now()) && bossStrong(BOSSES[i])) g.push(BOSSES[i]);
    return g;
  }
  /* 모으는 중인 재료는 대장간에서 쓰지 않음 */
  function keepFor(k) {
    var n = 0;
    farmGoals().forEach(function (B) {
      bossNeeds(B).forEach(function (x) {
        if (x.k === k) n = Math.max(n, x.n);
      });
    });
    return n;
  }
  var farmBan = {},
    farmCache = { at: 0, v: null },
    farmNow = null;
  function farmPlan() {
    var now = performance.now();
    if (!farmCache) farmCache = { at: 0, v: null }; /* 모듈 줄보다 먼저 불릴 때 */
    if (!farmBan) farmBan = {};
    if (now - farmCache.at < 1000) return farmCache.v;
    farmCache.at = now;
    var best = null;
    farmGoals().some(function (B) {
      var miss = bossNeeds(B).filter(function (x) {
        return (P.inv[x.k] | 0) < x.n;
      });
      if (!miss.length) return false;
      /* 모자란 재료마다 나오는 곳: 들어갈 수 있는 사냥터 (같은 사냥터면 지금 있는 곳 먼저) · 아니면 보스 */
      var cz = curZone();
      miss.forEach(function (x) {
        dropsOf(x.k).forEach(function (src) {
          if (src.t === B.t) return;
          var zi = -1;
          for (var i = 0; i < ZL.length; i++) if (ZL[i].t === src.t && zoneOpen(ZL[i]) && P.lv >= (ZL[i].need || 0)) zi = i;
          var SB = zi < 0 ? bossByT(src.t) : null;
          if (zi < 0 && (!SB || !bossAlive(SB.t))) return; /* 보스에게서 나오는 재료는 그 보스가 살아 있을 때만 (아니면 다른 재료의 보스) */
          if (zi >= 0 && farmBan[zi] > now) return;
          var sc = src.c * 100 + (zi >= 0 && zi === cz ? 50 : 0) + (zi >= 0 ? 0 : -20) - ((P.inv[x.k] | 0) / x.n) * 10;
          if (!best || sc > best.sc) best = { zi: zi, B: SB, k: x.k, n: x.n, goal: B, sc: sc, miss: miss };
        });
      });
      return !!best;
    });
    /* 파밍 사냥터에서 10분 안에 2번 죽으면 20분 쉼 */
    if (best && best.zi >= 0) {
      var dl = (deaths[best.zi] || []).filter(function (t) {
        return now - t < 10 * 60000;
      });
      if (dl.length >= 2) {
        farmBan[best.zi] = now + 20 * 60000;
        deaths[best.zi] = [];
        console.warn("[궁수 자동] 파밍 쉼: " + ZL[best.zi].n + " (10분 안에 2번 죽음)");
        best = null;
      }
    }
    farmCache.v = farmNow = best;
    return best;
  }
  function farmTxt() {
    var f = farmNow;
    if (!f) return "";
    var x = { k: f.k, n: f.n };
    return " · " + f.goal.n + " 재료: " + ((ITEMS[x.k] && ITEMS[x.k].n) || x.k) + " " + (P.inv[x.k] | 0) + "/" + x.n + (f.miss.length > 1 ? " (모자란 재료 " + f.miss.length + "종)" : "");
  }

  /* 지금 잡으러 갈 보스 */
  function wantBoss() {
    var sel = CFG.target || "auto";
    if (sel.indexOf("b:") === 0) {
      var B = bossByT(sel.slice(2));
      if (B && bossOk(B, true)) return B;
      /* 입장 재료가 보스에게서 나오면(용암 드래곤 열쇠) 그 보스부터 */
      var fb = farmPlan();
      return fb && fb.B && bossOk(fb.B, true) ? fb.B : null;
    }
    if (sel !== "auto") return null;
    var here = curBossRoom();
    if (here && bossAlive(here.t)) return here;
    for (var i = BOSSES.length - 1; i >= 0; i--) if (bossOk(BOSSES[i], false)) return BOSSES[i];
    return null;
  }

  /* --- 보스 위험 구역 --- */
  function hzCircle(x, y, cx, cy, r) {
    return typeof inEll === "function" ? inEll(x, y + 12, cx, cy, r, r * 0.6) : Math.hypot(x - cx, y - cy) < r;
  }
  function projDanger(x, y, px, py, vx, vy, life, R) {
    var v = Math.hypot(vx, vy) || 1,
      ux = vx / v,
      uy = vy / v,
      rx = x - px,
      ry = y - py,
      along = rx * ux + ry * uy;
    if (Math.hypot(rx, ry) < R) return 1;
    if (along < 0 || along > v * Math.min(1.2, life)) return 0;
    return Math.abs(rx * uy - ry * ux) < R ? 1 : 0;
  }
  function bossHz(B, m, x, y) {
    var dz = 0,
      M = 30; /* 여유 */
    if (typeof BHZ !== "undefined")
      for (var nm in BHZ) {
        if (BHZ[nm][0] !== B.t) continue;
        var arr;
        try {
          arr = BHZ[nm][1]();
        } catch (e) {
          arr = null;
        }
        if (!arr || !arr.length) continue;
        for (var i = 0; i < arr.length; i++) {
          var h = arr[i];
          if (!h || h.done) continue;
          var hit = 0;
          if (nm === "sdZ" && typeof sdHzIn === "function") {
            if (h.t > -(h.A || 0.3)) hit = sdHzIn(h, x, y) || (h.k === "c" && hzCircle(x, y, h.x, h.y, h.r + M)) ? 1 : 0;
          } else if (nm.indexOf("dfbZ_") === 0 && typeof dfbHzIn === "function" && typeof DFA !== "undefined") {
            var A = null;
            DFA.forEach(function (q) {
              if ("dfbZ_" + q.k === nm) A = q;
            });
            if (A && h.t > -(h.A || 0.3)) hit = dfbHzIn(A, h, x, y) || ((h.k === "c" || h.k === "m") && hzCircle(x, y, h.x, h.y, h.r + M)) ? 1 : 0;
          } else if (nm === "skB") hit = hzCircle(x, y, h.tx, h.ty, (h.R || 40) + M) ? 1 : 0;
          else if (nm === "lkE") hit = hzCircle(x, y, h.x, h.y, (h.R || 46) + M) ? 1 : 0;
          else if (nm === "quakes") hit = h.t > 0 && hzCircle(x, y, h.x, h.y, 46 + M) ? 1 : 0;
          else if (nm === "lzB") hit = Math.hypot(x - h.x, y - h.y) < ((typeof LZ_CFG !== "undefined" && LZ_CFG.blastR) || 85) + M ? 1 : 0;
          else if (nm === "lkS") hit = projDanger(x, y, h.x, h.y + 60, h.vx, h.vy, h.t, 34);
          else if (nm === "gw") {
            if (h.t < 0) continue;
            var gx = h.ox + Math.cos(h.a) * h.d,
              gy = h.oy + Math.sin(h.a) * h.d * 0.62;
            hit = projDanger(x, y, gx, gy, Math.cos(h.a) * h.sp, Math.sin(h.a) * h.sp * 0.62, 0.8, 50);
          } else if (nm === "gbAxes") {
            var s = h.back ? -1 : 1;
            hit = projDanger(x, y, h.x, h.y + 50, Math.cos(h.a) * h.sp * s, Math.sin(h.a) * h.sp * s, 0.8, 50);
          } else if (nm === "gbWaves") hit = 0; /* 함성 피해는 터지는 순간 한 번(게임 bHitAll) → 퍼지는 음파는 그림뿐 (예전엔 이걸 피하느라 근접 직업이 못 붙었음) */
          if (hit) dz += 5000;
        }
      }
    /* 고블린 족장 전쟁의 함성 준비(r0, 아직 안 터짐): 둘레 250 납작한 타원 */
    var gbk = m.type === "gbk";
    if (gbk && m.st === "r0" && !m.done) {
      var RR = (typeof GB_RR !== "undefined" ? GB_RR : 250) + M;
      if (hzCircle(x, y, m.x, m.y + 10, RR)) dz += 5000;
    }
    /* 고블린 족장 내려찍기 준비(c0): 앞쪽 부채꼴만 */
    if (gbk && m.st === "c0" && typeof gbInCone === "function") {
      var ox = x - m.x,
        oy = y - m.y,
        ol = Math.hypot(ox, oy) || 1;
      if (gbInCone(m, x, y + 8) || gbInCone(m, x + (ox / ol) * 30, y + 8 + (oy / ol) * 30) || gbInCone(m, x - (ox / ol) * 30, y + 8 - (oy / ol) * 30)) dz += 5000;
    }
    /* 고블린 족장 돌진 준비(d0): 겨눈 직선 위만 */
    if (gbk && m.st === "d0" && m.ca !== undefined) {
      var L = Math.max(60, m.dd || 400),
        cx = Math.cos(m.ca),
        cy = Math.sin(m.ca),
        px = x - m.x,
        py = y - m.y,
        tt = Math.max(0, Math.min(L, px * cx + py * cy)),
        sd = Math.hypot(px - cx * tt, py - cy * tt);
      if (sd < (m.r || 30) + 14 + 18 + M) dz += 5000;
    }
    /* 보스 몸·준비 동작 */
    var bd = Math.hypot(x - m.x, y - m.y),
      br = (m.r || 30) + 70;
    if (bd < br && !hzNoBody) dz += 4000;
    var st = String(m.st || "idle");
    if (!gbk && !/^(idle|chase|rec|walk|move)$/.test(st) && bd < 200 + (m.r || 30)) dz += 1500; /* 고블린 족장은 위에서 공격마다 정확히 */
    /* 돌진: 보스가 빠르게 움직이는 쪽 앞 */
    var sp = Math.hypot(m.vx || 0, m.vy || 0);
    if (sp > 160) dz += 3000 * projDanger(x, y, m.x, m.y, m.vx, m.vy, 1.2, (m.r || 30) + 40);
    /* 일반 화살·탄 */
    if (typeof shots !== "undefined")
      for (var j = 0; j < shots.length; j++) {
        var q = shots[j];
        if (q && q.t > 0 && (q.vx || q.vy)) dz += 2000 * projDanger(x, y, q.x, q.y, q.vx, q.vy, q.t, 30);
      }
    return dz;
  }
  function bossTarget(B, m) {
    /* 드래곤 알(30초 안에 깨야 함) → 나를 쫓는 졸개 → 보스 */
    var best = null,
      bd = 1e9;
    for (var i = 0; i < mobs.length; i++) {
      var q = mobs[i];
      if (q === m || q.dead || q.hide || q.hp <= 0 || !MT[q.type]) continue;
      if (!inBossRoom(B.t) || Math.hypot(q.x - P.x, q.y - P.y) > 420) continue;
      var egg = q.type === "ldegg",
        minion = MT[q.type].nor || q.type === "skmin" || q.type === "gbmin" || q.type === "ldbaby";
      if (!egg && !(minion && (q.ch || Math.hypot(q.x - P.x, q.y - P.y) < 200))) continue;
      var sc = Math.hypot(q.x - P.x, q.y - P.y) - (egg ? 1000 : 0);
      if (sc < bd) {
        bd = sc;
        best = q;
      }
    }
    return best || m;
  }
  var bossRetreat = false,
    hzNoBody = false;
  function bossFight(B, m) {
    var tg = bossTarget(B, m),
      dx = tg.x - P.x,
      dy = tg.y - P.y,
      d = Math.hypot(dx, dy) || 1,
      room = B.t === "ldr" ? null : bossRoom(B.t),
      LO = 230,
      HI = 295;
    /* 물약: 보스전은 공격력·공속 늘, 체력 60% 아래 체력 물약 */
    if (!P.buf.at) drink("at");
    if (!P.buf.sp) drink("sp");
    if (P.hp < P.max * 0.6) drink("hp");
    if (P.hp < P.max * 0.3 && !potReady("hp")) bossRetreat = true;
    if (P.hp > P.max * 0.7) bossRetreat = false;
    if (bossRetreat) {
      LO = 360;
      HI = 600;
    }
    /* 네크로맨서: 표시(낫으로 한 대)가 없으면 붙어서 때리고, 있으면 물러나 소환수에게 맡김 */
    /* 검사: 늘 붙어서 (물러날 때만 떨어짐) */
    var nec = P.job === "nec",
      war = P.job === "war" || P.job === "grd" || P.job === "ass" || P.job === "hea",
      needMark = (nec && !necMarked(tg) && !bossRetreat) || (war && !bossRetreat),
      reachN = (P.job === "ass" || P.job === "hea" ? 44 : war ? 56 : 60) + Math.min(40, (typeof mobBR === "function" ? mobBR(tg) : 16) - 16);
    hzNoBody = needMark;
    if ((nec || war) && !bossRetreat) {
      if (needMark) {
        LO = 0;
        HI = 1e9;
      } else {
        LO = 170;
        HI = 250;
      }
    }
    function inside(x, y) {
      if (B.t === "ldr") return typeof lzInRoom === "function" ? lzInRoom(x, y) : true;
      return inRect(x, y, room, 30);
    }
    function score(x, y, t) {
      var s = -bossHz(B, m, x, y),
        bd = Math.hypot(x - m.x, y - m.y);
      if (bd < LO) s -= (LO - bd) * 4;
      else if (bd > HI) s -= (bd - HI) * 2;
      if (needMark) {
        var tdn = Math.hypot(tg.x - x, tg.y - y);
        if (tdn > reachN - 15) s -= (tdn - reachN + 15) * 6;
      } else if (tg !== m) {
        var td = Math.hypot(tg.x - x, tg.y - y);
        if (td > 290) s -= (td - 290) * 2;
      }
      if (!clearLine(x, y - 4, tg.x, tg.y, 1)) s -= 200;
      return s;
    }
    var here = score(P.x, P.y) + (nec || war ? 20 : 60) /* 서 있으면 치명타 50% */,
      best = null,
      bs = here;
    for (var a = 0; a < 16; a++) {
      var ang = (a / 16) * 6.2832;
      for (var k = 0; k < 3; k++) {
        var st = [60, 120, 190][k],
          x = P.x + Math.cos(ang) * st,
          y = P.y + Math.sin(ang) * st;
        if (!inside(x, y) || !clearLine(P.x, P.y, x, y, PR)) continue;
        var sc = score(x, y) - st * 0.1;
        if (kiteDir) sc += 25 * (Math.cos(ang) * kiteDir.x + Math.sin(ang) * kiteDir.y);
        if (sc > bs) {
          bs = sc;
          best = { x: x, y: y, dx: Math.cos(ang), dy: Math.sin(ang) };
        }
      }
    }
    if (best) {
      kiteDir = { x: best.dx, y: best.dy };
      nav.path = null;
      P.tx = best.x;
      P.ty = best.y;
    } else {
      kiteDir = null;
      stopMove();
    }
    var los = clearLine(P.x, P.y - 4, tg.x, tg.y, 1),
      canShoot = los && d < 315 && !P.safe && !tg.hide;
    if (nec || war) {
      canShoot = !P.safe && !tg.hide && d < reachN;
      aimAt = d < 200 && !tg.hide ? tg : null;
      if (aimAt) P.face = { x: dx / d, y: dy / d };
      atkHold = canShoot;
      if (!tg.hide) useSkills(-1, tg, d, dx, dy, true);
    } else {
      aimAt = canShoot ? tg : null;
      atkHold = canShoot;
      if (canShoot) useSkills(-1, tg, d, dx, dy, true);
    }
    hzNoBody = false;
    log("보스 " + B.n + (nec ? (needMark ? " · 표시하러 붙는 중" : " · 소환수 공격 중") : "") + (war ? (bossRetreat ? "" : (P.job === "war" ? " · 붙어서 베는 중" : " · 붙어서 싸우는 중")) : "") + " · 체력 " + Math.max(0, Math.round((m.hp / m.max) * 100)) + "%" + (tg !== m ? " (알·졸개 먼저)" : "") + (bossRetreat ? " · 물러나는 중" : ""));
  }
  /* 보스방으로 가기 */
  var bossGo = { t: null, at: 0 },
    bossExit = { t: null, until: 0 }; /* 보스를 잡고 나온 방: 20초 동안 다시 안 들어감 (보스가 다시 보이면 예외) */
  function goBoss(B) {
    atkHold = false;
    aimAt = null;
    var m = bossMob(B.t, true);
    if (inBossRoom(B.t)) {
      if (m) return bossFight(B, m);
      /* 보스가 쓰러짐: 전리품 줍고 나가기 */
      var l = myLoot();
      if (l) {
        log("보스 전리품 줍는 중");
        return goTo(l.x, l.y - 8, 6);
      }
      bossExit = { t: B.t, until: performance.now() + 20000 };
      bossGo = { t: null, at: 0 };
      return goPlaza();
    }
    if (B.t === "ldr") {
      /* 용암 지대 성화 제단 → 성화 밝히기 → 북쪽 문 → 둥지 */
      if (!inLavaHub()) {
        var lz = null;
        for (var i = 0; i < ZL.length; i++) if (ZL[i].hub === "lava") lz = lz === null ? i : lz;
        if (lz === null) return;
        if (curZone() >= 0 && ZL[curZone()].hub === "lava") return goPlaza(); /* 용암 사냥터 → 제단 */
        if (!inPlaza()) return goPlaza();
        return travelTo(lz);
      }
      var F = LZ.flame,
        Q = LZ.dragonRoom;
      if (!LZ.gate.open && !F.lit) {
        log("용암 드래곤: 성화 밝히는 중");
        if (Math.hypot(P.x - F.x, P.y - (F.footY - 20)) > F.interactR * 0.6) return goTo(F.x, F.footY + 10, 30);
        stopMove();
        press("lzbtn");
        return wait(600);
      }
      log("용암 드래곤 둥지로 가는 중");
      return goTo(Q.x, Q.y + Q.r * 0.55, 40);
    }
    var p = B.p,
      zi = -1;
    for (var j = 0; j < ZL.length; j++) if (inRect(p.x, p.y, ZL[j].r)) zi = j;
    /* 보스 가는 길(포탈 도착점 ~ 보스방 사이) */
    if (bossGo.t === B.t && performance.now() - bossGo.at < 90000 && curZone() < 0 && Math.hypot(P.x - p.to[0], P.y - p.to[1]) < 1600) {
      var r = bossRoom(B.t);
      log(B.n + " 방으로 들어가는 중");
      return goTo(r.x + r.w / 2, r.y + r.h / 2, 60);
    }
    if (zi >= 0 && curZone() === zi) {
      log(B.n + "에게 가는 중");
      if (nearPortal && nearPortal.bt === B.t) {
        bossGo = { t: B.t, at: performance.now() };
      }
      return usePortalP(p);
    }
    if (zi < 0) return;
    return travelTo(zi);
  }

  /* ===== 공격 보조 모드: 움직이기는 플레이어, 봇은 조준 · 공격 · 스킬 · 물약만 =====
     사거리(약 310) 안에서 가장 가까운(쏠 수 있는) 몬스터를 골라 그쪽을 보고 쏨. 지금 과녁은 훨씬 가까운 놈이 생길 때만 바꿈.
     안전지대·다른 사람이 때리던 일반 몬스터·높이가 다른(산 절벽) 몬스터는 안 노림 */
  var aTgt = null;
  function assistPick() {
    var best = null,
      bd = 1e9;
    for (var i = 0; i < mobs.length; i++) {
      var m = mobs[i];
      if (m.dead || m.hide || m.hp <= 0 || m.pvp || !MT[m.type] || apart(m)) continue;
      if (inCampXY(m.x, m.y)) continue;
      var boss = MT[m.type].boss;
      if (!boss && othersHit(m)) continue;
      var d = Math.hypot(m.x - P.x, m.y - P.y);
      if (d > (meleeJob() ? 130 : 310) || !clearLine(P.x, P.y - 4, m.x, m.y, 1)) continue;
      var sc = d - (m.type === "ldegg" ? 400 : 0) - (m.ch ? 30 : 0); /* 알 · 나를 쫓는 놈 먼저 */
      if (sc < bd) {
        bd = sc;
        best = m;
      }
    }
    return best;
  }
  function meleeJob() {
    var aj = typeof atkJob === "function" ? atkJob() : P.job;
    return !(aj === "arc" || aj === "mag" || aj === "hea");
  }
  function assistTick() {
    if (P.dead) {
      atkHold = false;
      aimAt = null;
      aTgt = null;
      return log("공격 보조 · 부활 기다리는 중");
    }
    if (P.hp < P.max * 0.5) drink("hp");
    var cur = aTgt;
    if (cur && (cur.dead || cur.hide || cur.hp <= 0 || mobs.indexOf(cur) < 0 || Math.hypot(cur.x - P.x, cur.y - P.y) > 330 || !clearLine(P.x, P.y - 4, cur.x, cur.y, 1))) cur = null;
    var nb = assistPick();
    if (!cur || (nb && nb !== cur && Math.hypot(nb.x - P.x, nb.y - P.y) < 0.6 * Math.hypot(cur.x - P.x, cur.y - P.y))) cur = nb;
    aTgt = cur;
    if (!cur || P.safe) {
      atkHold = false;
      aimAt = null;
      return log("공격 보조 · " + (P.safe ? "안전지대" : "사거리 안에 몬스터 없음"));
    }
    var dx = cur.x - P.x,
      dy = cur.y - P.y,
      d = Math.hypot(dx, dy) || 1;
    aimAt = cur;
    atkHold = !meleeJob() || d < 56 + Math.min(40, (typeof mobBR === "function" ? mobBR(cur) : 16) - 16);
    var boss = MT[cur.type] && MT[cur.type].boss;
    if (boss || (MT[cur.type] && MT[cur.type].lv >= 61)) {
      if (CFG.buy && boss && !P.buf.at) drink("at");
      if (CFG.buy && boss && !P.buf.sp) drink("sp");
    }
    if (CFG.askill) useSkills(-1, cur, d, dx, dy, boss);
    log("공격 보조 · " + ((MT[cur.type] && MT[cur.type].name) || cur.type) + " 조준" + (boss ? " · 체력 " + Math.round((cur.hp / cur.max) * 100) + "%" : ""));
  }

  /* ===== 대상 고르기 칸 채우기 ===== */
  var selT = null,
    selM = null,
    selJ = null;
  function fillSel() {
    if (!selT) return;
    var cur = CFG.target || "auto",
      h = '<option value="auto">자동 (레벨에 맞는 사냥터 + 잡을 만한 보스)</option><optgroup label="사냥터만">';
    ZL.forEach(function (z) {
      h += '<option value="z:' + z.t + '">' + z.n + " (Lv." + z.lv + ")</option>";
    });
    h += '</optgroup><optgroup label="보스만 (죽어 있으면 그동안 사냥)">';
    BOSSES.forEach(function (B) {
      h += '<option value="b:' + B.t + '">' + B.n + " (Lv." + B.lv + ")</option>";
    });
    h += "</optgroup>";
    if (selT._h !== h) {
      selT.innerHTML = h;
      selT._h = h;
    }
    selT.value = cur;
    if (selT.value !== cur) selT.value = "auto";
    selM.value = CFG.mode || "auto";
  }

  /* ===== 매 0.05초 ===== */
  /* 결정 흔들림 막기: 새 결정은 ms 동안 계속 같을 때만 따름 (잠깐 바뀌었다 돌아오는 값 때문에 왔다 갔다 하지 않게).
     off = 값이 없어지는 쪽(null/-1)은 바로 따름 */
  var holdS = {};
  function steady(k, v, ms, off) {
    var h = holdS[k],
      now = performance.now();
    if (!h) h = holdS[k] = { v: v, cand: v, at: now };
    if (v === h.v) {
      h.cand = v;
      return v;
    }
    if (off && (v === null || v === undefined || v === off)) {
      h.v = h.cand = v;
      return v;
    }
    if (v !== h.cand) {
      h.cand = v;
      h.at = now;
    }
    if (now - h.at >= ms) h.v = v;
    return h.v;
  }
  function tick() {
    if (!CFG.on || !started) return;
    if (performance.now() - zonesT > 60000) {
      /* 사냥터 목록 다시 확인 (게임이 늦게 읽힌 차원이 있으면 추가) */
      zonesT = performance.now();
      var n0 = ZL.length;
      buildZones();
      buildBosses();
      fillSel();
      paint();
      if (ZL.length !== n0) {
        killT = {};
        demote = {};
        demoteT = {};
        deaths = {};
        if (window.__arcbotDebug) window.__arcbotDebug.killT = killT;
      }
    }
    if (performance.now() < waitUntil) return;
    if (askYesNow()) return wait(300);
    if (CFG.mode === "assist") return assistTick();
    if (document.activeElement && document.activeElement.tagName === "INPUT" && !ui.contains(document.activeElement)) return;
    if (P.dead) {
      if (!deadMarked) {
        deadMarked = true;
        if (lastBoss && performance.now() - lastBoss.at < 20000) {
          bossBan[lastBoss.t] = performance.now() + 30 * 60000; /* 보스에서 죽음: 30분 쉼 */
          (bossDeaths[lastBoss.t] = bossDeaths[lastBoss.t] || []).push(performance.now());
          console.warn("[궁수 자동] 보스에서 죽음: " + lastBoss.t);
        }
        var dl = deaths[lastZone] || (deaths[lastZone] = []);
        dl.push(performance.now());
        if (!(lastBoss && performance.now() - lastBoss.at < 20000)) statDeaths.push(performance.now()); /* 사냥터에서 죽음 → 체력 비중 올림 */
      }
      atkHold = false;
      endTarget(false);
      resting = false;
      log("부활 기다리는 중");
      if (P.dt <= 0) press("resp");
      return;
    }
    if (nearShop !== "pot") shopping = false;
    deadMarked = false;
    if (curZone() >= 0) lastZone = curZone();
    if (statFix()) return wait(400);
    allocStats();
    equipBest();
    fixPotSlots();
    daily();

    /* 이 사냥터에서 실제로 쏜 시간이 60초가 넘도록 한 마리도 못 잡으면 너무 센 곳 */
    var nowT = performance.now(),
      cz0 = curZone();
    var xpNow = P.lv * 1e12 + P.xp;
    if (xpNow > lastXp) noKill.t = 0;
    lastXp = xpNow;
    if (cz0 >= 0 && cz0 === targetZone() && atkHold && !resting) {
      if (noKill.z !== cz0) {
        noKill.z = cz0;
        noKill.t = 0;
      }
      noKill.t += Math.min(250, nowT - noKill.last);
      if (noKill.t > 60000) {
        slowMark(cz0, 5);
        noKill.t = 0;
      }
    }
    noKill.last = nowT;

    /* 체력 관리: 50% 아래 물약, 35% 아래면 쉬기 (쫓기면 야영지로, 아니면 제자리에서 회복) */
    if (P.hp < P.max * 0.5) drink("hp");
    var czn = curZone();
    if (czn >= 0 && !resting && P.hp < P.max * 0.6 && chasers(220) >= 3) resting = true;
    if (P.hp < P.max * 0.35 && czn >= 0 && !resting && !(tgt && tgt.hp < tgt.max * 0.15 && P.hp > P.max * 0.2)) resting = true;
    if (resting) {
      if (P.hp >= P.max * 0.85 || czn < 0) resting = false;
      else {
        aimAt = null;
        atkHold = false;
        endTarget(false);
        /* 쫓기면 바로 피하고, 쫓는 몬스터가 1.5초 동안 없어야 멈춤 (경계에서 갔다 섰다 안 하게) */
        if (steady("flee", chasers(400) > 0 || P.nd < 1 ? 2 : 1, 1500, 2) === 2) {
          log("쫓기는 중 → 야영지로 피하는 중");
          var cp = campPt(czn);
          goTo(cp.x, cp.y, 30);
        } else {
          log("체력 회복 중 (" + Math.round((P.hp / P.max) * 100) + "%)");
          stopMove();
        }
        return;
      }
    }

    var cur = curZone(),
      want0 = targetZone(),
      want = zoneOpen(ZL[want0]) ? steady("zone", want0, 4000) : want0,
      B = steady("boss", wantBoss(), 3000, null),
      inBR = curBossRoom();
    /* 3초 묶어 둔 보스 선택이 이미 쓰러진 보스면 버림 (방을 나오자마자 다시 들어가는 왕복 방지) */
    if (B && !bossOk(B, true)) B = null;
    if (B && !inBR && bossExit.t === B.t && performance.now() < bossExit.until && !bossMob(B.t, false)) B = null;
    if (want !== want0 && !zoneOpen(ZL[want])) want = want0;
    if (inBR) lastBoss = { t: inBR.t, at: performance.now() };
    /* 보스방 안이면 보스 먼저 (보스가 쓰러졌으면 전리품 줍고 나감) */
    if (inBR && (B === inBR || !bossMob(inBR.t, true))) return goBoss(inBR);
    if (cur >= 0 && questReady(cur) && !B) return doQuest(cur);
    var tj = steady("town", townJob(), 1500, null);
    /* 대장간에 한 번 다녀오면 4분은 다시 안 감 (재료 하나 생길 때마다 왕복하지 않게) */
    if (lastTown === "smith" && tj !== "smith") smithCD = performance.now() + 4 * 60000;
    lastTown = tj;
    if (tj) {
      if (!inPlaza()) {
        goPlaza();
        return log(lastMsg.replace("마을 광장으로", { job: "전직하러", j2: "2차 스킬 배우러", j3: "궁극기 배우러", bow: (JOBK() === "arc" ? "활" : "무기") + " 사러", smith: "강화하러", buy: "물약 사러" }[tj] + " 광장으로"));
      }
      return doTown(tj);
    }
    if (B) {
      endTarget(false);
      return goBoss(B);
    }
    if (inBR) {
      bossExit = { t: inBR.t, until: performance.now() + 20000 };
      return goPlaza(); /* 보스방에 남아 있으면 나가기 */
    }
    if (cur !== want) {
      endTarget(false);
      return travelTo(want);
    }
    var sel = CFG.target || "auto";
    if (sel.indexOf("b:") === 0) {
      var SB = bossByT(sel.slice(2));
      hunt(cur);
      if (farmNow && farmNow.zi === cur) return log(lastMsg.split(" · ")[0] + farmTxt());
      if (SB && !bossAlive(SB.t) && typeof bossLeftTxt === "function" && bossLeft(SB.t) > 0) {
        var lt = bossLeftTxt(SB.t);
        log(lastMsg.split(" · ")[0] + " · " + SB.n + " " + lt.at + " 등장 (" + lt.left + ")");
      } else if (SB && bossTooHard(SB.t)) log(lastMsg.split(" · ")[0] + " · " + SB.n + "에게 너무 자주 죽어서 잠시 쉼 (장비·레벨을 올려 주세요)");
      else if (SB && bossAlive(SB.t) && !bossKeysOk(SB)) log(lastMsg.split(" · ")[0] + " · " + SB.n + " 입장 재료 모자람");
      return;
    }
    hunt(cur);
    if (farmNow && farmNow.zi === cur) log(lastMsg.split(" · ")[0] + farmTxt());
  }

  /* ===== 다른 창을 보거나 창을 내려도 게임이 돌게 =====
     브라우저는 안 보이는 탭의 requestAnimationFrame을 멈추고 타이머도 1초에 한 번으로 늦춘다.
     Web Worker의 타이머는 덜 늦춰지므로, 화면이 안 그려지는 동안에는 워커 신호로 게임 update()를 직접 돌린다. */
  var lastRaf = performance.now(),
    bgSteps = 0;
  function bgStep() {
    var now = performance.now();
    if (now - lastRaf < 250 || !started) return;
    var dt = Math.min(0.05, (now - t0) / 1000 || 0);
    t0 = now;
    try {
      update(dt);
      if (typeof sync === "function") sync(now);
    } catch (e) {
      console.warn("[궁수 자동] bg", e);
    }
    bgSteps++;
  }
  function keepAlive() {
    (function raf() {
      lastRaf = performance.now();
      requestAnimationFrame(raf);
    })();
    var ok = false;
    try {
      var src = "setInterval(function(){postMessage(0)},33);",
        w = new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" })));
      w.onmessage = bgStep;
      ok = true;
    } catch (e) {}
    if (!ok) {
      /* 워커를 못 만들면 보통 타이머로 (숨긴 탭에서는 느려짐) */
      setInterval(bgStep, 33);
    }
  }

  function init() {
    buildZones();
    buildBosses();
    buildUI();
    window.addEventListener(
      "keydown",
      function (e) {
        if (e.code === "F8") {
          e.preventDefault();
          e.stopPropagation();
          toggle();
        }
      },
      true,
    );
    log(CFG.on ? "게임 시작을 기다리는 중" : "꺼짐 (F8로 켜기)");
    /* 게임의 update()를 감싸서 매 프레임 판단 (0.1초마다보다 부드러움) */
    var orig = window.update,
      lastBot = 0;
    window.update = function (dt) {
      var now = performance.now();
      if (now - lastBot >= 50) {
        lastBot = now;
        try {
          tick();
        } catch (e) {
          console.warn("[궁수 자동]", e && e.stack ? e.stack.split("\n").slice(0, 3).join(" | ") : e);
        }
      }
      /* 쏘기 직전에 과녁 쪽을 보게 (움직이는 중에도 자동 조준이 되게) */
      if (CFG.on && aimAt && !aimAt.dead && atkHold) {
        var ax = aimAt.x - P.x,
          ay = aimAt.y - P.y,
          al = Math.hypot(ax, ay) || 1;
        P.face = { x: ax / al, y: ay / al };
      }
      /* 이동: 게임이 클릭 이동(P.tx)을 없앰(2026.12.21) → 봇이 정한 목적지(P.tx, P.ty) 쪽으로 조이스틱(JOY)을 이번 프레임만 기울임.
         내가 방향키를 누르거나 화면 조이스틱을 쓰는 동안에는 봇 이동을 멈춤 (옛 게임과 같게) */
      var jo = null;
      if (P.tx != null) {
        var uk = false;
        try {
          uk = !!(keys.a || keys.d || keys.w || keys.s || keys.ArrowLeft || keys.ArrowRight || keys.ArrowUp || keys.ArrowDown);
        } catch (e) {}
        if (!CFG.on || uk || P.dead || (typeof JOY !== "undefined" && JOY.on)) P.tx = null;
        else if (typeof JOY !== "undefined") {
          var mx = P.tx - P.x,
            my = P.ty - P.y,
            md = Math.hypot(mx, my);
          if (md < 6 && nav.path && nav.path.length > 1 && P.tx === nav.path[0].x && P.ty === nav.path[0].y) {
            /* 길목에 닿음 → 이번 프레임부터 다음 길목으로 (멈칫 없이) */
            nav.path.shift();
            P.tx = nav.path[0].x;
            P.ty = nav.path[0].y;
            mx = P.tx - P.x;
            my = P.ty - P.y;
            md = Math.hypot(mx, my);
          }
          if (md < 6) P.tx = null;
          else {
            jo = { on: JOY.on, x: JOY.x, y: JOY.y, px: P.x, py: P.y };
            var ux = mx / md,
              uy = my / md;
            /* 방향을 부드럽게: 조금 꺾일 때는 이전 방향과 섞음 (크게 꺾을 때 = 피하기는 바로) */
            if (joyPrev && ux * joyPrev.x + uy * joyPrev.y > 0.3 && md > 24) {
              var bx = joyPrev.x * 0.45 + ux * 0.55,
                by = joyPrev.y * 0.45 + uy * 0.55,
                bl = Math.hypot(bx, by) || 1;
              ux = bx / bl;
              uy = by / bl;
            }
            joyPrev = { x: ux, y: uy };
            jo.ux = ux;
            jo.uy = uy;
            JOY.on = 1;
            JOY.x = ux;
            JOY.y = uy;
          }
        }
      }
      try {
        return orig.apply(this, arguments);
      } finally {
        if (jo) {
          JOY.on = jo.on;
          JOY.x = jo.x;
          JOY.y = jo.y;
          /* 벽에 막혀 못 움직이면 목적지 지움 (옛 게임 클릭 이동과 같게) */
          /* 조이스틱을 밀었는데 거의 안 움직임(벽·모서리): 5프레임 이어지면 그 앞을 막힌 곳으로 기억하고 다른 길로 */
          var mvd = Math.abs(P.x - jo.px) + Math.abs(P.y - jo.py),
            want = 150 * (typeof spdMul === "function" ? spdMul() : 1) * (P.slow > 0 ? 0.5 : 1) * (dt || 0.016);
          if (mvd < want * 0.25 && !(P.stun > 0) && !P.sit && !P.dead) {
            if (++joyStuck >= 5) {
              markStuck(P.x, P.y, jo.ux, jo.uy);
              P.tx = null;
              joyStuck = 0;
            }
          } else joyStuck = 0;
        } else joyPrev = null;
      }
    };
    keepAlive();
    window.__arcbotDebug = { farm: farmPlan, needs: bossNeeds, drops: dropsOf, bosses: function () { return BOSSES; }, wantBoss: wantBoss, bossOk: bossOk, dps: myDps, town: townJob, buy: buyList, enh: enhPlan, zones: function () { return ZL; }, base: baseZone, open: function (i) { return zoneOpen(ZL[i]); }, findPath: findPath, targetZone: targetZone, curZone: curZone, killT: killT, cfg: CFG, tgt: function () { return tgt; }, bg: function () { return bgSteps; }, msg: function () { return lastMsg; }, demote: demote, why: function () { return demoteWhy; } };
  }
})();
