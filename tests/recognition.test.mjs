import {test} from 'node:test';
import assert from 'node:assert/strict';
import '../chart/chart-assets/engine.js';
import '../chart/chart-assets/recognition.js';
import '../chart/chart-assets/intake.js';

const engine = globalThis.SecureScribeEngine;
const {parse} = globalThis.DemoRecognition;
const intake = globalThis.Intake;
const example = 'Patient reports anxiety 7/10. Pacing in the hall. Reports poor sleep. Denies current thoughts of suicide.';
const date = '2026-12-12';
const time = '06:45';

function manual(text, options = {}) {
  const {facts} = engine.interpret(text, options.time ?? time, date);
  return engine.makeUpdateEntry({text, time, date, facts, narrative: [text], verbatim: true, ...options});
}

function assertSources(text, results) {
  for (const fact of results.facts) {
    assert.ok(fact.evidence);
    assert.equal(text.slice(fact.sourceStart, fact.sourceEnd), fact.evidence);
  }
  for (const sentence of results.safety) assert.ok(text.includes(sentence));
}

test('one paragraph supports four intake fields and preserves the exact safety statement', () => {
  const review = parse(example);
  assertSources(example, review);
  assert.deepEqual(review.facts.map(f => f.key), ['anxiety', 'behavior', 'sleep']);
  assert.deepEqual(review.safety, ['Denies current thoughts of suicide.']);
  assert.deepEqual(intake.suggestions(example, [], review), {
    anxiety: '7/10', behavior: 'Pacing', sleep: 'Poor sleep', si: review.safety[0],
  });
  assert.equal(intake.suggestedTracking.si, undefined);
  assert.deepEqual(parse(example), review);
});

test('a spoken rating belongs to the preceding anxiety question and updates on correction', () => {
  const question = 'Nurse: Good morning. Where would you put your anxiety right now, on a scale from zero to ten?\r\n  Patient: ';
  for (const [answer, rating] of [
    ['Seven out of ten. I feel more on edge this morning.', '7/10'],
    ['Five out of ten. I feel a little more settled now.', '5/10'],
    ['About three out of ten. I feel a little more settled.', '3/10'],
    ['I’d say three out of ten this morning.', '3/10'],
    ['0/10.', '0/10'], ['Ten out of ten.', '10/10'],
  ]) {
    const text = question + answer;
    const review = parse(text);
    assertSources(text, review);
    assert.equal(review.facts.find(f => f.key === 'anxiety')?.value, rating);
    assert.ok(!review.conflict);
  }
});

test('ambiguous, historical, negative and unrelated statements do not become current ratings', () => {
  for (const text of [
    'Patient feels anxious.', 'Anxiety is high.', 'Anxiety 11/10.', 'Anxiety 7/100.', 'Anxiety 7.5/10.',
    'Anxiety 7/10?', 'Anxiety 7/10 yesterday.', 'Patient denies anxiety 7/10.', 'Anxiety maybe 5/10.',
    'Anxiety 4 to 7/10.', 'Anxiety 7/10 or 5/10.', 'Anxiety 7/10. Anxiety 5/10.', 'Pain 7/10.',
    'Patient: Seven out of ten.', 'Nurse: What is your pain?\nPatient: Seven out of ten.',
    'Nurse: Rate anxiety and pain?\nPatient: Seven out of ten.',
    'Nurse: Anxiety?\nNurse: How did you sleep?\nPatient: Seven out of ten.',
  ]) assert.equal(engine.hasAnxiety(parse(text).facts), false, text);
  assert.ok(parse('Anxiety 7/10. Anxiety 5/10.').conflict);
  assert.ok(parse('Anxiety 7/10 or 5/10.').conflict);
});

test('intervention and response need distinct positive wording', () => {
  const sentence = 'Nurse provided a written outline of the morning plan.';
  for (const subject of ['Evan', 'Patient']) {
    const note = sentence + ' ' + subject + ' reported that the plan felt more manageable.';
    const review = parse(note);
    assert.deepEqual(review.facts.map(f => f.kind), ['intervention', 'response']);
    assertSources(note, review);
  }
  assert.deepEqual(parse('Nurse did not provide grounding. Patient was not calmer. No pacing.').facts, []);
  assert.deepEqual(parse('Nurse will provide a written plan.').facts, []);
  assert.deepEqual(parse(sentence).facts.map(f => f.kind), ['intervention']);
});

test('mood, orientation and behavior use only words present in the source', () => {
  const note = '  Mood is anxious. Alert and oriented to person, place, time and situation.\n  Observed pacing.';
  const review = parse(note);
  assertSources(note, review);
  assert.deepEqual(review.facts.map(f => f.key), ['mood', 'orientation', 'behavior']);
  assert.equal(review.facts[1].evidence, 'Alert and oriented to person, place, time and situation');
  assert.equal(parse('A&O x4').facts[0].key, 'orientation');
  assert.equal(parse('Not oriented to time.').facts.length, 0);
});

test('safety history never becomes a current denial or an unrelated assessment', () => {
  const note = 'History of suicidal thoughts. Denies thoughts of harming others.';
  assert.deepEqual(parse(note).safety, ['History of suicidal thoughts.', 'Denies thoughts of harming others.']);
  assert.deepEqual(intake.suggestions(note, []), {});
  assert.deepEqual(parse('Denies SI/HI.').safety, ['Denies SI/HI.']);
  assert.equal(intake.suggestions('Denies SI. Reports SI.', []).si, undefined);
});

test('medication refusal retains the patient’s stated reason and action', () => {
  const text = 'Patient declined scheduled morning medication. Patient-stated reason: “I want to discuss it with my provider.” Prescriber notified.';
  const result = engine.interpret(text, time, date);
  assertSources(text, result);
  assert.deepEqual(result.facts.map(f => f.key), ['refusal', 'reason', 'action']);
  assert.ok(result.checks.every(check => check.status === 'matched'));
});

test('unmatched narrative and approved wording are kept once across chart projections', () => {
  const text = example + '\nPatient wants to finish a puzzle before breakfast.';
  const entry = manual(text);
  assert.equal(engine.shiftNote([entry]), date + ' ' + time + ': ' + text);
  const shift = engine.documentation([entry]).find(item => item.id === 'shift-note');
  assert.equal(shift.lines.length, 1);
  assert.ok(shift.lines[0].endsWith(text));
  assert.equal(engine.shiftNote([manual('Sat near the window.')]), date + ' ' + time + ': Sat near the window.');
});

test('only an explicit, current, linked reassessment can resolve an anxiety task', () => {
  const origin = manual('Anxiety 4/10.', {followUp: {key: 'anxiety', dueAt: date + 'T07:15'}});
  const followUpTo = origin.id;
  const open = entry => engine.openFollowUps([origin, entry]).length;
  assert.equal(open(manual('Patient resting.', {followUpTo})), 1);
  assert.equal(open(manual('Anxiety 5/10.', {followUpTo, time: '06:40'})), 1);
  assert.equal(open(manual('Anxiety 5/10.', {followUpTo: 'different-entry'})), 1);
  assert.equal(open(manual('Anxiety 7/10 or 5/10.', {followUpTo})), 1);
  assert.equal(open(manual('Anxiety 5/10.', {followUpTo, time: '07:15'})), 0);
});

test('the simulated shift clock determines follow-up timing', t => {
  t.after(() => { delete globalThis.ShiftStore; });
  globalThis.ShiftStore = {now: () => new Date(date + 'T06:45:00')};
  assert.equal(engine.followUpTiming(date + 'T06:45'), 'Due');
  assert.equal(engine.followUpTiming(date + 'T06:44'), 'Overdue');
  assert.equal(engine.followUpTiming(''), 'Time not set');
});

test('optional intake fills all labeled fields and a correction replaces its own reference', () => {
  const text = intake.fields.map(([,label]) => label + ': ' + intake.exampleValues[label]).join('\n');
  const values = intake.suggestions(text, []);
  assert.equal(Object.keys(values).length, 38);
  const entry = manual(text);
  const first = intake.savedPatch({}, [entry], entry, values, [], entry, new Date().toISOString());
  const replacement = {...entry, text: text.replace('Anxiety: 4/10.', 'Anxiety: 5/10.')};
  const second = intake.savedPatch(first, [replacement, first.entries[1]], replacement,
    intake.suggestions(replacement.text, []), [], replacement, new Date().toISOString());
  assert.equal(second.entries.length, 2);
  assert.equal(second.entries[1].intakeNoteId, entry.id);
  assert.equal(second.entries[1].facts.find(f => f.key === 'anxiety').value, '5/10.');
});

test('manual intake corrections replace labeled findings while retaining other wording', () => {
  const original = 'Anxiety: 7/10.\nPatient enjoys board games.\nSI: Assessment in progress.';
  const approved = intake.reviewedText(original, {
    anxiety: '5/10.', si: 'Denies current thoughts of suicide.', mood: 'Anxious.',
  });
  assert.equal(approved, 'Anxiety: 5/10.\nPatient enjoys board games.\nSI: Denies current thoughts of suicide.\nMood: Anxious.');
  assert.deepEqual(parse(approved).safety, ['SI: Denies current thoughts of suicide.']);
  assert.equal(parse(approved).facts.find(f => f.key === 'anxiety').value, '5/10');
  assert.equal(intake.reviewedText(original, {}), original);
});
