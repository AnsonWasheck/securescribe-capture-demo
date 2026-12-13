import {copyFile, mkdir, writeFile, readFile} from 'node:fs/promises';
import {join} from 'node:path';

const source = name => new URL(name, import.meta.url);
export async function buildHeroCapture(outDir) {
  const assets = join(outDir,'hero-assets');
  await mkdir(assets,{recursive:true});
  const styles = await Promise.all(['hero-capture.css','baseline-checklist.css','dialogue.css','intake-capture.css','silent-wave.css','chart-actions.css','inline-note.css','personal-baseline.css'].map(name=>readFile(source(name),'utf8')));
  const [actions, gate, gateStyles] = await Promise.all(
    ['chart-actions.html','recording-consent.html','recording-consent.css'].map(name => readFile(source(name),'utf8'))
  );
  await Promise.all([
    writeFile(join(assets,'screen.css'),styles.join('\n')),
    copyFile(source('recording-consent.js'),join(outDir,'recording-consent.js')),
    ...['chart-capture.js','chart-actions.js','encounter.js','baseline-capture.js','personal-baseline.js','baseline-content.js','baseline-checklist.js','intake-capture.js','silent-wave.js','remotion-wave.js'].map(name=>copyFile(source(name),join(assets,name)))
  ]);
  await writeFile(join(outDir,'capture.html'),`<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Patient encounter · SecureScribe</title>
<link rel="icon" href="./assets/securescribe.svg">
<link rel="preload" href="./assets/dm-sans.woff2" as="font" type="font/woff2" crossorigin>
<style>${gateStyles}</style>
</head><body>
${gate}
<div id="capture-screen" hidden>
<main class="display" aria-label="Encounter capture workspace"><div id="preview-root"></div></main>
${actions}
</div>
<script defer src="./chart-assets/recognition.js"></script>
<script defer src="./chart-assets/engine.js"></script>
<script defer src="./chart-assets/shift-store.js"></script>
<script defer src="./chart-assets/chartside-bridge.js"></script>
<script defer src="./chart-assets/intake.js"></script>
<script defer src="./chart-assets/patient-context.js"></script>
<script type="module" src="./recording-consent.js"></script>
</body></html>`);
}
