import { readZip, buildStats } from './linkedin-parse.mjs';

// Everything here runs in the browser. Files are read with the File API and kept only in this
// module's memory; nothing is sent over the network or written to storage.
const $ = id => document.getElementById(id);
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const MAX_CSV_BYTES = 256 * 1024 * 1024;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n = v => Number(v || 0).toLocaleString('en');

let files = {};
let stats = null, slideIndex = 0, slideList = [], lastFocus = null;

const form = $('li-form'), input = $('li-files'), drop = $('drop'), list = $('file-list'), status = $('form-status'), go = $('unwrap');
const story = $('story'), slideEl = $('story-slide');

function setStatus(msg) { status.textContent = msg; }
function refreshList() {
  const names = Object.keys(files).sort();
  list.innerHTML = names.map(f => `<li>${esc(f)}</li>`).join('');
  go.disabled = !names.length;
}

async function addFiles(fileList) {
  setStatus('');
  const problems = [];
  for (const f of fileList) {
    const lower = f.name.toLowerCase();
    try {
      if (lower.endsWith('.zip')) {
        const found = await readZip(await f.arrayBuffer());
        if (!Object.keys(found).length) problems.push(`${f.name}: no CSV files found inside.`);
        Object.assign(files, found);
      } else if (lower.endsWith('.csv')) {
        if (f.size > MAX_CSV_BYTES) { problems.push(`${f.name}: file is too large.`); continue; }
        files[lower] = await f.text();
      } else problems.push(`${f.name}: only .zip and .csv files are supported.`);
    } catch (e) { problems.push(`${f.name}: ${e.message || 'could not be read.'}`); }
  }
  refreshList();
  if (problems.length) setStatus(problems.join(' '));
}

input.addEventListener('change', async () => { await addFiles(input.files); input.value = ''; });
['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => addFiles(e.dataTransfer.files));

form.addEventListener('submit', e => { e.preventDefault(); start(files); });
$('demo').addEventListener('click', () => start(demoFiles(Number($('year').value))));

function start(source) {
  stats = buildStats(source, Number($('year').value));
  if (!stats.found.length) { setStatus('No LinkedIn files recognised. Expected names like Connections.csv or Shares.csv.'); return; }
  slideList = slides(stats);
  slideIndex = 0;
  lastFocus = document.activeElement;
  story.classList.remove('hidden');
  render();
}

function bars(months) {
  const max = Math.max(...months, 1);
  return `<div class="li-bars" role="img" aria-label="Monthly counts: ${months.map((v, i) => `${MONTHS[i]} ${v}`).join(', ')}">${months.map(v => `<i style="height:${Math.round((v / max) * 100)}%"></i>`).join('')}</div><div class="li-bars-labels" aria-hidden="true">${MONTHS.map(m => `<span>${m[0]}</span>`).join('')}</div>`;
}
const rows = (pairs, fmt = x => esc(x)) => pairs.length ? `<ul class="li-list">${pairs.map(([k, v]) => `<li><b>${n(v)}</b> ${fmt(k)}</li>`).join('')}</ul>` : '';
const empty = what => `<p class="slide-copy li-empty">No ${esc(what)} found in your export for this year.</p>`;
const missing = file => `<p class="slide-copy li-empty">${esc(file)} was not in your export, so this slide is skipped.</p>`;

export function slides(s) {
  const y = s.year, out = [];
  out.push({ theme: 'story-theme-night', html: `<div class="slide-kicker">overview.ts</div><div class="terminal-command"><span class="prompt">$</span> linkedin-wrapped --year ${y}</div><h2 class="slide-title">Your ${y}<br>on LinkedIn.</h2><p class="slide-copy">Built from ${s.found.length} file${s.found.length === 1 ? '' : 's'} in your export: ${esc(s.found.join(', '))}. Nothing left this tab.</p>` });
  if (s.connections) {
    const c = s.connections;
    out.push({ theme: 'story-theme-night', html: `<div class="slide-kicker">connections.csv</div><div class="terminal-command"><span class="prompt">$</span> git log --connections</div><h2 class="slide-title">${n(c.count)} new<br>connections.</h2>${c.count ? `<p class="slide-copy">Busiest month: ${MONTHS[c.busiestMonth]}.</p>${bars(c.months)}${rows(c.topCompanies, k => `at ${esc(k)}`)}` : empty('new connections')}` });
  }
  if (s.posts) {
    const p = s.posts;
    out.push({ theme: 'story-theme-coral', html: `<div class="slide-kicker">shares.csv</div><div class="terminal-command"><span class="prompt">$</span> post --count</div><h2 class="slide-title">${n(p.count)} post${p.count === 1 ? '' : 's'}<br>published.</h2>${p.count ? `<p class="slide-copy">Most active: ${MONTHS[p.busiestMonth]}, mostly on ${DAYS[p.busiestWeekday]}s. Longest streak: ${n(p.longestStreak)} day${p.longestStreak === 1 ? '' : 's'} in a row.</p>${bars(p.months)}${rows(p.topHashtags.concat(p.topWords).slice(0, 5), k => esc(k))}` : empty('posts')}` });
  }
  if (s.engagement) {
    const e = s.engagement;
    out.push({ theme: 'story-theme-violet', html: `<div class="slide-kicker">reactions.csv + comments.csv</div><div class="terminal-command"><span class="prompt">$</span> engage --summary</div><h2 class="slide-title">You showed up<br>for others.</h2><div class="slide-stats"><div class="slide-stat"><b>${n(e.reactions)}</b><span>REACTIONS</span></div><div class="slide-stat"><b>${n(e.comments)}</b><span>COMMENTS</span></div></div>${rows(e.reactionTypes, k => esc(String(k).toLowerCase()))}` });
  }
  if (s.invitations) {
    const i = s.invitations;
    out.push({ theme: 'story-theme-night', html: `<div class="slide-kicker">invitations.csv</div><div class="terminal-command"><span class="prompt">$</span> invites --sent --received</div><h2 class="slide-title">Reaching out,<br>reached back.</h2><div class="slide-stats"><div class="slide-stat"><b>${n(i.sent)}</b><span>SENT</span></div><div class="slide-stat"><b>${n(i.received)}</b><span>RECEIVED</span></div></div>` });
  }
  if (s.career) {
    const c = s.career;
    const roles = c.roles.length ? `<ul class="li-list">${c.roles.slice(0, 4).map(r => `<li><b>+</b> ${esc(r.title || 'New role')}${r.company ? ` at ${esc(r.company)}` : ''}</li>`).join('')}</ul>` : '';
    out.push({ theme: 'story-theme-coral', html: `<div class="slide-kicker">career.json</div><div class="terminal-command"><span class="prompt">$</span> career --diff</div><h2 class="slide-title">${n(c.roles.length)} new role${c.roles.length === 1 ? '' : 's'}.</h2>${roles}<div class="slide-stats"><div class="slide-stat"><b>${n(c.certifications)}</b><span>CERTIFICATIONS</span></div><div class="slide-stat"><b>${n(c.endorsements)}</b><span>ENDORSEMENTS</span></div></div><p class="slide-meta">${c.skillsTotal ? `${n(c.skillsTotal)} skills on your profile (all time; the export has no dates for skills).` : ''}</p>` });
  }
  out.push({ theme: 'story-theme-night card-page', card: true, html: `<div class="card-studio"><div class="card-preview"><canvas id="card-canvas" width="1080" height="1350" role="img" aria-label="Your LinkedIn Wrapped summary card"></canvas></div><div class="card-options"><div class="slide-kicker">overall.md</div><h2 class="slide-title">${esc(s.persona)}</h2><p class="slide-copy">${esc(PERSONA_TEXT[s.persona])}</p><div class="story-actions"><button class="story-action" id="download-button" type="button">Download PNG</button></div></div></div>` });
  return out;
}

const PERSONA_TEXT = {
  Networker: 'You grew your circle and started conversations. Doors opened.',
  Storyteller: 'You shared what you learned, in public, again and again.',
  Cheerleader: 'You lifted other people up with reactions and comments.',
  Climber: 'Roles, certificates and endorsements: you levelled up.',
  'Quiet Observer': 'A calm year. Maybe next year is a big one.',
};

function render() {
  const slide = slideList[slideIndex];
  story.querySelector('.story-shell').className = `story-shell ${slide.theme}`;
  $('story-progress').innerHTML = slideList.map((_, i) => `<span class="${i <= slideIndex ? 'active' : ''}"></span>`).join('');
  slideEl.innerHTML = slide.html;
  slideEl.scrollTop = 0;
  $('story-count').textContent = `${slideIndex + 1} / ${slideList.length}`;
  $('story-prev').disabled = slideIndex === 0;
  $('story-next').disabled = slideIndex === slideList.length - 1;
  if (slide.card) { drawCard($('card-canvas')); $('download-button').addEventListener('click', download); }
  $('story-next').focus({ preventScroll: true });
}
function navigate(d) { slideIndex = Math.min(slideList.length - 1, Math.max(0, slideIndex + d)); render(); }
function close() { story.classList.add('hidden'); stats = null; slideList = []; if (lastFocus) lastFocus.focus(); }
$('story-prev').addEventListener('click', () => navigate(-1));
$('story-next').addEventListener('click', () => navigate(1));
$('story-skip').addEventListener('click', () => { slideIndex = slideList.length - 1; render(); });
$('story-close').addEventListener('click', close);
document.addEventListener('keydown', e => {
  if (story.classList.contains('hidden')) return;
  if (e.key === 'Escape') close();
  if (e.key === 'ArrowRight') navigate(1);
  if (e.key === 'ArrowLeft') navigate(-1);
});
let touchX = null;
slideEl.addEventListener('touchstart', e => { touchX = e.touches[0].clientX; }, { passive: true });
slideEl.addEventListener('touchend', e => { if (touchX === null) return; const dx = e.changedTouches[0].clientX - touchX; touchX = null; if (Math.abs(dx) > 60) navigate(dx < 0 ? 1 : -1); });

// ---- share card ----
function drawCard(canvas) {
  const s = stats, ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height, accent = '#78bcff';
  ctx.fillStyle = '#0b1118'; ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W, H, 0, W, H, 900); g.addColorStop(0, '#78bcff33'); g.addColorStop(1, '#78bcff00');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#2b3b42'; ctx.lineWidth = 2; ctx.strokeRect(50, 50, W - 100, H - 100);
  const mono = "DM Mono, ui-monospace, monospace", sans = "Space Grotesk, system-ui, sans-serif";
  ctx.fillStyle = accent; ctx.font = `500 34px ${mono}`; ctx.fillText(`linkedin/wrapped  ${s.year}`, 100, 130);
  ctx.fillStyle = '#e8f2ee'; ctx.font = `700 120px ${sans}`;
  wrap(ctx, s.persona, 100, 290, W - 200, 125);
  ctx.fillStyle = '#9db3a9'; ctx.font = `500 34px ${mono}`;
  wrap(ctx, PERSONA_TEXT[s.persona], 100, 470, W - 200, 48);
  const items = [
    s.connections && [n(s.connections.count), 'new connections'],
    s.posts && [n(s.posts.count), 'posts'],
    s.engagement && [n(s.engagement.reactions + s.engagement.comments), 'reactions + comments'],
    s.career && [n(s.career.roles.length), 'new roles'],
    s.invitations && [n(s.invitations.sent + s.invitations.received), 'invitations'],
  ].filter(Boolean).slice(0, 4);
  items.forEach(([big, label], i) => {
    const x = 100 + (i % 2) * 450, y = 700 + Math.floor(i / 2) * 270;
    ctx.strokeStyle = accent; ctx.lineWidth = 3; ctx.strokeRect(x, y, 410, 230);
    ctx.fillStyle = accent; ctx.font = `700 100px ${sans}`; ctx.fillText(big, x + 30, y + 120);
    ctx.fillStyle = '#e8f2ee'; ctx.font = `500 30px ${mono}`; ctx.fillText(label, x + 30, y + 185);
  });
  ctx.fillStyle = '#6f877d'; ctx.font = `500 28px ${mono}`; ctx.fillText('Built in my browser. Nothing uploaded.', 100, H - 90);
}
function wrap(ctx, text, x, y, max, lh) {
  let line = '';
  for (const word of String(text).split(' ')) {
    const t = line ? `${line} ${word}` : word;
    if (ctx.measureText(t).width > max && line) { ctx.fillText(line, x, y); line = word; y += lh; } else line = t;
  }
  ctx.fillText(line, x, y);
}
function download() {
  $('card-canvas').toBlob(blob => {
    if (!blob) { setStatus('Could not create the image.'); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `linkedin-wrapped-${stats.year}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }, 'image/png');
}

// ---- demo (invented data) ----
function demoFiles(year) {
  const d = (m, day) => `${year}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')} 09:00:00`;
  const mon = MONTHS;
  const conn = ['First Name,Last Name,URL,Email Address,Company,Position,Connected On'];
  for (let i = 0; i < 24; i++) conn.push(`Sample,Person${i},,,${['Acme Corp', 'Globex', 'Initech'][i % 3]},Engineer,${String(1 + (i % 27)).padStart(2, '0')} ${mon[(i * 5) % 12]} ${year}`);
  const shares = ['Date,ShareLink,ShareCommentary,SharedUrl,MediaUrl,Visibility'];
  for (let i = 0; i < 18; i++) shares.push(`${d(1 + (i % 12), 1 + i)},,Demo post about building things #demo #learning,,,MEMBER_NETWORK`);
  const react = ['Date,Type,Link']; for (let i = 0; i < 40; i++) react.push(`${d(1 + (i % 12), 1 + (i % 28))},${['LIKE', 'PRAISE', 'INTEREST'][i % 3]},`);
  const comm = ['Date,Link,Message']; for (let i = 0; i < 9; i++) comm.push(`${d(1 + i, 3)},,Nice work`);
  const inv = ['From,To,Sent At,Message,Direction']; for (let i = 0; i < 6; i++) inv.push(`A,B,"${1 + i}/5/${String(year).slice(2)}, 10:00 AM",,${i % 2 ? 'INCOMING' : 'OUTGOING'}`);
  return {
    'connections.csv': conn.join('\n'), 'shares.csv': shares.join('\n'), 'reactions.csv': react.join('\n'),
    'comments.csv': comm.join('\n'), 'invitations.csv': inv.join('\n'),
    'positions.csv': `Company Name,Title,Description,Location,Started On,Finished On\nDemo Co,Senior Builder,,,Jun ${year},`,
    'skills.csv': 'Name\nJavaScript\nLeadership', 'certifications.csv': `Name,Url,Authority,Started On,Finished On,License Number\nDemo Cert,,Demo Org,Feb ${year},,`,
    'endorsement_received_info.csv': `Endorsement Date,Skill Name,Endorser First Name\n${year}/04/01 10:00:00 UTC,JavaScript,Sample`,
  };
}
