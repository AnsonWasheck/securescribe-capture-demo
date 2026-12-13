// A presenter can leave the second window open throughout the tour.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const base = process.env.DEMO_URL || 'http://127.0.0.1:4180/';

async function test(browser,width,height) {
  const page = await browser.newPage({viewport:{width,height},hasTouch:width<=820,isMobile:width<=820});
  let chart;
  const errors=[];
  page.setDefaultTimeout(12000);
  page.on('pageerror',e=>errors.push(e.message));
  const el = selector=>page.locator(selector);
  const click = selector=>el(selector).click();
  const wait = selector=>el(selector).waitFor({state:'visible'});
  const content = selector=>chart.locator(selector).innerText();
  const contains = (selector,match)=>chart.locator(selector).filter({hasText:match}).waitFor({state:'visible',timeout:12000});
  async function check(target,name) {
    await target.evaluate(()=>document.fonts.ready);
    if(process.env.PREVIEWS) await target.screenshot({path:process.env.PREVIEWS+'/'+width+'-'+name+'.png'});
    assert.ok(await target.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' overflowed');
  }
  try {
    await page.goto(base);
    const popup = page.waitForEvent('popup');
    await click('#open-chartside');
    chart = await popup;
    chart.on('pageerror',e=>errors.push(e.message));
    await chart.setViewportSize({width:Math.min(640,width),height});
    await contains('#patient-name','Evan Brooks');
    await check(chart,'chart-before');
    assert.match(await content('#assessment'),/4\/10/);
    assert.doesNotMatch(await content('body'),/7\/10/);
    await page.bringToFront();
    await click('#document-care');
    await wait('#finish');
    const captureURL = page.url();
    await click('[data-manual]');
    const observations = 'Nurse provided a written outline. Evan reported feeling calmer. Mood is hopeful.';
    await el('#update-note').fill(observations);
    assert.equal(page.url(),captureURL);
    assert.equal(await el('.capture-workspace').getAttribute('data-state'),'running');
    await check(page,'typing');
    await click('[data-manual]');
    await click('[data-manual]');
    assert.equal(await el('#update-note').inputValue(),observations);
    await click('#record');
    await page.reload();
    await wait('#update-note');
    assert.equal(await el('#update-note').inputValue(),observations);
    assert.equal(await el('.capture-workspace').getAttribute('data-state'),'paused');
    await click('#finish');
    await click('[data-source-row=mood]');
    const highlight = await el('#update-note').evaluate(e=>e.value.slice(e.selectionStart,e.selectionEnd));
    assert.match(highlight,/hopeful/i);
    assert.equal(await el('#capture-transcript').isHidden(),true);
    await click('[data-save]');
    await wait('.note-review');
    const review=await el('.review-text').innerText();
    assert.match(review,/7\/10/);
    assert.ok(review.includes(observations));
    assert.equal(await el('.review-list .missing').count(),0);
    await click('[data-plan]');
    assert.doesNotMatch(await content('body'),/calmer|hopeful|7\/10/);
    await click('[data-save]');
    await wait('#preview-saved');
    await contains('#notice-text','posted');
    assert.match(await content('#notice-text'),/6:48 AM/);
    await chart.reload();
    await contains('#notice-text','posted');
    await contains('#assessment',/7\/10/);
    assert.match(await content('#nursing-note'),/calmer/);
    assert.match(await content('#follow-up'),/7:15/);
    assert.ok(!(await chart.evaluate(()=>sessionStorage.getItem('securescribe-demo-v2-session'))));
    await check(chart,'chart-after');
    await chart.locator('#tab-flowsheet').click();
    await check(chart,'flowsheet');
    await chart.locator('#tab-overview').click();
    await page.bringToFront();
    await click('#new-manual');
    await wait('#update-note');
    assert.equal(await el('#update-note').inputValue(),'');
    await check(page,'manual');
    await click('.pb-trigger');
    await click('.pb-add');
    await el('.pb-dialog [name=label]').last().fill('Routine');
    await el('.pb-dialog [name=value]').last().fill('Walks before breakfast');
    await click('.pb-save');
    await el('#update-note').fill('Routine: Read after breakfast.');
    await click('[data-save]');
    await wait('.note-review');
    await click('[data-save]');
    await wait('#preview-saved');
    await contains('#nursing-note','Read after breakfast');
    assert.match(await content('#follow-up'),/7:15/);
    await click('.history-details > summary >> nth=0');
    await click('.history-correct:visible');
    await wait('#update-note');
    await el('#update-note').fill('Routine: Sketched after breakfast.');
    await click('[data-save]');
    await wait('.note-review');
    await click('[data-save]');
    await wait('#preview-saved');
    await contains('#notice-text','corrected');
    await contains('#nursing-note','Sketched after breakfast');
    await click('#patient-list a[href*="1042"]');
    await contains('#patient-name','Maya Rivera');
    assert.doesNotMatch(await content('body'),/Evan Brooks|7:15|Sketched/);
    await click('#document-care');
    await click('#consent-no');
    await click('#type-sample-note');
    await click('[data-save]');
    await click('[data-confirm]');
    await click('[data-save]');
    await wait('#preview-saved');
    await contains('#nursing-note','Admission intake recorded');
    await chart.locator('#tab-intake').click();
    assert.equal(await chart.locator('#intake dd').count(),38);
    await page.bringToFront();
    await click('#reset-demo');
    await click('#confirm-reset');
    await contains('#patient-name','Evan Brooks');
    await contains('#assessment','4/10');
    assert.doesNotMatch(await content('body'),/7\/10|Sketched/);
    assert.deepEqual(errors,[]);
    console.log(width+' combined capture, Chartside, correction, patient switch, intake and reset passed.');
  } catch(error) {
    console.error(page.url(),errors,(await el('body').innerText()).slice(0,700));
    if (chart) console.error('Chartside',chart.url(),(await content('body')).slice(0,700));
    throw error;
  } finally {await page.context().close();}
}
(async()=>{
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {
    for (const size of (process.env.VIEWPORTS||'1280x720,390x844').split(',')) {
      await test(browser,...size.split('x').map(Number));
    }
  } finally {await browser.close();}
})();
