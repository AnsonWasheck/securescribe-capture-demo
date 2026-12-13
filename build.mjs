import {copyFile, cp, mkdir, rm, readFile, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {buildHeroCapture} from './hero-capture.mjs';

const out = fileURLToPath(new URL('./dist/', import.meta.url));
await mkdir(out,{recursive:true});
await writeFile(join(out,'.nojekyll'),'');
await cp(new URL('./chart/',import.meta.url),out,{recursive:true});
await copyFile(new URL('./worklist-theme.css',import.meta.url),join(out,'worklist-theme.css'));
await buildHeroCapture(out);

// Back can start while deferred chart scripts are still loading. Let the
// chart store handle that navigation as soon as it installs its listeners.
const earlyNavigation = `<script>
// Keep the static shell inert until the deferred chart scripts have set
// patient-specific links and restored the right draft for this tab.
document.addEventListener("DOMContentLoaded", () => {
  document.querySelector(".workspace[inert]")?.removeAttribute("inert");
}, {once:true});
window.navigation?.addEventListener("navigate", function early(event) {
  if (window.ShiftStore) navigation.removeEventListener("navigate", early);
  else if (!event.destination.sameDocument) window.pendingChartNavigation = event;
});
</script>`;
await Promise.all(['index.html','documentation.html','handoff.html','capture.html'].map(async name => {
  const path = join(out,name);
  const html = await readFile(path,'utf8');
  await writeFile(path,html.replace('<head>', '<head>\n' + earlyNavigation));
}));

// Remove only outputs from earlier builds of this demo.
for (const name of ['capture-assets','chart-session.js','chart-actions.css','chart-actions.js','chart-capture.js','hero-assets/audio','hero-assets/hero.js','hero-assets/host.js',
  'hero-assets/dm-sans.ttf','hero-assets/instrument-sans.ttf','hero-assets/OFL.txt','hero-assets/securescribe.svg']) {
  await rm(join(out,name),{recursive:true,force:true});
}
console.log('Built SecureScribe V2 in dist/');
