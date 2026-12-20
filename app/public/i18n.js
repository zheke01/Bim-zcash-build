// Per-browser preference only: never part of the room protocol.
let language = "ru";
try {
  const requested = new URLSearchParams(location.search).get("lang");
  language = requested === "en" || requested === "ru" ? requested : localStorage.getItem("elka:language") === "en" ? "en" : "ru";
  if (requested === "en" || requested === "ru") localStorage.setItem("elka:language", language);
} catch {}
export const locale = () => language;
export function setLanguage(next) {
  if (next !== "ru" && next !== "en") return;
  language = next;
  try { localStorage.setItem("elka:language", next); } catch {}
}
export const t = (ru, en) => language === "en" ? en : ru;
const catalog = {
  "Ёлка":"Tree", "Гирлянда":"Lights", "Игрушки":"Ornaments", "Мишура":"Tinsel",
  "Верхушка":"Topper", "Подарки под ёлкой":"Gifts", "Сюрприз":"Surprise",
  "Пушистая ёлка":"Full Christmas tree", "Заснеженная ёлка":"Snow-covered tree",
  "Одна лампочка":"Single light", "Тёплые жёлтые":"Warm yellow lights",
  "Разноцветные (мигают)":"Multicolored lights (blinking)", "Мигающая радуга":"Blinking rainbow",
  "Шишки со двора":"Pine cones", "Леденцы-тросточки":"Candy canes",
  "Красные бантики":"Red bows", "Красные шары":"Red baubles", "Золото и серебро":"Gold and silver",
  "Гирлянда из попкорна":"Popcorn garland", "Золотая мишура":"Gold tinsel",
  "Красные бусы":"Red beads", "Серебряный дождь":"Silver icicles",
  "Носок":"Sock", "Красный бант":"Red bow", "Золотая звезда":"Gold star", "Ангел":"Angel",
  "Кот под ёлкой":"Cat under the tree", "Игрушечный поезд с подарками":"Toy train with gifts",
  "Снеговик":"Snowman", "Гора подарков":"Pile of gifts", "Миска мандаринов":"Bowl of mandarins",
  "Дырявый носок":"Holey sock", "Гринч под ёлкой":"Grinch under the tree",
  "Прокисшие мандарины":"Spoiled mandarins", "Кот уронил ёлку":"Cat knocked over the tree",
  "Кот уронил ёлку — но ничего не разбилось":"The cat knocked over the tree — nothing broke!",
  "Три подарка":"Three gifts", "Мистери бокс":"Mystery box", "пустая коробка":"Empty box",
  "коробка с конфетти":"Confetti box", "Снег":"Snow",
};
export const catalogueLabel = text => language === "en" && Object.hasOwn(catalog, text) ? catalog[text] : text;
const errors = {
  "игра уже началась":"The game has already started", "в этом режиме имена задаёт ведущий":"The host sets names in this mode",
  "напиши своё имя":"Enter your name", "в комнате уже 6 игроков":"The room already has six players",
  "настройки меняет ведущий":"Only the host can change settings", "бюджет: целое от 10 до 30":"Budget must be an integer from 10 to 30",
  "неизвестный режим бюджета":"Unknown budget mode", "раундов на игрока: 2, 3 или 4":"Rounds per player: 2, 3 or 4",
  "таймер: 0, 10, 15, 20 или 30 секунд":"Timer: 0, 10, 15, 20 or 30 seconds",
  "игру начинает ведущий":"Only the host can start the game", "неизвестный режим":"Unknown mode", "нужна затравка":"A valid seed is required",
  "игроков от 2 до 6":"Choose 2–6 players", "у каждого игрока должно быть имя":"Every player needs a name", "нужно минимум 2 игрока":"At least two players are required",
  "сейчас не аукцион":"The auction is not active", "этот раунд тайный — ставь сумму вслепую":"This is a sealed-bid round",
  "лот уже разыгран":"The lot has already been resolved", "не твой ход":"It is not your turn", "ты уже пас":"You already passed",
  "ставка: +$1, +$2 или +$5":"Bid: +$1, +$2 or +$5", "не хватает денег":"Not enough money",
  "сейчас обычный раунд":"This is a regular round", "раунд уже закрыт":"The round is closed", "ставит устройство":"Use the host device to bid",
  "сейчас ставит другой игрок":"Another player is bidding now", "зритель не ставит":"Spectators cannot bid", "ты уже поставил":"You already bid",
  "сумма — целое число от 0":"Enter a nonnegative integer", "ещё рано":"Not yet", "зритель не может":"Spectators cannot do that",
  "аукцион уже закончен":"The auction is over", "игру завершает ведущий":"Only the host can end the game",
  "голосование ещё не началось":"Voting has not started", "голос не за ту ёлку":"Invalid tree vote",
  "голосует устройство":"Use the host device to vote", "сейчас голосует другой игрок":"Another player is voting",
  "зритель не голосует":"Spectators cannot vote", "за себя голосовать нельзя":"You cannot vote for your own tree",
  "время вышло":"Time is up", "ход изменился — обнови игру":"The turn changed — refresh the game",
};
export function errorLabel(message) {
  if (language !== "en") return message;
  if (Object.hasOwn(errors, message)) return errors[message];
  const min = /^минимальная ставка — \$(\d+)$/.exec(message);
  if (min) return "Minimum bid is $" + min[1];
  return message;
}

const staticText = {
  "На одном телефоне": "One device",
  "Каждый со своего": "Separate devices",
  "+ Добавить игрока": "+ Add player",
  "Бюджет на каждого": "Budget per player",
  "авто": "auto",
  "Раундов на каждого игрока": "Rounds per player",
  "2, быстро": "2, quick",
  "3, в самый раз": "3, standard",
  "4, подольше": "4, longer",
  "Время на ход": "Turn time",
  "Без таймера": "No timer",
  "10 секунд": "10 seconds",
  "15 секунд": "15 seconds",
  "20 секунд": "20 seconds",
  "30 секунд": "30 seconds",
  "Начать аукцион": "Start auction",
  "Твоё имя": "Your name",
  "Создать комнату": "Create room",
  "Войти": "Join",
  "Код комнаты — скажи его друзьям": "Room code — share it with your friends",
  "Начать игру": "Start game",
  "Выйти из комнаты": "Leave room",
  "Завершить игру": "End game",
  "Ёлки готовы!": "Trees are ready!",
  "Играть ещё раз": "Play again",
  "У каждого уже стоит своя обычная ёлка. На аукционе разыгрываются улучшения: пушистость, снег, гирлянды, игрушки, мишура, верхушки, подарки.": "Everyone starts with a plain Christmas tree. Bid for fuller trees, snow, lights, ornaments, tinsel, toppers and gifts.",
  "Раундов в 2–4 раза больше, чем игроков. В каждом раунде первым ходит каждый раз другой игрок. Всего на всех не хватит: кто-то успеет, кто-то нет.": "There are 2–4 rounds per player. The starting bidder rotates each round. Not everyone will get every decoration.",
  "Каждый третий раунд — тайный. Все одновременно называют сумму от $0 до своих денег: видно только, сколько человек уже поставили, но не кто и не сколько. Потом суммы открываются разом, и лот забирает старшая ставка.": "Every third round is sealed. Bid from $0 up to your remaining budget in secret. Only the number of bids is visible until they are revealed together. The highest bid wins.",
  "Некоторые лоты — мистери боксы: что внутри, узнаешь только после покупки. Может попасться крутая вещь, а может пустая коробка, дырявый носок или кот, который уронил ёлку.": "Some lots are mystery boxes: find out what's inside only after winning. It could be a great decoration, an empty box, a holey sock or a mischievous cat.",
  "Ставки делают по очереди: +$1, +$2 или +$5. Можно сказать «Пас», тогда до конца этого лота ты выбываешь.": "Bid in turns: +$1, +$2 or +$5. Passing takes you out of the current lot.",
  "Лот забирает тот, чью ставку никто не перебил. Деньги списываются.": "The highest remaining bidder wins the lot and pays the bid.",
  "Купленное не пропадает: вторая мишура, вторые игрушки или ещё одна гора подарков добавляются к ёлке, а не заменяют то, что уже висит.": "Purchased decorations stay on your tree. Different items stack instead of replacing earlier ones.",
  "Во время игры каждый видит только свою ёлку, чужие спрятаны. В конце все ёлки раскрываются, и все голосуют, у кого самая не очень.": "During the game, you only see your own tree. At the end all trees are revealed and everyone votes for the worst."
};

const staticAttrs = {
  "Например, Газиза":"e.g. Gaziza", "Код комнаты":"Room code",
  "Build a Tree — Собери ёлку":"Build a Tree", "Музыка и звуки":"Music and sounds",
};
let staticNodes;
export function localizeStatic() {
  if (!staticNodes) {
    staticNodes = [];
    const walker = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode, key = node.textContent.trim();
      if (Object.hasOwn(staticText, key)) staticNodes.push([node, key, null, staticText[key]]);
    }
    for (const node of document.querySelectorAll("main [placeholder],main [aria-label],main img[alt]")) {
      for (const attr of ["placeholder","aria-label","alt"]) {
        const key = node.getAttribute(attr);
        if (Object.hasOwn(staticAttrs,key)) staticNodes.push([node,key,attr,staticAttrs[key]]);
      }
    }
  }
  for (const [node,ru,attr,en] of staticNodes) {
    if (attr) node.setAttribute(attr,t(ru,en)); else node.textContent=t(ru,en);
  }
  document.documentElement.lang=locale();
  const title=t("Собери ёлку — новогодний аукцион","Build-a-Tree — Christmas Auction");
  document.title=(document.getElementById("stagingBadge")?"STAGING · ":"")+title;
  const button=document.getElementById("langSwitch");
  button.textContent=t("English","Русский");
  button.setAttribute("aria-label",t("Switch to English","Переключить на русский"));
}
