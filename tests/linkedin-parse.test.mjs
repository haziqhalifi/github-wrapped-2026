// Fixtures are invented. Never put a real LinkedIn export in this repo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { parseCsv, parseTable, parseDate, readZip, buildStats } from '../dist/linkedin-parse.mjs';

const CONNECTIONS = `Notes:
"When exporting your connection data, you may notice that some of the email addresses are missing, due to privacy."

First Name,Last Name,URL,Email Address,Company,Position,Connected On
Ada,Example,https://example.test/ada,,Acme Corp,Engineer,05 Mar 2026
Bob,Sample,https://example.test/bob,,"Acme, Inc",Designer,20 Mar 2026
Cy,Demo,https://example.test/cy,,Acme Corp,PM,02 Jan 2025
`;
const SHARES = `Date,ShareLink,ShareCommentary,SharedUrl,MediaUrl,Visibility
2026-03-01 09:00:00,https://example.test/1,"Shipping #Wrapped today, wrapped tools matter
second line",,,MEMBER_NETWORK
2026-03-02 09:00:00,https://example.test/2,Another #wrapped post about wrapped,,,MEMBER_NETWORK
2026-03-03 09:00:00,https://example.test/3,Streak day three,,,MEMBER_NETWORK
2025-12-31 09:00:00,https://example.test/4,Old post,,,MEMBER_NETWORK
`;

test('parseCsv handles quotes, commas, newlines in cells, CRLF and BOM', () => {
  const rows = parseCsv('\uFEFFa,b\r\n"x, y","line1\nline2"\r\n"he said ""hi""",z\r\n\r\n');
  assert.deepEqual(rows, [['a', 'b'], ['x, y', 'line1\nline2'], ['he said "hi"', 'z']]);
});

test('parseTable skips the Notes preamble and keys rows by header', () => {
  const rows = parseTable(CONNECTIONS);
  assert.equal(rows.length, 3);
  assert.equal(rows[1].Company, 'Acme, Inc');
});

test('parseTable returns [] for empty or junk input', () => {
  assert.deepEqual(parseTable(''), []);
  assert.deepEqual(parseTable('Name\nJS\nSQL'), [{ Name: 'JS' }, { Name: 'SQL' }]);
});

test('parseDate understands LinkedIn formats and rejects junk', () => {
  assert.equal(parseDate('05 Mar 2026').toISOString().slice(0, 10), '2026-03-05');
  assert.equal(parseDate('2026-03-05 10:11:12').toISOString().slice(0, 10), '2026-03-05');
  assert.equal(parseDate('2026/03/05 10:11:12 UTC').toISOString().slice(0, 10), '2026-03-05');
  assert.equal(parseDate('Mar 2026').toISOString().slice(0, 10), '2026-03-01');
  assert.equal(parseDate('3/5/26, 10:11 AM').toISOString().slice(0, 10), '2026-03-05');
  assert.equal(parseDate('31/02/2026'), null);
  assert.equal(parseDate('soon'), null);
  assert.equal(parseDate(''), null);
});

test('buildStats filters by year and aggregates', () => {
  const s = buildStats({ 'connections.csv': CONNECTIONS, 'shares.csv': SHARES }, 2026);
  assert.equal(s.connections.count, 2);
  assert.equal(s.connections.total, 3);
  assert.equal(s.connections.busiestMonth, 2);
  assert.deepEqual(s.connections.topCompanies, [['Acme Corp', 1], ['Acme, Inc', 1]]);
  assert.equal(s.posts.count, 3);
  assert.equal(s.posts.longestStreak, 3);
  assert.deepEqual(s.posts.topHashtags, [['#wrapped', 2]]);
  assert.equal(s.posts.topWords[0][0], 'wrapped');
  assert.equal(buildStats({ 'connections.csv': CONNECTIONS }, 2025).connections.count, 1);
});

test('buildStats counts invitations, reactions, comments and career items', () => {
  const s = buildStats({
    'invitations.csv': 'From,To,Sent At,Message,Direction\nA,B,"3/5/26, 10:11 AM",,OUTGOING\nC,D,"3/6/26, 10:11 AM",,INCOMING\nE,F,"3/7/25, 10:11 AM",,INCOMING\n',
    'reactions.csv': 'Date,Type,Link\n2026-01-01 00:00:00,LIKE,x\n2026-01-02 00:00:00,PRAISE,x\n2026-01-03 00:00:00,LIKE,x\n',
    'comments.csv': 'Date,Link,Message\n2026-02-01 00:00:00,x,hi\n',
    'positions.csv': 'Company Name,Title,Description,Location,Started On,Finished On\nAcme,Lead,,,Jun 2026,\nOld Co,Dev,,,Jan 2020,Jan 2021\n',
    'skills.csv': 'Name\nJS\nSQL\n',
    'endorsement_received_info.csv': 'Endorsement Date,Skill Name,Endorser First Name\n2026/04/01 10:00:00 UTC,JS,Zed\n',
    'certifications.csv': 'Name,Url,Authority,Started On,Finished On,License Number\nCert A,,Org,Feb 2026,,\n',
  }, 2026);
  assert.deepEqual(s.invitations, { sent: 1, received: 1 });
  assert.equal(s.engagement.reactions, 3);
  assert.equal(s.engagement.comments, 1);
  assert.deepEqual(s.engagement.reactionTypes[0], ['LIKE', 2]);
  assert.deepEqual(s.career.roles, [{ title: 'Lead', company: 'Acme' }]);
  assert.equal(s.career.skillsTotal, 2);
  assert.equal(s.career.endorsements, 1);
  assert.equal(s.career.certifications, 1);
});

test('missing or empty files do not crash and give an empty story', () => {
  for (const files of [{}, { 'shares.csv': '' }, { 'connections.csv': 'garbage' }, null]) {
    const s = buildStats(files, 2026);
    assert.equal(s.persona, 'Quiet Observer');
  }
  assert.equal(buildStats({}, 2026).connections, null);
});

// Minimal ZIP writer for fixtures: method 8 (deflate) and 0 (stored).
function zip(entries) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const [name, text, method] of entries) {
    const raw = Buffer.from(text), data = method === 0 ? raw : deflateRawSync(raw), n = Buffer.from(name);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(method, 8); l.writeUInt32LE(data.length, 18); l.writeUInt32LE(raw.length, 22); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(method, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    locals.push(l, n, data); centrals.push(c, n);
    offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

test('readZip extracts deflated and stored CSVs, ignores other files', async () => {
  const files = await readZip(zip([['Connections.csv', CONNECTIONS, 8], ['export/Shares.csv', SHARES, 0], ['readme.txt', 'x', 0]]));
  assert.deepEqual(Object.keys(files).sort(), ['connections.csv', 'shares.csv']);
  assert.equal(buildStats(files, 2026).connections.count, 2);
});

test('readZip rejects non-ZIP input', async () => {
  await assert.rejects(readZip(new Uint8Array(100)), /valid ZIP/);
});
