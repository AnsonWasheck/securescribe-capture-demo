// Run against a built copy of this demo. Uses no microphone, account or external services.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const base = process.env.DEMO_URL || 'http://127.0.0.1:4180/';
async function test(browser, width, height) {
  const page = await browser.newPage({viewport:{width,height}, reducedMotion:'reduce',hasTouch:width<=820,isMobile:width<=820});
  const errors = [];
  page.setDefaultTimeout(12000);
  page.on('pageerror', e=>errors.push(e.message));
  page.on('console',msg=>{if(msg.type()==='error') errors.push(msg.text());});
  async function screen(step) {
    await page.evaluate(()=>document.fonts.ready);
    if (process.env.PREVIEWS) await page.screenshot({path:process.env.PREVIEWS+'/'+width+'-'+step+'.png'});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1), step+' overflows');
  }
  const click = selector=>page.locator(selector).click();
  const text = selector=>page.locator(selector).innerText();
  const wait = selector=>page.locator(selector).waitFor({state:'visible'});
  try {
    await page.goto(base);
    await wait('#document-care:not(:empty)');
    assert.match(await text('#document-care'),/Start reassessment/);
    await screen('worklist');
    await click('#document-care');
    await wait('#finish');
    await screen('capture');
    await click('#finish');
    await wait('[data-source-row=anxiety]');
    assert.match(await text('[data-source-row=anxiety]'),/7\/10/);
    await screen('finished');
    await click('[data-save]');
    await wait('.note-review');
    assert.match(await text('.review-text'),/7\/10/);
    assert.equal(await page.locator('.review-list .missing').count(),2);
    assert.match(await text('.review-text'),/4\/10/);
    assert.match(await text('.review-list'),/own words/);
    await screen('review');
    await click('.sample-care');
    await click('[data-plan]');
    assert.equal(await page.locator('.review-list .missing').count(),0);
    assert.equal(await page.locator('.review-plan [type=time]').inputValue(),'07:15');
    await screen('reviewed');
    await click('[data-save]');
    await wait('#preview-saved');
    await screen('saved');
    await click('#preview-saved');
    await wait('#ehr-preview');
    assert.match(await text('#ehr-preview'),/Simulated EHR preview — no live connection/);
    assert.match(await text('#ehr-body'),/7\/10/);
    assert.match(await text('#ehr-body'),/7:15/);
    await screen('ehr');
    await page.keyboard.press('Escape');
    await click('#document-care');
    await wait('#handoff-patient-name:not(:empty)');
    await wait('#mark-reviewed');
    await screen('handoff');
    for (const pattern of [/4\/10/,/7\/10/,/7:15/,/manageable/,/written outline/i,/walk/i]) assert.match(await text('body'),pattern);
    await click('#mark-reviewed');
    await wait('#completion-panel');
    await screen('pilot');
    assert.equal(await page.locator('#discuss-pilot').getAttribute('href'),'https://securescribe.health/pilot');
    await click('#completion-panel button:has-text("Restart demo")');
    await click('#confirm-restart');
    await wait('#document-care:not(:empty)');
    assert.match(await text('#document-care'),/Start reassessment/);
    assert.deepEqual(errors,[]);
    console.log(width+'×'+height+' passed.');
  } catch(error){
    console.error(page.url(),errors,await text('body'));
    throw error;
  } finally { await page.close(); }
}
(async()=>{
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {
    for(const size of (process.env.VIEWPORTS||'1280x720,1366x768,1536x864,820x1024,390x844').split(',')) {
      await test(browser,...size.split('x').map(Number));
    }
  } finally { await browser.close(); }
})();
