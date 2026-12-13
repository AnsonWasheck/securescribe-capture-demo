// The scripted words, findings and on-screen timing are the complete encounter data.
const cues = {
  "nurse-anxiety-check": {
    "speaker": "Nurse",
    "text": "Good morning. Where would you put your anxiety right now, on a scale from zero to ten?",
    "durationMs": 5098
  },
  "evan-anxiety": {
    "speaker": "Patient",
    "text": "Seven out of ten. I feel more on edge this morning.",
    "findingKey": "anxiety",
    "findingValue": "7/10",
    "durationMs": 4119,
    "summary": "Anxiety is 7/10. Evan feels more on edge this morning."
  },
  "nurse-two-questions": {
    "speaker": "Nurse",
    "text": "What would you like to do after breakfast, and what would help you get started?",
    "durationMs": 3913
  },
  "evan-plans": {
    "speaker": "Patient",
    "text": "I’d like to take a walk. It would help if someone came with me.",
    "durationMs": 4015,
    "summary": "Evan would like to walk after breakfast with someone alongside him."
  },
  "nurse-observation": {
    "speaker": "Nurse",
    "text": "You answered both parts without a pause. Did that feel easier today?",
    "findingKey": "cognition",
    "findingValue": "Answered both parts without a pause.",
    "durationMs": 4495
  },
  "evan-processing": {
    "speaker": "Patient",
    "text": "Yeah. This time I knew what I wanted to say.",
    "durationMs": 3237,
    "summary": "Evan answered both parts without pausing and said it felt easier today."
  },
  "maya-anxiety": {
    "speaker": "Patient",
    "text": "About three out of ten. I feel a little more settled.",
    "findingKey": "anxiety",
    "findingValue": "3/10",
    "durationMs": 3275,
    "summary": "Anxiety is 3/10. Maya feels a little more settled."
  },
  "nurse-sleep-check": {
    "speaker": "Nurse",
    "text": "How did you sleep last night?",
    "durationMs": 2044
  },
  "maya-sleep": {
    "speaker": "Patient",
    "text": "I slept about six hours. I woke up once.",
    "findingKey": "sleep",
    "findingValue": "Slept six hours and woke once.",
    "durationMs": 3287,
    "summary": "Maya slept about six hours and woke once."
  },
  "nurse-sleep-followup": {
    "speaker": "Nurse",
    "text": "Were you able to get back to sleep?",
    "durationMs": 2056
  },
  "maya-sleep-followup": {
    "speaker": "Patient",
    "text": "I was. I read for a little while and then drifted off.",
    "durationMs": 4216,
    "summary": "Maya read for a while and was able to fall back asleep."
  },
  "nina-anxiety": {
    "speaker": "Patient",
    "text": "I’d say three out of ten this morning.",
    "findingKey": "anxiety",
    "findingValue": "3/10",
    "durationMs": 2137,
    "summary": "Nina rates her anxiety at 3/10 this morning."
  },
  "nurse-routine-check": {
    "speaker": "Nurse",
    "text": "What did you do to wind down last night?",
    "durationMs": 2485
  },
  "nina-routine": {
    "speaker": "Patient",
    "text": "I read my book before bed.",
    "findingKey": "evening-routine",
    "findingValue": "Read before bed.",
    "durationMs": 1789,
    "summary": "Nina read her book before bed."
  },
  "nurse-reading-followup": {
    "speaker": "Nurse",
    "text": "Would you like me to leave the book here?",
    "durationMs": 2021
  },
  "nina-reading-followup": {
    "speaker": "Patient",
    "text": "Yes, please. Right here on the table would be great.",
    "durationMs": 3751,
    "summary": "Nina would like her book left on the bedside table."
  }
};

const sharedStart = 'nurse-anxiety-check';
const visits = {
  'SS-1086': [
    sharedStart, 'evan-anxiety', 'nurse-two-questions',
    'evan-plans', 'nurse-observation', 'evan-processing'
  ],
  'SS-1042': [
    sharedStart, 'maya-anxiety', 'nurse-sleep-check',
    'maya-sleep', 'nurse-sleep-followup', 'maya-sleep-followup'
  ],
  'SS-1123': [
    sharedStart, 'nina-anxiety', 'nurse-routine-check',
    'nina-routine', 'nurse-reading-followup', 'nina-reading-followup'
  ]
};

// Questions do not assert a previous finding. The chart supplies its own
// saved baseline, including the empty reference for a newly admitted patient.
export function getDialogue(patientId, repeat = false) {
  if (repeat && patientId === 'SS-1086') return [
    {id:sharedStart, ...cues[sharedStart]},
    {id:'evan-recheck', speaker:'Patient', text:'Five out of ten. I feel a little more settled now.',
      durationMs:4100, findingKey:'anxiety', findingValue:'5/10',summary:'Evan rates his anxiety 5/10 and feels a little more settled.'}
  ];
  return (visits[patientId] || visits["SS-1042"]).map(id => ({id, ...cues[id]}));
}
