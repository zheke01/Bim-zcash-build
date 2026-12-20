/**
 * Правила аукциона — на чистых функциях, без сокетов.
 *
 * Сервер авторитетен, поэтому здесь проверяется именно то, что защищает игру:
 * чей ход, хватает ли денег, что видит каждый игрок.
 */

import { describe, expect, it } from "vitest";

import * as rules from "../src/logic.js";

// logic.js типизирован как unknown (логика намеренно без типов) — в тестах
// работаем с ним как с any.
const { applyAction, isGameOver, meta, setup, validateAction, viewFor } = rules as any;

type Any = any;

/** Провести действие через валидацию так же, как это делает комната. */
function play(state: Any, playerId: string, action: Any) {
  const verdict = validateAction(state, playerId, action);
  expect(verdict.ok, verdict.ok ? "" : verdict.error).toBe(true);
  return applyAction(state, playerId, action);
}

function rejected(state: Any, playerId: string, action: Any) {
  const verdict = validateAction(state, playerId, action);
  expect(verdict.ok).toBe(false);
  return verdict as { ok: false; error: string };
}

function localGame(names: string[], budget = 20, rpp = 2, seed = 42) {
  let s = setup(["device"]);
  s = play(s, "device", { type: "start", mode: "local", names, budget, rpp, seed });
  return s;
}

function onlineGame(players: string[], budget = 20, rpp = 2, seed = 42) {
  let s = setup(players);
  for (const id of players) s = play(s, id, { type: "register", name: id.toUpperCase() });
  s = play(s, players[0] as string, { type: "start", mode: "online", budget, rpp, seed });
  return s;
}

describe("start", () => {
  it("объявляет мету и лобби", () => {
    expect(meta.game).toContain("ёлку");
    const s = setup(["only"]);
    expect(s.phase).toBe("lobby");
    expect(s.host).toBe("only");
  });

  it("в локальном режиме требует 2–6 имён", () => {
    const s = setup(["device"]);
    expect(validateAction(s, "device", { type: "start", mode: "local", names: ["Один"], budget: 20, rpp: 2, seed: 1 }).ok).toBe(false);
    expect(
      validateAction(s, "device", {
        type: "start",
        mode: "local",
        names: ["1", "2", "3", "4", "5", "6", "7"],
        budget: 20,
        rpp: 2,
        seed: 1,
      }).ok,
    ).toBe(false);
    expect(validateAction(s, "device", { type: "start", mode: "local", names: ["Аня", ""], budget: 20, rpp: 2, seed: 1 }).ok).toBe(false);
  });

  it("раздаёт деньги и лоты", () => {
    const s = localGame(["Аня", "Боря", "Вика"], 20, 2);
    expect(s.phase).toBe("auction");
    expect(s.money).toEqual([20, 20, 20]);
    expect(s.lots.length).toBe(6);
    expect(s.lots.filter((l: Any) => l.k === "mystery").length).toBe(2);
    expect(s.lot.turn).toBe(0);
  });

  it("не даёт начать игру не ведущему", () => {
    let s = setup(["a"]);
    s = play(s, "a", { type: "register", name: "A" });
    s = play(s, "b", { type: "register", name: "B" });
    rejected(s, "b", { type: "start", mode: "online", budget: 20, rpp: 2, seed: 3 });
  });

  it("в онлайне требует минимум двух зарегистрированных", () => {
    let s = setup(["a"]);
    s = play(s, "a", { type: "register", name: "A" });
    rejected(s, "a", { type: "start", mode: "online", budget: 20, rpp: 2, seed: 3 });
  });
});

describe("ставки", () => {
  it("ход только у того, чья очередь", () => {
    const s = localGame(["Аня", "Боря"]);
    const turn = s.lot.turn;
    const other = turn === 0 ? 1 : 0;
    // В локальном режиме действует устройство, но комнатная валидация для
    // онлайна запрещает ход не в свою очередь — проверим на онлайн-игре.
    const online = onlineGame(["alice", "bob"]);
    const notTurn = online.ids.find((_: string, i: number) => i !== online.lot.turn);
    expect(rejected(online, notTurn, { type: "bid", inc: 1 }).error).toContain("не твой ход");
    expect(other).toBeGreaterThanOrEqual(0);
  });

  it("ставка не может превысить остаток", () => {
    let s = onlineGame(["alice", "bob"]);
    s = { ...s, money: [1, 20] };
    s = { ...s, lot: { ...s.lot, turn: 0 } };
    expect(rejected(s, "alice", { type: "bid", inc: 2 }).error).toContain("денег");
    expect(validateAction(s, "alice", { type: "bid", inc: 1 }).ok).toBe(true);
  });

  it("разрешает только +1, +2 и +5", () => {
    const s = onlineGame(["alice", "bob"]);
    const turn = s.ids[s.lot.turn];
    expect(rejected(s, turn, { type: "bid", inc: 3 }).error).toContain("ставка");
  });

  it("пас выводит игрока до конца лота, и лот уходит лидеру", () => {
    let s = onlineGame(["alice", "bob"], 20, 2);
    const first = s.ids[s.lot.turn];
    s = play(s, first, { type: "bid", inc: 2 });
    const second = s.ids[s.lot.turn];
    s = play(s, second, { type: "pass" });

    expect(s.lot.res).toBe(0);
    expect(s.money[0]).toBe(18);
    const cat = s.lot.k;
    if (cat !== "mystery") expect(s.picks[0][cat]).toContain(s.lot.id);
  });

  it("если все пасуют, лот не продан", () => {
    let s = onlineGame(["alice", "bob"], 20, 2);
    s = play(s, s.ids[s.lot.turn], { type: "pass" });
    s = play(s, s.ids[s.lot.turn], { type: "pass" });
    expect(s.lot.res).toBe(-1);
    expect(s.money).toEqual([20, 20]);
  });

  it("лот закрывается только после того, как его забрали", () => {
    const s = onlineGame(["alice", "bob"]);
    expect(rejected(s, "alice", { type: "next" }).error).toContain("рано");
  });

  it("не мутирует входное состояние", () => {
    const s = onlineGame(["alice", "bob"]);
    const snapshot = JSON.stringify(s);
    play(s, s.ids[s.lot.turn], { type: "bid", inc: 1 });
    expect(JSON.stringify(s)).toBe(snapshot);
  });
});

describe("голосование", () => {
  it("завершение игры переводит к голосованию и определяет проигравшего", () => {
    let s = onlineGame(["alice", "bob", "carol"], 20, 2);
    s = play(s, "alice", { type: "end" });
    expect(s.phase).toBe("voting");

    s = play(s, "alice", { type: "vote", target: 1 });
    expect(isGameOver(s).over).toBe(false);
    s = play(s, "bob", { type: "vote", target: 2 });
    s = play(s, "carol", { type: "vote", target: 1 });

    const end = isGameOver(s);
    expect(end.over).toBe(true);
    expect(end.winner).toBe("BOB");
  });

  it("ничья при равенстве голосов", () => {
    let s = onlineGame(["alice", "bob"], 20, 2);
    s = play(s, "alice", { type: "end" });
    s = play(s, "alice", { type: "vote", target: 1 });
    s = play(s, "bob", { type: "vote", target: 0 });
    const end = isGameOver(s);
    expect(end.over).toBe(true);
    expect(end.tie).toBe(true);
    expect(end.winner).toBeNull();
  });

  it("в локальном режиме голосуют по очереди", () => {
    let s = localGame(["Аня", "Боря"]);
    s = play(s, "device", { type: "end" });
    expect(rejected(s, "device", { type: "vote", voter: 1, target: 0 }).error).toContain("другой");
    s = play(s, "device", { type: "vote", voter: 0, target: 1 });
    s = play(s, "device", { type: "vote", voter: 1, target: 0 });
    expect(s.phase).toBe("done");
  });
});

describe("скрытая информация", () => {
  it("чужую ёлку в онлайне не видно до голосования", () => {
    let s = onlineGame(["alice", "bob"], 20, 2);
    // лот 1: оба пасуют — не продан
    s = play(s, s.ids[s.lot.turn], { type: "pass" });
    s = play(s, s.ids[s.lot.turn], { type: "pass" });
    s = play(s, "alice", { type: "next" });
    // лот 2: первый ставит, второй пасует
    s = play(s, s.ids[s.lot.turn], { type: "bid", inc: 1 });
    s = play(s, s.ids[s.lot.turn], { type: "pass" });
    const buyer = s.lot.res;
    expect(buyer).toBeGreaterThanOrEqual(0);

    const other = s.ids.find((_: string, i: number) => i !== buyer);
    expect(viewFor(s, other).picks[buyer]).toBeNull();
    expect(viewFor(s, s.ids[buyer]).picks[buyer]).not.toBeNull();

    s = play(s, "alice", { type: "end" });
    expect(viewFor(s, other).picks[buyer]).not.toBeNull();
  });
});

/** Закрыть текущий лот пасом всех и уйти к следующему. */
function passRound(s: Any, host: string) {
  let guard = 0;
  while (s.lot && s.lot.res === null && guard++ < 20) s = play(s, host, { type: "pass" });
  return s;
}

function toSecretRound(s: Any, host: string) {
  let guard = 0;
  while (s.phase === "auction" && s.lot && !s.lot.secret && guard++ < 20) {
    s = passRound(s, host);
    s = play(s, host, { type: "next" });
  }
  return s;
}

describe("тайные раунды", () => {
  it("каждый третий раунд — вслепую", () => {
    const s = localGame(["Аня", "Боря", "Вика"], 20, 2);
    expect(s.lot.secret).toBe(false);
    const third = toSecretRound(s, "device");
    expect(third.li).toBe(2);
    expect(third.lot.secret).toBe(true);
  });

  it("в тайном раунде нельзя перебивать ставку", () => {
    const s = toSecretRound(localGame(["Аня", "Боря"], 20, 2), "device");
    expect(rejected(s, "device", { type: "bid", inc: 1 }).error).toContain("тайный");
    expect(rejected(s, "device", { type: "seal", voter: 0, amount: 999 }).error).toContain("денег");
  });

  it("забирает тот, кто поставил больше всех, суммы открываются", () => {
    let s = toSecretRound(localGame(["Аня", "Боря"], 20, 2), "device");
    s = play(s, "device", { type: "seal", voter: 0, amount: 7 });
    expect(s.lot.res).toBeNull();
    s = play(s, "device", { type: "seal", voter: 1, amount: 3 });

    expect(s.lot.res).toBe(0);
    expect(s.money[0]).toBe(13);
    expect(s.money[1]).toBe(20);
    expect(viewFor(s, "device").lot.sealed.map((x: Any) => x.amount)).toEqual([7, 3]);
  });

  it("ничья в тайных ставках уходит первому по порядку раунда", () => {
    let s = toSecretRound(localGame(["Аня", "Боря"], 20, 2), "device");
    const turn0 = s.lot.turn0;
    s = play(s, "device", { type: "seal", voter: 0, amount: 4 });
    s = play(s, "device", { type: "seal", voter: 1, amount: 4 });

    expect(s.lot.res).toBe(turn0);
    expect(s.money[turn0]).toBe(16);
    expect(s.money[1 - turn0]).toBe(20);
  });

  it("можно поставить ноль", () => {
    let s = toSecretRound(localGame(["Аня", "Боря"], 20, 2), "device");
    s = play(s, "device", { type: "seal", voter: 0, amount: 0 });
    s = play(s, "device", { type: "seal", voter: 1, amount: 0 });

    expect(s.lot.res).toBe(-1);
    expect(s.money).toEqual([20, 20]);
  });
});

describe("купленное не пропадает", () => {
  it("вторая мишура добавляется, а не заменяет первую", () => {
    let s = onlineGame(["alice", "bob"], 20, 2);
    s = {
      ...s,
      picks: s.picks.map((p: Any, i: number) => (i === 0 ? { ...p, tinsel: ["gtin"] } : p)),
      lots: s.lots.map((l: Any, i: number) => (i === s.li ? { k: "tinsel", id: "rain" } : l)),
      lot: { ...s.lot, turn: 0, k: "tinsel", id: "rain" },
    };
    s = play(s, "alice", { type: "bid", inc: 1 });
    s = play(s, "bob", { type: "pass" });

    expect(s.picks[0].tinsel).toEqual(["gtin", "rain"]);
  });

  it("вторые подарки не перекрывают мандарины", () => {
    let s = onlineGame(["alice", "bob"], 20, 2);
    s = {
      ...s,
      picks: s.picks.map((p: Any, i: number) => (i === 0 ? { ...p, gifts: ["mand"] } : p)),
      lots: s.lots.map((l: Any, i: number) => (i === s.li ? { k: "gifts", id: "pile" } : l)),
      lot: { ...s.lot, turn: 0, k: "gifts", id: "pile" },
    };
    s = play(s, "alice", { type: "bid", inc: 2 });
    s = play(s, "bob", { type: "pass" });

    const view = viewFor(s, "alice");
    const names = view.items[0].map((i: Any) => i.n);
    expect(names).toContain("Миска мандаринов");
    expect(names).toContain("Гора подарков");
  });
});

describe("полная партия", () => {
  it("всегда доходит до голосования, деньги не уходят в минус", () => {
    for (let seed = 1; seed <= 6; seed++) {
      let s = localGame(["Аня", "Боря", "Вика"], 20, 3, seed);
      let guard = 0;
      while (s.phase === "auction" && guard++ < 300) {
        const lot = s.lot;
        if (!lot) break;
        if (lot.res !== null) {
          s = play(s, "device", { type: "next" });
          continue;
        }
        if (lot.secret) {
          const next = s.ids.findIndex((_: string, i: number) => !(i in lot.sealed));
          s = play(s, "device", { type: "seal", voter: next, amount: s.money[next] < lot.sp ? 0 : Math.min(Math.max(lot.sp, 2 + (next % 3)), s.money[next]) });
          continue;
        }
        const turn = lot.turn;
        if (lot.bid === 0 && s.money[turn] >= 1) s = play(s, "device", { type: "bid", inc: 1 });
        else s = play(s, "device", { type: "pass" });
      }

      expect(s.phase, `seed ${seed}`).toBe("voting");
      for (const m of s.money) expect(m).toBeGreaterThanOrEqual(0);
      for (const pick of s.picks) {
        for (const k of ["fluff", "snow", "lights", "orn", "tinsel", "top", "gifts", "lame"]) {
          expect(Array.isArray(pick[k])).toBe(true);
        }
      }
    }
  });
});


describe("authorization", () => {
  it("does not permit non-host players to end an auction", () => {
    const s = onlineGame(["alice", "bob"]);
    rejected(s, "bob", { type: "end" });
    expect(validateAction(s, "alice", { type: "end" }).ok).toBe(true);
  });

  it("does not expose private local-mode views to other identities", () => {
    const s = localGame(["A", "B"]);
    const host = viewFor(s, "device");
    const outsider = viewFor(s, "spectator");
    expect(host.picks.every((p: unknown) => p !== null)).toBe(true);
    expect(outsider.picks).toEqual([null, null]);
    expect(outsider.items).toEqual([[], []]);
    expect(outsider.lot.reveal).toBeNull();
  });
});

// ── PR 4: progressive prices, sealed minimums, voting and budgets ────────

/** Both players pass (or seal zero), the lot resolves, the host advances. */
function passLotLocal(s: Any) {
  let guard = 0;
  while (s.lot && s.lot.res === null && guard++ < 12) {
    if (s.lot.secret) {
      const next = s.ids.findIndex((_: string, i: number) => !(i in s.lot.sealed));
      s = play(s, "device", { type: "seal", voter: next, amount: 0 });
    } else {
      s = play(s, "device", { type: "pass" });
    }
  }
  return s;
}

describe("прогрессивные цены", () => {
  it("в первой половине лоты по $1, во второй — по $2", () => {
    let s = localGame(["Аня", "Боря"], 20, 2); // 4 лота
    const prices = [s.lot.sp];
    for (let i = 0; i < 3; i++) {
      s = play(passLotLocal(s), "device", { type: "next" });
      if (s.lot) prices.push(s.lot.sp);
    }
    expect(prices).toEqual([1, 1, 2, 2]);
  });

  it("первая ставка — цена минус один плюс шаг", () => {
    let s = localGame(["Аня", "Боря"], 20, 2);
    expect(s.lot.sp).toBe(1);
    s = play(s, "device", { type: "bid", inc: 2 });
    expect(s.lot.bid).toBe(2);

    // Lots 1–3 pass by; lot 4 is the first ordinary $2 lot (lot 3 is sealed).
    for (let i = 0; i < 3; i++) s = play(passLotLocal(s), "device", { type: "next" });
    expect(s.lot.sp).toBe(2);
    s = play(s, "device", { type: "bid", inc: 1 });
    expect(s.lot.bid).toBe(2);
  });

  it("не даёт поставить больше денег", () => {
    let s = localGame(["Аня", "Боря"], 20, 2);
    for (let i = 0; i < 3; i++) s = play(passLotLocal(s), "device", { type: "next" });
    s = { ...s, money: [3, 20], lot: { ...s.lot, turn: 0, lead: null, bid: 0, out: [] } };
    expect(rejected(s, "device", { type: "bid", inc: 5 }).error).toContain("денег");
    expect(validateAction(s, "device", { type: "bid", inc: 2 }).ok).toBe(true);
  });

  it("исключает тех, кому не хватает на вход", () => {
    let s = localGame(["Аня", "Боря"], 20, 2);
    s = play(passLotLocal(s), "device", { type: "next" }); // lot 2
    s = play(passLotLocal(s), "device", { type: "next" }); // lot 3 (sealed)
    s = { ...s, money: [1, 20] };
    s = play(passLotLocal(s), "device", { type: "next" }); // lot 4, $2
    expect(s.lot.sp).toBe(2);
    expect(s.lot.out).toContain(0);
  });

  it("не застревает, когда вход не по карману никому", () => {
    let s = localGame(["Аня", "Боря"], 20, 2);
    s = play(passLotLocal(s), "device", { type: "next" });
    s = { ...s, money: [1, 1] };
    s = play(passLotLocal(s), "device", { type: "next" }); // lot 3 sealed, then lot 4 unaffordable
    expect(s.phase).toBe("voting");
    expect(s.lot).toBeNull();
  });
});

describe("тайные ставки: минимум и порядок", () => {
  it("положительная ставка не ниже входа, ноль — пас", () => {
    let s = toSecretRound(localGame(["Аня", "Боря"], 20, 2), "device");
    expect(s.lot.sp).toBe(2);
    expect(rejected(s, "device", { type: "seal", voter: 0, amount: 1 }).error).toContain("минимальная");
    s = play(s, "device", { type: "seal", voter: 0, amount: 2 });
    expect(s.lot.sealed[0]).toBe(2);
  });

  it("все по нулю — лот не продан", () => {
    let s = toSecretRound(localGame(["Аня", "Боря"], 20, 2), "device");
    s = play(s, "device", { type: "seal", voter: 0, amount: 0 });
    s = play(s, "device", { type: "seal", voter: 1, amount: 0 });
    expect(s.lot.res).toBe(-1);
    expect(s.money).toEqual([20, 20]);
  });
});

describe("голосование: запрет и тай-брейк", () => {
  it("нельзя голосовать за себя — онлайн и на телефоне", () => {
    let online = onlineGame(["alice", "bob"], 20, 2);
    online = play(online, "alice", { type: "end" });
    expect(rejected(online, "alice", { type: "vote", target: 0 }).error).toContain("себя");

    let local = localGame(["Аня", "Боря"], 20, 2);
    local = play(local, "device", { type: "end" });
    expect(rejected(local, "device", { type: "vote", voter: 0, target: 0 }).error).toContain("себя");
  });

  it("при равных голосах проигрывает тот, у кого меньше денег", () => {
    let s = localGame(["Аня", "Боря", "Вика", "Гоша"], 20, 2);
    s = play(s, "device", { type: "end" });
    s = { ...s, money: [20, 10, 12, 20] };

    s = play(s, "device", { type: "vote", voter: 0, target: 1 });
    s = play(s, "device", { type: "vote", voter: 1, target: 2 });
    s = play(s, "device", { type: "vote", voter: 2, target: 1 });
    s = play(s, "device", { type: "vote", voter: 3, target: 2 });

    const end = isGameOver(s);
    expect(end.over).toBe(true);
    expect(end.winner).toBe("Боря");
    expect(end.tie).toBe(false);
  });

  it("равные голоса и равные деньги — ничья", () => {
    let s = localGame(["Аня", "Боря", "Вика", "Гоша"], 20, 2);
    s = play(s, "device", { type: "end" });
    s = play(s, "device", { type: "vote", voter: 0, target: 1 });
    s = play(s, "device", { type: "vote", voter: 1, target: 2 });
    s = play(s, "device", { type: "vote", voter: 2, target: 1 });
    s = play(s, "device", { type: "vote", voter: 3, target: 2 });

    const end = isGameOver(s);
    expect(end.over).toBe(true);
    expect(end.tie).toBe(true);
    expect(end.winner).toBeNull();
  });
});

describe("бюджеты", () => {
  const startLocal = (rpp: number, budgetAuto: boolean, budget?: number) =>
    play(setup(["host"]), "host", {
      type: "start",
      mode: "local",
      names: ["A", "B"],
      rpp,
      budgetAuto,
      budget,
      seed: 3,
    });

  it("авто: 14 / 20 / 26 по числу раундов", () => {
    expect(startLocal(2, true).budget).toBe(14);
    expect(startLocal(3, true).budget).toBe(20);
    expect(startLocal(4, true).budget).toBe(26);
  });

  it("ручная сумма сохраняется", () => {
    const s = startLocal(3, false, 17);
    expect(s.budget).toBe(17);
    expect(s.budgetAuto).toBe(false);
  });

  it("смена раундов пересчитывает авто и не трогает ручной", () => {
    let auto = play(setup(["host"]), "host", { type: "settings", budgetAuto: true, rpp: 2 });
    expect(auto.budget).toBe(14);
    auto = play(auto, "host", { type: "settings", rpp: 4 });
    expect(auto.budget).toBe(26);

    let manual = play(setup(["host"]), "host", { type: "settings", budget: 17, budgetAuto: false, rpp: 3 });
    manual = play(manual, "host", { type: "settings", rpp: 4 });
    expect(manual.budget).toBe(17);
  });

  it("отклоняет бюджет вне 10..30 и нецелый", () => {
    const s = setup(["host"]);
    expect(rejected(s, "host", { type: "settings", budget: 9, budgetAuto: false }).ok).toBe(false);
    expect(rejected(s, "host", { type: "settings", budget: 31, budgetAuto: false }).ok).toBe(false);
    expect(rejected(s, "host", { type: "settings", budget: 12.5, budgetAuto: false }).ok).toBe(false);
  });
});

describe("PR4 review edge cases", () => {
  it("auto-passes sealed seats below opening price even with timers disabled", () => {
    let s = localGame(["A", "B"], 20, 2);
    s = play(passLotLocal(s), "device", { type: "next" });
    s = passLotLocal(s);
    s = { ...s, money: [1, 20], timerSec: 0 };
    s = play(s, "device", { type: "next" });
    expect(s.lot.sp).toBe(2);
    expect(s.lot.sealed).toEqual({ 0: 0 });
    expect(viewFor(s, "device").lot.nextSealer).toBe(1);
    s = play(s, "device", { type: "seal", voter: 1, amount: 2 });
    expect(s.lot.res).toBe(1);
    expect(s.money).toEqual([1, 18]);
  });

  it("preserves a saved manual budget when start omits budget fields", () => {
    let s = play(setup(["host"]), "host", { type: "settings", budget: 17 });
    s = play(s, "host", { type: "start", mode: "local", names: ["A", "B"], rpp: 4, seed: 1 });
    expect(s.budget).toBe(17);
    expect(s.budgetAuto).toBe(false);
    expect(s.money).toEqual([17, 17]);
  });

  it("manual toggle alone freezes the current amount and auto restores the default", () => {
    let s = play(setup(["host"]), "host", { type: "settings", rpp: 2 });
    s = play(s, "host", { type: "settings", budgetAuto: false });
    s = play(s, "host", { type: "settings", rpp: 4 });
    expect(s.budget).toBe(14);
    expect(s.budgetAuto).toBe(false);
    s = play(s, "host", { type: "settings", budgetAuto: true });
    expect(s.budget).toBe(26);
  });

  it("rejects malformed budget flags and explicit nulls at start and settings", () => {
    const s = setup(["host"]);
    const start = { type: "start", mode: "local", names: ["A", "B"], rpp: 3, seed: 1 };
    for (const bad of [{ budgetAuto: "false" }, { budgetAuto: null }, { budget: null }]) {
      rejected(s, "host", { ...start, ...bad });
      rejected(s, "host", { type: "settings", ...bad });
    }
  });
});

describe("catalogue and non-destructive mystery boxes", () => {
  it("supports 24 lots and all new ids, without scheduling retired gifts", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const s = localGame(["A","B","C","D","E","F"], 26, 4, seed);
      expect(s.lots).toHaveLength(24);
      expect(s.lots.filter((l: Any) => l.k === "mystery")).toHaveLength(8);
      const normal = s.lots.filter((l: Any) => l.k !== "mystery");
      expect(new Set(normal.map((l: Any) => l.k + ":" + l.id)).size).toBe(normal.length);
      for (const l of normal) seen.add(l.k + ":" + l.id);
    }
    expect(seen.size).toBe(24);
    for (const id of ["orn:bows", "gifts:train", "gifts:snowman"]) expect(seen.has(id)).toBe(true);
    expect(seen.has("gifts:few")).toBe(false);
  });

  it("never destroys owned items after all negative box items are collected", () => {
    let rare = false;
    for (let seed = 1; seed <= 80; seed++) {
      let s = onlineGame(["a","b"], 20, 2, seed);
      s = { ...s, seed, lot: { ...s.lot, k: "mystery", id: "box1", turn: 0 },
        picks: s.picks.map((p: Any, i: number) => i === 0 ? { ...p, gifts: ["few", "pile"], lame: ["sock","grinch","sour"], orn: ["bows"] } : p) };
      s = play(s, "a", { type: "bid", inc: 1 });
      s = play(s, "b", { type: "pass" });
      expect(s.picks[0].gifts).toEqual(expect.arrayContaining(["few","pile"]));
      expect(s.picks[0].orn).toContain("bows");
      expect(s.picks[0].lame).toEqual(["sock","grinch","sour"]);
      rare ||= s.lot.reveal === "Кот уронил ёлку — но ничего не разбилось";
      expect(viewFor(s,"a").items[0].find((item: Any) => item.id === "few")?.n).toBe("Три подарка");
      for (const ids of Object.values(s.picks[0]) as string[][]) expect(new Set(ids).size).toBe(ids.length);
    }
    expect(rare).toBe(true);
  });
});

describe("full-game deterministic regression matrix",()=>{
  for(const n of [2,3,4,5,6]) for(const mode of ["local","online"]) {
    it(`completes seeded ${mode} games with ${n} players, conserving budgets and inventory`,()=>{
      const names=Array.from({length:n},(_,i)=>"P"+i);
      for(const seed of [0,1,42,2147483647]){
        const budget=10+seed%21, rpp=2+seed%3;
        let s=mode==="online"?onlineGame(names,budget,rpp,seed):localGame(names,budget,rpp,seed);
        const host=s.host;
        const act=(id:string,a:Any)=>{
          const before=JSON.stringify(s);
          const result=play(s,id,a);
          expect(JSON.stringify(s)).toBe(before);
          expect(applyAction(s,id,a)).toEqual(result);
          // Acquired objects must never disappear; cash is integer and nonincreasing.
          s.picks.forEach((pick:Any,i:number)=>{
            for(const [k,items] of Object.entries(pick)){
              if(Array.isArray(items)) for(const item of items) expect(result.picks[i][k]).toContain(item);
            }
          });
          result.money.forEach((cash:number,i:number)=>{
            expect(Number.isInteger(cash)&&cash>=0&&cash<=s.money[i]).toBe(true);
          });
          s=result;
        };
        let actions=0;
        while(s.phase==="auction"){
          expect(++actions).toBeLessThan(600);
          const lot=s.lot;
          if(mode==="online"){
            const spectator=viewFor(s,"spectator");
            expect(spectator.picks.every((p:Any)=>p===null)).toBe(true);
            if(lot.secret&&lot.res===null) expect(spectator.lot.sealed).toEqual([]);
          }
          if(lot.res!==null){act(host,{type:"next"});continue;}
          if(lot.secret){
            const i=s.ids.findIndex((_:string,i:number)=>!(i in lot.sealed));
            expect(i).toBeGreaterThanOrEqual(0);
            const amount=(i+seed)%3===0?0:Math.min(s.money[i],lot.sp+1);
            act(mode==="local"?host:s.ids[i],{type:"seal",amount:amount<lot.sp?0:amount,voter:i});
          } else {
            const id=mode==="local"?host:s.ids[lot.turn];
            const bid={type:"bid",inc:1};
            act(id,(actions+seed)%3!==0&&validateAction(s,id,bid).ok?bid:{type:"pass"});
          }
        }
        expect(s.phase).toBe("voting");
        for(let i=0;i<n;i++){
          const id=mode==="local"?host:s.ids[i];
          expect(validateAction(s,id,{type:"vote",voter:i,target:i}).ok).toBe(false);
          act(id,{type:"vote",voter:i,target:(i+1)%n});
        }
        expect(s.phase).toBe("done");
        expect(isGameOver(s).over).toBe(true);
        expect(viewFor(s,"spectator").picks.every((p:Any)=>p!==null)).toBe(true);
      }
    });
  }
});
