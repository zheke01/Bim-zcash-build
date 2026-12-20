from playwright.sync_api import sync_playwright
import subprocess,time,random,os
HERE=os.path.dirname(os.path.abspath(__file__));ROOT=os.path.dirname(HERE)
mock=open(os.path.join(ROOT,'game','local-runtime.js')).read();qr=open(os.path.join(HERE,'node_modules','qrcode-generator','qrcode.js')).read()
C='qpzry9x8gf2tvdw0s3jn54khce6mua7l'
ua=lambda:'utest1'+''.join(random.choice(C) for _ in range(100))
srv=subprocess.Popen(['python3','-m','http.server','8765','-d',os.path.join(ROOT,'game')],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);time.sleep(1)
try:
 with sync_playwright() as p:
    b=p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required']);ctx=b.new_context(viewport={'width':430,'height':932});ctx.add_init_script(mock)
    ctx.route('https://cdn.jsdelivr.net/**',lambda r:r.fulfill(body=qr,content_type='application/javascript'))
    ctx.route('https://fonts.googleapis.com/**',lambda r:r.fulfill(body='',content_type='text/css'))
    a=ctx.new_page();c=ctx.new_page();errs=[]
    for pg in (a,c): pg.on('pageerror',lambda e:errs.append(str(e)));pg.goto('http://localhost:8765/index.html');pg.wait_for_timeout(300)
    a.evaluate("localStorage.clear()");a.reload();c.reload();a.wait_for_timeout(400)
    a.fill('#oaddr',ua());a.fill('#oname','Host');a.select_option('#tsec','10');a.fill('#obuy','0');a.click('#oCreate');a.wait_for_timeout(500)
    code=a.inner_text('#lcode');print('lset:',a.inner_text('#lset'))
    c.fill('#oaddr',ua());c.fill('#oname','P2');c.fill('#ocode',code);c.click('#oJoin');c.wait_for_timeout(800)
    a.click('#lstart');a.wait_for_timeout(1200)
    print('t0 turn:',a.inner_text('#turn').split('\n')[0],'| timer:',a.inner_text('#tmr') if a.query_selector('#tmr') else None)
    a.wait_for_timeout(6000);print('t6 timer A:',a.inner_text('#tmr'),'B:',c.inner_text('#tmr'))
    a.wait_for_timeout(6000);print('t12 turn:',a.inner_text('#turn').split('\n')[0])
    # close the player whose turn it is to test host takeover
    a.wait_for_timeout(12000);print('t24 turn:',a.inner_text('#turn').split('\n')[0],'| rnd:',a.inner_text('#rnd'))
    # simulate one player offline: close page c and see host passes for them
    c.close();a.wait_for_timeout(30000);print('after B offline 30s rnd:',a.inner_text('#rnd'),'| turn:',a.inner_text('#turn').split('\n')[0])
    print('music state:',a.evaluate("document.getElementById('snd').textContent"))
    print('errs',errs)
    b.close()
finally: srv.kill()
