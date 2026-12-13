// Scripted intake, using the same 38 documented values as the manual intake demo.
const script = [
  ['Nurse', 'What brought you in, Maya? How have things been this week?'],
  ['Patient', 'My anxiety has been up, and I’ve slept less this past week. I usually read before bed and sleep about seven hours.', ['admission','course','sleep'], 'Maya reports increased anxiety and a week of shorter sleep.'],
  ['Nurse', 'Tell me about your treatment, medicines, allergies, and any recent substance use.'],
  ['Patient', 'I see a therapist for anxiety. I don’t have any active medical concerns or known allergies. I don’t take scheduled medicines at home, and I haven’t used any substances recently.', ['history','medical','allergies','medications','substances'], 'Maya reviewed her history and home medications.'],
  ['Nurse', 'I’ve reviewed your chart alongside our conversation. You’re alert and oriented to person, place, time, and situation. You’re calm and cooperative, neatly dressed and sitting comfortably. How would you describe your mood and anxiety?', ['sources','orientation','behavior','appearance']],
  ['Patient', 'Anxious. I’d put my anxiety at four out of ten.', ['mood','anxiety'], 'Maya describes her mood as anxious and rates anxiety 4/10.'],
  ['Nurse', 'Your affect fits what you describe. Your speech is clear at a conversational volume and your thoughts are organized. I notice you take a little extra time with multi-step questions. What do you notice when you start feeling anxious?', ['affect','speech','thought','cognition']],
  ['Patient', 'Crowded rooms make it hard for me to settle. I can tell when it’s coming on and ask for help. I haven’t been seeing or hearing things other people don’t.', ['stress','insight','perception'], 'Maya recognizes her triggers and can ask for support.'],
  ['Nurse', 'How are meals, fluids, getting around and pain today?'],
  ['Patient', 'I eat regularly and drink water. I can get around and take care of myself. I’m not in pain.', ['intake','function','physical'], 'Maya reports regular intake, independent daily activities, and no pain.'],
  ['Nurse', 'Are you having thoughts of suicide or harming someone else? Have you ever hurt yourself or attempted suicide? Who could support you if that changed?'],
  ['Patient', 'No current suicidal thoughts, intent or plan. No past attempts or self-harm, and no thoughts of harming others. My family supports me. I’ll tell staff if I’m concerned.', ['si','selfHarm','harm','safety'], 'Maya reviewed current safety, her history, and who she can turn to.'],
  ['Nurse', 'How would you like us to address you, and what makes conversations easier?'],
  ['Patient', 'Maya Rivera, she and her. I prefer English. Please ask one question at a time and give me a moment to answer.', ['identity','access','approach'], 'Maya prefers one question at a time with a pause to respond.'],
  ['Nurse', 'What helps you unwind? And who would you like involved while you’re here?'],
  ['Patient', 'Sketching and quiet walks help. I draw after dinner. I live with a roommate. Please ask me before calling my sister. I don’t have cultural or spiritual preferences I’d like to share today.', ['coping','interests','living','support','culture'], 'Maya shared her routine and how to involve her sister.'],
  ['Nurse', 'What would you most like to work on?'],
  ['Patient', 'I want to get back to a consistent bedtime routine.', ['goals'], 'Maya wants a more consistent bedtime routine.'],
  ['Nurse', 'We’ll offer you a quiet space and review your sleep routine together.', ['plan'], 'The initial plan is a quiet space and a review of Maya’s sleep routine.'],
];

export function intakeDialogue() {
  return script.map(([speaker,text,fields=[],summary],i)=>({
    id:'intake-'+i,speaker,text,fields,summary,durationMs:Math.max(1400,text.split(/\s+/).length*180)
  }));
}

export function createIntakeChecklist(root, chart, turns, select, preview, onChange) {
  const draft=Intake.restoreDraft(chart.intakeDraft || chart.entries.find(e=>e.id===chart.intake?.entryId)?.captureIntakeDraft);
  const fieldRows=[];
  const groups=[];
  const progress=document.createElement('div');
  progress.className='ic-progress';
  progress.innerHTML='<p class="ic-count"></p><progress aria-label="Intake requirements documented"></progress>';
  const count=progress.querySelector('.ic-count');
  const meter=progress.querySelector('progress');
  meter.max=Intake.fields.length;
  root.querySelector('header').after(progress);
  const values={};
  function refreshCount() {
    let total=0;
    for (const {fields, counter} of groups) {
      const filled=fields.filter(([key])=>values[key]).length;
      counter.textContent=filled+' / '+fields.length;
      total+=filled;
    }
    meter.value=total;
    count.textContent=total+' of '+meter.max+' documented';
  }
  function renderRow(row) {
    const {key,label,button,input,status,track,source}=row;
    const value=draft.values[key] ?? row.match ?? '';
    values[key]=value.trim();
    if (input.value!==value) input.value=value;
    if (track) track.checked=draft.tracked[key] ?? Boolean(value && Intake.suggestedTracking[key]);
    button.hidden=!source || !row.hasSource;
    status.textContent=value || 'To review';
    row.root.classList.toggle('has-value',Boolean(values[key]));
  }
  for (const [title,fields] of Intake.sections) {
    const section=document.createElement('section');
    section.className='ic-group';
    const groupHeading=document.createElement('div');
    groupHeading.className='ic-group-heading';
    const heading=document.createElement('h3');
    heading.textContent=title;
    const counter=document.createElement('span');
    counter.className='ic-group-count';
    counter.title='Documented items in this section';
    groupHeading.append(heading,counter);
    section.append(groupHeading);
    groups.push({fields,counter});
    for (const [key,label] of fields) {
      const source=turns.find(turn=>turn.fields.includes(key));
      const details=document.createElement('details');
      details.className='ic-row';
      details.dataset.intakeRow=key;
      details.innerHTML='<summary><span class="ic-tick" aria-hidden="true"></span><span class="ic-row-copy"><strong></strong><span class="ic-value"></span></span></summary><div class="ic-detail"><textarea rows="2" maxlength="600"></textarea><button type="button" class="bc-source" hidden>Show transcript source</button></div>';
      const drawer=details.lastElementChild;
      details.querySelector('strong').textContent=label;
      const input=details.querySelector('textarea');
      input.setAttribute('aria-label',label);
      input.dataset.intakeValue=key;
      const button=details.querySelector('button');
      let track;
      if (Intake.personalChoices.has(key)) {
        const check=document.createElement('label');
        track=document.createElement('input');
        track.type='checkbox';
        track.addEventListener('change',()=>{ draft.tracked[key]=track.checked; onChange(); });
        check.append(track,document.createTextNode(' Track in personalized baseline'));
        drawer.append(check);
      }
      const row={root:details,input,button,status:details.querySelector('.ic-value'),track,key,label,source};
      input.addEventListener('input',()=>{
        draft.values[key]=input.value;
        renderRow(row); refreshCount(); onChange();
      });
      button.addEventListener('click',()=>select(source.id));
      details.querySelector('summary').addEventListener('pointerenter',e=>{
        if (e.pointerType==='mouse' && row.hasSource) preview(source.id);
      });
      details.querySelector('summary').addEventListener('pointerleave',()=>preview(null));
      fieldRows.push(row);
      section.append(details);
    }
    root.append(section);
  }
  return {
    draft,
    get complete() {return Intake.fields.every(([key])=>values[key]);},
    snapshot() {
      const tracked=Object.fromEntries(fieldRows.filter(row=>row.track).map(row=>[row.key,row.track.checked]));
      const {capture,...form}=draft;
      return {values:{...values},criteria:Intake.draftCriteria(values,tracked,draft),form};
    },
    update(lines,completed,text,typedText='') {
      const labeled=Intake.suggestions(text,[]);
      const typed=Intake.suggestions(typedText,[]);
      for (const row of fieldRows) {
        const turn=row.source;
        row.hasSource=completed.has(turn.id) && lines.has(turn.speaker+': '+turn.text);
        row.hasSource = row.hasSource && !typed[row.key];
        row.match=typed[row.key] || (row.hasSource ? Intake.exampleValues[row.label] : labeled[row.key] || '');
        renderRow(row);
      }
      refreshCount();
    },
    select(id) {
      for (const row of fieldRows) row.button.setAttribute('aria-pressed',String(row.source.id===id));
    }
  };
}
