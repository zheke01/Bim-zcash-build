const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const base = 'http://127.0.0.1:8787';
(async()=>{
  const b = await chromium.launch({headless:true});
  const errors=[];
  try {
    const a = await b.newContext({viewport:{width:390,height:844}});
    const c = await b.newContext({viewport:{width:1280,height:900}});
    const host=await a.newPage(),guest=await c.newPage();
    for(const p of [host,guest]) p.on('pageerror',e=>errors.push(e.message));
    await host.goto(base); await host.locator('#mOnline').click(); await host.locator('#oname').fill('QA Host'); await host.locator('#oCreate').click();
    await host.locator('#lplayers').getByText('QA Host').waitFor();
    const code=(await host.locator('#lcode').innerText()).trim();
    assert.match(code,/^[A-Z0-9]{8}$/); assert.equal(await host.locator('#stagingBadge').count(),0);
    console.log('PASS host creates lobby');
    await guest.goto(base);await guest.locator('#mOnline').click();await guest.locator('#oname').fill('QA Guest');await guest.locator('#ocode').fill(code);await guest.locator('#oJoin').click();
    await host.locator('#lplayers').getByText('QA Guest').waitFor(); await guest.locator('#lplayers').getByText('QA Host').waitFor();
    assert.equal(await guest.locator('#lstart').isVisible(),false);
    console.log('PASS separate browser contexts share a lobby; guest cannot start');
    await guest.reload();await guest.locator('#lplayers').getByText('QA Guest').waitFor();
    assert.equal(await guest.locator('#lplayers li').count(),2);
    console.log('PASS guest reconnects after reload without extra seat');
    await host.locator('#hbud').selectOption('30');await guest.waitForFunction(() => document.querySelector('#lset').textContent.includes('$30'));
    await host.locator('#lstart').click();
    await host.locator('#game').waitFor();await guest.locator('#game').waitFor();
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
    await host.locator('button[data-v="1"]').click();await guest.locator('button[data-v="0"]').click();
    await host.locator('#final.show').waitFor();await guest.locator('#final.show').waitFor();
    assert.equal(await guest.locator('#again').isVisible(),false);
    await host.locator('#again').click();await host.locator('#lobby').waitFor();
    console.log('PASS voting/results and host-only reset');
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
    assert.deepEqual(errors,[]); console.log('PASS no uncaught browser errors');
  } finally { await b.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
