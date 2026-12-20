import QRCode from "./vendor/qr/index.js";
import QRErrorCorrectLevel from "./vendor/qr/QRErrorCorrectLevel.js";

const esc = s => String(s).replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";");
const warning = '<p class="paywarn">ТОЛЬКО Zcash TESTNET · тестовые монеты. Не отправляйте реальные ZEC. Приложение не проверяет блокчейн, не хранит средства и не подписывает транзакции. Все отметки — вручную. Комиссия сети оплачивается отдельно.</p>';
const labels = {unregistered:"без адреса",ready:"не оплачено",claimed:"ожидает проверки",confirmed:"отмечено ведущим",rejected:"не подтверждено"};
const btn = (type,label,extra="") => '<button type="button" data-pay="'+type+'" '+extra+'>'+label+'</button>';
const validUri = s => typeof s==="string" && /^zcash:(?:utest1|ztestsapling1|tm|t2|\?address=)/.test(s) && /^[A-Za-z0-9:?&=._-]+$/.test(s);
function linkBlock(uri, label, qr=true) {
  if(!validUri(uri)) return "";
  return '<div class="payrequest">'+(qr?'<canvas class="payqr" data-uri="'+esc(uri)+'" role="img" aria-label="QR TESTNET"></canvas>':'')+
    '<label>'+esc(label)+'<textarea readonly rows="2" class="payuri">'+esc(uri)+'</textarea></label>'+
    '<button type="button" data-pay="copy" data-uri="'+esc(uri)+'">Копировать запрос</button> <a href="'+esc(uri)+'">Открыть в TESTNET-кошельке</a></div>';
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
    canvas.replaceWith(Object.assign(document.createElement("p"),{textContent:"Запрос слишком длинный для QR. Используйте ссылку или отдельные запросы ниже."}));
  }
}
export function renderPayment(root, p, host) {
  if(!p) { root.hidden=true; root.replaceChildren(); delete root.dataset.signature; return; }
  root.hidden=false;
  const sig=JSON.stringify([p,host]);
  if(root.dataset.signature===sig) return;
  const draftAddress=root.querySelector("#payaddr")?.value;
  const draftAmount=root.querySelector("#payamount")?.value;
  const focus=document.activeElement?.id;
  root.dataset.signature=sig;
  let html='<h3>Zcash · TESTNET</h3>'+warning;
  if(!p.enabled) {
    html+='<p>Необязательный призовой фонд (только онлайн). Без фонда можно играть бесплатно.</p>'+
      '<label for="payaddr">Ваш тестовый адрес (адрес сбора)</label><input id="payaddr" maxlength="400" autocomplete="off" spellcheck="false" placeholder="utest1…">'+
      '<label for="payamount">Взнос игрока, test ZEC (до 1)</label><input id="payamount" inputmode="decimal" maxlength="10" value="0.01">'+
      btn("config","Включить тестовый фонд");
  } else {
    html+='<p>Взнос: <b>'+esc(p.buyIn)+' test ZEC</b> · учтённый фонд: <b>'+esc(p.pot)+' test ZEC</b></p>'+
      '<p class="hint">Ведущий учитывает собственный взнос без перевода себе. Играть можно бесплатно, но призы — только для вручную подтверждённых игроков. 5% организатору; 70/30 при 3+ участниках фонда. Лучшее дерево — меньше голосов за худшую ёлку, затем больше остаток. Равные места делят доли. Комната очищается после 24 ч простоя; сохраняйте запросы отдельно.</p>';
    if(p.collecting) {
      if(host) {
        html+='<p>Адрес сбора: <code>'+esc(p.ownAddress)+'</code></p><ul class="paystatus">';
        for(const m of p.status) {
          html+='<li>'+esc(m.name)+' — '+esc(labels[m.status]||m.status);
          if(m.status==="claimed") {
            html+='<div class="hint">Сверьте в своём TESTNET-кошельке сумму и уникальную ссылку-мемо (для прозрачных адресов мемо нет): '+esc(m.reference)+'</div>'+
              btn("confirm","Вручную подтвердить", 'data-player="'+esc(m.id)+'"')+' '+btn("reject","Не подтверждать",'data-player="'+esc(m.id)+'"');
          }
          html+='</li>';
        }
        html+='</ul>'+btn("cancel","Отменить игру и подготовить возвраты",p.canStart?"":"disabled");
        if(!p.canStart) html+='<p>Сначала обработайте все заявки на оплату.</p>';
      } else {
        if(["unregistered","ready"].includes(p.ownStatus)) {
          html+='<label for="payaddr">Ваш адрес для тестового приза/возврата</label><input id="payaddr" maxlength="400" autocomplete="off" spellcheck="false" placeholder="utest1…" value="'+esc(p.ownAddress||"")+'">'+btn("address","Сохранить адрес");
        }
        if(p.request) {
          html+='<p>Проверьте получателя, сумму и сеть перед отправкой: <code>'+esc(p.request.address)+'</code></p>'+linkBlock(p.request.uri,"Запрос на "+p.request.amount+" test ZEC")+
            '<p>После проверки в кошельке отметьте отправку. Не отправляйте повторно.</p>'+btn("claim","Я отправил test ZEC");
        } else if(p.ownStatus==="rejected") {
          html+='<p>Ведущий не подтвердил заявку. Сверьте оплату с ним. Не отправляйте повторно.</p>'+btn("claim","Повторно сообщить об уже отправленном");
        } else if(p.ownStatus==="claimed") html+='<p>Заявка отправлена, ожидайте ручной проверки. Не отправляйте повторно.</p>';
        else if(p.ownStatus==="confirmed") html+='<p>Ведущий вручную отметил ваш взнос. Это не проверка блокчейна.</p>';
      }
    } else if(p.settlement) {
      const t=p.settlement;
      html+='<h4>'+(t.kind==="refund"?"Отмена · возвраты":"Призы")+'</h4><p>Сумма: '+esc(t.pot)+' test ZEC · сбор организатора: '+esc(t.fee)+' test ZEC</p><ul class="paystatus">'+
        t.awards.map(a=>'<li>'+esc(a.name)+' — '+esc(a.amount)+' test ZEC</li>').join("")+'</ul>';
      if(t.reported) html+='<p>'+(t.hasTransfers?"Ведущий вручную отметил переводы; проверяйте свой кошелёк.":"Нет внешних переводов по расчёту.")+'</p>';
      else if(host) {
        html+='<p>В кошельке проверьте все адреса, суммы и TESTNET. Выберите общий запрос ИЛИ отдельные, не оба. Не повторяйте уже выполненные переводы.</p>'+linkBlock(t.uri,"Общий запрос");
        if(t.transfers.length>1) html+='<details><summary>Отдельные запросы (если кошелёк не поддерживает общий)</summary>'+t.transfers.map(x=>linkBlock(x.uri,x.amount+" test ZEC",false)).join("")+'</details>';
        html+=btn("report","Вручную отметить все переводы отправленными");
      } else html+='<p>Ожидайте ручной отметки ведущего. Проверьте свой кошелёк.</p>';
    } else html+='<p>Фонд закрыт для новых оплат. '+(p.eligible?"Ваш взнос учтён для приза.":"Вы играете без участия в призовом фонде.")+'</p>';
  }
  root.innerHTML=html;
  if(draftAddress!==undefined && root.querySelector("#payaddr") && focus==="payaddr") { root.querySelector("#payaddr").value=draftAddress; root.querySelector("#payaddr").focus(); }
  if(draftAmount!==undefined && root.querySelector("#payamount") && focus==="payamount") { root.querySelector("#payamount").value=draftAmount; root.querySelector("#payamount").focus(); }
  root.querySelectorAll("canvas.payqr").forEach(draw);
}
export function handlePayment(button, p, send) {
  const type=button.dataset.pay;
  if(type==="copy") {
    const text=button.dataset.uri;
    if(validUri(text)) navigator.clipboard?.writeText(text).then(()=>{button.textContent="Скопировано";},()=>{button.textContent="Скопируйте текст запроса";});
    return;
  }
  if(!p) return;
  const root=button.closest(".payment");
  if(!root) return;
  const address=root.querySelector("#payaddr")?.value.trim();
  if(type==="config") {
    if(window.confirm("Включить фонд TESTNET? Сумма и адрес сбора будут зафиксированы.")) send({type:"pay_config",network:"testnet",address,buyIn:root.querySelector("#payamount").value.trim()});
  } else if(type==="address") send({type:"pay_address",ref:p.ref,address});
  else if(["claim","confirm","reject","cancel","report"].includes(type)) {
    const prompt={claim:"Вы уже отправили тестовые монеты? Это только сообщение ведущему.",confirm:"Вы проверили именно этот взнос в TESTNET-кошельке? Не подтверждайте один перевод дважды.",reject:"Пометить заявку как неподтверждённую?",cancel:"Отменить игру? Будут подготовлены запросы возврата, но ничего не отправится автоматически.",report:"Вы проверили и отправили ВСЕ указанные тестовые переводы? Отметка не проверяет блокчейн."}[type];
    if(window.confirm(prompt)) send({type:"pay_"+type,ref:p.ref,player:button.dataset.player,confirm:true});
  }
}
