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
  assert.match(index, /if \(ide\) \{\s*\$\('wideBtn'\)\.textContent = 'Shrink';\s*loadMonaco\(\);\s*if \(mon\) setTimeout\(\(\) => \{ mon\.layout\(\); splitMon && splitMon\.layout\(\); \}, 0\);\s*\}/);
});

test('IDE supports a focused split editor group for simultaneous files', () => {
  assert.match(index, /id="splitBtn"[^>]*>Split editor/);
  assert.match(index, /id="splitEditorPane" aria-label="Secondary editor group"/);
  assert.match(index, /id="activePaneStatus">Primary pane/);
  assert.match(index, /class="paneHint">Ctrl\+2 to focus/);
  assert.match(index, /class="ideKeys"[^>]*>Split Ctrl\+\\ · Focus Ctrl\+1\/2/);
  assert.match(index, /id="splitFileSelect" aria-label="File in secondary editor"/);
  assert.match(index, /id="splitMonacoBox"/);
  assert.match(index, /let monaco = null, mon = null, splitMon = null, monModel = null, splitKey = null, activePane = 'primary'/);
  assert.match(index, /function setSplitOpen\(on\)/);
  assert.match(index, /function setSplitFile\(key\)/);
  assert.match(index, /activePane === 'secondary' && splitMon \? setSplitFile\(key\) : showTab\(key\)/);
  assert.match(index, /splitMon\.setModel\(splitModelFor\(splitKey\)\)/);
  assert.match(index, /mon\.layout\(\); splitMon && splitMon\.layout\(\)/);
});

test('IDE supports keyboard-first split toggling and pane focus', () => {
  assert.match(index, /aria-keyshortcuts="Control\+Backslash"/);
  assert.match(index, /function focusEditorPane\(which\)/);
  assert.match(index, /e\.key === '\\\\' && inIde/);
  assert.match(index, /e\.key === '1' \|\| e\.key === '2'/);
  assert.match(index, /focusEditorPane\(e\.key === '2' \? 'secondary' : 'primary'\)/);
  assert.match(index, /badge\.classList\.toggle\('secondary', secondary\)/);
});

test('IDE split groups have a responsive, keyboard-accessible resizer', () => {
  assert.match(index, /id="splitDivider" role="separator" aria-label="Resize editor groups"/);
  assert.match(index, /aria-valuemin="25" aria-valuemax="75" aria-valuenow="50"/);
  assert.match(index, /splitRatio = Math\.max\(\.25, Math\.min\(\.75, Number\(lsGet\('mr_split_ratio'\)\)/);
  assert.match(index, /function setupSplitResizer\(\)/);
  assert.match(index, /function setSplitRatio\(next, persist = true\)/);
  assert.match(index, /divider\.addEventListener\('pointerdown'/);
  assert.match(index, /divider\.addEventListener\('keydown'/);
  assert.match(index, /setSplitRatio\(\.25\)/);
  assert.match(index, /setSplitRatio\(\.75\)/);
  assert.match(index, /#editorArea\.split-open\.resizing/);
});

test('IDE split groups support switching between side-by-side and stacked layouts', () => {
  assert.match(index, /id="splitOrientationBtn"[^>]*aria-label="Change split orientation"/);
  assert.match(index, /splitOrientation = lsGet\('mr_split_orientation'\) === 'vertical' \? 'vertical' : 'horizontal'/);
  assert.match(index, /function applySplitOrientation\(\)/);
  assert.match(index, /function setSplitOrientation\(next, persist = true\)/);
  assert.match(index, /area\.classList\.toggle\('vertical-split', vertical\)/);
  assert.match(index, /area\.classList\.toggle\('horizontal-split', !vertical\)/);
  assert.match(index, /divider\.setAttribute\('aria-orientation', vertical \? 'horizontal' : 'vertical'\)/);
  assert.match(index, /lsSet\('mr_split_orientation', splitOrientation\)/);
  assert.match(index, /splitOrientation === 'vertical' \? 'horizontal' : 'vertical'/);
});

test('Monaco language services expose syntax highlighting and completion in both panes', () => {
  assert.match(index, /LANGMAP\[sharedLang\] \|\| 'plaintext'/);
  assert.match(index, /monaco\.editor\.createModel\(text, LANGMAP\[lang\] \|\| 'plaintext'/);
  assert.match(index, /monaco\.editor\.setModelLanguage\(monModel, LANGMAP\[sharedLang\] \|\| 'plaintext'\)/);
  assert.match(index, /quickSuggestions: \{other: true, comments: false, strings: true\}/g);
  assert.match(index, /snippetSuggestions: 'top'/g);
  assert.match(index, /suggest: \{showSnippets: true, showWords: true, preview: true\}/g);
  assert.match(index, /monaco\.languages\.registerCompletionItemProvider\('html'/);
  assert.match(index, /Object\.keys\(SNIPPETS\)\.forEach\(code =>/);
  assert.match(index, /splitMon\.onDidType\(/);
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

test('AI assistant has accessible controls and session-only submission wiring', () => {
  const launch = element('aiLaunch');
  const panel = element('aiPanel');
  const input = element('aiInput');
  assert.match(launch, /aria-controls=["']aiPanel["']/);
  assert.match(launch, /aria-expanded=["']false["']/);
  assert.match(panel, /role=["']dialog["']/);
  assert.match(input, /aria-label=["']Ask MeetRoom Assistant["']/);
  assert.match(index, /id="aiCodeContext" type="checkbox"/);
  assert.match(index, /Include current shared code \(read-only\)/);
  assert.match(index, /fetch\('\/api\/assistant'/);
  assert.match(index, /aiHistory\.slice\(-12\)/);
  assert.match(index, /readOnlySharedCodeContext\(\)/);
  assert.match(index, /code\.slice\(0, limit\)/);
  assert.doesNotMatch(index, /does\s+not\s+read the room, microphone, camera, editor, or chat automatically/);
});

test('meeting transcription is explicit, visible, stoppable, and transcript context is read-only', () => {
  const start = element('txStart');
  const stop = element('txStop');
  const transcript = element('txTranscript');
  assert.match(index, /id="txStart"[^>]*>Start my transcription/);
  assert.match(stop, /disabled/);
  assert.match(transcript, /maxlength=["']24000/);
  assert.match(index, /id="txBanner" role="status" aria-live="polite"/);
  assert.match(index, /broadcast\(\{t:'tx', active:true\}\)/);
  assert.match(index, /broadcast\(\{t:'tx', active:false\}\)/);
  assert.match(index, /All participants have been notified/);
  assert.match(index, /Include current transcript \(read-only\)/);
  assert.match(index, /transcriptContext\(\)/);
  assert.match(index, /SpeechRecognition \|\| window\.webkitSpeechRecognition/);
  assert.match(index, /does not record or upload audio/);
});

test('integrated terminal exposes modern profiles, best-effort root mode, and package installer', () => {
  assert.match(index, /id="terminalMode"[^>]*>/);
  assert.match(index, /<option value="ubuntu">Ubuntu<\/option>/);
  assert.match(index, /<option value="root">Ubuntu \(root\)<\/option>/);
  assert.match(index, /id="terminalIdentity"/);
  assert.match(index, /id="terminalPackage"/);
  assert.match(index, /id="terminalInstall"[^>]*>Install package/);
  assert.match(index, /id="terminalNetwork" type="checkbox"/);
  assert.match(index, /pkg install/);
  assert.match(index, /Network checkbox/);
  assert.match(index, /nativeTerminal\.runCommand\(`pkg install/);
});
