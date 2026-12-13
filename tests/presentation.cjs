// Keyboard-only primary path with normal animation. This tests the scripted
// duration and mechanics. It cannot measure how quickly a new visitor understands the UI.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const base = process.env.DEMO_URL || 'http://127.0.0.1:4180/';
(async()=>{
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  const page = await browser.newPage({viewport:{width:1280,height:720}});
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',req=>{
    if (!req.url().startsWith(base)) errors.push('Unexpected outbound request to '+req.url());
  });
  const el = s=>page.locator(s);
  const click = s=>el(s).click();
  const wait = s=>el(s).waitFor({state:'visible'});
  let count = 0;
  async function activate(s,key='Enter') {
    await wait(s);
    for(let i=0;i<35;i++){
      if (await el(s).evaluate(element=>element===document.activeElement)) {
        count++;
        return page.keyboard.press(key);
      }
      await page.keyboard.press('Tab');
    }
    throw new Error('Unable to reach '+s+' with Tab.');
  }
  try {
    const start = Date.now();
    await page.goto(base);
    await wait('#document-care:not(:empty)');
    assert.ok(await el('#document-care').evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight));
    await activate('#document-care');
    await wait('#finish');
    await wait('[data-source-row=anxiety]');
    assert.ok(await el('#capture-transcript').isHidden());
    await page.waitForSelector('[data-save]:enabled',{timeout:35000});
    await activate('[data-save]');
    await activate('.sample-care');
    await activate('[data-plan]','Space');
    await activate('[data-save]');
    await wait('#preview-saved');
    await activate('#document-care');
    await wait('#handoff-patient-name:not(:empty)');
    await activate('#mark-reviewed');
    await wait('#completion-panel');
    assert.equal(count,7);
    const seconds = (Date.now()-start)/1000;
    assert.ok(seconds < 90);
    assert.equal(await el('#discuss-pilot').getAttribute('target'),'_blank');
    console.log('Seven keyboard actions including full simulated recording passed in '+seconds.toFixed(1)+'s.');
    await click('#copy-demo-link');
    assert.equal(await el('#demo-link').inputValue(),base);
    await page.goto(base);
    await wait('#document-care:not(:empty)');
    assert.match(await el('#document-care').innerText(),/Start reassessment/);
    await click('#quill-message');
    await click('[data-prompt=coping]');
    assert.match(await el('#quill-history').innerText(),/headphones/i);
    await click('#quill-examples');
    await click('[data-prompt=add]');
    await click('.quill-review');
    await click('#snapshot-form [type=submit]');
    await wait('[data-remove-pin]');
    await page.keyboard.press('Escape');
    await click('#reset-demo');
    await click('#confirm-reset');
    await wait('#document-care:not(:empty)');
    await el('[data-remove-pin]').waitFor({state:'detached'});
    await click('#patient-list [href*="1123"]');
    await click('#documentation-nav');
    await click('#sample-refusal');
    assert.match(await el('#update-note').inputValue(),/declined|refused/i);
    await click('[data-save]');
    await wait('.note-review');
    assert.match(await el('.review-text').innerText(),/declined/i);
    assert.deepEqual(errors,[]);
    console.log('Clean replay link, Quill, snapshot, reset and medication example passed.');
  } catch(error) {
    console.error(errors,page.url(),(await el('body').innerText()).slice(0,1000));
    throw error;
  } finally {await browser.close();}
})();
