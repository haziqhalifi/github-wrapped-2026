// LinkedIn export parsers. Pure functions, no network, no storage: everything runs in the browser (or Node for tests).
// shortcut: no ZIP64 and no encrypted ZIPs; exports above 4 GB are not supported. Upgrade if LinkedIn ships such archives.

const MONTHS = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const MAX_ENTRY_BYTES = 256 * 1024 * 1024;

export function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  const s = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      rows.push(row); row = [];
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim() !== ''));
}

// LinkedIn puts a "Notes:" preamble above the header in some files. The header is the first row
// with the most common width among multi-column rows.
export function parseTable(text) {
  const rows = parseCsv(text);
  const counts = new Map();
  for (const r of rows) if (r.length > 1) counts.set(r.length, (counts.get(r.length) || 0) + 1);
  // Single-column files (Skills.csv) have no multi-column rows: the first row is the header.
  if (!counts.size) counts.set(1, 1);
  const width = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
  const at = rows.findIndex(r => r.length === width);
  if (at < 0) return [];
  const header = rows[at].map(h => h.trim());
  return rows.slice(at + 1).filter(r => r.length === width).map(r => {
    const o = {};
    header.forEach((h, i) => { o[h] = (r[i] || '').trim(); });
    return o;
  });
}

// Returns a UTC Date, or null. Handles the formats LinkedIn uses across files.
export function parseDate(value) {
  const s = String(value || '').trim();
  if (!s) return null;
  let m;
  if ((m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/))) return utc(+m[1], +m[2] - 1, +m[3]);
  if ((m = s.match(/^(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4})/))) return monthDate(m[2], +m[3], +m[1]);
  if ((m = s.match(/^([A-Za-z]{3})[a-z]* (\d{4})$/))) return monthDate(m[1], +m[2], 1);
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/))) return utc(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[1] - 1, +m[2]);
  return null;
}
function monthDate(name, year, day) {
  const mi = MONTHS.indexOf(name.toLowerCase());
  return mi < 0 ? null : utc(year, mi, day);
}
function utc(y, m, d) {
  const dt = new Date(Date.UTC(y, m, d));
  return Number.isNaN(dt.getTime()) || dt.getUTCMonth() !== m ? null : dt;
}

// ---- ZIP (stored + deflate) ----
export async function readZip(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Not a valid ZIP file.');
  const total = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const files = {};
  for (let n = 0; n < total; n++) {
    if (p + 46 > bytes.length || view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const csize = view.getUint32(p + 20, true);
    const usize = view.getUint32(p + 24, true);
    const nlen = view.getUint16(p + 28, true), elen = view.getUint16(p + 30, true), clen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + elen + clen;
    const base = name.split('/').pop().toLowerCase();
    if (!base.endsWith('.csv') || usize > MAX_ENTRY_BYTES) continue;
    if (local + 30 > bytes.length) continue;
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = bytes.subarray(start, start + csize);
    try {
      files[base] = new TextDecoder().decode(method === 0 ? data : method === 8 ? await inflate(data) : new Uint8Array());
    } catch { /* skip an unreadable entry; the rest still load */ }
  }
  return files;
}
async function inflate(data) {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// ---- stats ----
const inYear = (d, year) => d && d.getUTCFullYear() === year;
const top = (map, n) => [...map.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))).slice(0, n);
const bump = (map, k, by = 1) => map.set(k, (map.get(k) || 0) + by);
const busiest = arr => (Math.max(...arr) > 0 ? arr.indexOf(Math.max(...arr)) : null);
const STOP = new Set('the and for with that this you your are was have has from not but our out can will just about into over more all its they their what when who how why been were than then them also get got one new now like very much some any too yes'.split(' '));

function table(files, name) { return files && files[name] != null ? parseTable(files[name]) : null; }
function dated(rows, field, year) { return rows.map(r => ({ r, d: parseDate(r[field]) })).filter(x => inYear(x.d, year)); }
function byMonth(items) { const a = Array(12).fill(0); items.forEach(x => a[x.d.getUTCMonth()]++); return a; }

function longestStreak(dates) {
  const days = [...new Set(dates.map(d => Math.floor(d.getTime() / 86400000)))].sort((a, b) => a - b);
  let best = 0, run = 0, prev = null;
  for (const d of days) { run = prev !== null && d === prev + 1 ? run + 1 : 1; best = Math.max(best, run); prev = d; }
  return best;
}

export function buildStats(files, year) {
  const out = { year, connections: null, posts: null, engagement: null, invitations: null, career: null, found: [] };
  const note = n => out.found.push(n);

  const conn = table(files, 'connections.csv');
  if (conn) {
    note('Connections');
    const items = dated(conn, 'Connected On', year), companies = new Map();
    items.forEach(x => { if (x.r.Company) bump(companies, x.r.Company); });
    const months = byMonth(items);
    out.connections = { count: items.length, total: conn.length, months, busiestMonth: busiest(months), topCompanies: top(companies, 5) };
  }

  const shares = table(files, 'shares.csv');
  if (shares) {
    note('Shares');
    const items = dated(shares, 'Date', year), words = new Map(), tags = new Map(), weekdays = Array(7).fill(0);
    items.forEach(x => {
      weekdays[x.d.getUTCDay()]++;
      const text = x.r.ShareCommentary || '';
      (text.match(/#[\p{L}\p{N}_]+/gu) || []).forEach(t => bump(tags, t.toLowerCase()));
      (text.toLowerCase().replace(/https?:\/\/\S+/g, ' ').match(/[\p{L}][\p{L}'â€™-]{3,}/gu) || []).forEach(w => { if (!STOP.has(w)) bump(words, w); });
    });
    const months = byMonth(items);
    out.posts = { count: items.length, months, busiestMonth: busiest(months), weekdays, busiestWeekday: busiest(weekdays),
      longestStreak: longestStreak(items.map(x => x.d)), topWords: top(words, 5), topHashtags: top(tags, 5) };
  }

  const comments = table(files, 'comments.csv'), reactions = table(files, 'reactions.csv');
  if (comments || reactions) {
    const types = new Map();
    const cItems = comments ? dated(comments, 'Date', year) : [];
    const rItems = reactions ? dated(reactions, 'Date', year) : [];
    rItems.forEach(x => bump(types, (x.r.Type || 'LIKE').toUpperCase()));
    if (comments) note('Comments'); if (reactions) note('Reactions');
    out.engagement = { comments: cItems.length, reactions: rItems.length, reactionTypes: top(types, 6) };
  }

  const inv = table(files, 'invitations.csv');
  if (inv) {
    note('Invitations');
    const items = dated(inv, 'Sent At', year);
    const dir = x => (x.r.Direction || '').toUpperCase();
    out.invitations = { sent: items.filter(x => dir(x) === 'OUTGOING').length, received: items.filter(x => dir(x) === 'INCOMING').length };
  }

  const pos = table(files, 'positions.csv'), certs = table(files, 'certifications.csv'),
    skills = table(files, 'skills.csv'), endo = table(files, 'endorsement_received_info.csv');
  if (pos || certs || skills || endo) {
    if (pos) note('Positions'); if (certs) note('Certifications'); if (skills) note('Skills'); if (endo) note('Endorsements');
    out.career = {
      roles: pos ? dated(pos, 'Started On', year).map(x => ({ title: x.r.Title, company: x.r['Company Name'] })) : [],
      certifications: certs ? dated(certs, 'Started On', year).length : 0,
      skillsTotal: skills ? skills.length : 0, // Skills.csv has no dates, so this is a lifetime count.
      endorsements: endo ? dated(endo, 'Endorsement Date', year).length : 0,
    };
  }
  out.persona = persona(out);
  return out;
}

export function persona(s) {
  const score = {
    Networker: (s.connections?.count || 0) + (s.invitations?.sent || 0),
    Storyteller: (s.posts?.count || 0) * 5,
    Cheerleader: ((s.engagement?.comments || 0) * 3 + (s.engagement?.reactions || 0)) / 2,
    Climber: ((s.career?.roles.length || 0) * 25 + (s.career?.certifications || 0) * 15 + (s.career?.endorsements || 0)),
  };
  const [name, value] = Object.entries(score).sort((a, b) => b[1] - a[1])[0];
  return value > 0 ? name : 'Quiet Observer';
}
