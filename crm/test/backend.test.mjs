// Backend tests: runs Code.gs against an in-memory fake of Google Sheets and friends.
// Run with:  node crm/test/backend.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ctx = vm.createContext({ console, Intl, Date, Math, JSON, crypto: globalThis.crypto, unescape, encodeURIComponent, setTimeout });
vm.runInContext(fs.readFileSync(path.join(here, 'fake-gas.js'), 'utf8'), ctx, { filename: 'fake-gas.js' });
vm.runInContext(fs.readFileSync(path.join(here, '..', 'Code.gs'), 'utf8'), ctx, { filename: 'Code.gs' });
const F = ctx.FAKE;

// Each call is a fresh "request", like Apps Script.
const call = (fn, ...args) => { ctx.CTX_ = null; return ctx[fn](...args); };
const rows = (tab) => { ctx.CTX_ = null; return ctx.rows_(tab); };
const lead = (id) => { ctx.CTX_ = null; return ctx.findLead_(id); };
const openTasks = (id) => rows('Tasks').filter((t) => t.leadId === id && t.status === 'open');
const plain = (x) => JSON.parse(JSON.stringify(x));
const throws = (fn, re) => assert.throws(fn, (e) => re.test(String(e.message)), 'expected error ' + re);
const sheet = (n) => F.bound.getSheetByName(n);
const setCell = (tab, id, col, value) => {
  const sh = sheet(tab); const head = sh.data[0]; const r = sh.data.findIndex((row) => row[0] === id);
  sh.data[r][head.indexOf(col)] = value;
};

let passed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

let founderTok, teamTok, partnerTok;
const key = (agoMs) => 'gw.' + (Date.now() - agoMs);
const webLead = (over = {}) => ({ name: 'Priya Menon', email: 'priya@northwind.in', topic: 'corporates', company: 'Northwind', phone: '+91 98765 43210', message: 'Need training', _k: key(10000), ...over });

// ------------------------------------------------------------------ setup and sheet menu
test('sheet-menu functions refuse to run from the browser', () => {
  F.activeUser = '';
  throws(() => call('setupRepair'), /Sheet menu/);
  throws(() => call('resetFounderPassword'), /Sheet menu/);
  throws(() => call('showCrmLink'), /Sheet menu/);
});

test('Set up / repair creates tabs, settings, founder login and timers', () => {
  F.activeUser = 'Founder@GrowWings.in';
  call('setupRepair');
  for (const t of ['Users', 'Leads', 'Tasks', 'Activity', 'Settings']) assert.ok(sheet(t), 'tab ' + t);
  assert.equal(sheet('Sheet1'), null, 'empty Sheet1 removed');
  assert.ok(sheet('Leads').formats.includes('@'), 'plain text format');
  assert.equal(F.props.SHEET_ID, 'bound-sheet');
  assert.deepEqual(plain(F.triggers.map((t) => t.fn).sort()), ['dailyDigest', 'timerTick']);
  const m = /Temporary password: (\S+)/.exec(F.lastAlert);
  assert.ok(m, 'temp password shown');
  F.founderTemp = m[1];
  const u = rows('Users')[0];
  assert.equal(u.email, 'founder@growwings.in');
  assert.equal(u.role, 'founder');
  assert.equal(u.mustChange, 'yes');
  assert.ok(!JSON.stringify(sheet('Users').data).includes(F.founderTemp), 'no plain password stored');
  assert.equal(u.hash.length, 64);
  call('setupRepair'); // repair is safe to run again
  assert.equal(rows('Users').length, 1);
  assert.equal(F.triggers.length, 2, 'timers not duplicated');
  const s = Object.fromEntries(rows('Settings').map((r) => [r.key, r.value]));
  assert.equal(s.newLeadEmails, 'founder@growwings.in');
  assert.equal(s.leadPrefix, 'GW');
});

test('missing columns are added automatically', () => {
  const sh = sheet('Activity');
  sh.data[0] = sh.data[0].filter((h) => h !== 'kind');
  ctx.CTX_ = null;
  ctx.rows_('Activity');
  assert.ok(sh.data[0].includes('kind'));
});

test('doGet serves the file named Index with viewport-fit=cover', () => {
  const out = call('doGet');
  assert.equal(out.file, 'Index');
  assert.match(out.metas.viewport, /viewport-fit=cover/);
  assert.ok(out.favicon);
});

// ------------------------------------------------------------------ logins
test('temporary password forces a change; old sessions are signed out', () => {
  F.webContext = true; // the web app has no active spreadsheet
  const r = call('login', 'founder@growwings.in', F.founderTemp);
  assert.equal(r.mustChange, true);
  assert.equal(r.data, undefined);
  throws(() => call('getData', r.token), /AUTH: Please set a new password/);
  throws(() => call('changePassword', r.token, 'short'), /8 characters/);
  const c = call('changePassword', r.token, 'Founder-pass-1');
  assert.ok(c.token && c.data.me.role === 'founder');
  throws(() => call('getData', r.token), /AUTH: Your password was changed/);
  founderTok = c.token;
  assert.equal(call('getData', founderTok).me.email, 'founder@growwings.in');
});

test('login returns the session and the app data in one call', () => {
  const r = call('login', 'FOUNDER@growwings.in ', 'Founder-pass-1');
  assert.ok(r.token && r.data && r.data.config.stages.length === 6);
  founderTok = r.token;
});

test('8 failed logins block the email for 15 minutes', () => {
  for (let i = 0; i < 8; i++) throws(() => call('login', 'founder@growwings.in', 'wrong'), /don’t match/);
  throws(() => call('login', 'founder@growwings.in', 'Founder-pass-1'), /15 minutes/);
  delete F.cache['lock:founder@growwings.in'];
  founderTok = call('login', 'founder@growwings.in', 'Founder-pass-1').token;
});

test('founder adds team and partner logins with temporary passwords', () => {
  const t = call('saveUser', founderTok, { email: 'kabir@growwings.in', name: 'Kabir', role: 'team' });
  const p = call('saveUser', founderTok, { email: 'tpo@college.edu', name: 'TPO', role: 'partner' });
  assert.ok(t.tempPassword.length >= 10);
  teamTok = call('changePassword', call('login', 'kabir@growwings.in', t.tempPassword).token, 'Team-pass-123').token;
  partnerTok = call('changePassword', call('login', 'tpo@college.edu', p.tempPassword).token, 'Partner-pass-1').token;
  throws(() => call('saveUser', teamTok, { email: 'x@y.in', name: 'X', role: 'founder' }), /access/);
  throws(() => call('saveUser', founderTok, { email: 'founder@growwings.in', role: 'team' }), /at least one active founder/);
});

test('reset password signs the person out and forces a change', () => {
  const r = call('resetUserPassword', founderTok, 'kabir@growwings.in');
  throws(() => call('getData', teamTok), /AUTH/);
  teamTok = call('changePassword', call('login', 'kabir@growwings.in', r.tempPassword).token, 'Team-pass-456').token;
});

// ------------------------------------------------------------------ website form
test('spam is dropped silently', () => {
  assert.equal(call('handleWebLead_', webLead({ website: 'http://spam' })), 'spam:honeypot');
  assert.equal(call('handleWebLead_', webLead({ _k: '' })), 'spam:no-key');
  assert.equal(call('handleWebLead_', webLead({ _k: key(1000) })), 'spam:age');
  assert.equal(call('handleWebLead_', webLead({ _k: key(3 * 24 * 3600 * 1000) })), 'spam:age');
  assert.equal(call('handleWebLead_', webLead({ topic: 'crypto' })), 'spam:topic');
  assert.equal(call('handleWebLead_', webLead({ email: 'not-an-email' })), 'spam:fields');
  assert.equal(rows('Leads').length, 0);
  const out = call('doPost', { parameter: webLead({ website: 'x' }) });
  assert.equal(out.text, 'ok');
});

test('a real website enquiry becomes a lead at the first stage with a reply task and an email', () => {
  F.mail.length = 0;
  assert.equal(call('handleWebLead_', webLead({ program: 'First Chair' })), 'created');
  const l = lead('GW-1001');
  assert.equal(l.stage, 'email');
  assert.equal(l.status, 'Not sent');
  assert.equal(l.source, 'Website');
  assert.equal(l.topic, 'Corporates');
  assert.equal(l.details.programme, 'First Chair');
  assert.equal(l.owner, 'founder@growwings.in');
  assert.equal(l.phone, '+91 98765 43210', 'phone kept as text');
  const t = openTasks('GW-1001');
  assert.equal(t.length, 1);
  assert.match(t[0].title, /Reply to website enquiry/);
  const mins = (Date.parse(t[0].dueAt) - Date.now()) / 60000;
  assert.ok(mins > 115 && mins <= 120, 'due within the response time');
  assert.equal(F.mail.length, 1);
  assert.match(F.mail[0].subject, /New website lead/);
  assert.equal(F.mail[0].to, 'founder@growwings.in');
});

test('rate limits: 5 per email and 40 overall per 10 minutes', () => {
  for (let i = 0; i < 4; i++) assert.equal(call('handleWebLead_', webLead()), 'created');
  assert.equal(call('handleWebLead_', webLead()), 'spam:rate');
  for (let i = 0; i < 35; i++) assert.equal(call('handleWebLead_', webLead({ email: `p${i}@x.in` })), 'created');
  assert.equal(call('handleWebLead_', webLead({ email: 'new@x.in' })), 'spam:rate');
  // clean up the extra leads so later counts stay simple
  for (const r of rows('Leads').filter((x) => x.id !== 'GW-1001')) call('deleteLead', founderTok, r.id);
  for (const k of Object.keys(F.cache)) if (k.startsWith('rl:')) delete F.cache[k];
});

// ------------------------------------------------------------------ numbering
test('lead numbers continue from the highest number and never repeat', () => {
  // GW-1001…GW-1040 were created above and all but GW-1001 deleted: numbers are not reused.
  assert.equal(call('saveLead', founderTok, { company: 'Next Co' }).id, 'GW-1041');
  // A row typed into the Sheet by hand with a higher number moves the counter on.
  const sh = sheet('Leads');
  const row = sh.data[0].map((h) => (h === 'id' ? 'GW-1500' : h === 'stage' ? 'email' : h === 'company' ? 'Typed in' : ''));
  sh.data.push(row);
  assert.equal(call('saveLead', founderTok, { company: 'After typed' }).id, 'GW-1501');
});

// ------------------------------------------------------------------ pipeline rules
test('stage changes close tasks, create the next task and log activity', () => {
  const id = call('saveLead', founderTok, { company: 'Vertex Pharma', contactName: 'Rahul Iyer', email: 'rahul@vertex.in' }).id;
  assert.equal(lead(id).stage, 'email');
  assert.equal(openTasks(id).length, 1);
  call('moveStage', teamTok, id, 'call');
  const l = lead(id);
  assert.equal(l.stage, 'call');
  assert.equal(l.status, 'Not called');
  const tasks = rows('Tasks').filter((t) => t.leadId === id);
  assert.equal(tasks.filter((t) => t.status === 'open').length, 1);
  assert.equal(tasks.filter((t) => t.status === 'closed').length, 1);
  assert.match(openTasks(id)[0].title, /Call Rahul/);
  assert.ok(rows('Activity').some((a) => a.leadId === id && /Moved from Email to Call/.test(a.text)));
  F.vertex = id;
});

test('team moves one stage at a time; founders can jump and start anywhere', () => {
  const id = F.vertex;
  throws(() => call('moveStage', teamTok, id, 'proposal'), /one stage at a time/);
  throws(() => call('moveStage', teamTok, id, 'email'), /one stage at a time/);
  call('moveStage', founderTok, id, 'negotiation');
  assert.equal(lead(id).stage, 'negotiation');
  call('moveStage', founderTok, id, 'call');
  const started = call('saveLead', founderTok, { company: 'Apex Motors', stage: 'mou' }).id;
  assert.equal(lead(started).stage, 'mou');
  const teamStart = call('saveLead', teamTok, { company: 'Team Co', stage: 'mou' }).id;
  assert.equal(lead(teamStart).stage, 'email', 'team always starts at the first stage');
  F.apex = started;
});

test('three-follow-up rule: initial + F1–F3, then a decide task', () => {
  const id = F.vertex;
  call('logFollowUp', teamTok, id, 'Left a voicemail');
  let l = lead(id);
  assert.equal(l.touches.length, 1);
  assert.equal(l.status, 'Attempted');
  assert.ok(l.contactedAt);
  assert.equal(openTasks(id)[0].kind, 'fu1');
  const d1 = (Date.parse(openTasks(id)[0].dueAt) - Date.now()) / 86400000;
  assert.ok(d1 > 0.99 && d1 <= 1, 'F1 one day later');
  call('logFollowUp', teamTok, id);
  call('logFollowUp', teamTok, id);
  assert.equal(openTasks(id)[0].kind, 'fu3');
  call('logFollowUp', teamTok, id);
  assert.equal(openTasks(id).length, 1);
  assert.equal(openTasks(id)[0].kind, 'decide');
  throws(() => call('logFollowUp', teamTok, id), /All three follow-ups/);
  call('moveStage', teamTok, id, 'discovery');
  assert.equal(lead(id).touches.length, 0, 'count resets in a new stage');
});

test('Ping later needs a revisit date and comes back with a fresh count', () => {
  const id = F.vertex;
  throws(() => call('moveStage', teamTok, id, 'parked', {}), /revisit date/);
  throws(() => call('moveStage', teamTok, id, 'parked', { revisitOn: '2020-01-01' }), /today or later/);
  const today = ctx.today_();
  call('moveStage', teamTok, id, 'parked', { revisitOn: today, note: 'Budget in April' });
  let l = lead(id);
  assert.equal(l.stage, 'parked');
  assert.equal(l.parkedFrom, 'discovery');
  assert.equal(openTasks(id).length, 0);
  throws(() => call('moveStage', teamTok, id, 'proposal'), /goes back to Discovery/);
  const res = call('runTimer_');
  assert.equal(res.revisited, 1);
  l = lead(id);
  assert.equal(l.stage, 'discovery');
  assert.equal(l.parkedFrom, '');
  assert.equal(l.touches.length, 0);
  assert.match(openTasks(id)[0].title, /^Revisit:/);
});

test('lost leads need a reason; revive returns them to the pipeline', () => {
  const id = F.vertex;
  throws(() => call('moveStage', teamTok, id, 'dead', {}), /reason/);
  call('moveStage', teamTok, id, 'dead', { reason: 'No budget' });
  let l = lead(id);
  assert.equal(l.stage, 'dead');
  assert.equal(l.deadFrom, 'discovery');
  assert.equal(openTasks(id).length, 0);
  throws(() => call('moveStage', founderTok, id, 'call'), /Revive the lead first/);
  call('reviveLead', teamTok, id, 'mou');
  l = lead(id);
  assert.equal(l.stage, 'discovery', 'team revives to where it was lost');
  assert.equal(l.deadReason, '');
  assert.equal(openTasks(id).length, 1);
  call('moveStage', teamTok, id, 'dead', { reason: 'Timing' });
  call('reviveLead', founderTok, id, 'proposal');
  assert.equal(lead(id).stage, 'proposal', 'founder picks the stage');
});

test('OPTIC: never half done; completing it moves Discovery to Proposal', () => {
  const id = call('saveLead', founderTok, { company: 'Orbit Tech', stage: 'discovery' }).id;
  throws(() => call('saveOptic', teamTok, id, { o_outcomes: 'Better 1:1s' }, true), /Participants, Time, Infrastructure, Cost/);
  call('saveOptic', teamTok, id, { o_outcomes: 'Better 1:1s' }, false);
  assert.equal(lead(id).stage, 'discovery');
  assert.equal(lead(id).optic.o_outcomes, 'Better 1:1s');
  call('saveOptic', teamTok, id, { o_outcomes: 'x', p_roles: 'Managers', p_challenges: ['Language', 'Hacker'], t_format: 'One-time workshop', i_mode: 'Online', c_from: '300000' }, true);
  const l = lead(id);
  assert.equal(l.opticDone, 'yes');
  assert.equal(l.stage, 'proposal');
  assert.deepEqual(plain(l.optic.p_challenges), ['Language'], 'only known chip options kept');
});

test('proposal versions: latest is the current value', () => {
  const id = F.vertex;
  call('addVersion', teamTok, id, { value: '₹5,60,000', canva: 'https://canva.com/a', note: '4 batches' });
  call('addVersion', teamTok, id, { value: '520000', note: 'Travel at actuals' });
  const l = lead(id);
  assert.equal(l.versions.length, 2);
  assert.equal(l.details.proposalValue, '520000');
  assert.equal(l.dealValue, '520000');
  throws(() => call('addVersion', teamTok, id, { value: '' }), /revised commercial/);
});

test('signing: team signs from the last stage only; only founders reopen', () => {
  throws(() => call('moveStage', teamTok, F.vertex, 'won'), /last stage/);
  call('moveStage', teamTok, F.apex, 'won');
  assert.equal(lead(F.apex).stage, 'won');
  assert.equal(openTasks(F.apex).length, 0);
  throws(() => call('moveStage', teamTok, F.apex, 'mou'), /Only a founder/);
  call('moveStage', founderTok, F.apex, 'mou');
  call('moveStage', founderTok, F.apex, 'won');
});

// ------------------------------------------------------------------ roles
test('partners only see and note the leads they are attached to', () => {
  let d = call('getData', partnerTok);
  assert.equal(d.leads.length, 0);
  call('saveLead', founderTok, { id: F.apex, partners: 'TPO@college.edu, junk, tpo@college.edu' });
  assert.equal(lead(F.apex).partners, 'tpo@college.edu');
  d = call('getData', partnerTok);
  assert.deepEqual(plain(d.leads.map((l) => l.id)), [F.apex]);
  assert.ok(d.activity.every((a) => a.leadId === F.apex));
  assert.equal(d.settings.alertEmails, undefined, 'no founder settings for partners');
  assert.ok(d.users.every((u) => !('hash' in u) && !('salt' in u)));
  call('addNote', partnerTok, F.apex, 'Students confirmed');
  throws(() => call('addNote', partnerTok, F.vertex, 'hi'), /That lead no longer exists|access/);
  throws(() => call('moveStage', partnerTok, F.apex, 'mou'), /access/);
  throws(() => call('saveLead', partnerTok, { company: 'X' }), /access/);
  throws(() => call('logFollowUp', partnerTok, F.apex), /access/);
});

test('team cannot change settings, team or delete leads', () => {
  throws(() => call('saveSettings', teamTok, { leadPrefix: 'X' }), /access/);
  throws(() => call('deleteLead', teamTok, F.vertex), /access/);
  throws(() => call('getData', 'not-a-token'), /AUTH/);
  throws(() => call('getData', ''), /AUTH/);
});

// ------------------------------------------------------------------ safety
test('cell text is never stored as a formula', () => {
  const id = call('saveLead', founderTok, { company: '=HYPERLINK("http://evil","x")', contactName: '+cmd', contactRole: '-1+1', phone: '@SUM(A1)' }).id;
  const l = lead(id);
  assert.equal(l.company, '=HYPERLINK("http://evil","x")');
  assert.equal(l.contactName, '+cmd');
  call('addNote', founderTok, id, '=1+1');
  call('deleteLead', founderTok, id);
});

test('settings drop invalid and duplicate emails', () => {
  call('saveSettings', founderTok, { alertEmails: ['A@x.in', 'a@x.in', 'nope', 'b@y.co'], responseMinutes: '60', sources: ['Website', 'website', 'Event'] });
  const s = Object.fromEntries(rows('Settings').map((r) => [r.key, r.value]));
  assert.equal(s.alertEmails, 'a@x.in, b@y.co');
  assert.equal(s.responseMinutes, '60');
  assert.equal(s.sources, 'Website, Event');
  throws(() => call('saveSettings', founderTok, { crmUrl: 'https://evil.com' }), /script\.google\.com/);
  call('saveSettings', founderTok, { crmUrl: 'https://script.google.com/macros/s/ABC/exec' });
});

// ------------------------------------------------------------------ timers
test('late-reply alert: once per lead, with the CRM link', () => {
  F.mail.length = 0;
  setCell('Leads', 'GW-1001', 'createdAt', new Date(Date.now() - 2 * 3600000).toISOString());
  let r = call('runTimer_');
  assert.equal(r.alerted, 1);
  assert.equal(F.mail.length, 1);
  assert.equal(F.mail[0].to, 'a@x.in,b@y.co');
  assert.match(F.mail[0].htmlBody, /script\.google\.com\/macros\/s\/ABC\/exec/);
  r = call('runTimer_');
  assert.equal(r.alerted, 0, 'alerted only once');
  assert.equal(F.mail.length, 1);
  assert.equal(call('timerTick'), 'Runs from its timer only.');
  assert.equal(call('timerTick', { triggerUid: '1' }).alerted, 0);
});

test('contacted website leads are not alerted', () => {
  F.mail.length = 0;
  assert.equal(call('handleWebLead_', webLead({ email: 'fresh@x.in', _k: key(5000) })), 'created');
  const id = rows('Leads').filter((r) => r.email === 'fresh@x.in')[0].id;
  call('logFollowUp', teamTok, id);
  setCell('Leads', id, 'createdAt', new Date(Date.now() - 5 * 3600000).toISOString());
  assert.equal(call('runTimer_').alerted, 0);
});

test('daily digest emails each person their due tasks', () => {
  F.mail.length = 0;
  call('saveSettings', founderTok, { taskEmails: ['ops@growwings.in'] });
  const n = call('runDigest_');
  assert.ok(n >= 2);
  assert.ok(F.mail.some((m) => m.to === 'ops@growwings.in'));
});

// ------------------------------------------------------------------ speed and sheet pointer
test('one request opens the spreadsheet once and reads each tab once', () => {
  const before = F.bound.opens;
  const readsBefore = Object.fromEntries(F.bound.sheets.map((s) => [s.name, s.reads]));
  call('getData', founderTok);
  assert.equal(F.bound.opens - before, 1);
  for (const s of F.bound.sheets) assert.ok(s.reads - readsBefore[s.name] <= 1, s.name + ' read ' + (s.reads - readsBefore[s.name]) + ' times');
});

// ------------------------------------------------------------------ projects
const projOf = (leadId) => rows('Projects').find((p) => p.leadId === leadId);
const ptasks = (pid) => rows('PTasks').filter((t) => t.projectId === pid);

test('signing a lead creates its project with the full checklist, once', () => {
  const p = projOf(F.apex);
  assert.ok(p, 'project created when Apex was signed');
  assert.match(p.id, /^PR-1\d\d$/);
  assert.equal(p.client, 'Apex Motors');
  assert.equal(p.status, 'active');
  const t = ptasks(p.id);
  assert.equal(t.length, 33);
  assert.equal(t.filter((x) => x.phase === 'design').length, 14);
  assert.equal(t.filter((x) => x.phase === 'ready').length, 12);
  assert.equal(t.filter((x) => x.phase === 'close').length, 7);
  assert.ok(t.filter((x) => x.phase !== 'close' && x.ongoing !== 'yes').every((x) => x.dueDate), 'design and readiness are dated');
  assert.ok(t.filter((x) => x.phase === 'close').every((x) => !x.dueDate), 'close waits for the schedule');
  const analyse = t.find((x) => x.title === 'Analyse feedback');
  assert.equal(analyse.dependsOn, t.find((x) => x.title === 'Distribute feedback forms').id);
  assert.ok(rows('Activity').some((a) => a.leadId === F.apex && /Project PR-/.test(a.text)));
  // Apex was reopened and signed again earlier in these tests: still one project.
  assert.equal(rows('Projects').filter((x) => x.leadId === F.apex).length, 1);
  F.proj = p.id;
});

test('a lead signed before Projects existed can get its project', () => {
  const id = call('saveLead', founderTok, { company: 'Old Win', stage: 'mou' }).id;
  call('moveStage', founderTok, id, 'won');
  const created = projOf(id);
  call('deleteProject', founderTok, created.id);
  assert.equal(projOf(id), undefined);
  const r = call('createProjectForLead', teamTok, id);
  assert.equal(projOf(id).id, r.id);
  assert.equal(call('createProjectForLead', teamTok, id).id, r.id, 'no duplicate');
  throws(() => call('createProjectForLead', teamTok, F.vertex), /Only signed leads/);
});

test('project template follows the programme', () => {
  const id = call('saveLead', founderTok, { company: 'Summit College', stage: 'mou', details: { programme: 'Placement Bootcamp', finalValue: '650000' } }).id;
  call('moveStage', founderTok, id, 'won');
  const p = projOf(id);
  assert.equal(p.template, 'Campus Programme');
  assert.equal(p.name, 'Placement Bootcamp');
  assert.equal(p.value, '650000');
});

test('project tasks: tick, dependencies block, edit and add', () => {
  const t = ptasks(F.proj);
  const analyse = t.find((x) => x.title === 'Analyse feedback');
  throws(() => call('togglePTask', teamTok, analyse.id), /Blocked: “Distribute feedback forms”/);
  const dist = t.find((x) => x.title === 'Distribute feedback forms');
  call('togglePTask', teamTok, dist.id);
  call('togglePTask', teamTok, analyse.id);
  assert.equal(ptasks(F.proj).find((x) => x.id === analyse.id).status, 'Done');
  call('togglePTask', teamTok, analyse.id);
  assert.equal(ptasks(F.proj).find((x) => x.id === analyse.id).status, 'To do');
  const r = call('savePTask', teamTok, { projectId: F.proj, title: 'Book hotel', phase: 'ready', dueDate: '2027-01-05', priority: 'High', link: 'https://drive.google.com/x' });
  const added = ptasks(F.proj).find((x) => x.id === r.id);
  assert.equal(added.assignee, 'kabir@growwings.in');
  call('savePTask', teamTok, { id: r.id, status: 'Waiting on client', comment: 'Asked for dates' });
  assert.equal(ptasks(F.proj).find((x) => x.id === r.id).status, 'Waiting on client');
  throws(() => call('savePTask', teamTok, { id: r.id, dueDate: '5 Jan' }), /real dates/);
  throws(() => call('savePTask', teamTok, { id: r.id, link: 'javascript:alert(1)' }), /https/);
  throws(() => call('savePTask', teamTok, { id: r.id, dependsOn: r.id }), /this project/);
  call('deletePTask', teamTok, r.id);
  assert.equal(ptasks(F.proj).length, 33);
});

test('CSV import replaces all tasks, matching Depends on by task name', () => {
  throws(() => call('replacePTasks', teamTok, F.proj, [{ task: 'X', stage: 'Lunch' }]), /Stage must be/);
  throws(() => call('replacePTasks', teamTok, F.proj, [{ task: 'X', stage: 'Design', assignedTo: 'Nobody' }]), /not on the team/);
  throws(() => call('replacePTasks', teamTok, F.proj, [{ task: 'X', stage: 'Design', dependsOn: 'Y' }]), /not a task in this file/);
  assert.equal(ptasks(F.proj).length, 33, 'a bad file changes nothing');
  call('replacePTasks', teamTok, F.proj, [
    { task: 'Plan', stage: 'Design', assignedTo: 'Kabir', dueDate: '2027-01-10', status: 'Done', priority: 'High' },
    { task: 'Build', stage: 'design', dependsOn: 'Plan', duration: '3 days' },
    { task: 'Wrap up', stage: 'Close', status: 'doing' }
  ]);
  const t = ptasks(F.proj);
  assert.equal(t.length, 3);
  assert.equal(t.find((x) => x.title === 'Build').dependsOn, t.find((x) => x.title === 'Plan').id);
  assert.equal(t.find((x) => x.title === 'Plan').assignee, 'kabir@growwings.in');
  assert.equal(t.find((x) => x.title === 'Wrap up').status, 'Doing');
});

test('schedule import: sessions, dates, close tasks dated, attendance kept on re-import', () => {
  throws(() => call('importSchedule', teamTok, F.proj, [{ date: '11/12/2026', module: 'M1' }]), /real date/);
  const today = ctx.today_();
  const past = ctx.dayPlus_(today, -3), future = ctx.dayPlus_(today, 10);
  const sched = [
    { date: past, batch: 'B1', module: 'M1: Discovering Myself', mode: 'Offline', trainers: 'Shar', hours: 4 },
    { date: past, batch: 'B2', module: 'M1: Discovering Myself', mode: 'Offline', hours: 4 },
    { date: ctx.dayPlus_(today, 3), batch: '', module: 'Break' },
    { date: future, batch: 'B1', module: 'M2: Discovering Others', mode: 'Online', hours: 2 }
  ];
  call('importSchedule', teamTok, F.proj, sched);
  let s = rows('Sessions').filter((x) => x.projectId === F.proj);
  assert.equal(s.length, 4);
  const p = rows('Projects').find((x) => x.id === F.proj);
  assert.equal(p.startDate, past);
  assert.equal(p.endDate, future);
  const wrap = ptasks(F.proj).find((x) => x.title === 'Wrap up');
  assert.equal(wrap.startDate, ctx.dayPlus_(future, 1), 'close task starts after the last session');
  const b1 = s.find((x) => x.date === past && x.batch === 'B1');
  throws(() => call('setAttendance', teamTok, b1.id, 'lots'), /number/);
  throws(() => call('setAttendance', teamTok, b1.id, '26/25'), /More people/);
  call('setAttendance', teamTok, b1.id, '24 / 25');
  throws(() => call('setAttendance', teamTok, s.find((x) => x.date === future).id, '20'), /on or after the session day/);
  throws(() => call('setAttendance', teamTok, s.find((x) => x.module === 'Break').id, '1'), /break/);
  call('importSchedule', teamTok, F.proj, sched);
  s = rows('Sessions').filter((x) => x.projectId === F.proj);
  assert.equal(s.find((x) => x.date === past && x.batch === 'B1').attendance, '24/25', 'attendance survives a re-import');
  assert.equal(s.find((x) => x.date === past && x.batch === 'B2').attendance, '');
});

test('daily email lists late project tasks and missing attendance', () => {
  F.mail.length = 0;
  call('runDigest_');
  const all = F.mail.map((m) => m.htmlBody).join('\n');
  assert.match(all, /Enter attendance: .* \(B2\)/);
});

test('roles: partners see no projects; only founders delete them', () => {
  const d = call('getData', partnerTok);
  assert.equal(d.projects.length, 0);
  assert.equal(d.ptasks.length, 0);
  throws(() => call('togglePTask', partnerTok, ptasks(F.proj)[0].id), /access/);
  throws(() => call('deleteProject', teamTok, F.proj), /access/);
  const r = call('createProject', teamTok, { name: 'Workshop for Orbit', client: 'Orbit Tech', template: 'Workshop / One-time' });
  assert.equal(ptasks(r.id).length, 33);
  call('saveProject', teamTok, { id: r.id, folder: 'https://drive.google.com/folder', status: 'complete' });
  throws(() => call('saveProject', teamTok, { id: r.id, folder: 'drive' }), /https/);
  call('deleteProject', founderTok, r.id);
  assert.equal(ptasks(r.id).length, 0);
  assert.equal(rows('Sessions').filter((x) => x.projectId === r.id).length, 0);
});

test('a tab grows past its last row without errors, kept as plain text', () => {
  const sh = sheet('Activity');
  sh.maxRows = sh.data.length; // full
  call('addNote', founderTok, F.apex, 'Fills the sheet');
  assert.equal(sh.inserted, 500);
  assert.ok(sh.formats.includes('@'));
  call('addNote', founderTok, F.apex, 'And one more');
  assert.equal(sh.inserted, 500, 'no second insert needed');
});

test('a write is visible to the rest of the same request without re-reading', () => {
  ctx.CTX_ = null;
  const reads = sheet('Tasks').reads;
  ctx.rows_('Tasks');
  ctx.addTask_(null, 'manual', 'Same-request check', new Date().toISOString(), 'founder@growwings.in');
  assert.ok(ctx.rows_('Tasks').some((t) => t.title === 'Same-request check'));
  assert.equal(sheet('Tasks').reads - reads, 1);
});

test('opening a copied Sheet re-points the CRM to it', () => {
  const copy = F.newSpreadsheet('copy-sheet', 'Copy of CRM');
  F.webContext = false;
  const old = F.bound;
  F.bound = copy;
  call('onOpen');
  assert.equal(F.props.SHEET_ID, 'copy-sheet');
  F.bound = old;
  F.props.SHEET_ID = 'bound-sheet';
  F.webContext = true;
});

// ------------------------------------------------------------------ run
let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { failed++; console.log('  ✗ ' + name + '\n      ' + (e.stack || e).split('\n').slice(0, 3).join('\n      ')); }
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
