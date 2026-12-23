// Feed known little-endian PCM in uneven packets. Never open a physical input.
const assert = require('node:assert/strict');
module.exports = async function checkTuner(browser, url, shot) {
  const p = await browser.newPage({viewport:{width:1350,height:840}});
  p.setDefaultTimeout(4500);
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.route('**/api/v1/tuner/stream',route => {errors.push('unexpected hardware request');return route.abort()});
  await p.addInitScript(() => {
    const real = window.fetch;
    window.audioTest = {channel:0, tone:65.40639 * 2**(6.7/1200), active:0};
    window.fetch = async (path,options) => {
      if (path !== '/api/v1/tuner/stream') return real(path,options);
      const test = window.audioTest;
      test.channel = JSON.parse(options.body).channel;
      if (test.channel === 2) return Response.json({error:{code:'tuner_unavailable'}},{status:503});
      return new Response(new ReadableStream({
        start(control) {
          test.active++;
          let sample = 0;
          const timer = setInterval(()=>{
            const data = new Int16Array(1102);
            for (let i=0;i<data.length;i++) data[i] = Math.sin(sample++*test.tone*2*Math.PI/44100)*10312;
            const bytes = new Uint8Array(data.buffer);
            control.enqueue(bytes.slice(0,511));
            control.enqueue(bytes.slice(511));
          },25);
          options.signal.addEventListener('abort',()=>{clearInterval(timer);test.active--;control.close()});
        }
      }));
    };
  });
  const click = s => p.locator(s).first().click();
  const select = v => p.selectOption('#stPreset',v);
  const until = fn => p.waitForFunction(fn);
  const closed = () => until(()=>!document.querySelector('#strobe').open && !window.audioTest.active);
  const screen = async name=>{ if (shot) {await p.mouse.move(1,1);await p.locator('#strobe').screenshot({path:shot+'/'+name+'.png'})} };
  try {
    await p.goto(url+'/studio/#katana');
    await p.frameLocator('#katana').locator('#ampModels button:not([disabled])').first().waitFor();
    await click('#openStrobe');
    await select('preset:Csus4(add9)');
    assert.deepEqual(await p.locator('#stStrings button:not(:first-child)').allTextContents(),
      ['6C2','5F2','4C3','3G3','2C4','1D4']);
    await until(()=>document.querySelector('#stCents').textContent === '+6.7 ¢');
    assert.equal(await p.locator('#stAdvice').innerText(),'Tune down');
    assert.equal(await p.evaluate(()=>window.audioTest.channel),3);
    const pos = await p.locator('.st-bands i').first().evaluate(el=>el.style.backgroundPositionX);
    await p.waitForTimeout(100);
    assert.notEqual(await p.locator('.st-bands i').first().evaluate(el=>el.style.backgroundPositionX),pos);
    await screen('Tuner');
    await click('#stStrings button:nth-child(3)');
    await until(()=> document.querySelector('#stNote').textContent === 'F');
    assert.equal(await p.locator('#stStrings [aria-pressed=true]').getAttribute('aria-label'),'String 5 · F2');
    await click('#stStrings button:first-child');
    await p.evaluate(()=>window.audioTest.tone=32.74);
    await until(()=>document.querySelector('#stAdvice').textContent === 'Check string');
    assert.equal(await p.locator('#stCents').innerText(),'C1');
    assert.equal(await p.locator('.st-needle').isVisible(),false);
    await select('chromatic');
    await p.evaluate(()=>window.audioTest.tone=440*2**(-4.3/1200));
    await until(()=>document.querySelector('#stCents').textContent === '−4.3 ¢');
    assert.equal(await p.locator('#stAdvice').innerText(),'Tune up');
    await p.fill('#stReference','432');await p.locator('#stReference').blur();
    await p.evaluate(()=>window.audioTest.tone=432);
    await until(()=>document.querySelector('#stAdvice').textContent==='In tune');
    await p.evaluate(()=>window.audioTest.tone=432*2**(1.03/1200));
    await until(()=>document.querySelector('#stCents').textContent === '+1.0 ¢');
    assert.equal(await p.locator('#stAdvice').innerText(),'In tune');
    await p.evaluate(()=>window.audioTest.tone=0);
    await until(()=>document.querySelector('#stHeard').textContent==='— Hz');
    await click('#stAdd');
    await p.fill('#stName','My tuning');
    await p.fill('#stNotes','C X');
    await click('#stCustom button[type=submit]');
    assert(await p.locator('#stValidation').innerText());
    await p.fill('#stNotes','CFCFAC');
    await click('#stCustom button[type=submit]');
    assert.equal(await p.inputValue('#stPreset'),'user:My tuning');
    await click('#stListen');
    assert.equal(await p.evaluate(()=>window.audioTest.active),0);
    await click('#stListen');
    await p.selectOption('#stChannel','2');
    await p.locator('#stProblem').waitFor();
    assert.equal(await p.evaluate(()=>window.audioTest.active),0);
    await p.selectOption('#stChannel','4');
    await until(()=>window.audioTest.active === 1);
    // The panel padding and drags from inside are not backdrop clicks.
    const box = await p.locator('#strobe').boundingBox();
    assert(box.width > 540);
    await p.mouse.click(box.x+8,box.y+45);
    await p.mouse.down();await p.mouse.move(5,45);await p.mouse.up();
    assert(await p.locator('#strobe').isVisible());
    await p.mouse.click(5,45);await closed();
    assert(!await p.evaluate(()=>history.state?.strobe));
    await click('#openStrobe');
    await until(()=>window.audioTest.active === 1);
    await p.goBack();await closed();
    assert(p.url().endsWith('#katana'));
    await p.goForward();
    await p.locator('#strobe').waitFor();
    assert.equal(await p.evaluate(()=>window.audioTest.active),0);
    await click('#stClose');await closed();
    await p.goto(url+'/workbench/');
    await p.locator('#ampModels button:not([disabled])').first().waitFor();
    await p.selectOption('#soloLanguage','fi');
    await p.setViewportSize({width:375,height:714});
    await p.evaluate(()=>window.audioTest.tone=432*2**((36-69)/12));
    await click('#openStrobe');
    await until(()=>document.querySelector('#stAdvice').textContent === 'Vireessä');
    assert.equal(await p.inputValue('#stPreset'),'user:My tuning');
    assert.equal(await p.inputValue('#stChannel'),'4');
    assert.equal(await p.locator('#strobeTitle').innerText(),'Stroboviritin');
    assert.equal(await p.inputValue('#stReference'),'432');
    await screen('Tuner-fi');
    await click('#stEdit');await click('#stRemove');await click('#stRemove');
    assert.equal(await p.inputValue('#stPreset'),'studio');
    await p.setViewportSize({width:320,height:550});
    await select('preset:Standard 8');
    assert(await p.locator('#strobe').evaluate(d=>d.scrollWidth===d.clientWidth));
    await p.keyboard.press('Escape');await closed();
    assert.deepEqual(errors,[]);
    console.log('USB tuner, strobe, tuning presets, calibration, custom strings, retries, history and Finnish OK');
  } finally {await p.close()}
};
