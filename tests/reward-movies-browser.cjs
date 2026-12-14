const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
(async()=>{
 const host=spawn(process.execPath,['scripts/serve.mjs'],{env:{...process.env,PORT:'4378'}});
 let browser;
 try{
  await new Promise((ok,fail)=>{host.stdout.once('data',ok);host.once('exit',()=>fail(Error('server')));});
  browser=await chromium.launch({channel:'msedge'});
  const page=await browser.newPage({...devices['Pixel 7'],serviceWorkers:'block'});
  const errors=[],requests=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.url().endsWith('.mp4'))requests.push(r.url());});
  await page.addInitScript(()=>{
    localStorage.setItem('train-movie-bag-v2',JSON.stringify({bag:['nanbu']}));
    localStorage.setItem('train-hiragana-v1',JSON.stringify({sound:false,rows:['あ'],findCompounds:'off'}));
  });
  await page.goto('http://127.0.0.1:4378/');
  assert.equal(requests.length,0);
  await page.locator('[data-action="start-find"]').click();
  await page.waitForResponse(r=>r.url().endsWith('nanbu.mp4'));
  for(const letter of 'あいうえお'){
   await page.locator('.choice[data-letter="'+letter+'"]').click();
   await page.locator('[data-action="next"]').click();
  }
  await page.waitForFunction(()=>document.querySelector('video')?.currentTime>.1);
  assert.equal(requests.length,1);
  assert.equal(await page.locator('#reward-title').innerText(),'なんぶせん');
  await page.locator('[data-reward="mute"]').click();
  assert.equal(await page.locator('video').evaluate(v=>v.muted),false);
  await page.locator('[data-reward="mute"]').click();
  await page.locator('dialog.arrived').waitFor({timeout:16000});
  await page.locator('[data-reward="book"]').click();
  assert.ok((await page.locator('body').innerText()).includes('なんぶせん'));
  const movies=await page.evaluate(async()=> (await import('./src/reward-movies.js')).MOVIES);
  assert.equal(movies.length,10);
  for(const train of movies){
   await page.evaluate(async train=>{
    const r=await import('./src/reward.js');
    r.showTrainReward({train,sound:false});
   },train);
   await page.waitForFunction(()=>document.querySelector('video')?.currentTime>.05);
   const info=await page.locator('video').evaluate(v=>[v.videoWidth,v.duration,v.muted,v.clientWidth,v.clientHeight]);
   assert.deepEqual(info.slice(0,3),[1280,10,true]);
   assert.ok(Math.abs(info[3]/info[4]-16/9)<.02);
   await page.locator('video').evaluate(v=>{v.currentTime=9.75});
   await page.locator('dialog.arrived').waitFor();
   await page.locator('[data-reward="continue"]').click();
  }
  await page.evaluate(async()=>{(await import('./src/reward.js')).showTrainReward({train:{id:'asoboy',sceneId:'movie',played:true},sound:false})});
  await page.locator('dialog.arrived').waitFor();
  assert.equal(await page.locator('video').evaluate(v=>v.paused),true);
  await page.goto('http://127.0.0.1:4378/train-movies/index.html');
  const tiles=page.locator('nav button');
  assert.equal(await tiles.count(),movies.length);
  assert.ok(await page.evaluate(()=>[...document.images].every(img=>img.naturalWidth>0)));
  for(let i=0;i<movies.length;i++){
    await tiles.nth(i).click();
    await page.waitForFunction(()=>document.querySelector('video').currentTime>.05);
    const file=await page.locator('video').evaluate(v=>v.currentSrc.split('/').pop());
    assert.equal(file,movies[i].file+'.mp4');
  }
  assert.deepEqual(errors,[]);
  console.log('Passed real quiz, one prefetch, mute, book, ten movies, restoration and gallery');
 }finally{await browser?.close();host.kill()}
})().catch(e=>{console.error(e);process.exitCode=1});
