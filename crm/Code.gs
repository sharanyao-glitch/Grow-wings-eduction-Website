/**
 * Grow Wings CRM — backend (Google Apps Script, V8).
 *
 * The Google Sheet holds the data (tabs: Users, Leads, Tasks, Activity, Settings).
 * This script serves the CRM as a web app (Index.html) and receives website
 * enquiries through doPost.
 *
 * Every function whose name does NOT end in "_" can be called from the browser
 * with google.script.run, so each one checks the session and role itself.
 */

// ============================================================================
// 1. PIPELINE SET-UP — change stages, labels and tasks here.
// ============================================================================

/** The six working stages, in order. `id` is stored in the Sheet: don't rename an id once leads use it. */
var STAGES = [
  {
    id: 'email', label: 'Email', hint: 'Contact · source · status',
    statuses: ['Not sent', 'Sent', 'Awaiting reply', 'Replied', 'Done'],
    firstTouchStatus: 'Sent',
    action: 'Send intro email', followUp: 'email {contact}',
    yes: 'Replied → Call', no: 'No reply → Ping later',
    fields: [],
    card: ['email']
  },
  {
    id: 'call', label: 'Call', hint: 'Follow-ups · last contact · next',
    statuses: ['Not called', 'Attempted', 'Connected', 'Follow-up required', 'Done'],
    firstTouchStatus: 'Attempted',
    action: 'Call {contact}', followUp: 'call {contact}',
    yes: 'Connected → Discovery', no: 'No answer → Ping later',
    fields: [
      { key: 'nextAction', label: 'Next action', type: 'text' }
    ],
    card: ['lastContacted', 'nextAction']
  },
  {
    id: 'discovery', label: 'Discovery', hint: 'Opens full OPTIC page',
    statuses: [],
    action: 'Book and run the discovery call', followUp: 'reschedule discovery with {contact}',
    yes: 'Discovery done → Proposal', no: 'No-show → Ping later',
    fields: [
      { key: 'decisionMaker', label: 'Decision-maker', type: 'text' },
      { key: 'stakeholders', label: 'Stakeholders', type: 'text' },
      { key: 'budget', label: 'Budget', type: 'text' },
      { key: 'timeline', label: 'Timeline', type: 'text' },
      { key: 'callOn', label: 'Discovery call on', type: 'date' },
      { key: 'challenges', label: 'Challenges & requirements', type: 'textarea' }
    ],
    card: ['decisionMaker', 'callOn']
  },
  {
    id: 'proposal', label: 'Proposal', hint: 'Value · programme · validity',
    statuses: [],
    action: 'Send the proposal', followUp: 'proposal check-in with {contact}',
    yes: 'Feedback received → Negotiation', no: 'No reply → Ping later',
    fields: [
      { key: 'proposalValue', label: 'Proposal value (₹)', type: 'money' },
      { key: 'programme', label: 'Programme', type: 'programme' },
      { key: 'sentOn', label: 'Date sent', type: 'date' },
      { key: 'validTill', label: 'Valid till', type: 'date' },
      { key: 'canva', label: 'Proposal link (Canva)', type: 'url' }
    ],
    card: ['proposalValue', 'sentOn', 'validTill']
  },
  {
    id: 'negotiation', label: 'Negotiation', hint: 'Expected value · objections',
    statuses: [],
    action: 'Close open objections', followUp: 'follow up on objections with {contact}',
    yes: 'Agreed → MOU', no: 'Stalled → Ping later',
    fields: [
      { key: 'objections', label: 'Open objections', type: 'text' },
      { key: 'lastMeeting', label: 'Last meeting', type: 'date' },
      { key: 'meetingNotes', label: 'Meeting notes', type: 'textarea' }
    ],
    card: ['dealValue', 'objections', 'revision']
  },
  {
    id: 'mou', label: 'MOU & Onboarding', hint: 'Final value · MOU · start',
    statuses: ['Not sent', 'Sent', 'Signed'],
    action: 'Get the MOU signed', followUp: 'MOU signature from {contact}',
    yes: 'Signed → Won', no: 'No reply → Ping later',
    fields: [
      { key: 'finalValue', label: 'Final value (₹)', type: 'money' },
      { key: 'paymentTerms', label: 'Payment terms', type: 'text' },
      { key: 'startDate', label: 'Start date', type: 'date' }
    ],
    card: ['finalValue', 'paymentTerms', 'startDate']
  }
];

/** Holding column (not a stage), and the two end stages. */
var HOLD = { id: 'parked', label: 'Ping later', hint: 'Holding bucket · revisit date' };
var WON = { id: 'won', label: 'Signed' };
var DEAD = { id: 'dead', label: 'Lost' };

/** Days from one outreach to the next: Initial → F1, F1 → F2, F2 → F3 (start of each window). */
var FOLLOW_UP_GAPS_DAYS = [1, 2, 3];

/** Discovery call document (OPTIC). Field types: text, number, date, select, textarea, chips. */
var OPTIC = [
  { letter: 'O', name: 'Outcome', question: 'What should change after the intervention?',
    prompts: 'desired training outcomes, behavioural or performance changes, impact measurement, KPIs to align with.',
    fields: [
      { key: 'o_outcomes', label: 'Desired training outcomes', type: 'textarea' },
      { key: 'o_change', label: 'Behavioural or performance changes', type: 'textarea', ph: 'What will people do differently on the job?' },
      { key: 'o_impact', label: 'Impact measurement', type: 'textarea', ph: 'Surveys, assessments, manager reviews…' },
      { key: 'o_kpis', label: 'KPIs to align with', type: 'textarea', ph: 'e.g. attrition, engagement score, customer NPS' }
    ] },
  { letter: 'P', name: 'Participants', question: 'Who are we designing this experience for?',
    prompts: 'roles, departments and seniority, participants per batch, prior training exposure, learner challenges.',
    fields: [
      { key: 'p_roles', label: 'Roles', type: 'text' },
      { key: 'p_departments', label: 'Departments', type: 'text' },
      { key: 'p_seniority', label: 'Seniority', type: 'select', options: ['Entry level', 'Middle management', 'Senior leadership', 'Mixed'] },
      { key: 'p_perBatch', label: 'Participants per batch', type: 'number' },
      { key: 'p_batches', label: 'Number of batches', type: 'number' },
      { key: 'p_prior', label: 'Prior training exposure', type: 'select', options: ['None', 'Some', 'Extensive'] },
      { key: 'p_challenges', label: 'Learner challenges', type: 'chips', options: ['Language', 'Motivation', 'Time availability', 'Confidence', 'Tech comfort', 'Other'] },
      { key: 'p_notes', label: 'Notes on participants', type: 'textarea' }
    ] },
  { letter: 'T', name: 'Time', question: 'When and how should the programme happen?',
    prompts: 'preferred dates and time slots, one-time workshop or learning journey, weekday or weekend, pre/post-training touchpoints.',
    fields: [
      { key: 't_start', label: 'Preferred start date', type: 'date' },
      { key: 't_end', label: 'Preferred end date', type: 'date' },
      { key: 't_slot', label: 'Time slot', type: 'select', options: ['Morning (9–1)', 'Afternoon (2–6)', 'Full day', 'Evening'] },
      { key: 't_format', label: 'Format', type: 'select', options: ['Learning journey', 'One-time workshop'] },
      { key: 't_days', label: 'Day preference', type: 'select', options: ['Weekday', 'Weekend', 'Either'] },
      { key: 't_touch', label: 'Pre/post-training touchpoints', type: 'textarea', ph: 'Pre-work, nudges, follow-up sessions, assessments' }
    ] },
  { letter: 'I', name: 'Infrastructure', question: 'What resources and logistics are available?',
    prompts: 'online or in-person, online platform and host, venue, projector and stationery, tech support and logistics owner.',
    fields: [
      { key: 'i_mode', label: 'Mode', type: 'select', options: ['In-person', 'Online', 'Hybrid'] },
      { key: 'i_platform', label: 'Online platform', type: 'select', options: ['Zoom', 'MS Teams', 'Google Meet', 'Other'] },
      { key: 'i_host', label: 'Platform host', type: 'select', options: ['Client', 'Grow Wings'] },
      { key: 'i_venue', label: 'Venue', type: 'select', options: ['Client office', 'Offsite / hotel', 'Arranged by us'] },
      { key: 'i_av', label: 'Projector & AV', type: 'select', options: ['Client provides', 'We bring', 'Not needed'] },
      { key: 'i_stationery', label: 'Stationery', type: 'select', options: ['Client provides', 'We bring', 'Not needed'] },
      { key: 'i_owner', label: 'Tech support & logistics owner', type: 'text', ph: 'Name, role, phone' },
      { key: 'i_notes', label: 'Infrastructure notes', type: 'textarea' }
    ] },
  { letter: 'C', name: 'Cost', question: 'What are the commercial expectations?',
    prompts: 'budget range, travel, accommodation and materials, procurement and billing guidelines, payment terms and invoicing cycles.',
    fields: [
      { key: 'c_currency', label: 'Currency', type: 'select', options: ['INR (₹)', 'USD ($)'] },
      { key: 'c_from', label: 'Budget from', type: 'number' },
      { key: 'c_to', label: 'Budget to', type: 'number' },
      { key: 'c_travel', label: 'Travel & accommodation', type: 'select', options: ['Included in fee', 'Billed at actuals', 'Not applicable'] },
      { key: 'c_materials', label: 'Materials', type: 'select', options: ['Included in fee', 'Billed separately'] },
      { key: 'c_terms', label: 'Payment terms', type: 'select', options: ['50% advance, 50% on completion', '100% advance', 'Net 30', 'Net 45', 'Milestone-based'] },
      { key: 'c_invoicing', label: 'Invoicing cycle', type: 'select', options: ['One-time', 'Per batch', 'Monthly', 'Per milestone'] },
      { key: 'c_billing', label: 'Procurement & billing guidelines', type: 'textarea', ph: 'Vendor registration, PO process, GST details, billing entity…' }
    ] }
];

/** Website contact form options (the `topic` the form sends) and how they show in the CRM. */
var WEB_TOPICS = { corporates: 'Corporates', campus: 'Campus', youngminds: 'SkillsIRL', other: 'Something else' };

/** Settings defaults. All of these can be changed in the CRM under Settings. */
var DEFAULT_SETTINGS = {
  crmUrl: '',
  leadPrefix: 'GW',
  responseMinutes: '120',
  defaultOwner: '',
  newLeadEmails: '',
  alertEmails: '',
  taskEmails: '',
  sources: 'Website, LinkedIn, Referral, Event, Cold outreach, Other',
  programmes: 'StepUp!, First Chair, SpeakUp!, The Customer Advantage, Better Together, Final Year Sprint, Placement Bootcamp, SkillsIRL'
};

var APP_NAME = 'Grow Wings CRM';
var FAVICON_URL = 'https://www.growwings.in/assets/img/ebc6bd594dc2b99c923776fd8ef47649.png';
var ROLES = ['founder', 'team', 'partner'];
var HASH_ROUNDS = 400;
var SESSION_SECONDS = 21600;          // 6 hours (CacheService maximum), refreshed on use
var MAX_FAILED_LOGINS = 8;
var LOCKOUT_SECONDS = 15 * 60;
var FORM_MIN_AGE_MS = 3000;
var FORM_MAX_AGE_MS = 2 * 24 * 3600 * 1000;
var RATE_WINDOW_SECONDS = 600;
var RATE_PER_EMAIL = 5;
var RATE_TOTAL = 40;

// ============================================================================
// 2. SHEET STRUCTURE
// ============================================================================

var SCHEMA = {
  Users: ['email', 'name', 'role', 'salt', 'hash', 'mustChange', 'pwChangedAt', 'active', 'createdAt'],
  Leads: ['id', 'createdAt', 'updatedAt', 'createdBy', 'source', 'topic', 'company', 'contactName', 'contactRole',
    'email', 'phone', 'message', 'owner', 'partners', 'stage', 'status', 'touches', 'stageEnteredAt',
    'lastContactedAt', 'contactedAt', 'alertedAt', 'dealValue', 'details', 'optic', 'opticDone', 'versions',
    'parkedFrom', 'revisitOn', 'deadReason', 'deadFrom', 'closedAt'],
  Tasks: ['id', 'leadId', 'title', 'kind', 'stage', 'dueAt', 'assignee', 'status', 'createdAt', 'doneAt', 'doneBy'],
  Activity: ['id', 'leadId', 'at', 'who', 'kind', 'text'],
  Settings: ['key', 'value']
};
var JSON_COLS = { touches: [], details: {}, optic: {}, versions: [] };

// Per-request cache: the spreadsheet is opened once and each tab read at most once.
var CTX_ = null;

function ctx_() {
  if (!CTX_) CTX_ = { ss: openSpreadsheet_(), rows: {}, heads: {}, sheets: {} };
  return CTX_;
}

function openSpreadsheet_() {
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (id) {
    try { return SpreadsheetApp.openById(id); } catch (e) { /* fall through to the bound Sheet */ }
  }
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('The CRM is not linked to its Sheet yet. Open the Sheet and run Grow Wings CRM → Set up / repair.');
  return ss;
}

/** Returns the tab, creating it or adding missing columns if needed. */
function sheet_(name) {
  var c = ctx_();
  if (c.sheets[name]) return c.sheets[name];
  var sh = c.ss.getSheetByName(name);
  if (!sh) sh = c.ss.insertSheet(name);
  var want = SCHEMA[name];
  var lastCol = Math.max(sh.getLastColumn(), 1);
  var head = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  if (head.length === 1 && head[0] === '') head = [];
  var missing = want.filter(function (h) { return head.indexOf(h) < 0; });
  if (missing.length) {
    sh.getRange(1, head.length + 1, 1, missing.length).setNumberFormat('@').setValues([missing]);
    head = head.concat(missing);
    sh.getRange(1, 1, sh.getMaxRows(), Math.max(sh.getMaxColumns(), head.length)).setNumberFormat('@');
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, head.length).setFontWeight('bold');
  }
  c.sheets[name] = sh;
  c.heads[name] = head;
  return sh;
}

/** All rows of a tab as objects (strings), each with its sheet row number in `_row`. */
function rows_(name) {
  var c = ctx_();
  if (c.rows[name]) return c.rows[name];
  var sh = sheet_(name);
  var head = c.heads[name];
  var last = sh.getLastRow();
  var out = [];
  if (last > 1) {
    var vals = sh.getRange(2, 1, last - 1, head.length).getValues();
    for (var i = 0; i < vals.length; i++) {
      var r = vals[i];
      if (r.every(function (v) { return v === '' || v === null; })) continue;
      var o = { _row: i + 2 };
      for (var j = 0; j < head.length; j++) o[head[j]] = r[j] === null || r[j] === undefined ? '' : String(r[j]);
      out.push(o);
    }
  }
  c.rows[name] = out;
  return out;
}

/** Stops cell text being read as a formula. */
function cell_(v) {
  if (v === null || v === undefined) return '';
  var s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

/** Inserts (no _row) or updates (with _row) one row. */
function write_(name, obj) {
  var sh = sheet_(name);
  var head = ctx_().heads[name];
  var row = head.map(function (h) { return cell_(obj[h]); });
  var r = obj._row || Math.max(sh.getLastRow(), 1) + 1;
  sh.getRange(r, 1, 1, head.length).setNumberFormat('@').setValues([row]);
  obj._row = r;
  delete ctx_().rows[name];
  return obj;
}

function deleteRows_(name, rowNumbers) {
  var sh = sheet_(name);
  rowNumbers.sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });
  delete ctx_().rows[name];
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function now_() { return new Date().toISOString(); }
function uid_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 12); }
function tz_() { return Session.getScriptTimeZone() || 'Asia/Kolkata'; }
function today_() { return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd'); }
function addDays_(iso, days) { return new Date(Date.parse(iso) + days * 86400000).toISOString(); }
function clip_(s, n) { s = String(s === null || s === undefined ? '' : s).trim(); return s.length > n ? s.slice(0, n) : s; }
function isEmail_(s) { return /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/.test(String(s || '').trim()); }

// ---------------------------------------------------------------- settings

function settings_() {
  var out = {};
  Object.keys(DEFAULT_SETTINGS).forEach(function (k) { out[k] = DEFAULT_SETTINGS[k]; });
  rows_('Settings').forEach(function (r) { if (r.key) out[r.key] = r.value; });
  return out;
}

function setSetting_(key, value) {
  var row = rows_('Settings').filter(function (r) { return r.key === key; })[0];
  write_('Settings', { _row: row ? row._row : null, key: key, value: value });
}

/** Comma-separated list → clean array of unique, valid emails. */
function emailList_(s) {
  var seen = {};
  return String(s || '').split(/[,;\s]+/).map(function (e) { return e.trim().toLowerCase(); })
    .filter(function (e) { if (!isEmail_(e) || seen[e]) return false; seen[e] = true; return true; });
}

function textList_(s) {
  var seen = {};
  return String(s || '').split(',').map(function (x) { return x.trim(); })
    .filter(function (x) { if (!x || seen[x.toLowerCase()]) return false; seen[x.toLowerCase()] = true; return true; });
}

// ---------------------------------------------------------------- records

function parseLead_(r) {
  var o = {};
  Object.keys(r).forEach(function (k) { o[k] = r[k]; });
  Object.keys(JSON_COLS).forEach(function (k) {
    try { o[k] = r[k] ? JSON.parse(r[k]) : JSON.parse(JSON.stringify(JSON_COLS[k])); }
    catch (e) { o[k] = JSON.parse(JSON.stringify(JSON_COLS[k])); }
  });
  return o;
}

function leads_() { return rows_('Leads').map(parseLead_); }

function findLead_(id) {
  var r = rows_('Leads').filter(function (x) { return x.id === id; })[0];
  if (!r) throw new Error('That lead no longer exists. Refresh to see the latest.');
  return parseLead_(r);
}

function saveLeadRow_(lead) {
  lead.updatedAt = now_();
  return write_('Leads', lead);
}

function findUser_(email) {
  email = String(email || '').trim().toLowerCase();
  return rows_('Users').filter(function (u) { return u.email.toLowerCase() === email; })[0] || null;
}

function stageById_(id) { return STAGES.filter(function (s) { return s.id === id; })[0] || null; }
function stageIndex_(id) { for (var i = 0; i < STAGES.length; i++) if (STAGES[i].id === id) return i; return -1; }
function stageLabel_(id) {
  var s = stageById_(id);
  if (s) return s.label;
  return id === HOLD.id ? HOLD.label : id === WON.id ? WON.label : id === DEAD.id ? DEAD.label : id;
}

/**
 * Next lead number: one more than the highest number in the Sheet or ever issued
 * (kept in Settings as lastLeadNumber), so numbers never restart or repeat,
 * even after a lead is deleted. Call inside withLock_.
 */
function nextLeadId_() {
  var s = settings_();
  var prefix = clip_(s.leadPrefix || 'GW', 8).replace(/[^A-Za-z0-9]/g, '') || 'GW';
  var max = Math.max(1000, parseInt(s.lastLeadNumber, 10) || 0);
  rows_('Leads').forEach(function (r) {
    var m = /(\d+)\s*$/.exec(r.id || '');
    if (m) max = Math.max(max, parseInt(m[1], 10));
  });
  setSetting_('lastLeadNumber', String(max + 1));
  return prefix + '-' + (max + 1);
}

function log_(leadId, who, kind, text) {
  write_('Activity', { id: uid_(), leadId: leadId, at: now_(), who: who, kind: kind, text: clip_(text, 4000) });
}

function addTask_(lead, kind, title, dueAt, assignee) {
  return write_('Tasks', {
    id: uid_(), leadId: lead ? lead.id : '', title: clip_(title, 300), kind: kind,
    stage: lead ? lead.stage : '', dueAt: dueAt, assignee: assignee || (lead ? lead.owner : ''),
    status: 'open', createdAt: now_(), doneAt: '', doneBy: ''
  });
}

/** Closes open tasks of a lead. `onlyKinds` limits it to tasks whose kind starts with one of those prefixes. */
function closeTasks_(leadId, onlyKinds) {
  rows_('Tasks').filter(function (t) {
    return t.leadId === leadId && t.status === 'open' &&
      (!onlyKinds || onlyKinds.some(function (k) { return t.kind.indexOf(k) === 0; }));
  }).forEach(function (t) {
    t.status = 'closed';
    t.doneAt = now_();
    write_('Tasks', t);
  });
}

function fill_(text, lead) {
  var who = (lead.contactName || '').split(' ')[0] || lead.company || 'the contact';
  return String(text).replace('{contact}', who);
}

/** Puts a lead into a working stage: closes its tasks, resets follow-ups and creates the stage's first task. */
function enterStage_(lead, stageId, who, firstDueAt) {
  var st = stageById_(stageId);
  if (!st) throw new Error('Unknown stage.');
  var from = lead.stage;
  closeTasks_(lead.id);
  lead.stage = stageId;
  lead.stageEnteredAt = now_();
  lead.touches = [];
  lead.status = st.statuses.length ? st.statuses[0] : '';
  lead.parkedFrom = '';
  lead.revisitOn = '';
  saveLeadRow_(lead);
  addTask_(lead, 'fu0', fill_(st.action, lead), firstDueAt || now_(), lead.owner);
  if (from && from !== stageId) {
    log_(lead.id, who, 'stage', 'Moved from ' + stageLabel_(from) + ' to ' + st.label + '. Follow-ups reset to 0.');
  }
  return lead;
}

// ============================================================================
// 3. WEB APP ENTRY POINTS
// ============================================================================

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle(APP_NAME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setFaviconUrl(FAVICON_URL);
}

/** Website contact form posts here. Always replies "ok", so bots learn nothing. */
function doPost(e) {
  try { handleWebLead_((e && e.parameter) || {}); } catch (err) { console.error('doPost: ' + err); }
  return ContentService.createTextOutput('ok').setMimeType(ContentService.MimeType.TEXT);
}

/** Returns 'created' or the reason the post was dropped (used by tests). */
function handleWebLead_(p) {
  if (String(p.website || '').trim()) return 'spam:honeypot';
  var m = /^gw\.(\d{12,14})$/.exec(String(p._k || ''));
  if (!m) return 'spam:no-key';
  var age = Date.now() - parseInt(m[1], 10);
  if (age < FORM_MIN_AGE_MS || age > FORM_MAX_AGE_MS) return 'spam:age';
  var topics = String(p.topic || '').split(',').map(function (t) { return t.trim(); })
    .filter(function (t) { return WEB_TOPICS.hasOwnProperty(t); });
  if (!topics.length) return 'spam:topic';
  var email = clip_(p.email, 200).toLowerCase();
  var name = clip_(p.name, 120);
  if (!isEmail_(email) || !name) return 'spam:fields';

  return withLock_(function () {
    var cache = CacheService.getScriptCache();
    var keyE = 'rl:e:' + email, keyAll = 'rl:all';
    var nE = parseInt(cache.get(keyE) || '0', 10), nAll = parseInt(cache.get(keyAll) || '0', 10);
    if (nE >= RATE_PER_EMAIL || nAll >= RATE_TOTAL) return 'spam:rate';
    cache.put(keyE, String(nE + 1), RATE_WINDOW_SECONDS);
    cache.put(keyAll, String(nAll + 1), RATE_WINDOW_SECONDS);

    var s = settings_();
    var owner = s.defaultOwner || (rows_('Users').filter(function (u) { return u.role === 'founder' && u.active !== 'no'; })[0] || {}).email || '';
    var details = {};
    var programme = clip_(p.program, 120);
    if (programme) details.programme = programme;
    var lead = {
      id: nextLeadId_(), createdAt: now_(), createdBy: 'website', source: 'Website',
      topic: topics.map(function (t) { return WEB_TOPICS[t]; }).join(', '),
      company: clip_(p.company, 160), contactName: name, contactRole: '',
      email: email, phone: clip_(p.phone, 40), message: clip_(p.message, 4000),
      owner: owner, partners: '', stage: '', status: '', touches: [], details: details, optic: {}, versions: []
    };
    var minutes = Math.max(5, parseInt(s.responseMinutes, 10) || 120);
    enterStage_(lead, STAGES[0].id, 'Website', new Date(Date.now() + minutes * 60000).toISOString());
    // First task of a website lead is the reply itself.
    var t = rows_('Tasks').filter(function (x) { return x.leadId === lead.id && x.status === 'open'; })[0];
    if (t) { t.title = 'Reply to website enquiry from ' + (name.split(' ')[0] || name); write_('Tasks', t); }
    log_(lead.id, 'Website', 'created', 'Website enquiry received (' + lead.topic + (programme ? ' · ' + programme : '') + ').');

    var to = emailList_(s.newLeadEmails);
    if (to.length) {
      sendMail_(to, 'New website lead: ' + (lead.company || name) + ' (' + lead.id + ')',
        '<p><b>' + esc_(name) + '</b>' + (lead.company ? ' · ' + esc_(lead.company) : '') + '</p>' +
        '<p>' + esc_(email) + (lead.phone ? ' · ' + esc_(lead.phone) : '') + '<br>Interested in: ' + esc_(lead.topic) +
        (programme ? ' · ' + esc_(programme) : '') + '</p>' +
        (lead.message ? '<blockquote style="border-left:3px solid #33999b;margin:0;padding-left:12px">' + esc_(lead.message).replace(/\n/g, '<br>') + '</blockquote>' : '') +
        '<p>Please reply within ' + minutes + ' minutes.</p>' + linkHtml_(s));
    }
    return 'created';
  });
}

// ============================================================================
// 4. LOGIN AND SESSIONS
// ============================================================================

function hex_(bytes) {
  return bytes.map(function (b) { var h = ((b < 0 ? b + 256 : b)).toString(16); return h.length === 1 ? '0' + h : h; }).join('');
}

function hash_(password, salt) {
  var h = salt + ':' + password;
  for (var i = 0; i < HASH_ROUNDS; i++) {
    h = hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + ':' + salt + ':' + password, Utilities.Charset.UTF_8));
  }
  return h;
}

function tempPassword_() {
  var chars = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  var raw = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  var out = '';
  for (var i = 0; i < 12; i++) out += chars[parseInt(raw.substr(i * 2, 2), 16) % chars.length];
  return out;
}

function setPassword_(user, password, mustChange) {
  user.salt = Utilities.getUuid();
  user.hash = hash_(password, user.salt);
  user.mustChange = mustChange ? 'yes' : 'no';
  user.pwChangedAt = now_();
  write_('Users', user);
}

function newSession_(email) {
  var token = Utilities.getUuid() + Utilities.getUuid();
  CacheService.getScriptCache().put('s:' + token, JSON.stringify({ email: email, at: Date.now() }), SESSION_SECONDS);
  return token;
}

/** Checks the session token and role. Throws "AUTH: …" when the user must sign in again. */
function auth_(token, roles, allowMustChange) {
  if (!token) throw new Error('AUTH: Please sign in.');
  var cache = CacheService.getScriptCache();
  var raw = cache.get('s:' + token);
  if (!raw) throw new Error('AUTH: Your session has ended. Please sign in again.');
  var s = JSON.parse(raw);
  var u = findUser_(s.email);
  if (!u || u.active === 'no') throw new Error('AUTH: This login is no longer active.');
  if (u.pwChangedAt && Date.parse(u.pwChangedAt) > s.at) throw new Error('AUTH: Your password was changed. Please sign in again.');
  if (u.mustChange === 'yes' && !allowMustChange) throw new Error('AUTH: Please set a new password first.');
  if (roles && roles.indexOf(u.role) < 0) throw new Error('You don’t have access to do that.');
  cache.put('s:' + token, raw, SESSION_SECONDS);
  return u;
}

function login(email, password) {
  email = clip_(email, 200).toLowerCase();
  password = String(password || '');
  var cache = CacheService.getScriptCache();
  if (cache.get('lock:' + email)) throw new Error('Too many attempts. Try again in 15 minutes.');
  var u = findUser_(email);
  if (!u || u.active === 'no' || !u.salt || hash_(password, u.salt) !== u.hash) {
    var n = parseInt(cache.get('fail:' + email) || '0', 10) + 1;
    if (n >= MAX_FAILED_LOGINS) {
      cache.put('lock:' + email, '1', LOCKOUT_SECONDS);
      cache.remove('fail:' + email);
    } else {
      cache.put('fail:' + email, String(n), LOCKOUT_SECONDS);
    }
    throw new Error('That email and password don’t match.');
  }
  cache.remove('fail:' + email);
  var token = newSession_(u.email);
  if (u.mustChange === 'yes') return { token: token, mustChange: true, name: u.name };
  return { token: token, mustChange: false, data: data_(u) };
}

function changePassword(token, newPassword) {
  var u = auth_(token, null, true);
  newPassword = String(newPassword || '');
  if (newPassword.length < 8) throw new Error('Use at least 8 characters.');
  if (u.salt && hash_(newPassword, u.salt) === u.hash) throw new Error('Choose a password different from the current one.');
  return withLock_(function () {
    u = findUser_(u.email);
    setPassword_(u, newPassword, false);
    Utilities.sleep(5); // the new session must start after pwChangedAt
    var t = newSession_(u.email);
    return { token: t, data: data_(u) };
  });
}

function logout(token) {
  if (token) CacheService.getScriptCache().remove('s:' + token);
  return true;
}

// ============================================================================
// 5. DATA FOR THE APP
// ============================================================================

function canSee_(u, lead) {
  if (u.role !== 'partner') return true;
  return emailList_(lead.partners).indexOf(u.email.toLowerCase()) >= 0;
}

function data_(u) {
  var s = settings_();
  var leads = leads_().filter(function (l) { return canSee_(u, l); });
  var ids = {};
  leads.forEach(function (l) { ids[l.id] = true; delete l._row; });
  var tasks = rows_('Tasks').filter(function (t) {
    return t.status !== 'closed' || ids[t.leadId];
  }).filter(function (t) {
    return u.role !== 'partner' || ids[t.leadId] || t.assignee.toLowerCase() === u.email.toLowerCase();
  }).map(strip_);
  var activity = rows_('Activity').filter(function (a) { return ids[a.leadId]; }).map(strip_);
  var users = rows_('Users').map(function (x) { return { email: x.email, name: x.name, role: x.role, active: x.active !== 'no' }; });
  var shared = {
    leadPrefix: s.leadPrefix, responseMinutes: s.responseMinutes,
    sources: textList_(s.sources), programmes: textList_(s.programmes), crmUrl: s.crmUrl
  };
  if (u.role === 'founder') {
    shared.defaultOwner = s.defaultOwner;
    shared.newLeadEmails = emailList_(s.newLeadEmails);
    shared.alertEmails = emailList_(s.alertEmails);
    shared.taskEmails = emailList_(s.taskEmails);
  }
  return {
    me: { email: u.email, name: u.name, role: u.role },
    config: { stages: STAGES, hold: HOLD, won: WON, dead: DEAD, optic: OPTIC, gaps: FOLLOW_UP_GAPS_DAYS, topics: WEB_TOPICS, timeZone: tz_() },
    settings: shared, users: users, leads: leads, tasks: tasks, activity: activity, serverNow: now_()
  };
}

function strip_(r) { var o = {}; Object.keys(r).forEach(function (k) { if (k !== '_row') o[k] = r[k]; }); return o; }

function getData(token) { return data_(auth_(token)); }

// ============================================================================
// 6. LEADS
// ============================================================================

var LEAD_EDITABLE = ['company', 'contactName', 'contactRole', 'email', 'phone', 'source', 'owner', 'dealValue', 'status', 'message'];

function saveLead(token, input) {
  var u = auth_(token, ['founder', 'team']);
  input = input || {};
  return withLock_(function () {
    var lead;
    if (input.id) {
      lead = findLead_(input.id);
    } else {
      if (!clip_(input.company, 160) && !clip_(input.contactName, 120)) throw new Error('Add a company or a contact name.');
      lead = { id: nextLeadId_(), createdAt: now_(), createdBy: u.email, source: 'Other', topic: '', touches: [], details: {}, optic: {}, versions: [], stage: '' };
    }
    LEAD_EDITABLE.forEach(function (k) {
      if (input[k] !== undefined) lead[k] = clip_(input[k], k === 'message' ? 4000 : 200);
    });
    if (lead.email && !isEmail_(lead.email)) throw new Error('That email address doesn’t look right.');
    if (input.owner !== undefined && lead.owner && !findUser_(lead.owner)) throw new Error('Pick an owner from the team.');
    if (input.details && typeof input.details === 'object') {
      Object.keys(input.details).forEach(function (k) { lead.details[clip_(k, 40)] = clip_(input.details[k], 2000); });
    }
    if (input.partners !== undefined && u.role === 'founder') lead.partners = emailList_(input.partners).join(', ');
    if (input.status !== undefined) {
      var st = stageById_(lead.stage);
      if (st && st.statuses.length && st.statuses.indexOf(lead.status) < 0) lead.status = st.statuses[0];
      if (lead.status && lead.status !== (st && st.statuses[0]) && !lead.contactedAt) lead.contactedAt = now_();
    }
    if (!input.id) {
      if (!lead.owner) lead.owner = u.email;
      var start = STAGES[0].id;
      if (input.stage && u.role === 'founder' && stageById_(input.stage)) start = input.stage;
      enterStage_(lead, start, u.name || u.email);
      log_(lead.id, u.name || u.email, 'created', 'Lead created at ' + stageLabel_(start) + '.');
    } else {
      saveLeadRow_(lead);
      if (input.status !== undefined) log_(lead.id, u.name || u.email, 'status', 'Status set to ' + lead.status + '.');
    }
    return { id: lead.id, data: data_(u) };
  });
}

/** Records an outreach attempt (Initial, F1, F2 or F3) in the current stage. */
function logFollowUp(token, leadId, note) {
  var u = auth_(token, ['founder', 'team']);
  return withLock_(function () {
    var lead = findLead_(leadId);
    var st = stageById_(lead.stage);
    if (!st) throw new Error('Follow-ups are only logged on leads in a working stage.');
    var n = lead.touches.length;
    if (n >= 4) throw new Error('All three follow-ups are used. Move the lead on or to Ping later.');
    var t = now_();
    lead.touches.push(t);
    lead.lastContactedAt = t;
    if (!lead.contactedAt) lead.contactedAt = t;
    if (n === 0 && st.firstTouchStatus && lead.status === st.statuses[0]) lead.status = st.firstTouchStatus;
    saveLeadRow_(lead);
    closeTasks_(lead.id, ['fu', 'decide']);
    if (n < 3) {
      addTask_(lead, 'fu' + (n + 1), 'Follow-up ' + (n + 1) + ': ' + fill_(st.followUp, lead), addDays_(t, FOLLOW_UP_GAPS_DAYS[n]), lead.owner);
    } else {
      addTask_(lead, 'decide', 'No reply after 3 follow-ups: move ' + (lead.company || lead.contactName) + ' on or to Ping later', t, lead.owner);
    }
    log_(lead.id, u.name || u.email, 'followup', (n === 0 ? 'Initial outreach' : 'Follow-up ' + n) + ' done.' + (note ? ' ' + clip_(note, 1000) : ''));
    return data_(u);
  });
}

/** Moves a lead: to a stage, to Ping later (needs revisitOn), to Lost (needs reason) or to Signed. */
function moveStage(token, leadId, to, extra) {
  var u = auth_(token, ['founder', 'team']);
  extra = extra || {};
  return withLock_(function () {
    var lead = findLead_(leadId);
    moveLead_(lead, to, extra, u);
    return data_(u);
  });
}

function moveLead_(lead, to, extra, u) {
  var who = u ? (u.name || u.email) : 'CRM';
  var founder = !u || u.role === 'founder';
  var from = lead.stage;
  if (to === from) return lead;
  var workFrom = from === HOLD.id ? lead.parkedFrom : from;

  if (to === HOLD.id) {
    if (!stageById_(from)) throw new Error('Only leads in a working stage can go to Ping later.');
    var d = String(extra.revisitOn || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error('Pick a revisit date for Ping later.');
    if (d < today_()) throw new Error('The revisit date must be today or later.');
    closeTasks_(lead.id);
    lead.parkedFrom = from;
    lead.revisitOn = d;
    lead.stage = HOLD.id;
    if (!lead.contactedAt) lead.contactedAt = now_();
    saveLeadRow_(lead);
    log_(lead.id, who, 'stage', 'Moved to Ping later from ' + stageLabel_(from) + '. Revisit on ' + d + '.' + (extra.note ? ' ' + clip_(extra.note, 500) : ''));
    return lead;
  }
  if (to === DEAD.id) {
    if (from === DEAD.id || from === WON.id) throw new Error('This lead is already closed.');
    var reason = clip_(extra.reason, 500);
    if (!reason) throw new Error('Add a reason for marking the lead lost.');
    closeTasks_(lead.id);
    lead.deadFrom = workFrom;
    lead.deadReason = reason;
    lead.stage = DEAD.id;
    lead.closedAt = now_();
    lead.parkedFrom = '';
    lead.revisitOn = '';
    saveLeadRow_(lead);
    log_(lead.id, who, 'stage', 'Marked lost (was ' + stageLabel_(workFrom) + '): ' + reason);
    return lead;
  }
  if (to === WON.id) {
    if (!founder && from !== STAGES[STAGES.length - 1].id) throw new Error('A lead is signed from the last stage, ' + STAGES[STAGES.length - 1].label + '.');
    closeTasks_(lead.id);
    lead.stage = WON.id;
    lead.status = 'Signed';
    lead.closedAt = now_();
    saveLeadRow_(lead);
    log_(lead.id, who, 'stage', 'Signed. Deal won' + (lead.details.finalValue ? ' at ₹' + lead.details.finalValue : '') + '.');
    return lead;
  }
  var target = stageById_(to);
  if (!target) throw new Error('Unknown stage.');
  if (from === DEAD.id) throw new Error('Revive the lead first.');
  if (from === WON.id && !founder) throw new Error('Only a founder can reopen a signed deal.');
  if (!founder) {
    var ok = from === HOLD.id ? to === lead.parkedFrom : stageIndex_(to) === stageIndex_(from) + 1;
    if (!ok) throw new Error(from === HOLD.id
      ? 'From Ping later, a lead goes back to ' + stageLabel_(lead.parkedFrom) + '.'
      : 'Leads move one stage at a time. Next is ' + (STAGES[stageIndex_(from) + 1] || {}).label + '.');
  }
  if (!lead.contactedAt) lead.contactedAt = now_();
  enterStage_(lead, to, who);
  return lead;
}

/** Brings a lost lead back into the pipeline. Team: to the stage it was lost from. Founder: any stage. */
function reviveLead(token, leadId, stageId) {
  var u = auth_(token, ['founder', 'team']);
  return withLock_(function () {
    var lead = findLead_(leadId);
    if (lead.stage !== DEAD.id) throw new Error('Only lost leads can be revived.');
    var to = u.role === 'founder' && stageById_(stageId) ? stageId : (stageById_(lead.deadFrom) ? lead.deadFrom : STAGES[0].id);
    lead.deadReason = '';
    lead.closedAt = '';
    lead.stage = '';
    enterStage_(lead, to, u.name || u.email);
    log_(lead.id, u.name || u.email, 'stage', 'Revived into ' + stageLabel_(to) + '.');
    return data_(u);
  });
}

/** Saves the OPTIC document. done = true moves the lead from Discovery to Proposal. */
function saveOptic(token, leadId, optic, done) {
  var u = auth_(token, ['founder', 'team']);
  return withLock_(function () {
    var lead = findLead_(leadId);
    var clean = {};
    OPTIC.forEach(function (sec) {
      sec.fields.forEach(function (f) {
        var v = optic ? optic[f.key] : '';
        if (f.type === 'chips') clean[f.key] = (Array.isArray(v) ? v : []).filter(function (x) { return f.options.indexOf(x) >= 0; });
        else clean[f.key] = clip_(v, 4000);
      });
    });
    lead.optic = clean;
    if (done) {
      var missing = OPTIC.filter(function (sec) {
        return !sec.fields.some(function (f) { var v = clean[f.key]; return Array.isArray(v) ? v.length : !!v; });
      }).map(function (sec) { return sec.name; });
      if (missing.length) throw new Error('Discovery is never half done. Still empty: ' + missing.join(', ') + '.');
      lead.opticDone = 'yes';
    }
    saveLeadRow_(lead);
    log_(lead.id, u.name || u.email, 'optic', done ? 'OPTIC document completed.' : 'OPTIC draft saved.');
    if (done && lead.stage === 'discovery') moveLead_(lead, 'proposal', {}, { role: 'founder', name: u.name, email: u.email });
    return data_(u);
  });
}

/** Adds a proposal version (value, Canva link, what changed). The latest is the current proposal value. */
function addVersion(token, leadId, v) {
  var u = auth_(token, ['founder', 'team']);
  v = v || {};
  return withLock_(function () {
    var lead = findLead_(leadId);
    var value = clip_(v.value, 30).replace(/[^\d.]/g, '');
    if (!value) throw new Error('Add the revised commercial.');
    var n = lead.versions.length + 1;
    lead.versions.push({ n: n, value: value, canva: clip_(v.canva, 500), note: clip_(v.note, 500), at: now_(), by: u.name || u.email });
    lead.details.proposalValue = value;
    if (v.canva) lead.details.canva = clip_(v.canva, 500);
    lead.dealValue = value;
    saveLeadRow_(lead);
    log_(lead.id, u.name || u.email, 'version', 'Added proposal v' + n + ' (₹' + value + ').');
    return data_(u);
  });
}

function addNote(token, leadId, text) {
  var u = auth_(token);
  text = clip_(text, 4000);
  if (!text) throw new Error('Write a note first.');
  return withLock_(function () {
    var lead = findLead_(leadId);
    if (!canSee_(u, lead)) throw new Error('You don’t have access to that lead.');
    log_(lead.id, u.name || u.email, 'note', text);
    return data_(u);
  });
}

function deleteLead(token, leadId) {
  var u = auth_(token, ['founder']);
  return withLock_(function () {
    var lead = findLead_(leadId);
    deleteRows_('Leads', [lead._row]);
    deleteRows_('Tasks', rows_('Tasks').filter(function (t) { return t.leadId === leadId; }).map(function (t) { return t._row; }));
    deleteRows_('Activity', rows_('Activity').filter(function (a) { return a.leadId === leadId; }).map(function (a) { return a._row; }));
    return data_(u);
  });
}

// ============================================================================
// 7. TASKS
// ============================================================================

function addTask(token, t) {
  var u = auth_(token, ['founder', 'team']);
  t = t || {};
  var title = clip_(t.title, 300);
  if (!title) throw new Error('Give the task a name.');
  var due = Date.parse(t.dueAt);
  if (isNaN(due)) throw new Error('Pick a due date.');
  return withLock_(function () {
    var lead = t.leadId ? findLead_(t.leadId) : null;
    var assignee = clip_(t.assignee, 200) || u.email;
    if (!findUser_(assignee)) throw new Error('Pick someone from the team.');
    addTask_(lead, 'manual', title, new Date(due).toISOString(), assignee);
    if (lead) log_(lead.id, u.name || u.email, 'task', 'Task added: ' + title);
    return data_(u);
  });
}

/** Ticks a task done, or reopens it. */
function toggleTask(token, taskId) {
  var u = auth_(token);
  return withLock_(function () {
    var t = rows_('Tasks').filter(function (x) { return x.id === taskId; })[0];
    if (!t) throw new Error('That task no longer exists.');
    if (u.role === 'partner' && t.assignee.toLowerCase() !== u.email.toLowerCase()) throw new Error('You can only tick your own tasks.');
    if (t.status === 'closed') throw new Error('This task was closed when the lead moved on.');
    var done = t.status !== 'done';
    t.status = done ? 'done' : 'open';
    t.doneAt = done ? now_() : '';
    t.doneBy = done ? u.email : '';
    write_('Tasks', t);
    if (t.leadId) log_(t.leadId, u.name || u.email, 'task', (done ? 'Done: ' : 'Reopened: ') + t.title);
    return data_(u);
  });
}

// ============================================================================
// 8. TEAM AND SETTINGS (founder only)
// ============================================================================

/** Adds or updates a login. A new login gets a temporary password, returned once. */
function saveUser(token, input) {
  var u = auth_(token, ['founder']);
  input = input || {};
  var email = clip_(input.email, 200).toLowerCase();
  if (!isEmail_(email)) throw new Error('Enter a valid email address.');
  var role = ROLES.indexOf(input.role) >= 0 ? input.role : 'team';
  return withLock_(function () {
    var user = findUser_(email);
    var temp = '';
    var active = input.active === false ? 'no' : 'yes';
    if (user && user.role === 'founder' && (role !== 'founder' || active === 'no')) {
      var founders = rows_('Users').filter(function (x) { return x.role === 'founder' && x.active !== 'no'; });
      if (founders.length <= 1) throw new Error('Keep at least one active founder.');
    }
    if (!user) {
      user = { email: email, createdAt: now_() };
      temp = tempPassword_();
      user.name = clip_(input.name, 80) || email.split('@')[0];
      user.role = role;
      user.active = active;
      setPassword_(user, temp, true);
    } else {
      user.name = clip_(input.name, 80) || user.name;
      user.role = role;
      user.active = active;
      write_('Users', user);
    }
    return { tempPassword: temp, email: email, data: data_(u) };
  });
}

function resetUserPassword(token, email) {
  var u = auth_(token, ['founder']);
  return withLock_(function () {
    var user = findUser_(email);
    if (!user) throw new Error('No login with that email.');
    var temp = tempPassword_();
    setPassword_(user, temp, true);
    return { tempPassword: temp, email: user.email, data: data_(u) };
  });
}

function saveSettings(token, input) {
  var u = auth_(token, ['founder']);
  input = input || {};
  return withLock_(function () {
    if (input.crmUrl !== undefined) {
      var url = clip_(input.crmUrl, 300);
      if (url && !/^https:\/\/script\.google\.com\/.+\/exec$/.test(url)) throw new Error('The CRM link should start with https://script.google.com/ and end with /exec.');
      setSetting_('crmUrl', url);
    }
    if (input.leadPrefix !== undefined) {
      var px = clip_(input.leadPrefix, 8).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      if (!px) throw new Error('The lead prefix needs at least one letter.');
      setSetting_('leadPrefix', px);
    }
    if (input.responseMinutes !== undefined) {
      var m = parseInt(input.responseMinutes, 10);
      if (!(m >= 5 && m <= 10080)) throw new Error('Response time must be between 5 minutes and 7 days.');
      setSetting_('responseMinutes', String(m));
    }
    if (input.defaultOwner !== undefined) {
      if (input.defaultOwner && !findUser_(input.defaultOwner)) throw new Error('Pick the default owner from the team.');
      setSetting_('defaultOwner', clip_(input.defaultOwner, 200).toLowerCase());
    }
    ['newLeadEmails', 'alertEmails', 'taskEmails'].forEach(function (k) {
      if (input[k] !== undefined) setSetting_(k, emailList_([].concat(input[k]).join(',')).join(', '));
    });
    ['sources', 'programmes'].forEach(function (k) {
      if (input[k] !== undefined) setSetting_(k, textList_([].concat(input[k]).join(',')).join(', '));
    });
    return data_(u);
  });
}

// ============================================================================
// 9. TIMERS (installed by Set up / repair)
// ============================================================================

/** Every 15 minutes: late-reply alerts and Ping later revisits. Safe to run twice. */
function timerTick(e) {
  if (!e || !e.triggerUid) return 'Runs from its timer only.';
  return runTimer_();
}

function runTimer_() {
  return withLock_(function () {
    var s = settings_();
    var minutes = Math.max(5, parseInt(s.responseMinutes, 10) || 120);
    var cutoff = Date.now() - minutes * 60000;
    var late = leads_().filter(function (l) {
      return l.createdBy === 'website' && !l.contactedAt && !l.alertedAt && stageById_(l.stage) && Date.parse(l.createdAt) < cutoff;
    });
    var to = emailList_(s.alertEmails);
    late.forEach(function (l) {
      l.alertedAt = now_();
      saveLeadRow_(l);
      log_(l.id, 'CRM', 'alert', 'Not contacted within ' + minutes + ' minutes. Alert sent.');
    });
    if (late.length && to.length) {
      sendMail_(to, late.length === 1 ? 'Late reply: ' + (late[0].company || late[0].contactName) + ' (' + late[0].id + ')' : late.length + ' website leads are waiting for a reply',
        '<p>These website leads haven’t been contacted within ' + minutes + ' minutes:</p><ul>' +
        late.map(function (l) {
          return '<li><b>' + esc_(l.company || l.contactName) + '</b> (' + esc_(l.id) + ') · ' + esc_(l.contactName) + ' · ' + esc_(l.email) +
            ' · owner ' + esc_(l.owner || 'none') + '</li>';
        }).join('') + '</ul>' + linkHtml_(s));
    }
    var today = today_();
    var revived = 0;
    leads_().filter(function (l) { return l.stage === HOLD.id && l.revisitOn && l.revisitOn <= today; }).forEach(function (l) {
      var back = stageById_(l.parkedFrom) ? l.parkedFrom : STAGES[0].id;
      l.parkedFrom = '';
      l.revisitOn = '';
      l.stage = '';
      enterStage_(l, back, 'CRM');
      var t = rows_('Tasks').filter(function (x) { return x.leadId === l.id && x.status === 'open'; })[0];
      if (t) { t.title = 'Revisit: ' + t.title; write_('Tasks', t); }
      log_(l.id, 'CRM', 'stage', 'Revisit date reached. Back in ' + stageLabel_(back) + ' with a fresh follow-up count.');
      revived++;
    });
    return { alerted: late.length, revisited: revived };
  });
}

/** Daily at 9am: each person's due and overdue tasks, plus a team summary to the task-email list. */
function dailyDigest(e) {
  if (!e || !e.triggerUid) return 'Runs from its timer only.';
  return runDigest_();
}

function runDigest_() {
  var s = settings_();
  var endToday = Date.parse(today_() + 'T23:59:59' + offset_());
  var open = rows_('Tasks').filter(function (t) { return t.status === 'open' && Date.parse(t.dueAt) <= endToday; });
  if (!open.length) return 0;
  var leads = {};
  leads_().forEach(function (l) { leads[l.id] = l; });
  var line = function (t) {
    var l = leads[t.leadId];
    var late = Date.parse(t.dueAt) < Date.parse(today_() + 'T00:00:00' + offset_());
    return '<li>' + (late ? '<b style="color:#b42318">Overdue</b> · ' : '') + esc_(t.title) + (l ? ' · ' + esc_(l.company || l.contactName) + ' (' + esc_(l.id) + ')' : '') + '</li>';
  };
  var byPerson = {};
  open.forEach(function (t) { var k = (t.assignee || '').toLowerCase(); (byPerson[k] = byPerson[k] || []).push(t); });
  var sent = 0;
  Object.keys(byPerson).forEach(function (email) {
    if (!isEmail_(email)) return;
    sendMail_([email], 'Your CRM tasks for today (' + byPerson[email].length + ')', '<ul>' + byPerson[email].map(line).join('') + '</ul>' + linkHtml_(s));
    sent++;
  });
  var team = emailList_(s.taskEmails);
  if (team.length) {
    sendMail_(team, 'Team tasks due today: ' + open.length, Object.keys(byPerson).map(function (email) {
      var u = findUser_(email);
      return '<h3 style="margin:16px 0 4px">' + esc_(u ? u.name : email || 'Unassigned') + '</h3><ul>' + byPerson[email].map(line).join('') + '</ul>';
    }).join('') + linkHtml_(s));
    sent++;
  }
  return sent;
}

function offset_() {
  var z = Utilities.formatDate(new Date(), tz_(), 'XXX');
  return z === 'Z' ? '+00:00' : z;
}

// ---------------------------------------------------------------- email

function esc_(s) {
  return String(s === null || s === undefined ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function linkHtml_(s) {
  var url = s.crmUrl || '';
  return url ? '<p><a href="' + esc_(url) + '" style="background:#254664;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:700">Open the CRM</a></p>' : '';
}

function sendMail_(to, subject, html) {
  try {
    MailApp.sendEmail({ to: to.join(','), subject: subject, name: APP_NAME,
      htmlBody: '<div style="font-family:Calibri,Segoe UI,sans-serif;font-size:15px;color:#1f2a2a">' + html + '</div>' });
  } catch (err) {
    console.error('Email failed: ' + err);
  }
}

// ============================================================================
// 10. SHEET MENU (runs only from the Sheet, never from the browser)
// ============================================================================

function onOpen() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (ss) PropertiesService.getScriptProperties().setProperty('SHEET_ID', ss.getId());
  } catch (e) { /* simple trigger without permission: Set up / repair saves it instead */ }
  SpreadsheetApp.getUi().createMenu('Grow Wings CRM')
    .addItem('Set up / repair', 'setupRepair')
    .addItem('Show CRM link', 'showCrmLink')
    .addItem('Reset founder password', 'resetFounderPassword')
    .addToUi();
}

function fromSheetOnly_() {
  var email = '';
  try { email = Session.getActiveUser().getEmail(); } catch (e) { email = ''; }
  if (!email) throw new Error('Run this from the Sheet menu: Grow Wings CRM.');
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Run this from the Sheet menu: Grow Wings CRM.');
  PropertiesService.getScriptProperties().setProperty('SHEET_ID', ss.getId());
  CTX_ = null;
  return email;
}

function setupRepair() {
  var email = fromSheetOnly_().toLowerCase();
  var ui = SpreadsheetApp.getUi();
  var lines = [];
  withLock_(function () {
    Object.keys(SCHEMA).forEach(function (name) {
      var sh = sheet_(name);
      sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).setNumberFormat('@');
    });
    var blank = ctx_().ss.getSheetByName('Sheet1');
    if (blank && blank.getLastRow() === 0 && ctx_().ss.getSheets().length > 1) ctx_().ss.deleteSheet(blank);
    var have = {};
    rows_('Settings').forEach(function (r) { have[r.key] = true; });
    Object.keys(DEFAULT_SETTINGS).forEach(function (k) {
      if (!have[k]) {
        var v = DEFAULT_SETTINGS[k];
        if (k === 'newLeadEmails' || k === 'alertEmails' || k === 'defaultOwner') v = email;
        setSetting_(k, v);
      }
    });
    lines.push('Tabs and settings are ready.');
    var founders = rows_('Users').filter(function (u) { return u.role === 'founder' && u.active !== 'no'; });
    if (!founders.length) {
      var user = findUser_(email) || { email: email, createdAt: now_() };
      user.name = user.name || email.split('@')[0];
      user.role = 'founder';
      user.active = 'yes';
      var temp = tempPassword_();
      setPassword_(user, temp, true);
      lines.push('Founder login created.\n\nEmail: ' + email + '\nTemporary password: ' + temp + '\n\nWrite this down now. You will choose your own password the first time you sign in.');
    } else {
      lines.push('Founder login already exists (' + founders.map(function (f) { return f.email; }).join(', ') + ').');
    }
  });
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (['timerTick', 'dailyDigest'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('timerTick').timeBased().everyMinutes(15).create();
  ScriptApp.newTrigger('dailyDigest').timeBased().everyDays(1).atHour(9).create();
  lines.push('Timers are on: late-reply check every 15 minutes, task email daily at 9am.');
  ui.alert('Grow Wings CRM', lines.join('\n\n'), ui.ButtonSet.OK);
}

function showCrmLink() {
  fromSheetOnly_();
  var s = settings_();
  var ss = ctx_().ss;
  SpreadsheetApp.getUi().alert('Grow Wings CRM',
    (s.crmUrl ? 'CRM link:\n' + s.crmUrl : 'No CRM link saved yet. Deploy the web app, then paste its link into the Settings tab (key: crmUrl) or into Settings in the CRM.') +
    '\n\nThe CRM reads from this Sheet:\n' + ss.getName() + '\n' + ss.getUrl(),
    SpreadsheetApp.getUi().ButtonSet.OK);
}

function resetFounderPassword() {
  var email = fromSheetOnly_().toLowerCase();
  var ui = SpreadsheetApp.getUi();
  var msg = withLock_(function () {
    var user = findUser_(email);
    if (!user || user.role !== 'founder') {
      var f = rows_('Users').filter(function (u) { return u.role === 'founder'; })[0];
      if (!f) return 'No founder login yet. Run Set up / repair first.';
      user = f;
    }
    var temp = tempPassword_();
    user.active = 'yes';
    setPassword_(user, temp, true);
    return 'New temporary password for ' + user.email + ':\n\n' + temp + '\n\nOlder sessions are signed out. You will choose a new password when you sign in.';
  });
  ui.alert('Grow Wings CRM', msg, ui.ButtonSet.OK);
}
