/* Legend RPG 자동 사냥 (궁수 · 네크로맨서) — 서버 실행기
   크롬을 화면 없이(headless) 띄워 게임에 학교 계정으로 로그인하고 시작한 뒤, bot.js(확장 프로그램과 같은 봇)를 돌린다.
   멈추거나 튕기면 스스로 다시 켠다. 상태는 http://<주소>/ 에서 볼 수 있다.

   환경 변수 (렌더 Environment에 넣기)
     STUDENT_ID   학번 8자리 (필수)
     PASSWORD     게임 비밀번호 (필수)
     NICK         게임 닉네임 (처음 접속하는 기기라 이름을 물을 때만 씀)
     STATUS_KEY   상태 페이지 비밀 키. 정하면 /?key=값 으로만 볼 수 있음 (권장)
     JOB          키울 직업: nec(네크로맨서) · arc(궁수) · war(검사). 기본 nec. 이미 전직한 캐릭터면 그 직업으로 함
     GAME_URL     기본 https://ailen6161.github.io/Legend-RPG/ (늘 최신 게임을 엶: html 파일을 바꿀 필요 없음)
     VER_CHECK_MIN 새 게임 버전 확인 간격(분), 기본 5. 새 버전이 나오면 저장하고 다시 켬
     PORT         렌더가 자동으로 넣음 */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const GAME_URL = process.env.GAME_URL || "https://ailen6161.github.io/Legend-RPG/";
const ID = (process.env.STUDENT_ID || "").trim();
const PW = process.env.PASSWORD || "";
const NICK = process.env.NICK || "";
const KEY = process.env.STATUS_KEY || "";
const PORT = +process.env.PORT || 10000;
const BOT = fs.readFileSync(path.join(__dirname, "bot.js"), "utf8");
const JOB = ["arc", "nec", "war"].includes((process.env.JOB || "nec").trim()) ? (process.env.JOB || "nec").trim() : "nec";
const JOB_NM = { arc: "궁수", nec: "네크로맨서", war: "검사" }[JOB];
const VER_CHECK_MIN = +process.env.VER_CHECK_MIN || 5;
const RESTART_EVERY_H = +process.env.RESTART_EVERY_H || 6; /* 메모리가 쌓이지 않게 몇 시간마다 새로 켬 */

let browser = null,
  page = null,
  state = { phase: "시작 전", since: Date.now(), restarts: 0, last: null, log: [] };

function log(s) {
  const line = new Date().toISOString().slice(0, 19).replace("T", " ") + " " + s;
  console.log(line);
  state.log.push(line);
  if (state.log.length > 60) state.log.shift();
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function closeAll() {
  try {
    if (browser) await browser.close();
  } catch (e) {}
  browser = null;
  page = null;
}

async function launch() {
  await closeAll();
  state.phase = "크롬 켜는 중";
  browser = await chromium.launch({
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
      "--mute-audio",
      /* 안 보이는 화면이어도 타이머·그리기를 늦추지 않게 */
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
      /* 메모리 아끼기 (렌더 512MB 요금제에서도 버티게) */
      ...(process.env.LOW_MEM === "0"
        ? []
        : [
            "--single-process",
            "--no-zygote",
            "--disable-site-isolation-trials",
            "--disable-features=site-per-process,Translate,MediaRouter,OptimizationHints",
            "--disable-extensions",
            "--js-flags=--max-old-space-size=320",
          ]),
    ],
  });
  const ctx = await browser.newContext({ viewport: { width: 800, height: 450 } });
  page = await ctx.newPage();
  page.on("crash", () => log("페이지가 멈춤(crash)"));
  page.on("pageerror", (e) => log("게임 오류: " + String(e.message).slice(0, 160)));
  page.on("console", (m) => {
    const t = m.text();
    if (/궁수 자동/.test(t)) log(t.slice(0, 200));
  });
  /* 확인 창(confirm/alert)이 뜨면 그냥 넘김 */
  page.on("dialog", (d) => d.accept().catch(() => {}));
  /* 서버에서는 화면을 그릴 필요가 없음: 그리기(requestAnimationFrame)를 끄면 CPU·메모리가 크게 줄어요.
     게임 진행(update)과 서버 동기화(sync)는 봇이 화면이 안 보일 때 쓰는 방식(워커 타이머)으로 계속 돌아가요.
     DRAW=1 이면 평소처럼 그림 */
  if (!process.env.DRAW)
    await page.addInitScript(() => {
      window.requestAnimationFrame = function () {
        return 0;
      };
    });
  /* 봇은 게임이 준비될 때까지 기다렸다가 스스로 시작함. 키울 직업은 JOB */
  await page.addInitScript((j) => {
    window.__botJob = j;
  }, JOB);
  await page.addInitScript(BOT);

  state.phase = "게임 여는 중";
  await page.goto(GAME_URL, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.waitForFunction(() => typeof begin === "function" && document.getElementById("tstart"), null, {
    timeout: 180000,
  });

  /* 처음 기기라 닉네임·스토리를 물으면 막히니 미리 넣어 둠 (서버 기록이 있으면 그걸로 덮임) */
  await page.evaluate((nick) => {
    if (nick && !localStorage.getItem("legendrpg_nick_v1")) localStorage.setItem("legendrpg_nick_v1", nick);
    localStorage.setItem("legendrpg_story_v1", "1");
  }, NICK);

  state.phase = "로그인 중";
  await sleep(3000); /* 저장된 로그인 확인 시간 */
  const loggedIn = await page.evaluate(() => typeof ACCT !== "undefined" && !!ACCT.user);
  if (process.env.SKIP_LOGIN) {
    /* 시험용: 로그인 없이 */
    await page.evaluate(() => {
      ACCT_REQUIRED = false;
    });
  } else if (!loggedIn) {
    if (!ID || !PW) throw new Error("STUDENT_ID / PASSWORD 환경 변수가 없어요");
    await page.fill("#acid", ID);
    await page.fill("#acpw", PW);
    await page.click("#acin");
    await page.waitForFunction(() => typeof ACCT !== "undefined" && ACCT.user, null, { timeout: 60000 }).catch(async () => {
      const msg = await page.evaluate(() => (document.getElementById("tmsg") || {}).textContent || "").catch(() => "");
      throw new Error("로그인 실패: " + msg);
    });
  }
  log(process.env.SKIP_LOGIN ? "로그인 건너뜀(시험)" : "로그인됨: " + ID);

  state.phase = "게임 시작 중";
  await page.click("#tstart");
  /* 닉네임 창이 뜨면 NICK으로 채움 (서버에 이미 닉네임이 있으면 안 뜸) */
  await sleep(2500);
  const askNick = await page.evaluate(() => {
    const n = document.getElementById("nick");
    return !!n && getComputedStyle(n).display !== "none";
  }).catch(() => false);
  if (askNick) {
    if (!NICK) throw new Error("닉네임을 물어봐요: 렌더 Environment에 NICK(2~8자)을 넣어 주세요");
    await page.fill("#nickin", NICK);
    await page.click("#nickok");
    log("닉네임 입력: " + NICK);
    await sleep(1500);
    const err = await page.evaluate(() => (document.getElementById("nickerr") || {}).textContent || "").catch(() => "");
    if (err) log("닉네임 문제: " + err);
  }
  /* 프롤로그가 뜨면 건너뛰기 */
  await page.click("#sskip", { timeout: 2000 }).catch(() => {});
  await page.waitForFunction(() => typeof started !== "undefined" && started, null, {
    timeout: 120000,
  });
  /* 화면도 숨겨서 화면 합성까지 멈춤 (버튼 누르기는 숨겨도 됨) */
  if (!process.env.DRAW)
    await page.evaluate(() => {
      const st = document.createElement("style");
      st.id = "nodraw";
      st.textContent = "html{display:none!important}";
      document.head.appendChild(st);
    });
  /* 지금 연 게임 버전 (새 버전 확인용) */
  state.ver = await page
    .evaluate(() => (document.querySelector('meta[name="game-ver"]') || {}).content || "")
    .catch(() => "");
  state.phase = "사냥 중";
  state.since = Date.now();
  log("게임 시작, 봇 동작 (" + JOB_NM + ", 게임 버전 " + (state.ver || "?") + ")");
}

async function snapshot() {
  if (!page) return null;
  return page
    .evaluate(() => ({
      lv: P.lv,
      job: P.job || "(전직 전)",
      xp: P.xp,
      gold: P.gold,
      hp: Math.round(P.hp) + "/" + P.max,
      dead: !!P.dead,
      started: !!started,
      bot: window.__arcbotDebug ? window.__arcbotDebug.msg() : "(봇 아직 안 켜짐)",
      eqW: P.eqW ? (ITEMS[P.eqW].n || P.eqW) + " +" + (P.enh[P.eqW] | 0) : "-",
    }))
    .catch(() => null);
}

/* 게임 업데이트 확인: version.json이 지금 연 버전과 다르면 true */
let verAt = 0;
async function newVersion() {
  if (Date.now() - verAt < VER_CHECK_MIN * 60000 || !state.ver) return false;
  verAt = Date.now();
  try {
    const r = await fetch(new URL("version.json?t=" + Date.now(), GAME_URL), { cache: "no-store" });
    if (!r.ok) return false;
    const j = await r.json();
    /* 같은 새 버전으로는 한 번만 다시 켬 (깃허브 페이지 캐시로 옛 게임이 또 열려도 계속 돌지 않게) */
    if (!j || !j.v || j.v === state.ver || j.v === state.triedVer) return false;
    state.triedVer = j.v;
    return j.v;
  } catch (e) {
    return false;
  }
}

/* 지켜보기: 멈추면 다시 켜기 */
async function watch() {
  let lastXp = null,
    sameSince = Date.now(),
    bootAt = Date.now();
  for (;;) {
    try {
      if (!page) {
        await launch();
        lastXp = null;
        sameSince = Date.now();
        bootAt = Date.now();
      }
      await sleep(30000);
      const s = await snapshot();
      state.last = s;
      if (!s || !s.started) throw new Error("게임이 응답하지 않음");
      const key = s.lv + ":" + s.xp + ":" + s.gold;
      if (key !== lastXp) {
        lastXp = key;
        sameSince = Date.now();
      } else if (Date.now() - sameSince > 15 * 60000) throw new Error("15분 동안 경험치·골드 변화 없음");
      const nv = await newVersion();
      if (nv) {
        log("게임 새 버전(" + nv + ") → 저장하고 새 버전으로 다시 켬");
        await page.evaluate(() => typeof saveNow === "function" && saveNow(true)).catch(() => {});
        await sleep(3000);
        await closeAll();
        continue;
      }
      if (Date.now() - bootAt > RESTART_EVERY_H * 3600000) {
        log(RESTART_EVERY_H + "시간마다 하는 새로 켜기");
        await closeAll();
      }
    } catch (e) {
      state.restarts++;
      state.phase = "다시 켜는 중 (" + String(e.message).slice(0, 80) + ")";
      log("문제: " + e.message + " → 1분 뒤 다시 켬");
      await closeAll();
      await sleep(60000);
    }
  }
}

/* 상태 페이지 (렌더 웹 서비스는 포트를 열어야 함) */
http
  .createServer(async (req, res) => {
    const u = new URL(req.url, "http://x");
    if (u.pathname === "/healthz") return res.end("ok");
    if (KEY && u.searchParams.get("key") !== KEY) {
      res.statusCode = 403;
      return res.end("forbidden");
    }
    if (u.pathname === "/shot" && page) {
      await page
        .evaluate(() => {
          const st = document.getElementById("nodraw");
          if (st) st.disabled = true;
          if (typeof draw === "function") draw();
        })
        .catch(() => {});
      const png = await page.screenshot().catch(() => null);
      await page
        .evaluate(() => {
          const st = document.getElementById("nodraw");
          if (st) st.disabled = false;
        })
        .catch(() => {});
      if (png) {
        res.setHeader("content-type", "image/png");
        return res.end(png);
      }
    }
    const s = (await snapshot()) || state.last;
    res.setHeader("content-type", "text/html; charset=utf-8");
    const esc = (x) => String(x).replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]);
    res.end(
      `<!doctype html><meta name=viewport content="width=device-width"><meta http-equiv=refresh content=30>` +
        `<title>${JOB_NM} 봇 상태</title><body style="font-family:sans-serif;max-width:720px;margin:20px auto;padding:0 12px">` +
        `<h2>${JOB_NM} 자동 사냥 · ${esc(state.phase)}</h2>` +
        (s
          ? `<p>직업 ${esc(s.job)} · 게임 버전 ${esc(state.ver || "-")}</p><p>Lv.<b>${s.lv}</b> · 경험치 ${s.xp} · 골드 ${s.gold} · 체력 ${s.hp} · 무기 ${esc(s.eqW)}</p><p>지금: <b>${esc(s.bot)}</b></p>`
          : "<p>게임 정보 없음</p>") +
        `<p>다시 켠 횟수 ${state.restarts} · 이번에 켠 지 ${Math.round((Date.now() - state.since) / 60000)}분</p>` +
        `<p><a href="/shot${KEY ? "?key=" + encodeURIComponent(KEY) : ""}">게임 화면 보기</a></p>` +
        `<pre style="font-size:12px;white-space:pre-wrap;background:#f4f4f4;padding:8px">${esc(state.log.slice(-25).join("\n"))}</pre>`,
    );
  })
  .listen(PORT, () => log("상태 페이지 포트 " + PORT));

process.on("SIGTERM", async () => {
  log("서버 종료 신호 → 저장할 시간 주고 끝냄");
  try {
    if (page) await page.evaluate(() => typeof saveNow === "function" && saveNow(true));
  } catch (e) {}
  await sleep(3000);
  await closeAll();
  process.exit(0);
});

watch();
