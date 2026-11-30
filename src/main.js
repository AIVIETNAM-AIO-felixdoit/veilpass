import { taskModels, InferenceMode, onDeviceStatus, CLOUD_MODEL } from './firebase.js';
import { Vault, veil, veilSpan, unveil, nanoReady } from './veil.js';

const $ = (id) => document.getElementById(id);
const AUTO_THRESHOLD = 1200; // chars of veiled text; longer jobs go to the cloud

let vault = new Vault();
let task = 'summarize';
let lastResult = '';
const stats = { veiled: 0, device: 0, cloud: 0, leaked: 0 };

const SAMPLE = `Hi support team,

My name is Linh Tran and I was double-charged for my March subscription.
The card ending is 4532 7781 2290 1145 and the account email is linh.tran88@example.com.
Please call me at +84 912 345 678 or mail the refund confirmation to 27 Hang Bai Street, Hoan Kiem, Hanoi.
My manager, David Okafor at Brightline Logistics, also needs a copy of the invoice.

Thanks,
Linh`;

const TASKS = {
  summarize: 'Summarize the text in 3 short bullet points.',
  reply: 'Write a concise, friendly, professional reply to this message.',
  actions: 'List the concrete action items as a checklist, with who owns each one.',
  translate: 'Translate the text into natural English.',
};

/* ---------- on-device status ---------- */
async function refreshStatus() {
  const s = await onDeviceStatus();
  const el = $('status');
  const map = {
    available: ['ok', 'Gemini Nano ready on this device'],
    downloadable: ['warn', 'Gemini Nano downloadable (first run will download it)'],
    downloading: ['warn', 'Gemini Nano downloading…'],
    unavailable: ['off', 'No on-device model: local rules + cloud'],
    unsupported: ['off', 'Browser has no on-device model: local rules + cloud'],
  };
  nanoOk = await nanoReady();
  const [cls, text] = map[s] || map.unsupported;
  el.className = `status ${cls}`;
  $('statusText').textContent = text;
}

function refreshStatusFake() {
  $('status').className = 'status off';
  $('statusText').textContent = 'On-device model is a stub here: using cloud';
}

/* ---------- step indicator ---------- */
function setStep(n) {
  document.querySelectorAll('.steps li').forEach((li) => {
    const k = Number(li.dataset.step);
    li.classList.toggle('active', k === n);
    li.classList.toggle('done', k < n);
  });
}

/* ---------- vault table + ledger ---------- */
function renderVault() {
  const rows = vault.entries();
  $('vaultCount').textContent = `(${rows.length})`;
  $('vaultTable').querySelector('tbody').innerHTML = rows
    .map(([t, v]) => `<tr><td><code>${esc(t)}</code></td><td>${esc(v)}</td></tr>`)
    .join('');
  stats.veiled = rows.length;
  renderStats();
}
function renderStats() {
  $('stVeiled').textContent = stats.veiled;
  $('stDevice').textContent = stats.device;
  $('stCloud').textContent = stats.cloud;
  $('stLeaked').textContent = stats.leaked;
}
function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

/* ---------- routing ---------- */
let nanoOk = false;
function chosenMode() {
  if (!nanoOk) return InferenceMode.PREFER_IN_CLOUD; // no real on-device model: go straight to cloud
  const r = $('route').value;
  if (r !== 'auto') return r;
  return $('veiled').value.length > AUTO_THRESHOLD ? InferenceMode.PREFER_IN_CLOUD : InferenceMode.PREFER_ON_DEVICE;
}
function updateRouteHint() {
  const len = $('veiled').value.length;
  const mode = chosenMode();
  $('routeHint').textContent = len
    ? `${len} chars → ${mode === InferenceMode.PREFER_IN_CLOUD ? `cloud first (${CLOUD_MODEL})` : 'on-device first'}`
    : '';
}

/* ---------- leak check: are any real values present in what we send? ---------- */
function countLeaks(text) {
  return vault.entries().filter(([, v]) => v.length > 2 && text.includes(v)).length;
}

/* ---------- actions ---------- */
async function doVeil() {
  const text = $('input').value.trim();
  if (!text) return $('input').focus();
  vault = new Vault();
  const btn = $('veilBtn');
  btn.disabled = true;
  btn.textContent = 'Veiling on-device…';
  $('guardChip').className = 'chip';
  $('guardChip').textContent = 'working…';
  try {
    const res = await veil(text, vault);
    $('veiled').value = res.text;
    const note = $('guardNote');
    if (res.guard === 'nano') {
      $('guardChip').className = 'chip local';
      $('guardChip').textContent = '🧠 Veiled by Gemini Nano (on-device)';
      note.classList.add('hidden');
    } else {
      $('guardChip').className = 'chip warn';
      $('guardChip').textContent = '⚙️ Veiled by local rules';
      note.innerHTML =
        'Gemini Nano is not available here, so only pattern rules (emails, phones, cards, IDs) were applied. ' +
        '<b>Names and addresses may still be visible.</b> Select them above and click <i>Veil selection</i>. ' +
        'Raw text is never sent to the cloud for redaction.';
      note.classList.remove('hidden');
    }
    renderVault();
    $('runBtn').disabled = false;
    updateRouteHint();
    setStep(3);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Veil on-device →';
  }
}

function doVeilSelection() {
  const ta = $('veiled');
  const span = ta.value.slice(ta.selectionStart, ta.selectionEnd);
  if (!span.trim()) return;
  ta.value = veilSpan(ta.value, span, vault);
  renderVault();
  updateRouteHint();
}

async function doRun() {
  const veiled = $('veiled').value.trim();
  if (!veiled) return;
  const leaks = countLeaks(veiled);
  if (leaks && !confirm(`${leaks} real value(s) from the vault are still in the text. Send anyway?`)) return;

  const instruction = task === 'custom' ? $('customPrompt').value.trim() || TASKS.summarize : TASKS[task];
  const prompt = `${instruction}
Placeholders like [PERSON_1] or [EMAIL_2] stand for private values. Keep every placeholder exactly as written, do not invent real names or numbers.

TEXT:
"""
${veiled}
"""`;

  let mode = chosenMode();
  const btn = $('runBtn');
  btn.disabled = true;
  btn.textContent = 'Thinking…';
  $('sourceChip').className = 'chip';
  $('sourceChip').textContent = 'running…';
  const t0 = performance.now();
  try {
    let result = await taskModels[mode].generateContent(prompt);
    // Some embedded browsers expose a fake on-device model that just echoes the prompt.
    if (/echoing back the input/i.test(result.response.text())) {
      nanoOk = false;
      mode = InferenceMode.PREFER_IN_CLOUD;
      refreshStatusFake();
      result = await taskModels[mode].generateContent(prompt);
    }
    const raw = result.response.text();
    const src = result.response.inferenceSource;
    const ms = Math.round(performance.now() - t0);
    lastResult = unveil(raw, vault);
    $('rawOutput').textContent = raw;
    $('output').classList.remove('empty');
    $('output').innerHTML = highlight(raw);
    $('copyBtn').disabled = false;

    if (src === 'on_device') {
      stats.device++;
      $('sourceChip').className = 'chip local';
      $('sourceChip').textContent = `🧠 Ran on-device · ${ms} ms`;
    } else {
      stats.cloud++;
      stats.leaked += leaks;
      $('sourceChip').className = 'chip cloud';
      $('sourceChip').textContent = `☁️ Ran in cloud (${CLOUD_MODEL}) · ${ms} ms`;
    }
    renderStats();
    setStep(4);
  } catch (err) {
    console.error(err);
    $('sourceChip').className = 'chip warn';
    $('sourceChip').textContent = 'error';
    $('output').classList.add('empty');
    $('output').textContent = `Something went wrong: ${err?.message || err}`;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Send veiled text →';
  }
}

/** Show the unveiled answer, marking restored values so the user sees what came back locally. */
function highlight(raw) {
  return esc(raw)
    .replace(/\[([A-Z_]+_\d+)\]/g, (m) => {
      const v = vault.byToken.get(m);
      return v ? `<mark title="${esc(m)} restored locally">${esc(v)}</mark>` : m;
    })
    .replace(/\n/g, '<br>');
}

/* ---------- wiring ---------- */
$('sample').onclick = () => {
  $('input').value = SAMPLE;
  setStep(1);
};
$('veilBtn').onclick = doVeil;
$('veilSel').onclick = doVeilSelection;
$('runBtn').onclick = doRun;
$('route').onchange = updateRouteHint;
$('veiled').oninput = updateRouteHint;
$('copyBtn').onclick = async () => {
  await navigator.clipboard.writeText(lastResult);
  $('copyBtn').textContent = 'Copied ✓';
  setTimeout(() => ($('copyBtn').textContent = 'Copy result'), 1200);
};
$('tasks').onclick = (e) => {
  const b = e.target.closest('.task');
  if (!b) return;
  task = b.dataset.task;
  document.querySelectorAll('.task').forEach((x) => x.classList.toggle('on', x === b));
  $('customPrompt').classList.toggle('hidden', task !== 'custom');
};

refreshStatus();
renderStats();
