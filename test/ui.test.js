const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const index = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

function element(id) {
  const match = index.match(new RegExp(`<[^>]+\\bid=["']${id}["'][^>]*>`, 'i'));
  assert.ok(match, `expected #${id} to exist`);
  return match[0];
}

test('lobby autofill controls are present and accessible', () => {
  const name = element('nameIn');
  const code = element('codeIn');

  assert.match(name, /autocomplete=["']name["']/);
  assert.match(name, /aria-label=["']Your name["']/);
  assert.match(code, /inputmode=["']text["']/);
  assert.match(code, /aria-label=["']Room code["']/);
  assert.match(index, /id="nameFillBtn"[^>]*>Use saved name/);
  assert.match(index, /id="nameClearBtn"[^>]*>Clear/);
  assert.match(index, /id="pasteCodeBtn"[^>]*>Paste/);
});

test('lobby autofill actions use saved settings and clipboard input', () => {
  assert.match(index, /\$\('nameFillBtn'\)\.onclick\s*=\s*\(\)\s*=>[\s\S]*?S\.name/);
  assert.match(index, /\$\('nameClearBtn'\)\.onclick\s*=\s*\(\)\s*=>[\s\S]*?nameIn.*value\s*=\s*''/);
  assert.match(index, /\$\('pasteCodeBtn'\)\.onclick\s*=\s*async\s*\(\)\s*=>[\s\S]*?navigator\.clipboard\.readText\(\)/);
  assert.match(index, /codeIn.*value\s*=\s*m\[0\]/);
});

test('IDE quick-action bar exposes real workspace actions', () => {
  const quickbar = element('ideQuickbar');
  assert.match(quickbar, /aria-label=["']IDE quick actions["']/);
  for (const id of ['quickNewProject', 'quickNewFile']) {
    assert.match(index, new RegExp(`id=["']${id}["']`));
    assert.match(index, new RegExp(`\\$\\('${id}'\\)\\.onclick`));
  }

  assert.match(index, /\$\('quickNewFile'\)\.onclick[\s\S]*?createIn\(/);
  assert.match(index, /\$\('quickNewProject'\)\.onclick[\s\S]*?createProject\(\)/);
  assert.doesNotMatch(index, /id="quickOpenFolder"|id="quickFocus"|id="quickSearch"/);
});

test('IDE activity rail search is wired instead of marked as coming soon', () => {
  assert.match(index, /id="railSearch" title="Search in the current document \(Ctrl\+F\)"/);
  assert.match(index, /\$\('railSearch'\)\.onclick[\s\S]*?actions\.find/);
  assert.match(index, /\$\('railSource'\)\.onclick[\s\S]*?toggleExplorer\(true\)/);
  assert.doesNotMatch(index, /Search is coming soon|Source control is coming soon/);
});

test('IDE tab switches the room into a full-width editor workspace', () => {
  assert.match(index, /data-p="codeP" title="Open the full IDE workspace">IDE/);
  assert.match(index, /#main\.ide-main #stage\{display:none\}/);
  assert.match(index, /#main\.ide-main #side\{width:100%;max-width:none;border-left:0\}/);
  assert.match(index, /const ide = b\.dataset\.p === 'codeP';/);
  assert.match(index, /\$\('main'\)\.classList\.toggle\('ide-main', ide\)/);
  assert.match(index, /\$\('side'\)\.classList\.toggle\('wide', ide\)/);
});

test('entering IDE mode schedules Monaco layout recalculation', () => {
  assert.match(index, /if \(ide\) \{\s*\$\('wideBtn'\)\.textContent = 'Shrink';\s*loadMonaco\(\);\s*if \(mon\) setTimeout\(\(\) => mon\.layout\(\), 0\);\s*\}/);
});

test('IDE uses a compact terminal action and a dedicated console panel', () => {
  assert.match(index, /id="consolePanel" aria-label="Console output"/);
  assert.match(index, /#consolePanel\.on\{display:flex\}/);
  assert.match(index, /consolePanel\.classList\.toggle\('on', sub === 'console'\)/);
  assert.match(index, /data-sub="terminal"[^>]*id="terminalTab"/);
});

test('HTML live preview opens in a separate synchronized tab without an internal Preview tab', () => {
  assert.match(index, /id="htmlPreviewBtn" class="sm"[^>]*>Open live HTML/);
  assert.doesNotMatch(index, /id="previewTab"|id="previewPane"|id="htmlPreview"/);
  assert.match(index, /window\.open\('', 'meetroom-live-preview'\)/);
  assert.match(index, /htmlPreviewBtn'\)\?\.addEventListener\('click', openLivePreviewTab\)/);
  assert.match(index, /if \(lang === 'html'\) \{ openLivePreviewTab\(\); showRunOutput\('Live HTML tab opened or updated\.'/);
  assert.match(index, /renderLivePreviewWindow\(code\)/);
});

test('IDE keeps an always-available shared tab and updates active-file breadcrumbs', () => {
  assert.match(index, /id="etabs" aria-label="Open editor tabs"/);
  assert.match(index, /mk\('live', '👥 Live \(shared\)', false, false\)/);
  assert.match(index, /box\.classList\.remove\('hidden'\)/);
  assert.match(index, /id="editorScope"/);
  assert.match(index, /id="editorFile" class="editorFile"/);
  assert.match(index, /function updateEditorChrome\(\)/);
  assert.match(index, /scope\.textContent = activeKey === 'live' \? 'Shared'/);
  assert.match(index, /file\.textContent = activeKey === 'live' \? 'live\.' \+ \(sharedLang \|\| 'txt'\)/);
});

test('IDE exposes standard Command Palette and Explorer keyboard shortcuts', () => {
  assert.match(index, /aria-keyshortcuts="Control\+Shift\+E"/);
  assert.match(index, /e\.ctrlKey \|\| e\.metaKey\) && e\.shiftKey && e\.key\.toLowerCase\(\) === 'p'/);
  assert.match(index, /e\.preventDefault\(\); if \(mon\) \{ mon\.focus\(\); mon\.trigger\('meetroom', 'editor\.action\.quickCommand'/);
  assert.match(index, /e\.ctrlKey \|\| e\.metaKey\) && e\.shiftKey && e\.key\.toLowerCase\(\) === 'e'/);
  assert.match(index, /e\.preventDefault\(\); toggleExplorer\(\); return;/);
});

test('IDE supports fullscreen zen mode and multi-file starter projects', () => {
  assert.match(index, /id="fullscreenBtn"[^>]*>Fullscreen/);
  assert.match(index, /#room\.ide-fullscreen #main\{position:fixed;inset:0;z-index:60\}/);
  assert.match(index, /function setIdeFullscreen\(on\)/);
  assert.match(index, /document\.documentElement\.requestFullscreen/);
  assert.match(index, /id="exNewProject"/);
  assert.match(index, /async function createProject\(\)/);
  assert.match(index, /starterFiles = \[/);
  assert.match(index, /'src\/app\.js'/);
  assert.match(index, /'src\/styles\.css'/);
});

test('IDE keeps secondary actions in the rail or command palette to avoid toolbar crowding', () => {
  assert.doesNotMatch(index, /id="terminalBtn"/);
  assert.doesNotMatch(index, /id="quickOpenFolder"|id="quickFocus"|id="quickSearch"/);
  assert.match(index, /id="railSearch"/);
  assert.match(index, /id="railSource"/);
  assert.match(index, /editor\.action\.quickCommand/);
});
