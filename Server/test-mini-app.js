import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { devNull } from 'node:os';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';

// Use a disposable local database. No Telegram, wallet or production configuration is needed.
const port = 3191;
const baseURL = 'http://127.0.0.1:' + port;
const adminKey = randomBytes(24).toString('hex');
const server = spawn(process.execPath, ['index.js'], {
  cwd: import.meta.dirname,
  env: {
    DOTENV_CONFIG_PATH: devNull, DEMO_MODE: 'true', PORT: String(port),
    ADMIN_KEY: adminKey, DATABASE_PATH: ':memory:'
  },
  stdio: ['ignore', 'pipe', 'inherit']
});
let browser;
try {
  const [startup] = await once(server.stdout, 'data', { signal: AbortSignal.timeout(10000) });
  assert.match(String(startup), /NEON EARN listening/);
  const unconfiguredDeposit = await fetch(baseURL + '/api/deposits/verify', {
    method: 'POST',
    headers: { 'x-demo-user': 'local-preview', 'content-type': 'application/json' },
    body: JSON.stringify({ amount: 10, txId: 'a'.repeat(64) })
  });
  assert.equal(unconfiguredDeposit.status, 503, 'never assume a receiving wallet in SQLite');
  browser = await chromium.launch(process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
  const context = await browser.newContext({ baseURL, viewport: {width: 375, height: 812}, deviceScaleFactor: 2 });
  context.setDefaultTimeout(7000);
  const errors = [];
  context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
  await context.route('**/*', route => route.request().url().startsWith(baseURL + '/') ? route.continue() : route.abort());

  const admin = await context.newPage();
  await admin.addInitScript(() => sessionStorage.setItem('neonTelegramInitData', 'expired'));
  await admin.goto('/admin');
  await admin.locator('#admin-message').filter({hasText: 'Открой'}).waitFor();
  await admin.fill('#admin-key', adminKey);
  await admin.click('#auth-form button');
  await admin.locator('[data-admin-go="tasks"]').click();
  await admin.fill('#task-title', 'Проверка формы');
  await admin.fill('#task-description', 'Оставь комментарий');
  await admin.fill('#task-reward', '0.29');
  await admin.selectOption('#task-type', 'comment');
  await admin.click('#task-form button');
  await admin.locator('#admin-tasks h3').filter({hasText:'Проверка формы'}).waitFor();
  assert.equal(await admin.inputValue('#task-title'), '');
  assert.equal(await admin.locator('#admin-tasks article').count(), 1);

  const user = await context.newPage();
  const previewDir = process.env.UI_SCREENSHOTS_DIR;
  if (previewDir) await mkdir(previewDir, { recursive: true });
  const capture = async (name, page=user) => {
    const original=page.viewportSize();
    for(const width of [320,430,375]){
      await page.setViewportSize({width,height:812});
      const issues=await page.evaluate(()=>{
        const problems=[];
        const key=e=>e.id||e.getAttribute('class')||e.tagName;
        const rect=e=>e.getBoundingClientRect();
        const visible=e=>(!e.closest('details:not([open])') || e.closest('summary')) && e.checkVisibility() && rect(e).width && rect(e).height && getComputedStyle(e).visibility!=='hidden';
        const icons=Array.from(document.querySelectorAll('.gem,svg[data-gem],.ev-line')).filter(visible);
        const texts=[];
        const tree=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
        while(tree.nextNode()){
          const n=tree.currentNode;
          if(!n.textContent.trim() || !visible(n.parentElement) || n.parentElement.closest('svg,.toast,script,style,#bottom-nav')) continue;
          const range=document.createRange();range.selectNodeContents(n);
          for(const box of range.getClientRects()) texts.push([box,n.parentElement]);
        }
        const overlap=(a,b)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>4 && Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>4;
        for(const [i,e] of icons.entries()){
          const a=rect(e);
  if(e.matches('.gem,[data-gem]')){
            const style=getComputedStyle(e);
            const source=style.backgroundImage;
            if(!source.includes('.webp')) problems.push('missing artwork '+key(e));
            const cell=source.includes('hero.webp')?627:418;
            if(Math.max(e.clientWidth,e.clientHeight)*3>cell) problems.push('low resolution '+key(e));
            if(e.querySelector('use') && getComputedStyle(e.querySelector('use')).opacity!=='0') problems.push('duplicate art '+key(e));
          }
          if(e.closest('#bottom-nav')) continue;
          if(Math.abs(e.clientWidth-e.clientHeight)>2) problems.push('aspect '+key(e)+' '+Math.round(a.width)+'x'+Math.round(a.height));
          for(const f of icons.slice(i+1)) if(!f.closest('#bottom-nav') && overlap(a,rect(f))) problems.push('icons '+key(e)+' '+key(f));
          for(const [b,f] of texts) if(overlap(a,b)) problems.push('text '+key(e)+' '+key(f));
        }
        if(document.documentElement.scrollWidth>innerWidth) problems.push('overflow');
        return [...new Set(problems)];
      });
      assert.deepEqual(issues,[],name+' at '+width+'px: '+issues.join('|'));
      if(previewDir && width===320) await page.screenshot({path:previewDir+'/small-'+name+'.png',animations:'disabled',scale:'css',fullPage:true,timeout:20000});
    }
    await page.setViewportSize(original);
    if(previewDir) await page.screenshot({path:previewDir+'/'+name+'.png',animations:'disabled',timeout:20000});
  };

  await user.route('**/api/health', route => route.fulfill({status:503, json:{ok:false}}), {times:2});
  await user.goto('/#tasks-page');
  await user.locator('#error-state').waitFor();
  await user.click('#retry-btn');
  await user.locator('#bottom-nav').waitFor();
  assert.equal(await user.locator('#bottom-nav .nav-item').count(), 5);
  await admin.click('[data-admin-go="ai"]');
  await admin.locator('#vilo-ai-status').filter({hasText:'Данные обновлены'}).waitFor();
  assert.equal(await admin.locator('#vilo-ai-metrics .stat-card').count(),8);
  assert.equal(await admin.locator('[data-ai-go]').count(),8);
  if (previewDir) await admin.screenshot({path:previewDir+"/16-admin.png",timeout:20000});
  for(const name of ['diagnostics','risk','finance','moderation','support','development','chat','users']){
    await admin.click('[data-ai-go="'+name+'"]');
    await admin.locator('[data-ai-pane="'+name+'"]').waitFor();
    assert.equal(await admin.locator('[data-ai-pane]:not(.hidden)').count(),1);
  }
  await admin.click('[data-ai-go="chat"]');
  await admin.fill('#ai-question','Сколько онлайн?');
  await admin.click('#ai-chat-form button');
  await admin.locator('#ai-chat-log').filter({hasText:'Онлайн приблизительно'}).waitFor();

  assert.equal(await (await user.request.get('/api/admin/vilo-ai')).status(),401);
  // Fresh Telegram launches include SDK parameters in the fragment, not a page hash.
  const launch=await context.newPage();
  for(const [section,selector,tab] of [
    ['tasks-section','#tasks-page','tasks'],
    ['advertiser-section','#advertiser-page','ads'],
    ['balance-page','#balance-page','wallet'],
    ['menu','#menu-index','menu'],
    ['support','#support-page','menu'],
    ['growth-section','#growth-section','menu'],
    ['withdraw-section','#withdraw-form','wallet']
  ]){
    await launch.goto('/?section='+section+'#tgWebAppVersion=8.0&tgWebAppPlatform=android');
    await launch.locator(selector).waitFor();
    await launch.locator('#bottom-nav').waitFor();
    assert.equal(await launch.locator('[data-tab="'+tab+'"]').getAttribute('aria-current'),'page');
    assert.equal(new URL(launch.url()).searchParams.has('section'),false);
    if(section==='withdraw-section'){
      await launch.reload();
      await launch.locator('#withdraw-form').waitFor();
      await launch.click('[data-tab="wallet"]');
      await launch.locator('#withdraw-form').waitFor({state:'hidden'});
    }
    await launch.click('[data-tab="home"]');
    await launch.locator('#home-page').waitFor();
    await launch.reload();
    await launch.locator('#home-page').waitFor();
  }
  await launch.goto('/?section=unknown#tgWebAppVersion=8.0');
  await launch.locator('#home-page').waitFor();
  await launch.close();
  // Simulate unavailable reports without changing any stored user data.
  const stress = await context.newPage();
  await stress.setViewportSize({width:320,height:700});
  await stress.emulateMedia({reducedMotion:'reduce'});
  await stress.route('**/api/me',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,json:{...await response.json(),firstName:'Я'.repeat(42),balance:1234567.89,todayReceived:123.45}});
  });
  for(const path of ['leaderboard','advertiser/analytics']){
    await stress.route('**/api/'+path,route=>route.fulfill({status:503,json:{error:'offline'}}),{times:2});
  }
  await stress.goto('/');
  await stress.locator('#balance').waitFor();
  assert.equal(await stress.textContent('#balance'),'1234567.89');
  assert.match(await stress.textContent('#today-earned'),/123\.45/);
  await capture('22-long-home',stress);
  await stress.click('[data-tab="wallet"]');
  await capture('23-long-wallet',stress);
  await stress.click('[data-tab="home"]');
  await stress.click('.ev-account');
  await stress.locator('#profile-page').waitFor();
  await capture('24-long-profile',stress);
  await stress.click('[data-tab="ads"]');
  await stress.click('#advertiser-analytics button');
  await stress.locator('#advertiser-analytics .stat-card').first().waitFor();
  await stress.click('[data-tab="menu"]');
  await stress.click('[data-open-menu="ranking-section"]');
  await stress.click('#leaderboard-list button');
  await stress.locator('#leaderboard-list .vilo-leader-row').first().waitFor({state:'attached'});
  await stress.close();
  await user.click('[data-tab="home"]');
  await user.locator('#home-page').waitFor();
  assert.match(await user.locator('.brand').innerText(), /EARNVILO/);
  assert.equal(await user.locator('#home-progress').getAttribute('role'), 'progressbar');
  await user.waitForFunction(() => Array.from(document.querySelectorAll('#home-page img.vilo-rendered')).every(img => img.complete && img.naturalWidth > 0));
  for (const width of [320,375,430]) {
    await user.setViewportSize({width,height:812});
    const nav = await user.locator('#bottom-nav .nav-item').evaluateAll(items => items.map(item=>({x:item.getBoundingClientRect().left,y:item.getBoundingClientRect().top,w:item.getBoundingClientRect().width})));
    assert.equal(nav.length,5);
    assert.ok(nav.every((v,i)=>i===0 || v.x>nav[i-1].x),'all navigation items must stay in one row');
    assert.ok(await user.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no horizontal page overflow');
  }
  await user.setViewportSize({width:375,height:812});
  assert.equal(await user.locator('.home-actions a').count(),2);
  assert.match(await user.textContent('#today-earned'), /\$0\.00/);
  assert.equal(await user.locator('#home-page .balance-crystal use').getAttribute('href'),'#hq-crystal');
  assert.equal(await user.locator('symbol#hq-crystal').count(),1);
  assert.ok(await user.locator('#hq-crystal [fill="url(#hq-glassFront)"]').count()>0);
  const artResponse = await user.request.get('/art/hq.svg?v=2');
  assert.equal(artResponse.status(),200);
  const artSource = await artResponse.text();
  for(const id of ['crystal','badge','gift','pad','team','wallet','check','coins','bolt','flame','xp','fox','referral']) assert.ok(artSource.includes('id="'+id+'"'));
  assert.ok(await user.locator('#balance-summary .balance-crystal').evaluate(el=>el.getBBox().width>40),'vector crystal must actually render');
  const motion = await user.locator('#balance-summary .balance-crystal').evaluate(el=>el.getAnimations().some(a=>a.animationName==='crystal-float'));
  assert.equal(motion,true,'crystal floating animation must be running');
  await user.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await user.locator('#balance-summary .balance-crystal').evaluate(el=>getComputedStyle(el).animationName),'none');
  await user.emulateMedia({reducedMotion:'no-preference'});
  // Ensure the artwork on the real mobile page is decoded, not a blank placeholder.
  await user.waitForFunction(()=>['hero','actions','rewards'].every(sheet=>document.documentElement.classList.contains('ready-'+sheet)));
  for(const selector of ['.balance-crystal','.rank-art','.vilo-quick a:first-child svg','.vilo-quick a:last-child svg','.ev-account .gem']){
    const art=await user.locator(selector).evaluate(el=>({image:getComputedStyle(el).backgroundImage,size:el.getBoundingClientRect().width}));
    assert.ok(art.image.includes('.webp') && art.size>=28, selector+' should show artwork');
  }
  assert.equal(await user.locator('#bottom-nav .ev-line').count(),5);
  await capture('01-home');
  await user.click('[data-tab="menu"]');
  await user.click('[data-tab="ads"]');
  await user.locator('[data-ad-pane="overview"]').waitFor();
  assert.equal(await user.locator('[data-tab="ads"]').getAttribute('aria-current'),'page');
  await capture('09-advertiser-overview');
  await user.click('.workspace-tabs [data-ad-go="create"]');
  await user.fill('#campaign-reward','0.10');
  await user.fill('#campaign-quantity','1');
  assert.ok((await user.textContent('#campaign-total')).includes('$0.11'));
  await user.fill('#campaign-reward','0.20');
  await user.fill('#campaign-quantity','10');
  assert.match(await user.textContent('#campaign-total'),/\$2\.20/);
  assert.match(await user.textContent('#campaign-affordability'),/Недостаточно/);
  await capture('10-advertiser-create');
  await user.click('.workspace-tabs [data-ad-go="campaigns"]');
  await user.fill('#campaign-search','несуществующая кампания');
  await capture('18-campaigns');
  assert.match(await user.textContent('#campaign-history'),/Кампаний пока нет|Нет кампаний/);
  assert.equal(await user.locator('#advertiser-page [data-ad-go="funds"]').count(),1);
  for(const width of [320,375,430]){
    await user.setViewportSize({width,height:812});
    await user.click('#ad-funds-tab');
    await user.locator('#ad-funds-pane').waitFor();
    assert.equal(await user.locator('#ad-funds-tab').getAttribute('aria-pressed'),'true');
    assert.ok(await user.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.ok(await user.locator('#advertiser-page .workspace-balance').evaluate(el=>el.getBoundingClientRect().height<120));
    const address=await user.inputValue('#advertiser-wallet');
    if(address==='Пополнение временно недоступно'){
      await user.locator('#ad-payment-unavailable').waitFor();
      await user.locator('#topup-form').waitFor({state:'hidden'});
    }else{
      await user.locator('#topup-form').waitFor();
      assert.ok(await user.locator('#copy-advertiser-wallet').isEnabled());
    }
    await user.click('.workspace-tabs [data-ad-go="overview"]');
  }
  await user.setViewportSize({width:375,height:812});
  await user.click('[data-tab="home"]');
  await user.click('[data-tab="ads"]');
  await user.click('#ad-funds-tab');
  await user.locator('#ad-funds-pane').waitFor();
  await capture('13-advertiser-funds');
  await user.click('[data-tab="menu"]');
  await user.click('#menu-index a[href="#support"]');
  await user.locator('#support-form').waitFor();
  await user.click('.support-tabs [data-help-go="faq"]');
  await capture('19-faq');
  await user.click('.support-tabs [data-help-go="new"]');
  await user.selectOption('#support-topic','Техническая проблема');
  await user.fill('#support-subject','Тест поддержки');
  await user.fill('#support-message','Проверка работы кабинета');
  await capture('11-support-new');
  await user.click('#support-form button[type="submit"]');
  await user.locator('#support-history .workspace-ticket').filter({hasText:'Тест поддержки'}).waitFor();
  assert.equal(await user.textContent('#support-open-count'),'1');
  await admin.click('[data-admin-go="support"]');
  await admin.click('#admin-refresh');
  await admin.locator('#support-tickets .workspace-ticket').filter({hasText:'Тест поддержки'}).waitFor();
  await admin.fill('#admin-support-search','Тест поддержки');
  await admin.locator('#support-tickets details summary').click();
  await admin.locator('#support-tickets textarea').fill('Тестовый ответ поддержки');
  await admin.locator('#support-tickets form button').click();
  await admin.locator('#support-tickets .workspace-ticket').waitFor({state:'hidden'});
  await admin.selectOption('#admin-support-status','answered');
  await admin.locator('#support-tickets .workspace-message.reply').waitFor();
  await user.click('#support-refresh');
  await user.locator('#support-history .workspace-message.reply').filter({hasText:'Тестовый ответ поддержки'}).waitFor();
  assert.equal(await user.locator('#toast.show').count(),0,'refresh status must not obscure support replies');
  await capture('12-support-answer');
  await user.selectOption('#support-status','open');
  assert.equal(await user.locator('#support-history .workspace-ticket').count(),0);
  await user.selectOption('#support-status','all');
  await user.click('.support-tabs [data-help-go="faq"]');
  await user.locator('[data-help-pane="faq"] details').first().locator('summary').click();
  await user.setViewportSize({width:320,height:812});
  assert.ok(await user.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await user.setViewportSize({width:375,height:812});
  await admin.click('[data-admin-go="tasks"]');
  await user.click('[data-tab="home"]');

  await user.click('[data-tab="menu"]');
  await user.click('[data-open-menu="growth-section"]');
  await user.locator('#growth-section').waitFor();
  assert.equal(await user.locator('#vilo-week .vilo-day').count(), 7);
  await capture('02-bonuses');
  await user.click('#daily-claim');
  await user.waitForFunction(() => document.getElementById('daily-claim').disabled && document.getElementById('daily-claim').textContent === 'Уже получено');
  assert.equal(await user.locator('#vilo-week .is-done').count(),1);
  await capture('02b-xp-claimed');
  await user.waitForFunction(()=>Array.from(document.querySelectorAll('#growth-section img')).every(img=>img.complete&&img.naturalWidth>0));
  await user.click('[data-tab="home"]');
  await user.click('.vilo-quick a[href="#games-section"]');
  await user.locator('#games-section').waitFor();
  assert.equal(await user.locator('#games-section [data-game-start]').count(),3);
  assert.equal(await user.locator('#toast.show').count(),0);
  await capture('14-games');
  for(const game of ['flight','tower','circuit']){
    await user.click('[data-game-start="'+game+'"]');
    await user.locator('#arc-play').waitFor();
    if(game!=='circuit')await user.click('#arc-start');
    assert.ok(await user.locator('#arc-play').evaluate(c=>c.width>=c.clientWidth*2));
    await capture('20-'+game);
    if(game==='flight'){
      await user.keyboard.press('ArrowLeft');
      await user.setViewportSize({width:430,height:860});
      await user.waitForFunction(()=>{const c=document.getElementById('arc-play');return c.width>=2*c.clientWidth-1;});
      await user.setViewportSize({width:375,height:812});
      await user.click('#arc-pause');
      await user.locator('#arc-status').filter({hasText:'Пауза'}).waitFor();
      await user.click('#arc-start');
    }else if(game==='tower'){
      await user.click('#arc-play');
      assert.match(await user.textContent('#arc-score'),/Этажи 1/);
    }else{
      await user.click('#arc-play');
      assert.match(await user.textContent('#arc-score'),/Ходы 1/);
      await user.click('[data-tab="home"]');
      await user.click('.vilo-quick a[href="#games-section"]');
      await user.locator('#arc-status').filter({hasText:'Пауза'}).waitFor();
      await user.click('#arc-start');
      assert.match(await user.textContent('#arc-score'),/Ходы 1/);
    }
    await user.click('#arc-restart');
    await user.click('[data-game-back]');
    await user.locator('#arcade-list').waitFor();
    if(game==='tower')assert.match(await user.textContent('[data-game-start="tower"]'),/Рекорд · 1/);
  }
  await user.click('[data-tab="menu"]');
  await user.click('[data-open-menu="growth-section"]');
  await user.locator('#growth-section').waitFor();

  assert.match(await user.textContent('#growth-level'), /Bronze/);
  await user.click('[data-tab="menu"]');
  await user.click('[data-open-menu="achievements-section"]');
  await user.locator('#achievements-section').waitFor();
  assert.equal(await user.locator('#achievement-list .achievement-emblem').count(),6);
  await user.click('#achievement-filters [data-achievement=unlocked]');
  assert.equal(await user.locator('#achievement-list .achievement-card').count(),0);
  await user.click('#achievement-filters [data-achievement=all]');
  await user.locator('#achievement-list').scrollIntoViewIfNeeded();
  await user.setViewportSize({width:320,height:812});
  assert.ok(await user.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await user.setViewportSize({width:375,height:812});
  await capture('06-achievements');
  await user.click('[data-tab="menu"]');
  await user.click('[data-open-menu="ranking-section"]');
  await user.locator('#ranking-section').waitFor();
  await user.locator('#leaderboard-list .vilo-leader-row').first().waitFor({state:'attached'});
  assert.ok(await user.locator('#leaderboard-list .vilo-leader-row').count()>0);
  assert.ok(await user.locator('#leaderboard-podium .podium-person').count()>0);
  await user.setViewportSize({width:320,height:812});
  assert.ok(await user.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await user.setViewportSize({width:375,height:812});
  await capture('07-ranking');
  await user.click('[data-tab="menu"]');
  await user.locator('#menu-index').waitFor();
  assert.match(await user.textContent('#profile-xp'), /5 XP/);
  assert.equal(await user.locator('#menu-index .menu-tile').count(),5);
  assert.equal(await user.locator('#menu-index [data-open-menu="advertiser-page"]').count(),0);
  for(const width of [320,375,430]){
    await user.setViewportSize({width,height:812});
    assert.ok(await user.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.equal(await user.locator('#menu-index .hub-group').count(),3);
  }
  await user.setViewportSize({width:375,height:812});
  await capture('04-vilo-hub');
  await user.click('[data-open-menu="profile-page"]');
  await user.locator('#profile-page').waitFor();
  assert.match(await user.textContent('#hub-achievements'),/0 \/ 6/);
  assert.equal(await user.locator('.header-history,.vilo-profile-shortcuts,.original-all-games').count(),0);
  await user.click('[data-tab="home"]');
  await user.click('.vilo-quick a[href="#referral-section"]');
  await user.locator('#referral-section').waitFor();
  assert.equal(await user.textContent('#referral-count'),'0');
  assert.equal(await user.textContent('#referral-earned'),'$0.00');
  await user.setViewportSize({width:320,height:812});
  assert.ok(await user.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await user.setViewportSize({width:375,height:812});
  await user.waitForFunction(()=>Array.from(document.querySelectorAll('#referral-section img')).every(img=>img.complete&&img.naturalWidth>0));
  await capture('08-referrals');
  await user.click('[data-tab="home"]');
  await user.click('.home-actions a[href="#history-section"]');
  await user.locator('#history-page').waitFor();
  await user.locator('#ledger-list').waitFor();
  await capture('17-history');


  await user.click('[data-tab="wallet"]');
  await user.locator('#balance-page').waitFor();
  await user.locator('#withdraw-form').waitFor({state:'hidden'});
  assert.ok(await user.evaluate(()=>document.querySelector("#wallet-progress").getBoundingClientRect().right < document.querySelector(".wallet-art").getBoundingClientRect().left),"wallet art must clear progress bar");
  await capture('03-wallet-overview');
  await user.click('#personal-deposit summary');
  await user.locator('#deposit-disabled').waitFor();
  await user.locator('#personal-history').filter({hasText:'Заявок пока нет'}).waitFor();
  assert.equal(await user.locator('#personal-deposit-form').isVisible(),false);
  await user.click('#personal-deposit summary');
  // Stub only this separate tab. Exercise the live form without sending a deposit.
  const wallet=await context.newPage();
  const testAddress='test-only-address';
  const txId='d'.repeat(64);
  let received=null;
  await wallet.route('**/api/health',route=>route.fulfill({json:{ok:true,demoMode:true,depositsEnabled:true}}));
  await wallet.route('**/api/me',async route=>{
    const response=await route.fetch();
    await route.fulfill({json:{...await response.json(),depositAddress:testAddress}});
  });
  await wallet.route('**/api/deposits',route=>route.fulfill({json:received?[{id:11,amount:1.05,txId,status:'pending'}]:[]}));
  await wallet.route('**/api/deposits/verify',route=>{
    received=route.request().postDataJSON();
    return route.fulfill({json:{ok:true,id:11,message:'На проверке'}});
  });
  await wallet.goto('/#balance-page');
  await wallet.click('#personal-deposit summary');
  assert.equal(await wallet.inputValue('#personal-address'),testAddress);
  for (const width of [320,375,430]) {
    await wallet.setViewportSize({width,height:812});
    assert.ok(await wallet.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'deposit view fits '+width);
  }
  await wallet.setViewportSize({width:375,height:812});
  await capture('15-deposit',wallet);
  await wallet.fill('#personal-amount','1.05');
  await wallet.fill('#personal-tx',txId);
  await wallet.click('#personal-deposit-form [type=submit]');
  await wallet.locator('#personal-history').filter({hasText:'На проверке'}).waitFor();
  assert.deepEqual(received,{amount:1.05,txId,address:testAddress});
  assert.equal(await wallet.inputValue('#personal-address'),testAddress);
  await wallet.close();
  await user.click('#open-withdraw');
  await user.locator('#balance-page').waitFor();
  assert.match(await user.locator('#wallet-available').innerText(), /\$\d/);
  await user.click('[data-method="USDT (TRC20)"]');
  assert.equal(await user.inputValue('#withdraw-method'),'USDT (TRC20)');
  await user.fill('#withdraw-amount','5.85');
  assert.equal(await user.textContent('#cash-fee'),'$0.29');
  assert.equal(await user.textContent('#cash-net'),'$5.56');
  await capture('25-quote');
  await user.fill('#withdraw-details','test-only');
  let confirmation='';
  user.once('dialog',async dialog=>{confirmation=dialog.message();await dialog.dismiss();});
  await user.click('#withdraw-form [type=submit]');
  assert.ok(confirmation.includes('$0.29') && confirmation.includes('$5.56'));
  await user.click('[data-amount="10"]');
  assert.equal(await user.inputValue('#withdraw-amount'),'10');
  await user.locator('#withdraw-form').evaluate(form=>form.reset());
  await user.waitForFunction(()=>Array.from(document.querySelectorAll('#balance-page img')).every(img=>img.complete&&img.naturalWidth>0));
  await capture('03-wallet-form');
  await user.click('#open-withdraw');
  await user.locator('#withdraw-form').waitFor({state:'hidden'});
  await user.click('[data-tab="menu"]');
  await user.locator('#menu-index').waitFor();
  await user.click('[data-open-menu="profile-page"]');
  await user.locator('#profile-page').waitFor();
  await capture('04-profile');
  await user.click('[data-tab="tasks"]');
  await user.locator('#tasks-page').waitFor();
  await user.locator('.vilo-filter-panel summary').click();
  await user.selectOption('#task-filter','available');
  await user.selectOption('#task-sort','reward');
  await user.selectOption('#task-filter','all');
  assert.equal(await user.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await user.fill('#task-search','nothing-matches');
  assert.equal(await user.locator('[data-submit]').count(),0);
  await user.fill('#task-search','Проверка');
  await user.click('#task-types [data-type=subscribe]');
  assert.equal(await user.locator('[data-submit]').count(),0);
  await user.click('#task-types [data-type=comment]');
  assert.equal(await user.locator('[data-submit]').count(),1);
  await user.click('#task-types [data-type=all]');
  await user.fill('#task-search','');
  await user.locator('.vilo-filter-panel summary').click();
  await capture('05-tasks');

  // Exercise both SQLite's numeric IDs and the text IDs returned by PostgreSQL.
  await user.click('[data-submit]');
  await user.click('#close-dialog');
  await user.route('**/api/tasks', async route => {
    const response = await route.fetch();
    const tasks = await response.json();
    await route.fulfill({ response, json: tasks.map(task => ({ ...task, id: String(task.id) })) });
  });
  await user.reload();
  await user.click('[data-submit]');
  await user.locator('#proof-dialog[open]').waitFor();
  assert.equal(await user.textContent('#proof-title'), 'Проверка формы');
  await user.fill('#proof-text', '    ');
  await user.click('#proof-form [type=submit]');
  await user.locator('#proof-error').filter({hasText:'минимум'}).waitFor();

  for (const approved of [false, true]) {
    await user.fill('#proof-text', approved ? 'Исправленный комментарий' : 'Первый вариант');
    await user.click('#proof-form [type=submit]');
    await user.locator('#tasks-list .pending').waitFor();
    await admin.click('#admin-refresh');
    await admin.click('[data-sub][data-ok="' + approved + '"]');
    const status = approved ? 'approved' : 'rejected';
    await admin.locator('#submissions .' + status).waitFor();
    await user.reload();
    await user.locator('#tasks-list .' + status).waitFor();
    if (!approved) await user.click('[data-submit]');
  }
  await user.waitForFunction(() => document.getElementById('balance').textContent === '0.29');
  assert.equal(await user.textContent('#balance'), '0.29');
  assert.equal(await user.textContent('#completed-count'), '1');
  assert.equal(await user.locator('[data-submit]').count(), 0);
  await user.click('[data-tab="menu"]');
  await user.click('[data-open-menu="achievements-section"]');
  await user.click('#achievement-filters [data-achievement=unlocked]');
  assert.ok(await user.locator('#achievement-list .unlocked').count()>=1);
  await user.click('#achievement-filters [data-achievement=all]');
  await user.click('[data-tab="tasks"]');
  // No precision loss is permitted between the button and the submission URL.
  const largeId = '9007199254740993';
  await user.route('**/api/tasks', route => route.fulfill({json:[
    { id: largeId, title:'Big ID', description:'Large ID test', reward:1, task_type:'other' }
  ]}));
  await user.route('**/api/tasks/*/submit', route => route.fulfill({status:409, json:{error:'Нет мест'}}));
  await user.reload();
  await user.click('[data-submit]');
  await user.fill('#proof-text', 'Проверка');
  const submission = user.waitForRequest('**/api/tasks/*/submit');
  await user.click('#proof-form [type=submit]');
  assert.equal((await submission).url(), baseURL + '/api/tasks/' + largeId + '/submit');
  await user.locator('#proof-error').filter({hasText:'Нет мест'}).waitFor();
  assert.deepEqual(errors, []);
  console.log('Mini App task creation, proof, rejection, resubmission and approval passed.');
} finally {
  server.kill();
  await browser?.close();
}

