/**
 * «Собери ёлку» — клиент.
 *
 * Сеть (connect/send/join) — общая обвязка платформы; ниже — отрисовка экранов
 * лендинга, лобби, аукциона и голосования. Сервер авторитетен: клиент только
 * отправляет намерения и рисует пришедший view.
 */

import { isRoomCode, newRoomCode } from "./room-code.js";
import { installAudio } from "./audio.js";
import { renderPayment, handlePayment } from "./payment-ui.js";
import { t, locale, setLanguage, localizeStatic, catalogueLabel, errorLabel } from "./i18n.js";
import { exportTree } from "./tree-export.js";

const $ = (id) => document.getElementById(id);
const audio = installAudio($("snd"));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");

const params = new URLSearchParams(location.search);
const ROOM = (params.get("room") || "").trim().toLowerCase();
const LOCAL = params.get("local") === "1";
const HOST = params.get("host") === "1";

function read(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key, value) {
  try { localStorage.setItem(key, value); } catch { /* приватный режим */ }
}

// The public player ID is returned by the server. The independent per-room
// secret stays on this browser and is sent only over the room WebSocket.
function joinToken() {
  const key = "elka:credential:v2:" + ROOM;
  let token = read(key);
  if (!/^[a-f0-9]{64}$/.test(token || "")) {
    token = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, "0")).join("");
    write(key, token);
  }
  return token;
}
const JOIN_TOKEN = ROOM ? joinToken() : null;
let ME = null;
let MY_NAME = read("elka:name") || "";
/** Смещение серверных часов: считаем остаток от serverNow, а не от своих. */
let serverOffset = 0;

/** Бюджет по умолчанию зависит от числа раундов на игрока. */
const BUDGET_BY_RPP = { 2: 14, 3: 20, 4: 26 };
const autoBudget = (rpp) => BUDGET_BY_RPP[rpp] ?? 20;

// ── ёлки и украшения (SVG) ───────────────────────────────────────────────

// Original Build-a-Tree artwork: fixed local paths, no user-controlled URLs.
const ART = {
  lights: { warm: "lights", multi: "lmulti" },
  orn: { red: "balls", gold: "ogold", candy: "ocandy", bows: "obows" },
  tinsel: { gtin: "tgold", beads: "tbeads", rain: "train" },
  top: { star: "star", angel: "tangel", bow: "tbow", sock: "tsock" },
  gifts: { cat: "gcat", mand: "gmand", pile: "gpile", train: "gtrain", snowman: "gsnowman" },
};
// Bounding boxes in original 480 × 531 art coordinates.
const CROP = {
  star: [198,16,89,84], tangel: [176,0,127,150], tbow: [177,36,126,117], tsock: [201,0,82,125],
  gcat: [170,376,203,131], gmand: [6,365,223,150], gpile: [11,348,458,181],
  gtrain: [11,342,460,182], gsnowman: [0,277,480,254], box: [71,198,335,306],
};
const artHref = (name) => `/art/${name}.webp?v=${encodeURIComponent(document.querySelector('meta[name="build"]')?.content || "dev")}`;
const rawArt = (name) => `<image href="${artHref(name)}" x="0" y="0" width="480" height="531" preserveAspectRatio="xMidYMid meet"/>`;
const layerArt = (name, tid = "reg") => {
  const scale = tid === "fluffy" ? 1.13 : 1;
  return `<g transform="translate(100 0) scale(${scale} 1) translate(-100 0)"><image href="${artHref(name)}" x="0" y="10" width="200" height="221.25" preserveAspectRatio="xMidYMid meet"/></g>`;
};
const croppedArt = (name, x, y, width, height) =>
  `<svg x="${x}" y="${y}" width="${width}" height="${height}" viewBox="${CROP[name].join(" ")}" preserveAspectRatio="xMidYMid meet">${rawArt(name)}</svg>`;

const TREES = {
  bald: { c: "#7a9a55", w: 0.55, l: 3, s: "#5d7a3e" },
  reg: { c: "#2e8b46", w: 0.85, l: 3, s: "#1f6b33" },
  fluffy: { c: "#1e7a3c", w: 1, l: 4, s: "#145c2b" },
  white: { c: "#eef5f7", w: 0.95, l: 4, s: "#bcd3db" },
};
const TOP = 40, BOT = 212, CX = 100, MAXW = 78;

function hw(y, t) {
  return ((y - TOP) / (BOT - TOP)) * MAXW * t.w;
}

function treeSvg(tid) {
  return layerArt("tree", tid);
}

function spots(tid, rows, per, shrink) {
  const t = TREES[tid || "reg"];
  const out = [];
  rows.forEach((y, ri) => {
    const h = hw(y, t) * shrink;
    const n = Math.max(1, Math.round((per * (y - TOP)) / (BOT - TOP)));
    for (let j = 0; j < n; j++) {
      out.push([CX - h + (n === 1 ? h : (2 * h * j) / (n - 1)) + (ri % 2 ? 4 : -4), y]);
    }
  });
  return out;
}

function lightsSvg(id, tid) {
  if (ART.lights[id]) return layerArt(ART.lights[id], tid);
  const pal = {
    one: ["#ffd54a"],
    warm: ["#ffd27a", "#ffbf47"],
    multi: ["#ff4757", "#2ed573", "#1e90ff", "#ffa502"],
    rainbow: ["#ff3b3b", "#ff9f1a", "#ffe600", "#2ee66b", "#2ea8ff", "#b84dff"],
  }[id];
  if (id === "one") {
    const t = TREES[tid || "reg"];
    return `<circle cx="${CX + hw(150, t) * 0.4}" cy="150" r="4" fill="#ffd54a" class="blink" style="filter:drop-shadow(0 0 4px #ffd54a)"/>`;
  }
  return spots(tid, [78, 106, 134, 162, 190], 8, 0.8)
    .map((p, i) => {
      const color = pal[i % pal.length];
      const anim = id !== "warm" ? `class="blink" style="animation-delay:${(i % 5) * 0.28}s;filter:drop-shadow(0 0 3px ${color})"` : `style="filter:drop-shadow(0 0 3px ${color})"`;
      return `<circle cx="${p[0]}" cy="${p[1] + 5}" r="3" fill="${color}" ${anim}/>`;
    })
    .join("");
}

function ornSvg(id, tid) {
  if (ART.orn[id]) return layerArt(ART.orn[id], tid);
  const p = spots(tid, [92, 122, 152, 182], 5, 0.7);
  return p
    .map(([x, y], i) => {
      if (id === "bows") return `<path d="M${x},${y} l-6,-4 v8 Z M${x},${y} l6,-4 v8 Z" fill="#d7263d"/><circle cx="${x}" cy="${y}" r="2" fill="#f6c445"/>`;
      if (id === "cones") return `<ellipse cx="${x}" cy="${y}" rx="4" ry="6" fill="#8a5a33" stroke="#5e3a1e"/>`;
      if (id === "candy") {
        return `<path d="M${x - 2},${y + 8} v-10 a4,4 0 0 1 8,0" fill="none" stroke="#fff" stroke-width="3"/><path d="M${x - 2},${y + 8} v-10 a4,4 0 0 1 8,0" fill="none" stroke="#e8283c" stroke-width="3" stroke-dasharray="2 2"/>`;
      }
      const c = id === "red" ? "#d7263d" : i % 2 ? "#f6c445" : "#cfd6dc";
      return `<circle cx="${x}" cy="${y}" r="6" fill="${c}"/><circle cx="${x - 2}" cy="${y - 2}" r="1.8" fill="#fff" opacity=".7"/>`;
    })
    .join("");
}

function tinselSvg(id, tid) {
  if (ART.tinsel[id]) return layerArt(ART.tinsel[id], tid);
  const t = TREES[tid || "reg"];
  let s = "";
  [70, 100, 130, 160, 190].forEach((y, i) => {
    const h = hw(y + 10, t) * 0.9;
    const a = i % 2 ? 1 : -1;
    const d = `M${CX - h},${y - a * 6} Q${CX},${y + 16} ${CX + h},${y + a * 6}`;
    if (id === "pop") s += `<path d="${d}" fill="none" stroke="#fff6dc" stroke-width="4" stroke-dasharray="1 5" stroke-linecap="round"/>`;
    if (id === "gtin") s += `<path d="${d}" fill="none" stroke="#f6c445" stroke-width="4" stroke-dasharray="3 1.5"/>`;
    if (id === "beads") s += `<path d="${d}" fill="none" stroke="#b5122a" stroke-width="4.5" stroke-dasharray="0.1 6" stroke-linecap="round"/>`;
  });
  if (id === "rain") {
    s += spots(tid, [70, 100, 130, 160, 190], 10, 0.85)
      .map((p) => `<line x1="${p[0]}" y1="${p[1] - 6}" x2="${p[0] + 1}" y2="${p[1] + 12}" stroke="#dfe8ee" stroke-width="1.2" opacity=".9"/>`)
      .join("");
  }
  return s;
}

function topSvg(id) {
  if (ART.top[id]) return croppedArt(ART.top[id], 76, 5, 48, 54);
  if (id === "star") return `<polygon points="100,16 106,32 123,32 109,42 114,58 100,48 86,58 91,42 77,32 94,32" fill="#f6c445" stroke="#c9961a" stroke-width="1.5" style="filter:drop-shadow(0 0 6px #f6c44599)"/>`;
  if (id === "angel") return `<circle cx="100" cy="20" r="5" fill="#ffe0c2"/><ellipse cx="100" cy="12" rx="6" ry="2" fill="none" stroke="#f6c445" stroke-width="1.5"/><path d="M94,26 L106,26 L112,46 L88,46Z" fill="#fff"/><path d="M94,30 Q80,22 82,40 Q90,36 94,34Z M106,30 Q120,22 118,40 Q110,36 106,34Z" fill="#e8f1ff" stroke="#c7d6ee"/>`;
  if (id === "bow") return `<path d="M100,36 Q84,22 86,40 Z M100,36 Q116,22 114,40 Z" fill="#d7263d" stroke="#9e1427"/><circle cx="100" cy="36" r="3.5" fill="#9e1427"/><path d="M98,38 l-6,14 M102,38 l6,14" stroke="#d7263d" stroke-width="3"/>`;
  if (id === "sock") return `<path d="M94,18 h12 v18 q0,8 -8,10 h-10 q-6,0 -6,-6 q0,-5 6,-5 h6Z" fill="#d7263d"/><rect x="92" y="16" width="16" height="6" rx="2" fill="#fff"/>`;
  return "";
}

function giftBox(x, w, h, c, r) {
  return `<rect x="${x}" y="${232 - h}" width="${w}" height="${h}" fill="${c}" rx="2"/><rect x="${x + w / 2 - 2}" y="${232 - h}" width="4" height="${h}" fill="${r}"/><rect x="${x}" y="${232 - h / 2 - 2}" width="${w}" height="4" fill="${r}"/>`;
}

function giftsSvg(id) {
  if (ART.gifts[id]) return croppedArt(ART.gifts[id], 15, 184, 170, 53);
  if (id === "cat") return `<g transform="translate(130,212)"><ellipse cx="10" cy="14" rx="14" ry="8" fill="#e08a3c"/><circle cx="-2" cy="6" r="7" fill="#e08a3c"/><path d="M-8,2 l2,-8 l4,5Z M2,2 l0,-8 l-5,5Z" fill="#e08a3c"/><circle cx="-4" cy="5" r="1" fill="#222"/><circle cx="0" cy="5" r="1" fill="#222"/><path d="M24,14 q10,-2 6,-12" stroke="#e08a3c" stroke-width="4" fill="none"/></g>`;
  if (id === "mand") {
    return `<ellipse cx="138" cy="228" rx="18" ry="5" fill="#3d6fb0"/>` +
      [[128, 222], [138, 220], [148, 222], [133, 215], [143, 215]]
        .map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="6" fill="#ff8c1a"/>`)
        .join("");
  }
  if (id === "train") return `<g><rect x="36" y="212" width="70" height="15" rx="3" fill="#b52e37"/><rect x="42" y="199" width="24" height="19" rx="2" fill="#2d775e"/><rect x="70" y="205" width="10" height="14" fill="#dfb046"/><circle cx="51" cy="230" r="6" fill="#26343a"/><circle cx="88" cy="230" r="6" fill="#26343a"/></g>` + giftBox(111, 30, 24, "#2e6fd8", "#f6c445");
  if (id === "snowman") return `<g><circle cx="140" cy="218" r="14" fill="#f8fbff"/><circle cx="140" cy="198" r="10" fill="#f8fbff"/><path d="M130 189h20v-5h-4v-8h-12v8h-4Z" fill="#233b48"/><circle cx="137" cy="196" r="1.5"/><circle cx="143" cy="196" r="1.5"/><path d="M140 200l9 2-9 2Z" fill="#ec872d"/></g>`;
  if (id === "few") return giftBox(54, 22, 18, "#d7263d", "#f6c445") + giftBox(124, 26, 22, "#2e6fd8", "#fff") + giftBox(152, 18, 14, "#f6c445", "#d7263d");
  if (id === "pile") {
    return giftBox(30, 24, 20, "#2e6fd8", "#fff") + giftBox(52, 20, 26, "#d7263d", "#f6c445") +
      giftBox(118, 28, 24, "#9b4dd6", "#fff") + giftBox(144, 22, 16, "#f6c445", "#d7263d") +
      giftBox(164, 18, 22, "#1faa6b", "#fff") + giftBox(70, 16, 12, "#ff7ab0", "#fff");
  }
  return "";
}

function snowSvg(tid) {
  return layerArt("snow2", tid);
}

const TOP_TIER = { sock: 0, bow: 1, star: 2, angel: 3 };

function bestTop(ids) {
  return [...ids].sort((a, b) => (TOP_TIER[a] ?? 0) - (TOP_TIER[b] ?? 0)).pop();
}

function sockSvg() {
  return `<g transform="translate(154,112) rotate(14)"><path d="M-4,0 h9 v13 q0,6 -6,8 h-8 q-5,0 -5,-5 q0,-4 5,-4 h4Z" fill="#d7263d" stroke="#9e1427" stroke-width="1.5"/><circle cx="2" cy="14" r="2.4" fill="#0f3d2e"/></g>`;
}

function grinchSvg() {
  return `<g transform="translate(62,204)"><ellipse cx="0" cy="8" rx="12" ry="3" fill="#00000030"/><circle cx="0" cy="-4" r="8" fill="#7ec850"/><path d="M-9,-9 l18,0 l-4,-7 l-10,0Z" fill="#2e8b46"/><circle cx="-8" cy="-2" r="1.4" fill="#123"/><circle cx="8" cy="-2" r="1.4" fill="#123"/><path d="M-5,2 q5,4 10,0" stroke="#123" stroke-width="1.6" fill="none"/></g>`;
}

function sourSvg() {
  return (
    `<ellipse cx="140" cy="228" rx="16" ry="5" fill="#5b6470"/>` +
    [[132, 222], [140, 220], [148, 222]].map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="5.5" fill="#8c7a4a"/>`).join("") +
    `<path d="M132,214 q4,-6 8,0 M144,212 q4,-5 8,0" stroke="#4a4a4a" stroke-width="1.2" fill="none"/>`
  );
}

/**
 * Ёлка собирается из всего, что игрок выиграл: вещи одного типа складываются,
 * а не заменяют друг друга. Одна верхушка на макушке, остальные лежат внизу.
 */
function fullTree(pk, fresh) {
  pk = pk || {};
  const arr = (k) => (Array.isArray(pk[k]) ? pk[k].filter(Boolean) : []);
  const has = (k) => arr(k).length > 0;
  const tid = has("fluff") ? "fluffy" : "reg";
  let s = `<svg class="tree" viewBox="0 0 200 240" role="img" ${t("aria-label=\"ёлка\"", "aria-label=\"Christmas tree\"")}><ellipse cx="100" cy="232" rx="90" ry="6" fill="#ffffff22"/>`;
  const wrap = (k, c) => `<g${fresh === k ? ' class="drop"' : ""}>${c}</g>`;

  s += wrap("fluff", treeSvg(tid));
  if (has("snow")) s += wrap("snow", snowSvg(tid));
  arr("tinsel").forEach((id, i) => {
    s += `<g transform="translate(0,${i * 7})">${tinselSvg(id, tid)}</g>`;
  });
  arr("orn").forEach((id, i) => {
    s += `<g transform="translate(${i % 2 ? 3 : -3},${i * 2})">${ornSvg(id, tid)}</g>`;
  });
  arr("lights").forEach((id, i) => {
    s += `<g transform="translate(0,${i * 4})">${lightsSvg(id, tid)}</g>`;
  });
  const tops = arr("top");
  if (tops.length) s += wrap("top", topSvg(bestTop(tops)));
  // Each gift gets its own bounded cell; multiple wide layers never obscure
  // one another or spill outside the tree card.
  const gifts = arr("gifts");
  const width = 184 / Math.max(1, gifts.length);
  gifts.forEach((id, i) => {
    const x = 8 + i * width;
    if (ART.gifts[id]) s += croppedArt(ART.gifts[id], x, 187, width, 50);
    else s += `<svg x="${x}" y="187" width="${width}" height="50" viewBox="20 196 170 40">${giftsSvg(id)}</svg>`;
  });
  tops.filter(id => id !== bestTop(tops)).forEach((id, i) => {
    s += `<svg x="${8 + i * 22}" y="162" width="20" height="28" viewBox="70 0 60 65">${topSvg(id)}</svg>`;
  });
  for (const id of arr("lame")) {
    if (id === "sock") s += sockSvg();
    if (id === "grinch") s += grinchSvg();
    if (id === "sour") s += sourSvg();
  }
  return s + "</svg>";
}

function icon(k, id) {
  if (k === "fluff") return `<svg viewBox="0 0 200 240">${treeSvg("fluffy")}</svg>`;
  if (k === "snow") return `<svg viewBox="0 0 200 240">${treeSvg("reg") + snowSvg("reg")}</svg>`;
  if (k === "mystery") return `<svg viewBox="0 0 200 240">${croppedArt("box", 15, 15, 170, 210)}</svg>`;
  if (k === "top") return `<svg viewBox="70 6 60 56">${topSvg(id)}</svg>`;
  if (k === "gifts") return ART.gifts[id] ? `<svg viewBox="0 0 200 140">${croppedArt(ART.gifts[id], 4, 4, 192, 132)}</svg>` : `<svg viewBox="20 196 170 40">${giftsSvg(id)}</svg>`;
  const f = { lights: lightsSvg, orn: ornSvg, tinsel: tinselSvg }[k];
  return `<svg viewBox="0 0 200 240"><g opacity=".35">${treeSvg("reg")}</g>${f ? f(id, "reg") : ""}</svg>`;
}

// ── сеть ─────────────────────────────────────────────────────────────────

const PING = "__ping";
const PONG = "__pong";

let socket = null;
let retry = 0;
let retiredRoom = false;
let view = null;
let lastMsg = null;
const flags = { start: false, register: false, settings: false, nextLot: -1, ended: false };

function send(msg) {
  if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg));
}
function act(action) {
  send({ type: "action", action: { ...action, turnId: view?.turnId } });
}
function setConn(open) {
  const el = $("conn");
  if (!el) return;
  el.hidden = !open;
  el.className = "conn" + (open ? " fast" : "");
  el.textContent = open ? t("⚡ связь мгновенная", "⚡ connected") : t("переподключаемся…", "Reconnecting…");
}

function connect() {
  if (retiredRoom) return;
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  socket = new WebSocket(`${proto}//${location.host}/ws/${encodeURIComponent(ROOM)}`);

  socket.addEventListener("open", () => {
    retry = 0;
    setConn(true);
    send({ type: "join", token: JOIN_TOKEN });
  });

  socket.addEventListener("message", (event) => {
    if (event.data === PONG) return;
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }
    if (msg.type === "state") {
      ME = msg.you;
      onState(msg);
    }
    else if (msg.type === "error") flashError(msg.error);
  });

  socket.addEventListener("close", () => {
    setConn(false);
    if (retiredRoom) return;
    retry = Math.min(retry + 1, 6);
    const wait = 500 * 2 ** (retry - 1);
    setTimeout(connect, wait);
  });
}

let errorTimer = null;
function flashError(text) {
  if (!text) return;
  const el = $("game").hidden ? $("lwait") : $("ostatus");
  if (!el) return;

  // Комната из прошлой версии: её места заняты идентичностями, которые больше
  // не предъявить. Это не ошибка игрока — предлагаем сразу начать новую.
  if (/older version/i.test(text)) {
    retiredRoom = true;
    socket?.close();
    setScreen("lobby");
    const notice = $("lwait");
    clearTimeout(errorTimer);
    notice.classList.add("bad");
    notice.textContent = t("Эта комната создана в старой версии игры и больше не откроется. ", "This room was created by an older version and can no longer be opened. ");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "newroom";
    btn.textContent = t("Новая комната", "New room");
    btn.style.cssText = "margin-left:6px;padding:4px 12px;border-radius:10px;background:var(--gold);color:#3a2a00;font-weight:700";
    notice.appendChild(btn);
    return;
  }

  el.textContent = errorLabel(text);
  el.classList.add("bad");
  clearTimeout(errorTimer);
  errorTimer = setTimeout(() => {
    el.textContent = "";
    el.classList.remove("bad");
  }, 2600);
  // Старт локальной игры мог не пройти из-за гонки с первым сообщением о
  // состоянии: пока комната ещё в лобби, пробуем ещё раз.
  if (LOCAL && launch && view && view.phase === "lobby" && view.mode === null) {
    flags.start = false;
    setTimeout(() => {
      if (view && view.phase === "lobby" && view.mode === null) sendLocalStart();
    }, 1200);
  }
}

// ── запуск: лендинг / комната ────────────────────────────────────────────

const launch = (() => {
  try {
    const raw = sessionStorage.getItem("elka:launch");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
})();

let draft = [t("Игрок 1", "Player 1"), t("Игрок 2", "Player 2")];

function renderNames() {
  $("names").innerHTML = draft
    .map(
      (n, i) =>
        `<div class="nrow"><input id="nm${i}" data-i="${i}" value="${esc(n)}" maxlength="14" ${t("aria-label=\"Игрок ", "aria-label=\"Player ")}${i + 1}">${
          draft.length > 2 ? `<button data-del="${i}" type="button" ${t("aria-label=\"Убрать игрока\"", "aria-label=\"Remove player\"")}>✕</button>` : ""
        }</div>`,
    )
    .join("");
  $("add").hidden = draft.length >= 6;
}

function setMode(online) {
  $("mLocal").classList.toggle("on", !online);
  $("mOnline").classList.toggle("on", online);
  $("localBox").hidden = online;
  $("onlineBox").hidden = !online;
  if (online) $("oname").value = $("oname").value || MY_NAME;
}

function landingError(text) {
  $("err").textContent = text || "";
}

/** Авто-бюджет пересчитывается при смене числа раундов; ручной не трогаем. */
function syncBudgetPreview() {
  const rpp = Number($("rpp").value);
  const auto = $("budAuto").checked;
  $("bud").disabled = auto;
  if (auto) $("bud").value = String(autoBudget(rpp));
  $("budHint").textContent = auto ? `${t("Авто: $", "Auto: $")}${autoBudget(rpp)}${t(" при ", " for ")}${rpp}${t(" раундах", " rounds")}` : t("Своя сумма: от $10 до $30", "Custom budget: $10–$30");
}

function sendLocalStart() {
  if (!launch) return;
  flags.start = true;
  act({ type: "start", mode: "local", names: launch.names, budget: launch.budget, budgetAuto: launch.budgetAuto !== false, rpp: launch.rpp, seed: launch.seed, timerSec: launch.timerSec ?? 15 });
}

function startLocal() {
  const names = draft.map((n) => n.trim()).filter(Boolean).slice(0, 6);
  if (names.length < 2) return landingError(t("Нужно минимум два игрока", "At least two players are required"));
  const rpp = Number($("rpp").value);
  const budgetAuto = $("budAuto").checked;
  const budget = budgetAuto ? autoBudget(rpp) : Number($("bud").value);
  if (!Number.isInteger(budget) || budget < 10 || budget > 30) return landingError(t("Бюджет: целое от 10 до 30", "Budget must be an integer from 10 to 30"));
  const seed = Math.floor(Math.random() * 2147483647);
  try {
    sessionStorage.setItem("elka:launch", JSON.stringify({ names, budget, budgetAuto, rpp, seed, timerSec: Number($("timer").value) }));
  } catch { /* ignore */ }
  landingError("");
  location.href = `/?room=${newRoomCode(true)}&local=1`;
}

function createRoom() {
  const name = $("oname").value.trim().slice(0, 14);
  if (!name) return landingError(t("Напиши своё имя", "Enter your name"));
  MY_NAME = name;
  write("elka:name", name);
  landingError("");
  location.href = `/?room=${newRoomCode()}&host=1`;
}

function joinRoom() {
  const name = $("oname").value.trim().slice(0, 14);
  if (!name) return landingError(t("Напиши своё имя", "Enter your name"));
  const code = $("ocode").value.trim().toLowerCase();
  if (!isRoomCode(code)) return landingError(t("Код комнаты — 8 символов", "Room code — 8 characters"));
  MY_NAME = name;
  write("elka:name", name);
  landingError("");
  location.href = `/?room=${code}`;
}

// ── состояние с сервера ─────────────────────────────────────────────────

function onState(msg) {
  lastMsg = msg;
  const previous = view;
  view = msg.view;
  audio.transition(previous, view);
  if (view && typeof view.serverNow === "number") serverOffset = view.serverNow - performance.now();

  if (!view) {
    setScreen(LOCAL || ROOM !== "" ? "lobby" : "landing");
    return;
  }

  // Локальный режим: ведущий один раз запускает аукцион.
  if (view.phase === "lobby" && view.mode === null) {
    if (LOCAL && launch && !flags.start && view.host === ME) {
      sendLocalStart();
    } else if (!LOCAL && !view.entries.some((e) => e.id === ME) && !flags.register) {
      flags.register = true;
      act({ type: "register", name: MY_NAME || t("Игрок", "Player") });
    }
  }
  if (view.phase !== "lobby") {
    flags.start = false;
    flags.register = false;
  }

  render();
}

function setScreen(name) {
  $("landing").hidden = name !== "landing";
  $("lobby").hidden = name !== "lobby";
  $("game").hidden = name !== "game";
  $("sub").textContent =
    name === "landing"
      ? t("Аукцион на 2–6 игроков · ставь или пасуй, пока не кончатся деньги", "Auction for 2–6 players · bid or pass until your money runs out")
      : name === "lobby"
        ? t("Онлайн-комната", "Online room")
        : `${t("Аукцион · бюджет $", "Auction · budget $")}${view ? view.budget : 20}${t(" у каждого", " each")}`;
}

function render() {
  if (!view || (view.mode === "local" && !view.youAreHost)) {
    setScreen("landing");
    return;
  }
  if (view.phase === "lobby") {
    setScreen("lobby");
    renderLobby();
    return;
  }
  setScreen("game");
  renderGame();
}

function renderLobby() {
  const online = view.mode !== "local";
  $("lcode").textContent = ROOM.toUpperCase();
  $("lset").textContent = `${t("Бюджет $", "Budget $")}${view.budget} · ${view.rpp}${t(" раунда на игрока", " rounds per player")} · ${view.timerSec ? view.timerSec + t(" с на ход", " s per turn") : t("без таймера", "no timer")}`;

  const list = online ? view.entries : view.names.map((n, i) => ({ id: "L" + i, name: n }));
  $("lplayers").innerHTML =
    list.map((p) => `<li>${esc(p.name)}${p.id === ME ? t(" (ты)", " (you)") : ""}${p.id === view.host ? t(" · ведущий", " · host") : ""}</li>`).join("") ||
    "<li>…</li>";

  const host = view.youAreHost;
  $("lhostbox").hidden = !host;
  $("hbud").value = String(view.budget);
  $("hbud").disabled = view.budgetAuto !== false;
  $("hbudAuto").checked = view.budgetAuto !== false;
  $("hbudHint").textContent = view.budgetAuto !== false ? `${t("Авто: $", "Auto: $")}${view.budget}${t(" при ", " for ")}${view.rpp}${t(" раундах", " rounds")}` : `${t("Своя сумма: $", "Custom budget: $")}${view.budget}`;
  $("hrpp").value = String(view.rpp);
  $("htimer").value = String(view.timerSec ?? 15);
  $("lstart").hidden = !host;
  $("lstart").disabled = list.length < 2 || view.payment?.canStart === false;
  renderPayment($("lpayment"), LOCAL ? null : view.payment, host);
  $("lwait").textContent = host
    ? list.length < 2
      ? t("Ждём хотя бы ещё одного игрока…", "Waiting for at least one more player…")
      : `${t("Игроков: ", "Players: ")}${list.length}${t(". Можно начинать!", ". Ready to start!")}`
    : t("Ждём, пока ведущий начнёт игру…", "Waiting for the host to start…");
}

function currentViewerIndex() {
  if (view.mode === "local") {
    const lot = view.lot;
    if (!lot) return view.votes.next ? view.ids.indexOf(view.votes.next) : -1;
    return lot.res !== null ? (lot.res >= 0 ? lot.res : lot.turn) : lot.turn;
  }
  return view.self;
}

function renderGame() {
  const phase = view.phase;
  const lot = view.lot;
  const local = view.mode === "local";
  $("conn").hidden = false;
  setConn(socket && socket.readyState === WebSocket.OPEN);

  $("rnd").textContent =
    phase === "auction" && lot
      ? `${t("Раунд ", "Round ")}${lot.index}${t(" из ", " of ")}${lot.total} · ${catalogueLabel(lot.cat)}${lot.secret ? t(" · вслепую", " · sealed bids") : ""}`
      : phase === "voting"
        ? t("Ёлки раскрыты · голосование", "Trees revealed · voting")
        : t("Итоги", "Results");

  $("endg").hidden = phase !== "auction" || !view.youAreHost;
  $("again").hidden = !view.youAreHost;
  $("again").disabled = !!view.payment?.settlement && !view.payment.settlement.reported;
  renderPayment($("gpayment"), view.payment, view.youAreHost);
  $("endg").classList.remove("sure");
  $("endg").textContent = t("Завершить игру", "End game");

  $("final").classList.toggle("show", phase === "done");
  $("lot").style.display = phase === "auction" ? "" : "none";

  if (phase === "voting") {
    if (local) {
      const voter = view.votes.next !== null ? view.names[view.ids.indexOf(view.votes.next)] : "";
      $("turn").innerHTML = `${t("Голосует <b>", "Voting: <b>")}${esc(voter)}</b> · ${Math.min(view.votes.count + 1, view.names.length)}${t(" из ", " of ")}${view.names.length}`;
    } else {
      $("turn").innerHTML = view.votes.mine === null ? t("У кого самая не очень ёлка? Жми кнопку под ёлкой", "Which tree is the worst? Tap the button below it") : t("Голос принят · можно передумать, пока голосуют все", "Vote received · you can change it until everyone votes");
    }
  }

  if (phase === "auction" && lot) {
    if (lot.secret) renderSecret(lot);
    else renderBid(lot);
    scheduleNext(lot);
  }

  renderBoards(phase);

  if (phase === "done") {
    const winners = view.winners || [];
    const counts = view.counts || [];
    const max = counts.reduce((m, c) => (c > m ? c : m), 0);
    $("ftitle").textContent =
      winners.length > 1 ? `${t("Ничья: ", "Tie: ")}${winners.map((i) => view.names[i]).join(t(" и ", " and "))}` : `${t("Самая не очень ёлка у ", "The worst tree belongs to ")}${view.names[winners[0]]}!`;
    $("fsub").textContent =
      t("Потрачено: ", "Spent: ") + view.names.map((n, i) => `${n} $${view.spent[i]}`).join(", ") + (max === 0 ? t(" · никто не проголосовал", " · nobody voted") : "") + (view.cashTiebreak ? t(" · равные голоса: решает остаток денег", " · tied votes: remaining cash decides") : "");
  }
}

function whoChips(lot) {
  return `<div class="who">${view.names
    .map((n, p) => `<span class="${p === lot.lead ? "lead" : (lot.out || []).includes(p) ? "out" : ""}">${esc(n)} · $${view.money[p]}</span>`)
    .join("")}</div>`;
}

function nextButton(lot) {
  return `<button type="button" class="next" id="nx">${lot.index < lot.total ? t("Следующий раунд", "Next round") : t("К голосованию", "Go to voting")} →</button><div class="bid" style="width:100%">${t("сам переключится через пару секунд", "automatically continues in a few seconds")}</div>`;
}

/**
 * Полоска таймера. Остаток считается от серверного «сейчас», которое пришло
 * вместе с видом: перевод локальных часов не влияет ни на показ, ни тем более
 * на решение сервера о прошедшем ходе.
 */
function timerBar(lot) {
  if (!view || !view.deadline || !view.timerSec || lot.res !== null) return "";
  return `<div class="tmr" id="tmr"><i id="tmrFill"></i></div><div class="tmr-s" id="tmrLeft"></div>`;
}

function tickTimer() {
  const fill = $("tmrFill");
  if (!fill || !view || !view.deadline || !view.timerSec) return;
  const left = Math.max(0, view.deadline - (performance.now() + serverOffset));
  audio.tick(view.turnId, left);
  const totalMs = (view.lot && view.lot.secret ? 2 : 1) * view.timerSec * 1000;
  fill.style.width = Math.min(100, (left / totalMs) * 100).toFixed(1) + "%";
  const wrap = $("tmr");
  if (wrap) wrap.classList.toggle("low", left <= 5000);
  const label = $("tmrLeft");
  if (label) label.textContent = Math.ceil(left / 1000) + t(" с", " s");
}
setInterval(tickTimer, 200);

function renderBid(lot) {
  const done = lot.res !== null;
  const mine = view.mode === "local" || view.self === lot.turn;
  let line;
  if (!done) {
    if (view.mode === "local") line = `${t("Ход: <b>", "Turn: <b>")}${esc(view.names[lot.turn])}</b>${t(" · у него $", " · has $")}${view.money[lot.turn]}`;
    else line = mine ? `${t("Твой ход! У тебя $", "Your turn! You have $")}${view.money[lot.turn]}` : `${t("Ход: <b>", "Turn: <b>")}${esc(view.names[lot.turn])}</b>${t(" · ждём ставку", " · waiting for a bid")}`;
  } else if (lot.res === -1) {
    line = t("Лот никто не купил", "Nobody bought the lot");
  } else {
    line = `<b>${esc(view.names[lot.res])}</b>${t(" забирает лот за $", " wins the lot for $")}${lot.bid}!` + (lot.tie ? t(" · равные ставки, решает порядок раунда", " · tied bids: round order decides") : "");
    if (lot.reveal) line += `${t("<br>В коробке: <b>", "<br>In the box: <b>")}${esc(catalogueLabel(lot.reveal))}</b>`;
  }
  $("turn").innerHTML = line;

  const money = view.money[lot.turn];
  const sp = lot.sp ?? 1;
  const buttons = !done
    ? [1, 2, 5]
        .map((i) => {
          // Первая ставка — «цена входа минус один плюс шаг».
          const next = lot.bid ? lot.bid + i : sp - 1 + i;
          return `<button type="button" data-inc="${i}" ${next > money || !mine ? "disabled" : ""}>${
            lot.bid ? "+$" + i : t("Ставлю $", "Bid $") + next
          }</button>`;
        })
        .join("") + `<button type="button" class="pass" data-inc="0" ${mine ? "" : "disabled"}${t(">Пас</button>", ">Pass</button>")}`
    : nextButton(lot);

  $("lot").innerHTML = `${icon(lot.k, lot.id).replace("<svg ", '<svg class="ic" ')}
    ${timerBar(lot)}
    <div class="nm">${esc(catalogueLabel(lot.name))}</div>
    <div class="bid">${lot.lead !== null ? `${t("Ставка ", "Bid ")}${esc(view.names[lot.lead])}<b>$${lot.bid}</b>` : `${t("Ставок пока нет<b>от $", "No bids yet<b>from $")}${sp}</b>`}</div>
    <div class="acts">${buttons}</div>
    ${whoChips(lot)}`;
  tickTimer();
}

/** Тайный раунд: суммы вслепую, видно только сколько человек уже поставили. */
function renderSecret(lot) {
  const local = view.mode === "local";
  const done = lot.res !== null;
  const head = icon(lot.k, lot.id).replace("<svg ", '<svg class="ic" ');

  if (!done) {
    const needSeal = local ? view.youAreHost && lot.nextSealer >= 0 : view.self >= 0 && lot.yourSeal === null;
    const who = local && lot.nextSealer >= 0 ? view.names[lot.nextSealer] : null;
    const money = local ? (lot.nextSealer >= 0 ? view.money[lot.nextSealer] : 0) : view.money[view.self];

    $("turn").innerHTML = local
      ? who
        ? `${t("Тайный раунд · ставит <b>", "Sealed-bid round · bidding: <b>")}${esc(who)}</b>${t(" · никто не видит сумму", " · the amount is hidden")}`
        : t("Тайный раунд", "Sealed-bid round")
      : lot.yourSeal === null
        ? t("Тайный раунд · назови сумму вслепую", "Sealed-bid round · enter your secret bid")
        : t("Ставка принята · ждём остальных", "Bid received · waiting for the others");

    const ticks = Array.from(
      { length: lot.sealedTotal },
      (_, i) => `<span class="tick${i < lot.sealedCount ? " on" : ""}">${i < lot.sealedCount ? "✓" : "·"}</span>`,
    ).join("");

    const form = needSeal
      ? `<div class="sealrow"><input id="sealAmt" type="number" min="0" max="${money}" inputmode="numeric" placeholder="0–${money}" ${t("aria-label=\"Твоя ставка\"", "aria-label=\"Your bid\"")}><button type="button" id="sealGo"${t(">Поставить</button>", ">Bid</button>")}</div>
        <div class="hint2">${local ? t(`у ${esc(who || "")}`, `${esc(who || "")} has`) : t("у тебя", "you have")} $${money}${t(" · 0 (пас) или от $", " · 0 (pass) or from $")}${lot.sp ?? 1}</div>`
      : `<div class="hint2"${t(">Ждём остальных…</div>", ">Waiting for the others…</div>")}`;

    $("lot").innerHTML = `${head}
      ${timerBar(lot)}
      <div class="nm">${esc(catalogueLabel(lot.name))}</div>
      <div class="bid">${t("тайные ставки: поставили ", "sealed bids: received ")}${lot.sealedCount}${t(" из ", " of ")}${lot.sealedTotal}<div class="ticks">${ticks}</div></div>
      ${form}
      ${whoChips(lot)}`;
    tickTimer();
    return;
  }

  const rows = (lot.sealed || [])
    .map(
      (x) => `<div class="srow${x.i === lot.res ? " win" : ""}"><span>${esc(view.names[x.i])}</span><b>$${x.amount}</b></div>`,
    )
    .join("");

  let line;
  if (lot.res === -1) line = lot.tie ? t("Ничья в ставках — лот никому", "Tied bids — no sale") : t("Все поставили по $0 — лот не продан", "Everyone bid $0 — no sale");
  else {
    line = `<b>${esc(view.names[lot.res])}</b>${t(" забирает лот за $", " wins the lot for $")}${lot.bid}!` + (lot.tie ? t(" · равные ставки, решает порядок раунда", " · tied bids: round order decides") : "");
    if (lot.reveal) line += `${t("<br>В коробке: <b>", "<br>In the box: <b>")}${esc(catalogueLabel(lot.reveal))}</b>`;
  }
  $("turn").innerHTML = line;

  $("lot").innerHTML = `${head}
    <div class="nm">${esc(catalogueLabel(lot.name))}</div>
    <div class="sealed-list">${rows}</div>
    <div class="acts">${nextButton(lot)}</div>
    ${whoChips(lot)}`;
}

function scheduleNext(lot) {
  if (lot.res === null) return;
  if (flags.nextLot === lot.index) return;
  const allowed = view.mode === "local" || view.youAreHost || view.self === lot.res;
  if (!allowed) return;
  flags.nextLot = lot.index;
  const wait = lot.secret ? 4200 : 2500;
  setTimeout(() => {
    if (view && view.phase === "auction" && view.lot && view.lot.index === lot.index && view.lot.res !== null) {
      act({ type: "next" });
    }
  }, wait);
}

function renderBoards(phase) {
  const revealed = phase === "voting" || phase === "done";
  const viewer = currentViewerIndex();
  const voting = phase === "voting";
  const local = view.mode === "local";
  const nextVoter = local ? view.votes.next : view.self;
  const selfIndex = local ? (view.votes.next ? view.ids.indexOf(view.votes.next) : -1) : view.self;
  const canVote = voting && (local ? true : view.self >= 0) && !(local && view.votes.count >= view.names.length);

  if (!revealed) $("exportStatus").textContent = "";
  $("boards").innerHTML = view.names
    .map((nm, i) => {
      const isViewer = i === viewer;
      const hidden = !revealed && i !== viewer;
      const items = view.items[i] || [];
      const labels = items.map((it) => catalogueLabel(it.n)).join(" · ");
      const counts = revealed && view.counts ? view.counts[i] : null;

      if (hidden) {
        return `<div class="board hid${isViewer ? " act" : ""}"><h3>${esc(nm)}</h3><div class="money">$${view.money[i]}${t(" осталось", " left")}</div><svg class="tree" viewBox="0 0 200 240" role="img" ${t("aria-label=\"скрытая ёлка\"", "aria-label=\"Hidden tree\"")}><path d="M100,40 L150,200 L50,200Z" fill="#ffffff14" stroke="#ffffff33" stroke-width="3" stroke-dasharray="8 6"/><text x="100" y="160" text-anchor="middle" font-size="44" fill="#ffffff66" font-family="Rubik,sans-serif" font-weight="800">?</text></svg><div class="bought">${t("ёлка скрыта до конца игры", "tree hidden until the end")}</div></div>`;
      }

      const canExport = revealed && (local || view.self === i);
      const exportButtons = canExport ? '<div class="tree-export"><button type="button" data-export="download">'+t("Скачать PNG","Download PNG")+'</button><button type="button" data-export="share">'+t("Поделиться","Share")+'</button></div>' : "";
      let voteBtn = "";
      if (revealed && !(phase === "done" && view.counts && view.counts.reduce((a, b) => a + b, 0) === 0)) {
        const mine = view.votes.mine === i;
        // За свою ёлку голосовать нельзя: кнопка выключена, сервер проверяет сам.
        const own = i === selfIndex;
        const dis = !canVote || own || (local && nextVoter !== null && view.votes.count >= view.names.length);
        const style = `display:${voting ? "inline-block" : "none"}`;
        voteBtn = `<button type="button" class="vote${mine ? " on" : ""}" data-v="${i}" style="${style}" ${dis ? "disabled" : ""}>${
          own ? t("своя ёлка", "your own tree") : mine ? t("твой выбор", "your choice") : t("Самая не очень", "Worst tree")
        }</button>`;
      }

      const title = `${counts !== null ? `${t("голосов: ", "votes: ")}${counts} · ` : ""}`;
      return `<div class="board${isViewer ? " act" : ""}"><h3>${esc(nm)}${local ? "" : view.self === i ? t(" (ты)", " (you)") : ""}</h3>
        <div class="money">$${view.money[i]}${t(" осталось", " left")}</div>
        ${counts !== null ? `<div class="bought">${title}</div>` : ""}
        ${fullTree(view.picks[i], view.fresh && view.fresh.p === i ? view.fresh.k : null)}
        <div class="bought">${labels ? esc(labels) : t("ещё ничего не куплено", "Nothing bought yet")}</div>${voteBtn}${exportButtons}</div>`;
    })
    .join("");
}

// ── клики ────────────────────────────────────────────────────────────────

/** Отправить тайную ставку: суммы на сервер уходят, наружу — только факт. */
function submitSeal() {
  const input = $("sealAmt");
  if (!input || !view || !view.lot) return;
  const local = view.mode === "local";
  const money = local ? view.money[view.lot.nextSealer] : view.money[view.self];
  const amount = Number(input.value);
  const minimum = view.lot.sp ?? 1;
  if (!Number.isInteger(amount) || amount < 0 || amount > money || (amount !== 0 && amount < minimum)) {
    return flashError(`${t("Ставка: 0 или целое от $", "Bid: 0 or an integer from $")}${minimum}${t(" до $", " to $")}${money}`);
  }
  const action = { type: "seal", amount };
  if (local) action.voter = view.lot.nextSealer;
  act(action);
}

let exportBusy = false;
async function handleTreeExport(button) {
  if (exportBusy || !view || !["voting","done"].includes(view.phase)) return;
  const card = button.closest(".board");
  const tree = card?.querySelector("svg.tree");
  if (!tree || card.classList.contains("hid")) return;
  exportBusy = true;
  const status=$("exportStatus");
  status.textContent=t("Готовим изображение…","Preparing image…");
  try {
    const result=await exportTree(tree,button.dataset.export==="share");
    status.textContent=result==="shared"?t("Изображение отправлено","Image shared"):
      result==="cancelled"?t("Отправка отменена","Sharing cancelled"):
      result==="fallback"?t("Изображение скачано — его можно отправить из галереи","Image downloaded — share it from your gallery"):
      t("Изображение скачано","Image downloaded");
  } catch {
    status.textContent=t("Не удалось сохранить изображение. Попробуйте ещё раз.","Could not save the image. Please try again.");
  } finally { exportBusy=false; }
}

function switchLanguage() {
  const previous=locale();
  const oldDefaults=previous==="en"?"Player ":"Игрок ";
  const sealed=$("sealAmt")?.value;
  const next=previous==="en"?"ru":"en";
  setLanguage(next);
  const url=new URL(location.href);
  if(url.searchParams.has("lang")) { url.searchParams.set("lang",next); history.replaceState(null,"",url); }
  draft=draft.map((name,i)=>name===oldDefaults+(i+1)?t("Игрок ","Player ")+(i+1):name);
  localizeStatic();
  audio.refresh();
  renderNames();
  syncBudgetPreview();
  if(retiredRoom) flashError("older version");
  else if(view) render();
  else setScreen(ROOM?"lobby":"landing");
  if(sealed!==undefined && $("sealAmt")) $("sealAmt").value=sealed;
  $("err").textContent="";
  $("exportStatus").textContent="";
}

document.addEventListener("click", (event) => {
  const target = event.target.closest("button");
  if (!target) return;
  if (target.id === "langSwitch") return switchLanguage();
  if (target.dataset.export) return void handleTreeExport(target);
  if (target.dataset.pay) return handlePayment(target, view?.payment, act);

  if (target.id === "add") {
    if (draft.length < 6) {
      draft.push(t("Игрок ", "Player ") + (draft.length + 1));
      renderNames();
    }
    return;
  }
  if (target.dataset.del != null) {
    draft.splice(Number(target.dataset.del), 1);
    renderNames();
    return;
  }
  if (target.id === "mLocal" || target.id === "mOnline") {
    setMode(target.id === "mOnline");
    return;
  }
  if (target.id === "localGo") return startLocal();
  if (target.id === "oCreate") return createRoom();
  if (target.id === "oJoin") return joinRoom();
  if (target.id === "lleave") return (location.href = "/");
  if (target.id === "newroom") return (location.href = "/");
  if (target.id === "lstart") return act({ type: "start", mode: "online", budget: Number($("hbud").value), budgetAuto: $("hbudAuto").checked, rpp: Number($("hrpp").value), timerSec: Number($("htimer").value), seed: Math.floor(Math.random() * 2147483647) });
  if (target.id === "nx") return act({ type: "next" });
  if (target.id === "sealGo") return submitSeal();
  if (target.id === "endg") {
    if (!target.classList.contains("sure")) {
      target.classList.add("sure");
      target.textContent = t("Точно завершить? Нажми ещё раз", "End the game? Tap again to confirm");
      setTimeout(() => {
        target.classList.remove("sure");
        target.textContent = t("Завершить игру", "End game");
      }, 4000);
      return;
    }
    return act({ type: "end" });
  }
  if (target.id === "again") {
    flags.nextLot = -1;
    return send({ type: "reset" });
  }
  if (target.dataset.inc != null && target.closest("#lot")) {
    const inc = Number(target.dataset.inc);
    return act(inc ? { type: "bid", inc } : { type: "pass" });
  }
  if (target.dataset.v != null && target.closest("#boards")) {
    const targetIndex = Number(target.dataset.v);
    if (view.mode === "local") return act({ type: "vote", voter: view.votes.count, target: targetIndex });
    return act({ type: "vote", target: targetIndex });
  }
});

document.addEventListener("input", (event) => {
  const input = event.target;
  if (input.dataset && input.dataset.i != null) draft[Number(input.dataset.i)] = input.value;
});

document.addEventListener("change", (event) => {
  const input = event.target;
  if (input.id === "hrpp") return act({ type: "settings", rpp: Number(input.value) });
  if (input.id === "htimer") return act({ type: "settings", timerSec: Number(input.value) });
  if (input.id === "hbudAuto") return act({ type: "settings", budgetAuto: input.checked });
  if (input.id === "hbud") {
    const budget = Number(input.value);
    if (!Number.isInteger(budget) || budget < 10 || budget > 30) return flashError(t("Бюджет: целое от 10 до 30", "Budget must be an integer from 10 to 30"));
    return act({ type: "settings", budget, budgetAuto: false });
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  if (event.target.id === "ocode") joinRoom();
  else if (event.target.id === "sealAmt") submitSeal();
});

// ── конфетти и снег ─────────────────────────────────────────────────────

function confetti() {
  const colors = ["#d7263d", "#f6c445", "#2ed573", "#1e90ff", "#fff"];
  for (let i = 0; i < 70; i++) {
    const bit = document.createElement("i");
    bit.className = "conf";
    bit.style.left = Math.random() * 100 + "vw";
    bit.style.background = colors[i % 5];
    bit.style.animationDelay = Math.random() * 0.8 + "s";
    document.body.appendChild(bit);
    setTimeout(() => bit.remove(), 3600);
  }
}

const snow = $("snow");
if (snow) {
  snow.innerHTML = Array.from(
    { length: 40 },
    () => `<i style="left:${Math.random() * 100}%;animation-duration:${6 + Math.random() * 8}s;animation-delay:-${Math.random() * 12}s;transform:scale(${0.4 + Math.random()})"></i>`,
  ).join("");
}

// ── старт ────────────────────────────────────────────────────────────────

localizeStatic();
$("oname").value = MY_NAME;
$("ocode").value = "";
renderNames();
$("rpp").value = "3";
$("rpp").addEventListener("change", syncBudgetPreview);
$("budAuto").addEventListener("change", syncBudgetPreview);
syncBudgetPreview();
setMode(false);

if (ROOM) {
  setScreen("lobby");
  connect();
} else {
  setScreen("landing");
}

// Показываем конфетти, когда все проголосовали.
let celebrated = false;
setInterval(() => {
  if (view && view.phase === "done" && !celebrated) {
    celebrated = true;
    confetti();
  }
  if (view && view.phase !== "done") celebrated = false;
}, 600);

// ── стенд: только для хостов вида *-staging.* ────────────────────────────
// Ничего не меняет в игре: помечает вкладку, запрещает индексацию и
// просит поисковики не кэшировать. На боевом хосте этот блок не срабатывает.

if (/(^|[.-])staging\./.test(location.hostname) || location.hostname.includes("-staging.")) {
  document.title = "STAGING · " + document.title;

  const robots = document.createElement("meta");
  robots.name = "robots";
  robots.content = "noindex,nofollow,noarchive";
  document.head.appendChild(robots);

  const badge = document.createElement("div");
  badge.id = "stagingBadge";
  badge.textContent = "STAGING";
  badge.style.cssText =
    "position:fixed;left:10px;bottom:10px;z-index:50;background:#d7263d;color:#fff;" +
    "font:700 12px/1 Rubik,system-ui,sans-serif;letter-spacing:.12em;padding:7px 10px;" +
    "border-radius:8px;opacity:.92;pointer-events:none";
  document.body.appendChild(badge);
}

// ── версия сборки: один контролируемый reload на релиз ────────────────────
// index.html несёт хеш бандла, version.json — актуальный хеш. Если они
// расходятся, вкладка один раз перезагружается в новую сборку. Ключ в
// sessionStorage привязан к версии, поэтому цикла быть не может.

const BUILD = document.querySelector('meta[name="build"]')?.content || "";

if (BUILD) {
  (async () => {
    try {
      const res = await fetch("/version.json", { cache: "no-store" });
      if (!res.ok) return;
      const { v } = await res.json();
      if (typeof v !== "string" || !/^[a-f0-9]{12}$/.test(v) || v === BUILD) return;
      const reloadKey = "elka:reloaded:" + v;
      if (sessionStorage.getItem(reloadKey)) return;
      sessionStorage.setItem(reloadKey, "1");
      location.reload();
    } catch {
      /* офлайн или нет version.json — остаёмся на текущей сборке */
    }
  })();
}
