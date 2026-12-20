const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const base = 'http://127.0.0.1:8787';
(async()=>{
  const b = await chromium.launch({headless:true});
  const errors=[];
  try {
    const a = await b.newContext({viewport:{width:390,height:844}});
    const c = await b.newContext({viewport:{width:1280,height:900}});
    await a.addInitScript(() => {
      window.audioConstructed = 0;
      const Original = window.AudioContext;
      if (Original) window.AudioContext = class extends Original {
        constructor(...args) { super(...args); window.audioConstructed++; }
      };
    });
    const host=await a.newPage(),guest=await c.newPage();
    for(const p of [host,guest]) p.on('pageerror',e=>errors.push(e.message));
    await host.goto(base);
    await host.locator('.brand-logo').waitFor();
    await host.waitForFunction(() => document.querySelector('.brand-logo').naturalWidth > 0);
    assert.equal(await host.evaluate(() => window.audioConstructed),0,"no autoplay before gesture");
    await host.locator('#snd').click();
    assert.equal(await host.locator('#snd').getAttribute('aria-pressed'),'false');
    await host.reload();
    assert.equal(await host.locator('#snd').getAttribute('aria-pressed'),'false');
    assert.equal(await host.evaluate(() => window.audioConstructed),0);
    await host.locator('#snd').click();
    await host.waitForFunction(() => window.audioConstructed === 1);
    await host.locator('#snd').click();
    console.log('PASS audio is gesture-gated and mute survives reload');
    await host.locator('#nm0').fill('Custom player');
    await host.locator('#langSwitch').click();
    assert.equal(await host.locator('html').getAttribute('lang'),'en');
    assert.equal(await host.locator('#localGo').innerText(),'Start auction');
    assert.equal(await host.locator('#nm0').inputValue(),'Custom player');
    assert.equal(await host.locator('#nm1').inputValue(),'Player 2');
    assert.ok(await host.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await host.reload();
    assert.equal(await host.locator('html').getAttribute('lang'),'en');
    await host.locator('#langSwitch').click();
    assert.equal(await host.locator('html').getAttribute('lang'),'ru');
    console.log('PASS language switch preserves draft and locale persists after reload');
    const art = await host.evaluate(async () => {
      const manifest = await (await fetch('/version.json')).json();
      const names = Object.keys(manifest.assets).filter(p => p.startsWith('art/') && p.endsWith('.webp'));
      const loaded = await Promise.all(names.map(async name => {
        const img = new Image(); img.src = '/' + name + '?v=' + manifest.v;
        await img.decode(); return img.naturalWidth > 0 && img.naturalHeight > 0;
      }));
      return { total: names.length, valid: loaded.every(Boolean), fits: document.documentElement.scrollWidth <= innerWidth };
    });
    assert.equal(art.total,22);
    assert.ok(art.valid && art.fits);
    console.log('PASS all local artwork decodes and mobile landing fits');
    await host.locator('#mOnline').click(); await host.locator('#oname').fill('QA Host'); await host.locator('#oCreate').click();
    await host.locator('#lplayers').getByText('QA Host').waitFor();
    const code=(await host.locator('#lcode').innerText()).trim();
    assert.match(code,/^[A-Z0-9]{8}$/); assert.equal(await host.locator('#stagingBadge').count(),0);
    console.log('PASS host creates lobby');
    await guest.goto(base+'/?lang=en');await guest.locator('#mOnline').click();await guest.locator('#oname').fill('QA Guest');await guest.locator('#ocode').fill(code);await guest.locator('#oJoin').click();
    await host.locator('#lplayers').getByText('QA Guest').waitFor(); await guest.locator('#lplayers').getByText('QA Host').waitFor();
    assert.equal(await guest.locator('#lstart').isVisible(),false);
    assert.equal(await guest.locator('html').getAttribute('lang'),'en');
    assert.match(await guest.locator('#lset').innerText(),/Budget/);
    assert.match(await host.locator('#lset').innerText(),/Бюджет/);
    console.log('PASS separate browser contexts share a lobby; guest cannot start');
    await guest.reload();await guest.locator('#lplayers').getByText('QA Guest').waitFor();
    assert.equal(await guest.locator('#lplayers li').count(),2);
    console.log('PASS guest reconnects after reload without extra seat');
    await host.locator('#hrpp').selectOption('2');
    await guest.waitForFunction(() => document.querySelector('#lset').textContent.includes('$14'));
    await host.locator('#hbudAuto').uncheck();
    await host.waitForFunction(() => !document.querySelector('#hbud').disabled);
    await host.locator('#hbud').fill('30');await host.locator('#hbud').blur();await guest.waitForFunction(() => document.querySelector('#lset').textContent.includes('$30'));
    await host.locator('#hrpp').selectOption('3');
    await guest.waitForFunction(() => document.querySelector('#lset').textContent.includes('$30') && document.querySelector('#lset').textContent.includes('3'));
    await host.locator('#lstart').click();
    await host.locator('#game').waitFor();await guest.locator('#game').waitFor();
    assert.ok(await host.locator('#boards svg.tree image[href*="/art/tree.webp"]').count() > 0);
    assert.match(await guest.locator('#rnd').innerText(),/Round/);
    assert.equal(await guest.locator('[data-export]').count(),0);
    assert.equal(await host.locator('[data-export]').count(),0);
    assert.ok(await host.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    console.log('PASS layered tree art renders without horizontal overflow');
    const bar = await host.locator('#tmrFill').count();
    assert.equal(bar, 1, 'timer bar is rendered');
    const w1 = parseFloat((await host.locator('#tmrFill').evaluate(el => el.style.width)) || '100');
    await host.waitForTimeout(700);
    const w2 = parseFloat((await host.locator('#tmrFill').evaluate(el => el.style.width)) || '100');
    assert.ok(w2 < w1, 'timer bar counts down from server time');
    console.log('PASS server-timed countdown bar is visible and decreasing');
    assert.equal(await guest.locator('#endg').isVisible(),false);
    const owner=await host.locator('[data-inc="1"]').isEnabled()?host:guest;
    const other=owner===host?guest:host;
    assert.equal(await other.locator('[data-inc="1"]').isEnabled(),false);
    await owner.locator('[data-inc="1"]').click();
    await other.waitForFunction(() => document.querySelector('#lot .bid b')?.textContent === '$1');
    console.log('PASS host-only settings, turn ownership and live bid updates');
    await host.locator('#endg').click();await host.locator('#endg').click();
    await host.locator('button[data-v="1"]').waitFor();await guest.locator('button[data-v="0"]').waitFor();
    assert.equal(await host.locator('#boards .hid').count(),0);
    assert.equal(await host.locator('button[data-v="0"]').isEnabled(),false);
    assert.equal(await guest.locator('button[data-v="1"]').isEnabled(),false);
    await host.locator('button[data-v="1"]').click();await guest.locator('button[data-v="0"]').click();
    await host.locator('#final.show').waitFor();await guest.locator('#final.show').waitFor();
    assert.equal(await guest.locator('#again').isVisible(),false);
    assert.equal(await guest.locator('[data-export="download"]').count(),1);
    assert.match(await guest.locator('[data-export="download"]').locator('..').locator('..').innerText(),/QA Guest/);
    assert.match(await guest.locator('#rnd').innerText(),/Results/);
    await host.locator('#again').click();await host.locator('#lobby').waitFor();
    console.log('PASS voting/results and host-only reset');
    // Testnet-only simulation: never open a wallet, access a chain, or send funds.
    const A='tm9ofD7kHR7AF8MsJomEzLqGcrLCBkD9gDj', B='tm9ty64b2UE2PWqVH1NN7hBmZr27U771NKY';
    host.on('dialog',dialog=>dialog.accept()); guest.on('dialog',dialog=>dialog.accept());
    await host.locator('#lplayers').getByText('QA Host').waitFor();
    await host.locator('#lplayers').getByText('QA Guest').waitFor();
    await host.locator('#lpayment #payaddr').fill(A);
    await host.locator('#langSwitch').click();
    assert.equal(await host.locator('#payaddr').inputValue(),A);
    assert.match(await host.locator('#lpayment').innerText(),/TESTNET ONLY/);
    await host.locator('#langSwitch').click();
    await host.locator('#payamount').fill('0.01');
    await host.locator('[data-pay="config"]').click();
    await guest.locator('#lpayment #payaddr').fill(B);
    await guest.locator('[data-pay="address"]').click();
    await guest.locator('canvas.payqr').waitFor();
    assert.equal(await guest.locator('.payuri').inputValue(),'zcash:'+A+'?amount=0.01');
    assert.ok(await guest.locator('canvas.payqr').evaluate(el=>{
      const ctx=el.getContext('2d'); const data=ctx.getImageData(0,0,el.width,el.height).data;
      return el.width>80 && data[0]===255 && data.some((n,i)=>i%4===0&&n===0);
    }));
    assert.ok(await guest.locator('#lpayment').innerText().then(t=>t.includes('TESTNET')));
    await guest.locator('[data-pay="claim"]').click();
    await host.locator('[data-pay="confirm"]').waitFor();
    assert.equal(await host.locator('#lstart').isEnabled(),false);
    await host.locator('[data-pay="confirm"]').click();
    await host.waitForFunction(()=>!document.querySelector('#lstart').disabled);
    await guest.waitForFunction(()=>document.querySelector('#lpayment').textContent.includes('manually confirmed'));
    console.log('PASS testnet opt-in, local QR, deposit claim and host confirmation (simulated)');
    await host.locator('#htimer').selectOption('0'); await host.locator('#lstart').click();
    await host.locator('#game').waitFor(); await guest.locator('#game').waitFor();
    await host.locator('#endg').click();await host.locator('#endg').click();
    // Reset re-registration can reverse the player display order.
    await host.locator('button[data-v]:enabled').click();await guest.locator('button[data-v]:enabled').click();
    await host.locator('#final.show').waitFor(); await guest.locator('#final.show').waitFor();
    await host.locator('#gpayment [data-pay="report"]').waitFor();
    assert.equal(await host.locator('#gpayment .payuri').inputValue(),'zcash:'+B+'?amount=0.0095');
    assert.equal(await guest.locator('#gpayment .payuri').count(),0);
    assert.equal(await host.locator('#again').isEnabled(),false);
    assert.ok(await host.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await host.locator('#gpayment [data-pay="report"]').click();
    await host.waitForFunction(()=>!document.querySelector('#again').disabled);
    await host.locator('#again').click();
    await host.locator('#lobby').waitFor();
    console.log('PASS testnet prize settlement, private payout QR and manual report/reset (simulated)');

    // A cached page may get state frames before or after the version response.
    // Simulate a persistent stale HTML shell: it must reload once, never loop.
    const stale = await b.newContext();
    const cached = await stale.newPage();
    let navigations=0;
    await cached.route("**/version.json", route=>route.fulfill({json:{v:"deadbeefcafe"}}));
    cached.on("framenavigated", frame=>{ if(frame===cached.mainFrame()) navigations++; });
    await cached.goto(base);
    await cached.waitForFunction(()=>sessionStorage.getItem("elka:reloaded:deadbeefcafe")==="1");
    await cached.waitForTimeout(1500);
    assert.equal(navigations,2,"stale shell reloads exactly once");
    await stale.close();
    console.log("PASS stale build reload is bounded");
    // Simulate the server rejecting a persisted legacy room in the lobby.
    const legacy = await b.newContext();
    const legacyPage = await legacy.newPage();
    let legacySockets=0;
    await legacyPage.routeWebSocket("**/ws/abcd", ws=>{
      legacySockets++;
      ws.onMessage(()=>ws.send(JSON.stringify({type:"error",error:"room from an older version"})));
    });
    await legacyPage.goto(base+"/?room=abcd");
    await legacyPage.locator("#newroom").waitFor({state:"visible"});
    await legacyPage.waitForTimeout(800);
    assert.equal(legacySockets,1,"retired room does not reconnect");
    await legacyPage.locator("#newroom").click();
    await legacyPage.waitForURL(base+"/");
    await legacy.close();
    console.log("PASS legacy rejection visible in lobby and offers fresh room");
    // Every catalogue decoration on one tree, including multiple wide gifts
    // and several toppers. A fake socket supplies a visual-only fixture; no game state is changed.
    const artContext = await b.newContext({viewport:{width:390,height:844}});
    const artPage = await artContext.newPage();
    artPage.on('pageerror',e=>errors.push(e.message));
    const all = {fluff:['fluffy'],snow:['snowy'],lights:['one','warm','multi','rainbow'],
      orn:['cones','candy','bows','red','gold'],tinsel:['pop','gtin','beads','rain'],
      top:['sock','bow','star','angel'],gifts:['cat','few','pile','mand','train','snowman'],lame:['sock','grinch','sour']};
    await artPage.routeWebSocket("**/ws/arttest1", ws=>{
      ws.onMessage(raw=>{
        if (JSON.parse(raw).type === 'join') ws.send(JSON.stringify({type:'state',you:'a',status:'playing',
          view:{phase:'voting',mode:'online',host:'a',youAreHost:true,self:0,budget:26,rpp:4,timerSec:0,
            names:['A','B'],ids:['a','b'],money:[0,26],picks:[all,{}],items:[[],[]],
            lot:null,votes:{count:0,mine:null,next:null},counts:null,fresh:null}}));
      });
    });
    await artPage.goto(base+'/?room=arttest1');
    await artPage.locator('#boards .board').first().waitFor();
    const links = await artPage.locator('#boards .board').first().locator('svg.tree image').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('href')));
    for (const image of ['obows','gtrain','gsnowman','tangel','tbow','tsock','star','snow2','tree']) assert.ok(links.some(x=>x.includes('/art/'+image+'.webp')),image);
    assert.ok(await artPage.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    // Encode the complete layered tree into a real PNG; simulate the share sheet
    // so no file is ever sent to an external recipient.
    const downloadPromise=artPage.waitForEvent('download');
    await artPage.locator('[data-export="download"]').click();
    const downloaded=await downloadPromise;
    assert.equal(downloaded.suggestedFilename(),'build-a-tree.png');
    const png=await fs.readFile(await downloaded.path());
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16),1200);
    assert.equal(png.readUInt32BE(20),1500);
    assert.ok(png.length>40000,'layered tree PNG contains artwork');
    await artPage.waitForFunction(()=>document.querySelector('#exportStatus').textContent.includes('скачано'));
    await artPage.evaluate(()=>{
      Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});
      Object.defineProperty(navigator,'share',{configurable:true,value:async data=>{
        const bitmap=await createImageBitmap(data.files[0]);
        const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
        const ctx=canvas.getContext('2d');ctx.drawImage(bitmap,0,0);
        const colors=new Set();
        const pixels=ctx.getImageData(100,200,1000,1100).data;
        for(let i=0;i<pixels.length;i+=400) colors.add(pixels.slice(i,i+3).join(','));
        window.testShared={name:data.files[0].name,type:data.files[0].type,colors:colors.size};
        bitmap.close();
      }});
    });
    await artPage.locator('[data-export="share"]').click();
    await artPage.waitForFunction(()=>window.testShared);
    const shared=await artPage.evaluate(()=>window.testShared);
    assert.equal(shared.name,'build-a-tree.png');assert.equal(shared.type,'image/png');
    assert.ok(shared.colors>100,'actual rasterized art has diverse colors');
    console.log('PASS full tree PNG download and simulated file sharing');
    await artContext.close();
    console.log('PASS fully decorated fixture renders all new layers and stacked toppers/gifts');
    assert.deepEqual(errors,[]); console.log('PASS no uncaught browser errors');
  } finally { await b.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
