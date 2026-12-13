import {context, saveCapture} from './chart-capture.js';
import {draftFromSources, reviewData} from './encounter.js';

const store = window.ShiftStore;
const engine = window.SecureScribeEngine;
const {patient, chart, scenario, task, correction, followUp, time, draft} = context;
const intake = scenario === 'intake';
const first = patient.name.split(' ')[0];
const exampleCare = 'Nurse provided a written outline of the morning plan. '+first+' reported that the plan felt more manageable.';
const prior = engine.baselineReference(chart.entries,store.today(),time)?.facts.find(f=>f.key==='anxiety');
const offset = new Date(store.today()+'T'+time);
offset.setMinutes(offset.getMinutes()+30);
const timeChoice = offset.toTimeString().slice(0,5);

export function attachReview({root, turns, getSample, persist, pause, controls, source}) {
  const review = document.createElement('section');
  review.className = 'note-review';
  review.hidden = true;
  review.innerHTML = `
    <div class="review-copy">
      <header><h2 tabindex="-1">Draft nursing note</h2><button data-edit>Edit note</button></header>
      <p class="review-meta"></p>
      <p class="review-text" tabindex="0"></p>
      <textarea aria-label="Edit nursing note" hidden maxlength="12000"></textarea>
      <div class="review-tools"><button data-source>View source</button>
        <span>Fictional notes only</span></div>
    </div>
    <div class="review-list">
      <header><h2>Documentation review</h2></header>
      <div class="review-body">
        <ul aria-live="polite"></ul>
        <button class="sample-care">+ Add sample care provided</button>
        <div class="review-plan">
          <label><input type="checkbox" data-plan> Plan reassessment</label>
          <input hidden type="time" aria-label="Reassessment time">
        </div>
        <label class="safety-review" hidden><input type="checkbox" data-confirm> I verified the safety wording against the source.</label>
        <p class="review-warning" role="status" hidden></p>
      </div>
    </div>`;
  root.append(review);
  const get = selector=>review.querySelector(selector);
  const workspace = root.querySelector('.capture-workspace');
  const panel = root.querySelector('.baseline-checklist');
  const title = root.querySelector('.encounter-title');
  const originalTitle = title.textContent;
  const save = document.querySelector('[data-save]');
  const back = document.querySelector('[data-return]');
  const manual = document.querySelector('[data-manual]');
  const status = document.querySelector('.chart-status');
  const editor = get('textarea');
  const note = get('.review-text');
  const safety = get('[data-confirm]');
  const plan = get('[data-plan]');
  const clock = get('[type=time]');
  const care = get('.sample-care');
  const edit = get('[data-edit]');
  const original = draft?.review;
  let sourceText = original?.text ?? correction?.sourceText;
  let generatedBefore = original?.generatedBefore ?? (correction && !intake ? draftFromSources({
    transcript:correction.transcript ?? correction.sourceText, typedText:correction.typedText || ''
  },turns,patient,prior?.value) : '');
  let careAdded = original?.careAdded ?? false;
  let changed = original?.changed ?? Boolean(correction);
  const resolved = correction && chart.entries.some(e=>e.followUpTo===correction.id);
  plan.checked = original?.planned ?? Boolean(correction?.followUp);
  plan.disabled = clock.disabled = Boolean(resolved);
  clock.value = original?.due ?? correction?.followUp?.dueAt?.slice(11,16) ?? timeChoice;
  editor.value = original?.note ?? correction?.approvedNote ?? '';
  get('.review-meta').textContent = [patient.name, engine.formatTime(time), intake ? 'Admission' : followUp ? 'Reassessment' : 'Nursing note'].join('  ·  ');
  care.hidden = intake;
  get('.review-plan').hidden = intake;

  function setEdit(active) {
    editor.hidden = !active;
    note.hidden = active;
    edit.textContent = active ? 'Done editing' : 'Edit note';
    if (active) editor.focus();
  }
  function check(label, value, present) {
    const row = document.createElement('li');
    const key = document.createElement('span');
    const detail = document.createElement('strong');
    row.className = present ? 'checked' : 'missing';
    key.textContent = label;
    detail.textContent = value || (present ? 'Included' : 'Not documented');
    row.append(key,detail);
    get('ul').append(row);
  }
  function refresh() {
    const sample = getSample();
    const current = reviewData(editor.value,sample.text,turns);
    const {rating, facts, conflict, mismatch, omittedSafety} = current;
    note.textContent = current.note;
    get('ul').replaceChildren();
    if (intake) {
      for (const [label,fields] of Intake.sections) {
        const count = fields.filter(([k])=>sample.intake.values[k]).length;
        check(label,count+' of '+fields.length,count===fields.length);
      }
      current.facts = [];
      current.personalizedFindings = sample.intake.criteria;
      const verified = ['si','harm','selfHarm','safety'].map(key=>sample.intake.values[key]).filter(Boolean);
      const other = DemoRecognition.parse(sample.typedText).safety.filter(line=>!verified.some(value=>line.endsWith(': '+value)));
      current.safety = [...new Set([...verified,...other])];
    } else {
      if (rating || engine.requiresAnxiety(task)) check('Anxiety rating', rating?.value, Boolean(rating));
      const other = facts.filter(f=>!['anxiety','coping','response','action','prn'].includes(f.key));
      for (const fact of other) check(fact.label, fact.value, true);
      if (sample.typedText) {
        for (const item of Intake.currentCriteria(store.read(patient.id))) {
          const field = Intake.namedFindings(sample.typedText,[item.label,...(item.aliases || [])])[0];
          if (field && current.note.includes(field.value) && !current.personalizedFindings.some(f=>f.key===item.id)) {
            current.personalizedFindings.push({key:item.id,label:item.label,value:field.value,evidence:field.evidence});
          }
        }
        if (!current.request) current.request = current.note.match(/(?:^|(?<=[.!?\n])\s*)[^.!?\n]*?\b(?:requests?|requested|asks? for|asked for|would like)\b[^.!?\n]*[.!?]?/i)?.[0].trim() || '';
      }
      if (prior && rating) check('Baseline comparison', prior.value+' → '+rating.value,true);
      const patientQuote = [...current.note.matchAll(/“([^”]+)”/g)].some(([,words]) =>
        sample.text.split('\n').some(line=>line.startsWith('Patient:') && line.includes(words)));
      if (patientQuote) check("Patient’s own words",null,true);
      if (current.personalizedFindings.length) check(current.personalizedFindings[0].label,'In note',true);
      const intervention = facts.some(f=>f.kind==='intervention');
      const response = facts.some(f=>f.kind==='response');
      check('Intervention',null,intervention);
      check('Patient response',null,response);
      care.hidden = !rating || intervention || response || current.note.includes(exampleCare);
    }
    clock.hidden = !plan.checked;
    current.due = plan.checked ? clock.value : null;
    const needsSafety = intake || current.safety.length || omittedSafety.length;
    get('.safety-review').hidden = !needsSafety;
    let issue = '';
    if (!current.note.trim()) issue = 'Enter a note before saving.';
    else if (!intake && conflict) issue = 'Check the conflicting findings. Keep only the current rating in the note.';
    else if (!intake && mismatch) issue = 'The rating differs from the source. Check the source and correct the rating.';
    else if (!intake && !rating && (engine.requiresAnxiety(task) || current.sourceRating)) issue = 'Check the source and document the current anxiety rating before saving this reassessment.';
    else if (plan.checked && (!clock.value || clock.value<=time)) issue = 'Choose a follow-up time after this assessment.';
    else if (needsSafety && !safety.checked) issue = 'Check the safety wording before you approve this note.';
    else if (!intake && omittedSafety.length) issue = 'Safety wording is missing. Check the source and include it in the note.';
    const warning = get('.review-warning');
    warning.hidden = !issue;
    warning.textContent = issue;
    save.disabled = Boolean(issue);
    return current;
  }

  function showReview() {
    pause();
    const sample = getSample();
    if (sample.text !== sourceText || intake) {
      const generated = draftFromSources(sample,turns,patient,prior?.value);
      if (!intake && changed && sourceText && editor.value) {
        // Rebuild only the untouched part. Keep deliberate nurse edits intact.
        if (generatedBefore && editor.value.startsWith(generatedBefore)) {
          editor.value = generated + editor.value.slice(generatedBefore.length);
        } else if (sample.typedText && !editor.value.includes(sample.typedText) &&
            !sourceText.includes(sample.typedText)) {
          editor.value += '\n\n' + sample.typedText;
        }
      } else editor.value = generated + (careAdded ? '\n\n'+exampleCare : '');
      generatedBefore = generated;
      sourceText = sample.text;
      safety.checked = false;
    }
    review.hidden = false;
    workspace.hidden = panel.hidden = manual.hidden = true;
    back.hidden = false;
    save.textContent = 'Approve and save';
    edit.hidden = intake;
    get('[data-source]').textContent = intake ? 'Edit intake findings' : 'View source';
    title.textContent = correction ? 'Review correction' : 'Review nursing note';
    root.classList.add('reviewing');
    setEdit(false);
    refresh();
    persist();
    get('h2').focus({preventScroll:true});
    window.scrollTo(0,0);
  }
  function returnToSource(open) {
    review.hidden = true;
    root.classList.remove('reviewing');
    workspace.hidden = panel.hidden = false;
    back.hidden = true;
    title.textContent = originalTitle;
    save.textContent = intake ? 'Review intake' : 'Review note';
    status.textContent = '';
    controls();
    persist();
    if (open) source();
    else save.focus();
  }
  edit.addEventListener('click',()=>setEdit(editor.hidden));
  editor.addEventListener('input',()=>{
    changed = true;
    safety.checked = false;
    refresh(); persist();
  });
  get('[data-source]').addEventListener('click',()=>returnToSource(true));
  back.addEventListener('click',()=>returnToSource(false));
  for (const input of [plan, clock, safety]) input.addEventListener('input',()=>{ refresh(); persist(); });
  care.addEventListener('click',()=>{
    editor.value = [editor.value.trim(),exampleCare].filter(Boolean).join('\n\n');
    careAdded = true;
    refresh(); persist();
    if (!editor.hidden) editor.scrollTop = editor.scrollHeight;
    else note.scrollTop = note.scrollHeight;
    plan.focus({preventScroll:true});
  });
  save.addEventListener('click',()=>{
    if (review.hidden) return showReview();
    const current = refresh();
    if (save.disabled) return;
    const id = saveCapture(getSample(),current);
    if (!id) {
      status.textContent = 'Unable to save this note. Check browser storage or return to the worklist.';
      return;
    }
    save.disabled = true;
    location.replace('./?'+new URLSearchParams({patient:patient.id,entry:id,saved:'1'}));
  });
  return {
    resume: () => { if (original?.open) showReview(); },
    snapshot: () => ({open:!review.hidden, text:sourceText, generatedBefore, note:editor.value, planned:plan.checked,
      due:clock.value, careAdded, changed})
  };
}
