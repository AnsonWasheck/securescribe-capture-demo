// Run against the built demo. All notes and patient data come from the fictional walkthrough.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const base = process.env.DEMO_URL || 'http://127.0.0.1:4180/';

async function test(browser, width, height) {
  const page = await browser.newPage({viewport:{width,height}, reducedMotion:'reduce'});
  const errors = [];
  page.setDefaultTimeout(12000);
  page.on('pageerror', e=>errors.push(e.message));
  page.on('console',msg=>{if(msg.type()==='error') errors.push(msg.text());});
  const click = selector=>page.locator(selector).click();
  const text = selector=>page.locator(selector).innerText();
  const wait = selector=>page.locator(selector).waitFor({state:'visible'});
  const query = key=>new URL(page.url()).searchParams.get(key);
  const comments = page.locator('#handoff-comments');
  const comment = 'Check in about the walk after breakfast.';
  const handoff = () => page.locator('#handoff-copy-text').inputValue();
  const note = id=>'#note-'+id+'[open]';

  async function saveAndOpenHandoff() {
    await click('[data-save]');
    await wait('#preview-saved');
    const id = query('entry');
    assert(id);
    await click('#document-care');
    await wait('#handoff-patient-name:not(:empty)');
    await wait('#mark-reviewed');
    return id;
  }
  async function markReviewed() {
    await click('#mark-reviewed');
    await wait('#completion-panel');
    assert.match(await text('#handoff-status'), /Reviewed at/);
  }
  async function assertNeedsReview() {
    assert.equal(await page.locator('#completion-panel').isHidden(),true);
    assert.equal(await page.locator('#mark-reviewed').isEnabled(),true);
    assert.match(await text('#handoff-status'),/Updated since last review/);
  }
  async function assertRepeat() {
    assert.equal(await text('#handoff-shift-date'),'7:18 AM');
    assert.match(await text('.handoff-trend-values'),/4\/10\s*→\s*5\/10/);
    assert.match(await text('.handoff-trend-meta'),/7:15 AM/);
    assert.equal(await page.locator('.handoff-action').count(),0);
    assert.doesNotMatch(await handoff(),/Reassess anxiety/);
    assert.match(await text('#handoff-request'),/walk/);
    assert.equal(await comments.inputValue(),comment);
    await assertNeedsReview();
  }

  try {
    await page.goto(base);
    await click('#document-care');
    await click('#finish');
    await click('[data-save]');
    await click('.sample-care');
    await click('[data-plan]');
    const original = await saveAndOpenHandoff();
    assert.match(await text('.handoff-trend-values'),/4\/10\s*→\s*7\/10/);
    assert.match(await text('.handoff-action'),/7:15 AM/);
    await markReviewed();
    await comments.fill(comment);
    await assertNeedsReview();
    assert((await handoff()).includes(comment));
    await markReviewed();

    // Comments, the review state and the copy preview must all follow the selected chart.
    const picker = page.locator('#handoff-patient');
    await picker.selectOption('SS-1042');
    assert.equal(query('patient'),'SS-1042');
    assert.equal(await text('#handoff-patient-name'),'Maya Rivera');
    assert.equal(await comments.inputValue(),'');
    assert.equal(await page.locator('#mark-reviewed').isDisabled(),true);
    assert.equal(await page.locator('#completion-panel').isHidden(),true);
    assert.doesNotMatch(await handoff(),/Evan|7\/10|walk after breakfast/);
    await picker.selectOption('SS-1123');
    await comments.fill('Check whether the book is nearby.');
    await picker.selectOption('SS-1086');
    await wait('#completion-panel');
    assert.equal(await comments.inputValue(),comment);
    assert.doesNotMatch(await handoff(),/Nina|book is nearby/);

    // A source link opens the exact saved note and its transcript on the worklist.
    await click('.handoff-change .handoff-source');
    await wait(note(original));
    assert.equal(query('entry'),original);
    await click(note(original)+' .intake-read-section summary');
    assert.match(await text(note(original)+' .intake-read-section'),/Seven out of ten/);
    await click('#handoff-nav');
    await wait('#completion-panel');
    await click('.handoff-action a');
    await wait('#finish');
    assert.equal(query('followUp'),original);
    assert.match(await text('#capture-patient-meta'),/7:15 AM/);
    await click('#finish');
    await click('[data-save]');
    assert.match(await text('.review-text'),/5\/10/);
    assert.equal(await page.locator('[data-plan]').isChecked(),false);
    const repeat = await saveAndOpenHandoff();
    assert.notEqual(original,repeat);
    await assertRepeat();
    await markReviewed();

    // Open the new assessment, follow its link back, then correct the earlier source.
    await click('.handoff-change .handoff-source');
    await wait(note(repeat));
    assert.equal(query('entry'),repeat);
    await click(note(repeat)+' .history-actions a:has-text("Original note")');
    await wait(note(original));
    await click(note(original)+' .history-correct');
    const source = page.locator('[data-capture-editor]');
    await source.waitFor({state:'visible'});
    assert.equal(query('correct'),original);
    await source.fill((await source.inputValue()).replace('Seven out of ten','Six out of ten'));
    await click('[data-save]');
    assert.match(await text('.review-text'),/6\/10/);
    assert.match(await text('.review-text'),/written outline/);
    assert.equal(await page.locator('[data-plan]').isChecked(),true);
    assert.equal(await page.locator('[data-plan]').isDisabled(),true);
    const due = page.locator('.review-plan [type=time]');
    assert.equal(await due.inputValue(),'07:15');
    assert.equal(await due.isDisabled(),true);
    assert.equal(await saveAndOpenHandoff(),original);
    await assertRepeat();
    await click('#handoff-history summary');
    assert.equal(await page.locator('.handoff-note').count(),3);
    assert.match(await text('#handoff-changes'),/6\/10/);
    assert.doesNotMatch(await text('#handoff-changes'),/7\/10/);
    await click('#handoff-care .handoff-source');
    await wait(note(original));
    assert.match(await text(note(original)+' .history-meta'),/Corrected/);
    await click(note(original)+' .history-actions a:has-text("Linked reassessment")');
    await wait(note(repeat));
    assert.match(await text(note(repeat)+' .history-body > .history-full'),/5\/10/);
    assert.deepEqual(errors,[]);
    console.log(width+'×'+height+' linked reassessment and correction passed.');
  } catch(error) {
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
