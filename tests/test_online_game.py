from playwright.sync_api import sync_playwright
import subprocess,time,random,os
HERE=os.path.dirname(os.path.abspath(__file__));ROOT=os.path.dirname(HERE)
mock=open(os.path.join(ROOT,'game','local-runtime.js')).read();qr=open(os.path.join(HERE,'node_modules','qrcode-generator','qrcode.js')).read()
C='qpzry9x8gf2tvdw0s3jn54khce6mua7l'
ua=lambda:'utest1'+''.join(random.choice(C) for _ in range(100))
srv=subprocess.Popen(['python3','-m','http.server','8765','-d',os.path.join(ROOT,'game')],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);time.sleep(1)
try:
 with sync_playwright() as p:
    b=p.chromium.launch();ctx=b.new_context(viewport={'width':420,'height':1400});ctx.add_init_script(mock)
    ctx.route('https://cdn.jsdelivr.net/**',lambda r:r.fulfill(body=qr,content_type='application/javascript'))
    ctx.route('https://fonts.googleapis.com/**',lambda r:r.fulfill(body='',content_type='text/css'))
    P=[ctx.new_page() for _ in range(3)];errs=[]
    for pg in P: pg.on('pageerror',lambda e:errs.append(str(e)));pg.goto('http://localhost:8765/index.html');pg.wait_for_timeout(300)
    P[0].evaluate("localStorage.clear()")
    P[0].select_option('#rpp','4');print('budget auto for rpp4:',P[0].input_value('#bud'))
    P[0].select_option('#rpp','3')
    P[0].fill('#oaddr',ua());P[0].fill('#oname','Газиза');P[0].click('#oCreate');P[0].wait_for_timeout(500)
    code=P[0].inner_text('#lcode')
    for i,pg in enumerate(P[1:]):
        pg.fill('#oaddr',ua());pg.fill('#oname',['Аня','Бота'][i]);pg.fill('#ocode',code);pg.click('#oJoin');pg.wait_for_timeout(500)
    P[0].wait_for_timeout(500)
    for pg in P[1:]: pg.click('#bclaim')
    P[0].wait_for_timeout(2500)
    for k in range(2):
        P[0].locator('[data-paid]:not(.on)').first.click();P[0].wait_for_timeout(400)
    P[0].wait_for_timeout(500)
    print('lobby bank host:',P[0].inner_text('#lbank').replace('\n',' | ')[:200])
    P[0].click('#brefund');print('refund QR:',bool(P[0].query_selector('#lbank .qr svg')),P[0].inner_text('#lbank .uri')[:40]+'...'+('address.1' in P[0].inner_text('#lbank .uri') and ' multi' or ''))
    P[0].click('#lstart');P[0].wait_for_timeout(600)
    starts=set()
    for it in range(300):
        if all(pg.is_visible('#final') for pg in P):break
        moved=False
        for pg in P:
            if pg.query_selector('#sbIn'):
                pg.fill('#sbIn',str(random.choice([0,2,3,4])));pg.click('[data-sb]');moved=True
        if moved: P[0].wait_for_timeout(200);continue
        for pg in P:
            bs=pg.query_selector_all('.acts button:not([disabled])')
            if bs:
                t=pg.inner_text('#lot')
                if 'от $' in t: starts.add(t.split('от $')[1].split()[0][:2])
                try: random.choice(bs).click()
                except Exception: pass
                break
        P[0].wait_for_timeout(120)
    print('start prices seen:',sorted(starts))
    print('self vote btn visible:',P[0].is_visible('.vote[data-v="0"]'),'| note:', 'нельзя' in P[0].inner_text('#boards'))
    P[0].click('.vote[data-v="1"]');P[1].click('.vote[data-v="2"]');P[2].click('.vote[data-v="1"]');P[0].wait_for_timeout(1000)
    print('title:',P[0].inner_text('#ftitle'))
    print('money:',P[0].evaluate("()=>0") )
    print('fbank:',P[0].inner_text('#fbank').replace('\n',' | ')[:500])
    P[0].screenshot(path=os.path.join(HERE,'final_screen.png'),full_page=True)
    print('errs',errs)
    b.close()
finally: srv.kill()
