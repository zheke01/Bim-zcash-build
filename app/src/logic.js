/**
 * «Собери ёлку» — новогодний аукцион на 2–6 игроков.
 *
 * Серверная половина игры: шесть чистых функций. Комната даёт сокеты, комнаты
 * по коду и персистентность; здесь только правила.
 *
 * Два режима живут в одном состоянии:
 *   mode "local"  — один телефон, все игроки ходят с одного устройства
 *                   (ведущий = владелец устройства действует за того, чей ход);
 *   mode "online" — каждый со своего, каждый действует только за себя.
 *
 * Каждый третий раунд — тайный: все одновременно называют сумму вслепую,
 * видно только сколько человек уже поставили, суммы открываются разом.
 *
 * Купленное не пропадает: вещи одного типа складываются, а не заменяют друг
 * друга (две мишуры на ёлке — две мишуры).
 *
 * Детерминизм: весь случайный выбор идёт через засеянный ГПСЧ, затравка
 * приходит в состоянии и продвигается внутри applyAction. Date/Math.random нет.
 *
 * See ../AGENTS.md for the full contract.
 */

export const meta = { game: "Собери ёлку", minPlayers: 1, maxPlayers: 6 };

const CATS = [
  { k: "fluff", t: "Ёлка", o: [{ id: "fluffy", n: "Пушистая ёлка" }] },
  { k: "snow", t: "Ёлка", o: [{ id: "snowy", n: "Заснеженная ёлка" }] },
  {
    k: "lights",
    t: "Гирлянда",
    o: [
      { id: "one", n: "Одна лампочка" },
      { id: "warm", n: "Тёплые жёлтые" },
      { id: "multi", n: "Разноцветные (мигают)" },
      { id: "rainbow", n: "Мигающая радуга" },
    ],
  },
  {
    k: "orn",
    t: "Игрушки",
    o: [
      { id: "cones", n: "Шишки со двора" },
      { id: "candy", n: "Леденцы-тросточки" },
      { id: "red", n: "Красные шары" },
      { id: "gold", n: "Золото и серебро" },
    ],
  },
  {
    k: "tinsel",
    t: "Мишура",
    o: [
      { id: "pop", n: "Гирлянда из попкорна" },
      { id: "gtin", n: "Золотая мишура" },
      { id: "beads", n: "Красные бусы" },
      { id: "rain", n: "Серебряный дождь" },
    ],
  },
  {
    k: "top",
    t: "Верхушка",
    o: [
      { id: "sock", n: "Носок" },
      { id: "bow", n: "Красный бант" },
      { id: "star", n: "Золотая звезда" },
      { id: "angel", n: "Ангел" },
    ],
  },
  {
    k: "gifts",
    t: "Подарки под ёлкой",
    o: [
      { id: "cat", n: "Кот под ёлкой" },
      { id: "few", n: "Три подарка" },
      { id: "pile", n: "Гора подарков" },
      { id: "mand", n: "Миска мандаринов" },
    ],
  },
];

/** «Не очень» подарки — только из мистери боксов. */
const LAME = [
  { id: "sock", n: "Дырявый носок" },
  { id: "grinch", n: "Гринч под ёлкой" },
  { id: "sour", n: "Прокисшие мандарины" },
];
const CAT_DROP = { id: "catdrop", n: "Кот уронил ёлку" };

const PICK_KEYS = ["fluff", "snow", "lights", "orn", "tinsel", "top", "gifts", "lame"];
const MYSTERY_NAME = "Мистери бокс";
const MYSTERY_CAT = "Сюрприз";
const BUDGET_MIN = 10;
const BUDGET_MAX = 30;
/** Default budget by rounds per player: about $6–7 per lot. */
const BUDGET_BY_RPP = { 2: 14, 3: 20, 4: 26 };
const budgetDefault = (rpp) => BUDGET_BY_RPP[rpp] ?? 20;
const validBudget = (value) => Number.isInteger(value) && value >= BUDGET_MIN && value <= BUDGET_MAX;
const ROUNDS = [2, 3, 4];
/** Seconds per turn; 0 disables the timer. Mirrors TIMER_OPTIONS in timers.ts. */
const TIMERS = [0, 10, 15, 20, 30];
const DEFAULT_TIMER = 15;

const SECRET_EVERY = 3; // каждый третий раунд — тайный
const BOXES_PER = 3; // примерно каждый третий лот — мистери бокс
const BOX_EMPTY = 0.2; // пустая коробка
const BOX_LAME = 0.45; // ...а до этой доли — «не очень» подарок

// ── helpers ──────────────────────────────────────────────────────────────

const ok = () => ({ ok: true });
const no = (error) => ({ ok: false, error });

function cleanName(value) {
  return typeof value === "string" ? value.trim().slice(0, 14) : "";
}

function categoryOf(k) {
  return CATS.find((c) => c.k === k) || null;
}

function itemOf(k, id) {
  if (k === "lame") return LAME.find((l) => l.id === id) || (id === CAT_DROP.id ? CAT_DROP : null);
  const c = categoryOf(k);
  if (!c) return null;
  return c.o.find((o) => o.id === id) || null;
}

function itemName(k, id) {
  const item = itemOf(k, id);
  return item ? item.n : id;
}

function emptyPicks() {
  const out = {};
  for (const k of PICK_KEYS) out[k] = [];
  return out;
}

function clonePicks(pick) {
  const out = {};
  for (const k of PICK_KEYS) out[k] = Array.isArray(pick && pick[k]) ? [...pick[k]] : [];
  return out;
}

function owns(pick, k, id) {
  return Array.isArray(pick[k]) && pick[k].includes(id);
}

function pushItem(pick, k, id) {
  if (!Array.isArray(pick[k])) pick[k] = [];
  if (!pick[k].includes(id)) pick[k].push(id);
}

/** mulberry32 — маленький детерминированный ГПСЧ, затравка живёт в состоянии. */
function makeRng(seed) {
  let a = seed >>> 0;
  return {
    next() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    seed() {
      return a;
    },
  };
}

function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

function isPlayer(state, playerId) {
  if (state.ids.includes(playerId)) return true;
  return state.mode === "local" && playerId === state.host;
}

function turnOf(state) {
  return state.lot ? state.ids[state.lot.turn] : null;
}

function myTurn(state, playerId) {
  if (!state.lot) return false;
  return state.mode === "local" ? playerId === state.host : playerId === turnOf(state);
}

function ownedItems(pick) {
  if (!pick) return [];
  const out = [];
  for (const c of CATS) {
    const ids = Array.isArray(pick[c.k]) ? pick[c.k] : [];
    for (const id of ids) out.push({ k: c.k, id, n: itemName(c.k, id) });
  }
  const lame = Array.isArray(pick.lame) ? pick.lame : [];
  for (const id of lame) out.push({ k: "lame", id, n: itemName("lame", id) });
  return out;
}

function tally(state) {
  const counts = state.ids.map((_, i) => state.voteOrder.filter((v) => state.votes[v] === i).length);
  const max = counts.reduce((m, c) => (c > m ? c : m), 0);
  const worst = state.ids.map((_, i) => i).filter((i) => counts[i] === max && max > 0);

  // Равные голоса решает кошелёк: у кого меньше денег, тот и «хуже».
  let winners = worst;
  let cashTiebreak = false;
  if (worst.length > 1) {
    const least = Math.min(...worst.map((i) => state.money[i]));
    winners = worst.filter((i) => state.money[i] === least);
    cashTiebreak = winners.length < worst.length;
  }
  return { counts, max, winners, cashTiebreak };
}

// ── setup ────────────────────────────────────────────────────────────────

export function setup(players) {
  const list = Array.isArray(players) ? players.map(String) : [];
  return {
    phase: "lobby", // lobby | auction | voting | done
    host: list[0] ?? null,
    mode: null, // "local" | "online"
    budget: 20,
    budgetAuto: true,
    rpp: 3,
    timerSec: DEFAULT_TIMER,
    entries: [], // регистрации онлайн-игроков: [{id, name}]
    names: [],
    ids: [],
    money: [],
    picks: [],
    lots: [],
    li: 0,
    first: 0,
    lot: null,
    votes: {}, // voterId -> target index
    voteOrder: [],
    fresh: null, // для анимации «только что повесили»
    seed: 1,
  };
}

// ── validate ─────────────────────────────────────────────────────────────

export function validateAction(state, playerId, action) {
  const s = state || {};
  const a = action && typeof action === "object" ? action : {};

  switch (a.type) {
    case "register": {
      if (s.phase !== "lobby") return no("игра уже началась");
      if (s.mode === "local") return no("в этом режиме имена задаёт ведущий");
      if (!cleanName(a.name)) return no("напиши своё имя");
      if (!s.entries.some((e) => e.id === playerId) && s.entries.length >= 6) {
        return no("в комнате уже 6 игроков");
      }
      return ok();
    }

    case "settings": {
      if (s.phase !== "lobby") return no("игра уже началась");
      if (playerId !== s.host) return no("настройки меняет ведущий");
      if (a.budget !== undefined && !validBudget(a.budget)) return no("бюджет: целое от 10 до 30");
      if (a.budgetAuto !== undefined && typeof a.budgetAuto !== "boolean") return no("неизвестный режим бюджета");
      if (a.rpp != null && !ROUNDS.includes(a.rpp)) return no("раундов на игрока: 2, 3 или 4");
      if (a.timerSec != null && !TIMERS.includes(a.timerSec)) return no("таймер: 0, 10, 15, 20 или 30 секунд");
      return ok();
    }

    case "start": {
      if (s.phase !== "lobby") return no("игра уже началась");
      if (playerId !== s.host) return no("игру начинает ведущий");
      if (a.mode !== "local" && a.mode !== "online") return no("неизвестный режим");
      if (a.budget !== undefined && !validBudget(a.budget)) return no("бюджет: целое от 10 до 30");
      if (a.budgetAuto !== undefined && typeof a.budgetAuto !== "boolean") return no("неизвестный режим бюджета");
      if (!ROUNDS.includes(a.rpp)) return no("раундов на игрока: 2, 3 или 4");
      if (a.timerSec != null && !TIMERS.includes(a.timerSec)) return no("таймер: 0, 10, 15, 20 или 30 секунд");
      if (!Number.isInteger(a.seed) || a.seed < 0) return no("нужна затравка");
      if (a.mode === "local") {
        if (!Array.isArray(a.names) || a.names.length < 2 || a.names.length > 6) {
          return no("игроков от 2 до 6");
        }
        if (a.names.map(cleanName).some((n) => !n)) return no("у каждого игрока должно быть имя");
      } else if (s.entries.length < 2) {
        return no("нужно минимум 2 игрока");
      }
      return ok();
    }

    case "bid":
    case "pass": {
      if (s.phase !== "auction" || !s.lot) return no("сейчас не аукцион");
      if (s.lot.secret) return no("этот раунд тайный — ставь сумму вслепую");
      if (s.lot.res !== null) return no("лот уже разыгран");
      if (!myTurn(s, playerId)) return no("не твой ход");
      if (s.lot.out.includes(s.lot.turn)) return no("ты уже пас");
      if (a.type === "pass") return ok();
      if (![1, 2, 5].includes(a.inc)) return no("ставка: +$1, +$2 или +$5");
      // Первая ставка — «цена минус один плюс шаг», как в артефакте.
      const next = s.lot.bid === 0 ? s.lot.sp - 1 + a.inc : s.lot.bid + a.inc;
      if (next > s.money[s.lot.turn]) return no("не хватает денег");
      return ok();
    }

    case "seal": {
      if (s.phase !== "auction" || !s.lot || !s.lot.secret) return no("сейчас обычный раунд");
      if (s.lot.res !== null) return no("раунд уже закрыт");
      let voter;
      if (s.mode === "local") {
        if (playerId !== s.host) return no("ставит устройство");
        const next = s.ids.findIndex((_, i) => !(i in s.lot.sealed));
        if (!Number.isInteger(a.voter) || a.voter !== next) return no("сейчас ставит другой игрок");
        voter = next;
      } else {
        voter = s.ids.indexOf(playerId);
        if (voter < 0) return no("зритель не ставит");
      }
      if (voter in s.lot.sealed) return no("ты уже поставил");
      if (!Number.isInteger(a.amount) || a.amount < 0) return no("сумма — целое число от 0");
      if (a.amount > s.money[voter]) return no("не хватает денег");
      // Ноль — это пас и допустим всегда; положительная ставка — не ниже входа.
      if (a.amount > 0 && a.amount < s.lot.sp) return no(`минимальная ставка — $${s.lot.sp}`);
      return ok();
    }

    case "next": {
      if (s.phase !== "auction" || !s.lot || s.lot.res === null) return no("ещё рано");
      if (!isPlayer(s, playerId)) return no("зритель не может");
      return ok();
    }

    case "end": {
      if (s.phase !== "auction") return no("аукцион уже закончен");
      if (s.host !== playerId) return no("игру завершает ведущий");
      return ok();
    }

    case "vote": {
      if (s.phase !== "voting") return no("голосование ещё не началось");
      const target = a.target;
      if (!Number.isInteger(target) || target < 0 || target >= s.ids.length) {
        return no("голос не за ту ёлку");
      }
      if (s.mode === "local") {
        if (playerId !== s.host) return no("голосует устройство");
        if (a.voter !== s.voteOrder.length) return no("сейчас голосует другой игрок");
      } else {
        if (!s.ids.includes(playerId)) return no("зритель не голосует");
      }
      // За себя голосовать нельзя — сервер проверяет это независимо от кнопки.
      const voterIndex = s.mode === "local" ? a.voter : s.ids.indexOf(playerId);
      if (target === voterIndex) return no("за себя голосовать нельзя");
      return ok();
    }

    default:
      return no("unknown action");
  }
}

// ── lot building / auction flow (работают на копии состояния) ────────────

function buildLots(nPlayers, rpp, rng) {
  const pool = [];
  for (const c of CATS) for (const o of c.o) pool.push({ k: c.k, id: o.id });
  shuffle(pool, rng);

  const total = Math.min(Math.max(nPlayers * rpp, 1), pool.length);
  const lots = pool.slice(0, total);

  const boxes = Math.min(total, Math.max(1, Math.round(total / BOXES_PER)));
  const slots = Array.from({ length: total }, (_, i) => i);
  shuffle(slots, rng);
  slots.slice(0, boxes).forEach((slot, i) => {
    lots[slot] = { k: "mystery", id: "box" + (i + 1) };
  });
  return lots;
}

function isSecretRound(index) {
  return (index + 1) % SECRET_EVERY === 0;
}

/**
 * Цена входа в лот: $1 в первой половине и $2 со второй.
 * `index` — номер лота с нуля, как в артефакте.
 */
function startPrice(index, total) {
  return 1 + Math.floor((2 * index) / Math.max(1, total));
}

function startLot(s) {
  const n = s.ids.length;
  const total = s.lots.length;

  let price = startPrice(s.li, total);
  while (s.li < s.lots.length && !s.ids.some((_, i) => s.money[i] >= price)) {
    s.li++;
    price = startPrice(s.li, total);
  }
  if (s.li >= s.lots.length) {
    s.phase = "voting";
    s.lot = null;
    s.fresh = null;
    return;
  }

  const out = s.ids.map((_, i) => i).filter((i) => s.money[i] < price);
  let turn = s.first % n;
  while (out.includes(turn)) turn = (turn + 1) % n;
  s.first = (s.first + 1) % n;

  const def = s.lots[s.li];
  const secret = isSecretRound(s.li);
  s.lot = {
    k: def.k,
    id: def.id,
    secret,
    sp: price, // стартовая цена лота
    turn0: turn, // первый игрок раунда: решает ничьи в тайных ставках
    bid: 0,
    lead: null,
    out,
    turn,
    res: null,
    reveal: null,
    sealed: {}, // index -> сумма (до раскрытия наружу не уходит)
    order: [], // кто уже поставил, в порядке отправки
    list: [], // после раскрытия: [{i, amount}]
    tie: false,
  };

  // Не хватает на вход — автоматически ставим 0, даже без таймера.
  if (secret) {
    s.ids.forEach((_, i) => {
      if (s.money[i] < price) {
        s.lot.sealed[i] = 0;
        s.lot.order.push(i);
      }
    });
  }
}

/** Выдать лот игроку: обычная вещь или содержимое мистери бокса. */
function grantLot(s, p, lot, rng) {
  const pick = clonePicks(s.picks[p]);

  if (lot.k !== "mystery") {
    pushItem(pick, lot.k, lot.id);
    s.picks[p] = pick;
    s.fresh = { p, k: lot.k };
    return;
  }

  const roll = rng.next();
  if (roll < BOX_EMPTY) {
    lot.reveal = "пустая коробка";
    s.fresh = null;
    return;
  }
  if (roll < BOX_LAME) {
    const free = LAME.filter((l) => !owns(pick, "lame", l.id));
    if (free.length === 0) {
      // Все «не очень» уже собраны — тогда кот роняет ёлку.
      lot.reveal = dropSomething(pick, rng);
    } else {
      const lame = free[Math.floor(rng.next() * free.length)];
      pushItem(pick, "lame", lame.id);
      lot.reveal = lame.n;
    }
    s.picks[p] = pick;
    s.fresh = { p, k: "lame" };
    return;
  }

  const pool = [];
  for (const c of CATS) {
    for (const o of c.o) {
      if ((c.k === "fluff" || c.k === "snow") && (pick[c.k] || []).length > 0) continue;
      if (owns(pick, c.k, o.id)) continue;
      pool.push({ k: c.k, id: o.id, n: o.n });
    }
  }
  if (pool.length === 0) {
    lot.reveal = "коробка с конфетти";
    s.fresh = null;
    return;
  }
  const item = pool[Math.floor(rng.next() * pool.length)];
  pushItem(pick, item.k, item.id);
  s.picks[p] = pick;
  s.fresh = { p, k: item.k };
  lot.reveal = item.n;
}

/** «Кот уронил ёлку»: одна купленная вещь разбивается. */
function dropSomething(pick, rng) {
  const owned = [];
  for (const c of CATS) for (const id of pick[c.k] || []) owned.push({ k: c.k, id });
  if (owned.length === 0) return "Кот уронил ёлку — но ничего не разбилось";
  const victim = owned[Math.floor(rng.next() * owned.length)];
  pick[victim.k] = (pick[victim.k] || []).filter((id) => id !== victim.id);
  return `Кот уронил ёлку — пропала «${itemName(victim.k, victim.id)}»`;
}

/** Кто-то спасовал или поднял: либо передаём ход, либо закрываем лот. */
function advance(s, rng) {
  const lot = s.lot;
  const n = s.ids.length;

  s.ids.forEach((_, p) => {
    if (p !== lot.lead && !lot.out.includes(p) && s.money[p] <= lot.bid) lot.out.push(p);
  });

  for (let step = 1; step <= n; step++) {
    const p = (lot.turn + step) % n;
    if (p !== lot.lead && !lot.out.includes(p)) {
      lot.turn = p;
      return;
    }
  }

  if (lot.lead === null) {
    lot.res = -1;
    s.fresh = null;
    return;
  }

  s.money[lot.lead] -= lot.bid;
  lot.res = lot.lead;
  grantLot(s, lot.lead, lot, rng);
}

/** Все поставили вслепую — открываем суммы. */
/**
 * Ничью в тайных ставках решает порядок хода этого раунда: первый по кругу
 * от `turn0`, а не тот, чьё сообщение долетело раньше.
 */
function firstInRoundOrder(from, candidates, n) {
  for (let step = 0; step < n; step++) {
    const index = (from + step) % n;
    if (candidates.includes(index)) return index;
  }
  return candidates[0];
}

function resolveSecret(s, rng) {
  const lot = s.lot;
  const entries = lot.order.map((i) => ({ i, amount: lot.sealed[i] }));
  entries.sort((a, b) => b.amount - a.amount || a.i - b.i);
  lot.list = entries;

  const max = entries.reduce((m, e) => (e.amount > m ? e.amount : m), 0);
  if (max === 0) {
    // Все поставили по нулю — лот не продан.
    lot.tie = false;
    lot.res = -1;
    s.fresh = null;
    return;
  }

  const top = entries.filter((e) => e.amount === max).map((e) => e.i);
  const winner = top.length === 1 ? top[0] : firstInRoundOrder(lot.turn0, top, s.ids.length);

  s.money[winner] -= max;
  lot.bid = max;
  lot.lead = winner;
  lot.res = winner;
  lot.tie = top.length > 1;
  grantLot(s, winner, lot, rng);
}

function startAuction(s, seed) {
  s.money = s.ids.map(() => s.budget);
  s.picks = s.ids.map(() => emptyPicks());
  s.lots = buildLots(s.ids.length, s.rpp, makeRng(seed));
  s.li = 0;
  s.first = 0;
  s.lot = null;
  s.votes = {};
  s.voteOrder = [];
  s.fresh = null;
  s.phase = "auction";
  startLot(s);
}

// ── apply ────────────────────────────────────────────────────────────────

export function applyAction(state, playerId, action) {
  const base = state;
  const s = {
    ...base,
    entries: base.entries.map((e) => ({ ...e })),
    names: [...base.names],
    ids: [...base.ids],
    money: [...base.money],
    picks: base.picks.map((p) => clonePicks(p)),
    lots: base.lots.map((l) => ({ ...l })),
    lot: base.lot
      ? {
          ...base.lot,
          out: [...base.lot.out],
          order: [...base.lot.order],
          sealed: { ...base.lot.sealed },
          list: [...base.lot.list],
        }
      : null,
    votes: { ...base.votes },
    voteOrder: [...base.voteOrder],
  };

  let rng = null;
  const R = () => (rng ??= makeRng(s.seed));
  const a = action || {};

  switch (a.type) {
    case "register": {
      const name = cleanName(a.name);
      const seen = s.entries.find((e) => e.id === playerId);
      if (seen) seen.name = name;
      else s.entries.push({ id: playerId, name });
      return s;
    }

    case "settings": {
      if (a.rpp != null) s.rpp = a.rpp;
      if (a.timerSec != null) s.timerSec = a.timerSec;
      // Авто следует за числом раундов; ручная сумма не перезаписывается.
      if (a.budgetAuto === true) s.budgetAuto = true;
      else if (a.budgetAuto === false || a.budget !== undefined) {
        s.budgetAuto = false;
        if (a.budget !== undefined) s.budget = a.budget;
      }
      if (s.budgetAuto) s.budget = budgetDefault(s.rpp);
      return s;
    }

    case "start": {
      s.seed = a.seed >>> 0;
      s.rpp = a.rpp;
      // Missing fields preserve an existing lobby choice; an explicitly
      // supplied budget without a flag is a manual override.
      s.budgetAuto = a.budgetAuto ?? (a.budget !== undefined ? false : s.budgetAuto);
      s.budget = s.budgetAuto ? budgetDefault(a.rpp) : (a.budget ?? s.budget);
      s.timerSec = TIMERS.includes(a.timerSec) ? a.timerSec : (s.timerSec ?? DEFAULT_TIMER);
      if (a.mode === "local") {
        const names = a.names.slice(0, 6).map(cleanName);
        s.mode = "local";
        s.names = names;
        s.ids = names.map((_, i) => "L" + i);
      } else {
        const regs = s.entries.slice(0, 6);
        s.mode = "online";
        s.names = regs.map((e) => e.name);
        s.ids = regs.map((e) => e.id);
      }
      startAuction(s, s.seed);
      return s;
    }

    case "bid": {
      const lot = s.lot;
      lot.bid = lot.bid === 0 ? lot.sp - 1 + a.inc : lot.bid + a.inc;
      lot.lead = lot.turn;
      advance(s, R());
      s.seed = rng.seed();
      return s;
    }

    case "pass": {
      const lot = s.lot;
      if (!lot.out.includes(lot.turn)) lot.out.push(lot.turn);
      advance(s, R());
      s.seed = rng.seed();
      return s;
    }

    case "seal": {
      const lot = s.lot;
      const voter = s.mode === "local" ? a.voter : s.ids.indexOf(playerId);
      lot.sealed[voter] = a.amount;
      lot.order.push(voter);
      if (lot.order.length >= s.ids.length) {
        resolveSecret(s, R());
        s.seed = rng.seed();
      }
      return s;
    }

    case "next": {
      s.li += 1;
      s.fresh = null;
      startLot(s);
      return s;
    }

    case "end": {
      s.phase = "voting";
      s.lot = null;
      s.fresh = null;
      s.votes = {};
      s.voteOrder = [];
      return s;
    }

    case "vote": {
      const voter = s.mode === "local" ? s.ids[a.voter] : playerId;
      if (!(voter in s.votes)) s.voteOrder.push(voter);
      s.votes[voter] = a.target;
      if (s.voteOrder.length >= s.ids.length) s.phase = "done";
      return s;
    }

    default:
      return s;
  }
}

// ── end + views ──────────────────────────────────────────────────────────

export function isGameOver(state) {
  if (state.phase !== "done") return { over: false };
  const { counts, winners, cashTiebreak } = tally(state);
  const tie = winners.length !== 1;
  return {
    over: true,
    winner: tie ? null : state.names[winners[0]],
    tie,
    winners: winners.map((i) => state.names[i]),
    counts,
    cashTiebreak,
  };
}

export function viewFor(state, playerId) {
  const s = state;
  const self = s.ids.indexOf(playerId);
  const local = s.mode === "local";
  const revealed = s.phase === "voting" || s.phase === "done";
  const localHost = local && s.host === playerId;
  const sees = (i) => revealed || localHost || i === self;

  const picks = s.picks.map((p, i) => (sees(i) ? p : null));
  const items = s.picks.map((p, i) => (sees(i) ? ownedItems(p) : []));

  let lot = null;
  if (s.lot) {
    const cat = s.lot.k === "mystery" ? null : categoryOf(s.lot.k);
    const item = s.lot.k === "mystery" ? null : itemOf(s.lot.k, s.lot.id);
    const isSecret = !!s.lot.secret;
    lot = {
      k: s.lot.k,
      id: s.lot.id,
      name: item ? item.n : MYSTERY_NAME,
      cat: cat ? cat.t : MYSTERY_CAT,
      secret: isSecret,
      bid: s.lot.bid,
      lead: s.lot.lead,
      out: [...s.lot.out],
      turn: s.lot.turn,
      res: s.lot.res,
      reveal: (self >= 0 && s.lot.res === self) || localHost ? s.lot.reveal : null,
      index: s.li + 1,
      total: s.lots.length,
      sealedCount: isSecret ? s.lot.order.length : 0,
      sealedTotal: s.ids.length,
      nextSealer: isSecret && localHost ? s.ids.findIndex((_, i) => !(i in s.lot.sealed)) : -1,
      yourSeal: isSecret ? (self >= 0 ? (s.lot.sealed[self] ?? null) : null) : null,
      sealed:
        isSecret && s.lot.res !== null
          ? s.lot.order.map((i) => ({ i, amount: s.lot.sealed[i] })).sort((x, y) => y.amount - x.amount || x.i - y.i)
          : [],

      tie: !!s.lot.tie,
      sp: s.lot.sp ?? 1,
      turn0: s.lot.turn0 ?? 0,
    };
  }

  const done = s.phase === "done";
  const result = done ? tally(s) : null;

  return {
    phase: s.phase,
    mode: s.mode,
    host: s.host,
    youAreHost: s.host === playerId,
    budget: s.budget,
    budgetAuto: s.budgetAuto !== false,
    rpp: s.rpp,
    timerSec: s.timerSec ?? DEFAULT_TIMER,
    names: s.names,
    ids: s.ids,
    money: s.money,
    self,
    entries: s.phase === "lobby" ? s.entries.map((e) => ({ id: e.id, name: e.name })) : [],
    picks,
    items,
    lot,
    lotNumber: s.li + 1,
    lotTotal: s.lots.length,
    fresh: s.fresh && (localHost || s.fresh.p === self) ? s.fresh : null,
    votes: {
      count: s.voteOrder.length,
      mine: s.votes[playerId] ?? null,
      next: localHost ? (s.ids[s.voteOrder.length] ?? null) : null,
    },
    counts: result ? result.counts : null,
    winners: result ? result.winners : null,
    cashTiebreak: result ? result.cashTiebreak : false,
    spent: revealed ? s.names.map((_, i) => s.budget - s.money[i]) : null,
  };
}
