import { t, locale } from "./i18n.js";
import QRCode from "./vendor/qr/index.js";
import QRErrorCorrectLevel from "./vendor/qr/QRErrorCorrectLevel.js";

const esc = s => String(s).replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";");
const warning = () => t('<p class="paywarn">ТОЛЬКО Zcash TESTNET · тестовые монеты. Не отправляйте реальные ZEC. Приложение не проверяет блокчейн, не хранит средства и не подписывает транзакции. Все отметки — вручную. Комиссия сети оплачивается отдельно.</p>', "<p class=\"paywarn\">Zcash TESTNET ONLY · test coins. Do not send real ZEC. The app does not verify the blockchain, hold funds or sign transactions. All confirmations are manual. Network fees are separate.</p>");
const labels = () => ({unregistered:t("без адреса", "no address"),ready:t("не оплачено", "not paid"),claimed:t("ожидает проверки", "pending review"),confirmed:t("отмечено ведущим", "confirmed by host"),rejected:t("не подтверждено", "not confirmed")});
const btn = (type,label,extra="") => '<button type="button" data-pay="'+type+'" '+extra+'>'+label+'</button>';
const validUri = s => typeof s==="string" && /^zcash:(?:utest1|ztestsapling1|tm|t2|\?address=)/.test(s) && /^[A-Za-z0-9:?&=._-]+$/.test(s);
function linkBlock(uri, label, qr=true) {
  if(!validUri(uri)) return "";
  return '<div class="payrequest">'+(qr?'<canvas class="payqr" data-uri="'+esc(uri)+'" role="img" aria-label="QR TESTNET"></canvas>':'')+
    '<label>'+esc(label)+'<textarea readonly rows="2" class="payuri">'+esc(uri)+'</textarea></label>'+
    '<button type="button" data-pay="copy" data-uri="'+esc(uri)+t('">Копировать запрос</button> <a href="', "\">Copy request</button> <a href=\"")+esc(uri)+t('">Открыть в TESTNET-кошельке</a></div>', "\">Open in TESTNET wallet</a></div>");
}
function draw(canvas) {
  try {
    const qr = new QRCode(0,QRErrorCorrectLevel.M);
    qr.addData(canvas.dataset.uri); qr.make();
    const n=qr.getModuleCount(), scale=4;
    canvas.width=canvas.height=(n+8)*scale;
    const ctx=canvas.getContext("2d");
    ctx.fillStyle="#fff"; ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle="#000";
    for(let y=0;y<n;y++) for(let x=0;x<n;x++) if(qr.isDark(y,x)) ctx.fillRect((x+4)*scale,(y+4)*scale,scale,scale);
  } catch {
    canvas.replaceWith(Object.assign(document.createElement("p"),{textContent:t("Запрос слишком длинный для QR. Используйте ссылку или отдельные запросы ниже.", "Request is too long for a QR code. Use the link or individual requests below.")}));
  }
}
export function renderPayment(root, p, host) {
  if(!p) { root.hidden=true; root.replaceChildren(); delete root.dataset.signature; return; }
  root.hidden=false;
  const sig=JSON.stringify([p,host,locale()]);
  if(root.dataset.signature===sig) return;
  const localeChanged = root.dataset.locale !== locale();
  root.dataset.locale = locale();
  const draftAddress=root.querySelector("#payaddr")?.value;
  const draftAmount=root.querySelector("#payamount")?.value;
  const focus=document.activeElement?.id;
  root.dataset.signature=sig;
  let html='<h3>Zcash · TESTNET</h3>'+warning();
  if(!p.enabled) {
    html+=t('<p>Необязательный призовой фонд (только онлайн). Без фонда можно играть бесплатно.</p>', "<p>Optional prize pot (online only). You can play for free without it.</p>")+
      t('<label for="payaddr">Ваш тестовый адрес (адрес сбора)</label><input id="payaddr" maxlength="400" autocomplete="off" spellcheck="false" placeholder="utest1…">', "<label for=\"payaddr\">Your testnet receiving address</label><input id=\"payaddr\" maxlength=\"400\" autocomplete=\"off\" spellcheck=\"false\" placeholder=\"utest1…\">")+
      t('<label for="payamount">Взнос игрока, test ZEC (до 1)</label><input id="payamount" inputmode="decimal" maxlength="10" value="0.01">', "<label for=\"payamount\">Player buy-in, test ZEC (up to 1)</label><input id=\"payamount\" inputmode=\"decimal\" maxlength=\"10\" value=\"0.01\">")+
      btn("config",t("Включить тестовый фонд", "Enable testnet pot"));
  } else {
    html+=t('<p>Взнос: <b>', "<p>Buy-in: <b>")+esc(p.buyIn)+t(' test ZEC</b> · учтённый фонд: <b>', " test ZEC</b> · recorded pot: <b>")+esc(p.pot)+' test ZEC</b></p>'+
      t('<p class="hint">Ведущий учитывает собственный взнос без перевода себе. Играть можно бесплатно, но призы — только для вручную подтверждённых игроков. 5% организатору; 70/30 при 3+ участниках фонда. Лучшее дерево — меньше голосов за худшую ёлку, затем больше остаток. Равные места делят доли. Комната очищается после 24 ч простоя; сохраняйте запросы отдельно.</p>', "<p class=\"hint\">The host counts their own buy-in without a self-transfer. Free players can participate, but only manually confirmed players qualify for prizes. 5% organizer fee; 70/30 with 3+ eligible players. Best tree means fewest worst-tree votes, then more cash remaining. Tied places share prize slots. Rooms expire after 24 hours idle; save requests separately.</p>");
    if(p.collecting) {
      if(host) {
        html+=t('<p>Адрес сбора: <code>', "<p>Receiving address: <code>")+esc(p.ownAddress)+'</code></p><ul class="paystatus">';
        for(const m of p.status) {
          html+='<li>'+esc(m.name)+' — '+esc(labels()[m.status]||m.status);
          if(m.status==="claimed") {
            html+=t('<div class="hint">Сверьте в своём TESTNET-кошельке сумму и уникальную ссылку-мемо (для прозрачных адресов мемо нет): ', "<div class=\"hint\">Check the amount and unique memo reference in your TESTNET wallet (transparent addresses have no memo): ")+esc(m.reference)+'</div>'+
              btn("confirm",t("Вручную подтвердить", "Confirm manually"), 'data-player="'+esc(m.id)+'"')+' '+btn("reject",t("Не подтверждать", "Reject claim"),'data-player="'+esc(m.id)+'"');
          }
          html+='</li>';
        }
        html+='</ul>'+btn("cancel",t("Отменить игру и подготовить возвраты", "Cancel game and prepare refunds"),p.canStart?"":"disabled");
        if(!p.canStart) html+=t('<p>Сначала обработайте все заявки на оплату.</p>', "<p>Resolve all payment claims first.</p>");
      } else {
        if(["unregistered","ready"].includes(p.ownStatus)) {
          html+=t('<label for="payaddr">Ваш адрес для тестового приза/возврата</label><input id="payaddr" maxlength="400" autocomplete="off" spellcheck="false" placeholder="utest1…" value="', "<label for=\"payaddr\">Your testnet prize/refund address</label><input id=\"payaddr\" maxlength=\"400\" autocomplete=\"off\" spellcheck=\"false\" placeholder=\"utest1…\" value=\"")+esc(p.ownAddress||"")+'">'+btn("address",t("Сохранить адрес", "Save address"));
        }
        if(p.request) {
          html+=t('<p>Проверьте получателя, сумму и сеть перед отправкой: <code>', "<p>Verify recipient, amount and network before sending: <code>")+esc(p.request.address)+'</code></p>'+linkBlock(p.request.uri,t("Запрос на ", "Request for ")+p.request.amount+" test ZEC")+
            t('<p>После проверки в кошельке отметьте отправку. Не отправляйте повторно.</p>', "<p>After checking your wallet, report the transfer. Do not send twice.</p>")+btn("claim",t("Я отправил test ZEC", "I sent test ZEC"));
        } else if(p.ownStatus==="rejected") {
          html+=t('<p>Ведущий не подтвердил заявку. Сверьте оплату с ним. Не отправляйте повторно.</p>', "<p>The host did not confirm your claim. Check with them. Do not send twice.</p>")+btn("claim",t("Повторно сообщить об уже отправленном", "Report the existing transfer again"));
        } else if(p.ownStatus==="claimed") html+=t('<p>Заявка отправлена, ожидайте ручной проверки. Не отправляйте повторно.</p>', "<p>Claim submitted; wait for manual review. Do not send twice.</p>");
        else if(p.ownStatus==="confirmed") html+=t('<p>Ведущий вручную отметил ваш взнос. Это не проверка блокчейна.</p>', "<p>The host manually confirmed your buy-in. This is not on-chain verification.</p>");
      }
    } else if(p.settlement) {
      const settlement=p.settlement;
      html+='<h4>'+(settlement.kind==="refund"?t("Отмена · возвраты", "Cancelled · refunds"):t("Призы", "Prizes"))+t('</h4><p>Сумма: ', "</h4><p>Total: ")+esc(settlement.pot)+t(' test ZEC · сбор организатора: ', " test ZEC · organizer fee: ")+esc(settlement.fee)+' test ZEC</p><ul class="paystatus">'+
        settlement.awards.map(a=>'<li>'+esc(a.name)+' — '+esc(a.amount)+' test ZEC</li>').join("")+'</ul>';
      if(settlement.reported) html+='<p>'+(settlement.hasTransfers?t("Ведущий вручную отметил переводы; проверяйте свой кошелёк.", "The host manually reported transfers; check your wallet."):t("Нет внешних переводов по расчёту.", "No external transfers are required."))+'</p>';
      else if(host) {
        html+=t('<p>В кошельке проверьте все адреса, суммы и TESTNET. Выберите общий запрос ИЛИ отдельные, не оба. Не повторяйте уже выполненные переводы.</p>', "<p>Check all addresses, amounts and TESTNET in your wallet. Use the combined request OR individual requests, never both. Do not repeat completed transfers.</p>")+linkBlock(settlement.uri,t("Общий запрос", "Combined request"));
        if(settlement.transfers.length>1) html+=t('<details><summary>Отдельные запросы (если кошелёк не поддерживает общий)</summary>', "<details><summary>Individual requests (if your wallet cannot handle the combined request)</summary>")+settlement.transfers.map(x=>linkBlock(x.uri,x.amount+" test ZEC",false)).join("")+'</details>';
        html+=btn("report",t("Вручную отметить все переводы отправленными", "Manually report all transfers sent"));
      } else html+=t('<p>Ожидайте ручной отметки ведущего. Проверьте свой кошелёк.</p>', "<p>Wait for the host's manual report. Check your wallet.</p>");
    } else html+=t('<p>Фонд закрыт для новых оплат. ', "<p>The pot is closed to new payments. ")+(p.eligible?t("Ваш взнос учтён для приза.", "You are eligible for the prize."):t("Вы играете без участия в призовом фонде.", "You are playing without prize eligibility."))+'</p>';
  }
  root.innerHTML=html;
  if(draftAddress!==undefined && root.querySelector("#payaddr") && (focus==="payaddr" || localeChanged)) { root.querySelector("#payaddr").value=draftAddress; if(focus==="payaddr") root.querySelector("#payaddr").focus(); }
  if(draftAmount!==undefined && root.querySelector("#payamount") && (focus==="payamount" || localeChanged)) { root.querySelector("#payamount").value=draftAmount; if(focus==="payamount") root.querySelector("#payamount").focus(); }
  root.querySelectorAll("canvas.payqr").forEach(draw);
}
export function handlePayment(button, p, send) {
  const type=button.dataset.pay;
  if(type==="copy") {
    const text=button.dataset.uri;
    if(validUri(text)) navigator.clipboard?.writeText(text).then(()=>{button.textContent=t("Скопировано", "Copied");},()=>{button.textContent=t("Скопируйте текст запроса", "Copy the request text");});
    return;
  }
  if(!p) return;
  const root=button.closest(".payment");
  if(!root) return;
  const address=root.querySelector("#payaddr")?.value.trim();
  if(type==="config") {
    if(window.confirm(t("Включить фонд TESTNET? Сумма и адрес сбора будут зафиксированы.", "Enable the TESTNET pot? The buy-in and receiving address will be locked."))) send({type:"pay_config",network:"testnet",address,buyIn:root.querySelector("#payamount").value.trim()});
  } else if(type==="address") send({type:"pay_address",ref:p.ref,address});
  else if(["claim","confirm","reject","cancel","report"].includes(type)) {
    const prompt={claim:t("Вы уже отправили тестовые монеты? Это только сообщение ведущему.", "Have you already sent test coins? This only notifies the host."),confirm:t("Вы проверили именно этот взнос в TESTNET-кошельке? Не подтверждайте один перевод дважды.", "Did you verify exactly this buy-in in your TESTNET wallet? Never confirm a transfer twice."),reject:t("Пометить заявку как неподтверждённую?", "Mark the claim as unconfirmed?"),cancel:t("Отменить игру? Будут подготовлены запросы возврата, но ничего не отправится автоматически.", "Cancel the game? Refund requests will be prepared, but nothing is automatically sent."),report:t("Вы проверили и отправили ВСЕ указанные тестовые переводы? Отметка не проверяет блокчейн.", "Did you verify and send ALL listed testnet transfers? Reporting does not verify the blockchain.")}[type];
    if(window.confirm(prompt)) send({type:"pay_"+type,ref:p.ref,player:button.dataset.player,confirm:true});
  }
}
