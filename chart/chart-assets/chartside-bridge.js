// One private channel per presenter tab. The chart receives only saved records.
// A window name keeps the channel out of URLs, including copied demo links.
(() => {
  'use strict';
  const storageKey = 'securescribe-demo-v2-chartside';
  const prefix = 'chartside-';
  const store = window.ShiftStore;
  let channel;
  if (!store) {
    const name = window.name;
    if (window.opener && name.startsWith(prefix)) {
      // Popups may inherit a copy of sessionStorage. Ignore and retire it.
      try {
        sessionStorage.removeItem('securescribe-demo-v2-session');
        sessionStorage.removeItem(storageKey);
      } catch {}
    }
    window.Chartside = {
      subscribe(render) {
        if (!name.startsWith(prefix) || !('BroadcastChannel' in window)) return;
        const connect = () => {
          channel?.close();
          channel = new BroadcastChannel(name);
          channel.onmessage = ({data}) => {
            if (data?.patient && data.state?.entries && data.now instanceof Date) render(data);
          };
          channel.postMessage('ready');
        };
        connect();
        window.addEventListener('pagehide',()=>channel?.close());
        window.addEventListener('pageshow',event=>{if(event.persisted) connect();});
      }
    };
    return;
  }

  const query = () => new URLSearchParams(location.search);
  const patient = () => store.getPatient(query().get('patient'));
  function publish(change = 'open', entryId = null) {
    if (!channel) return;
    const selected = patient();
    const {entries, personalized, intake} = store.read(selected.id);
    const chart = entries.map(entry=>{
      const {originalSource, sourceText, typedText, transcript, captureIntakeDraft,
        manualIntakeDraft, captureCompletedTurns, ...approved} = entry;
      return approved;
    });
    channel.postMessage({patient:selected,state:{entries:chart,personalized,intake},
      now:store.now(),today:store.today(),change,entryId});
  }
  function connect() {
    let name;
    try { name = sessionStorage.getItem(storageKey); } catch {}
    if (!name || !('BroadcastChannel' in window)) return;
    channel?.close();
    channel = new BroadcastChannel(name);
    channel.onmessage = ({data})=>{if (data==='ready') sync();};
    sync();
  }
  function sync() {
    const id = query().get('entry');
    const entry = query().has('saved') && store.read(patient().id).entries.find(item=>item.id===id);
    if (entry) publish(entry.correctedAt ? 'corrected' : 'saved',id);
    else publish('switch');
  }
  function open() {
    if (!channel && 'BroadcastChannel' in window) {
      try {
        sessionStorage.setItem(storageKey, prefix + crypto.randomUUID());
        connect();
      } catch {}
    }
    const width = Math.min(740,Math.max(500,Math.floor(screen.availWidth*.46)));
    const height = Math.max(540,screen.availHeight-80);
    const other = channel && window.open('./chartside.html',channel.name,
      'popup=yes,resizable=yes,scrollbars=yes,width='+width+',height='+height+
      ',left='+Math.max(0,screen.availWidth-width-10)+',top=30');
    if (other) other.focus();
    else window.alert('Allow pop-ups and session storage to open Chartside, or use the sample EHR preview after saving.');
  }
  window.Chartside = {open, publish};
  connect();
  window.addEventListener('pagehide',()=>{channel?.close();channel=null;});
  window.addEventListener('pageshow',event=>{if(event.persisted) connect();});
})();
