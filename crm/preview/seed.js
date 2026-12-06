/*
 * Preview only: fills the fake Sheet with sample leads, then stands in for
 * google.script.run so Index.html runs in a normal browser without Google.
 * Demo logins: founder@ / team@ / partner@demo.growwings.in, password Preview-<role>1
 */
(function () {
  'use strict';
  var DAY = 86400000;
  FAKE.activeUser = 'founder@demo.growwings.in';
  var alertBox = null;
  setupRepair();
  FAKE.activeUser = '';
  FAKE.webContext = true;
  FAKE.props.SHEET_ID = 'bound-sheet';

  function fresh() { CTX_ = null; }
  function user(email, name, role, pw) {
    fresh();
    var u = findUser_(email) || { email: email, createdAt: now_() };
    u.name = name; u.role = role; u.active = 'yes';
    setPassword_(u, pw, false);
  }
  user('founder@demo.growwings.in', 'Shar', 'founder', 'Preview-founder1');
  user('team@demo.growwings.in', 'Kabir', 'team', 'Preview-team1');
  user('ananya@demo.growwings.in', 'Ananya', 'team', 'Preview-ananya1');
  user('partner@demo.growwings.in', 'Prof. Kulkarni', 'partner', 'Preview-partner1');
  fresh();
  setSetting_('crmUrl', 'https://script.google.com/macros/s/PREVIEW/exec');
  setSetting_('alertEmails', 'founder@demo.growwings.in, ops@growwings.in');
  setSetting_('taskEmails', 'ops@growwings.in');

  fresh();
  var tok = login('founder@demo.growwings.in', 'Preview-founder1').token;
  function call(fn) { fresh(); return this[fn].apply(null, [tok].concat([].slice.call(arguments, 1))); }
  call = call.bind(window);
  function shift(id, days) {
    var ms = days * DAY;
    var back = function (s) { return s ? new Date(Date.parse(s) - ms).toISOString() : s; };
    fresh();
    var l = findLead_(id);
    l.createdAt = back(l.createdAt); l.stageEnteredAt = back(l.stageEnteredAt); l.lastContactedAt = back(l.lastContactedAt); l.contactedAt = back(l.contactedAt);
    l.touches = l.touches.map(back);
    (l.versions || []).forEach(function (v) { v.at = back(v.at); });
    write_('Leads', l);
    rows_('Tasks').filter(function (t) { return t.leadId === id; }).forEach(function (t) { t.dueAt = back(t.dueAt); t.createdAt = back(t.createdAt); if (t.doneAt) t.doneAt = back(t.doneAt); write_('Tasks', t); });
    rows_('Activity').filter(function (a) { return a.leadId === id; }).forEach(function (a) { a.at = back(a.at); write_('Activity', a); });
  }
  function day(n) { return isoDay_(Date.now() + n * DAY); }
  function isoDay_(t) { var d = new Date(t); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function make(o, stageId, touches, ago) {
    var id = call('saveLead', Object.assign({ stage: stageId }, o)).id;
    for (var i = 0; i < (touches || 0); i++) call('logFollowUp', id, '');
    if (ago) shift(id, ago);
    return id;
  }

  make({ company: 'Northwind Logistics', contactName: 'Priya Menon', contactRole: 'HR Head', email: 'priya.m@northwind.in', phone: '+91 98200 11223', source: 'LinkedIn', owner: 'founder@demo.growwings.in', details: { programme: 'StepUp!' } }, 'email', 2, 1);
  var sun = make({ company: 'Sunrise Hospitals', contactName: 'Dr Anil Rao', contactRole: 'Medical Director', email: 'anil.rao@sunrise.org', source: 'Referral', owner: 'team@demo.growwings.in' }, 'email', 3, 0);
  call('saveLead', { id: sun, status: 'Awaiting reply' });

  // A website enquiry that nobody has answered yet (and is now late).
  fresh();
  handleWebLead_({ name: 'Meera Shah', email: 'meera@crestline.co', company: 'Crestline Bank', phone: '+91 99300 44556', topic: 'corporates', program: 'SpeakUp!', message: 'We have 60 client-facing staff who need to sound more confident on calls. Can we talk this week?', _k: 'gw.' + (Date.now() - 60000) });
  fresh();
  var crest = rows_('Leads').filter(function (r) { return r.email === 'meera@crestline.co'; })[0].id;
  shift(crest, 0.15);
  fresh(); runTimer_();
  fresh();
  handleWebLead_({ name: 'Rohan Gupta', email: 'rohan@kiit.ac.in', company: 'KIIT Placement Cell', topic: 'campus', message: 'Looking for a placement bootcamp for 300 final-year students.', _k: 'gw.' + (Date.now() - 60000) });

  var vx = make({ company: 'Vertex Pharma', contactName: 'Rahul Iyer', contactRole: 'Head of Talent', email: 'rahul.iyer@vertexpharma.in', phone: '+91 98111 22334', source: 'Event', owner: 'founder@demo.growwings.in', details: { nextAction: 'Call back Mon 11am' } }, 'call', 4, 3);
  call('saveLead', { id: vx, status: 'Attempted' });
  var bw = make({ company: 'Bluewave Retail', contactName: 'Sana Kapoor', contactRole: 'CHRO', email: 'sana@bluewave.in', source: 'Referral', owner: 'ananya@demo.growwings.in', details: { nextAction: 'Share agenda' } }, 'call', 2, 0.5);
  call('saveLead', { id: bw, status: 'Follow-up required' });

  var orbit = make({ company: 'Orbit Tech', contactName: 'Kunal Desai', contactRole: 'VP L&D', email: 'kunal@orbittech.io', source: 'Referral', owner: 'founder@demo.growwings.in', dealValue: '500000', details: { decisionMaker: 'CHRO', callOn: day(2), budget: '₹5L+', timeline: 'Jan 2027' } }, 'discovery', 1, 0);
  call('saveOptic', orbit, { o_outcomes: 'Managers run structured 1:1s and give feedback without escalating.', p_roles: 'First-time managers', p_departments: 'Engineering, Sales', p_seniority: 'Middle management', p_perBatch: '25', p_batches: '4', p_challenges: ['Confidence', 'Time availability'], t_start: day(40), t_format: 'Learning journey' }, false);
  make({ company: 'Greenfield Foods', contactName: 'Lata Nair', contactRole: 'HR Partner', email: 'lata@greenfield.in', source: 'Website', owner: 'team@demo.growwings.in', dealValue: '350000', details: { decisionMaker: 'Lata Nair', callOn: day(4) } }, 'discovery', 0, 0);

  make({ company: 'Harbor Insurance', contactName: 'Vikram Bose', contactRole: 'Sales Head', email: 'vikram@harborins.in', source: 'Event', owner: 'ananya@demo.growwings.in', dealValue: '480000', details: { programme: 'The Customer Advantage', proposalValue: '480000', sentOn: day(-8), validTill: day(22), canva: 'https://www.canva.com/' } }, 'proposal', 3, 3);
  var summit = make({ company: 'Summit Engg College', contactName: 'Prof. R Kulkarni', contactRole: 'TPO', email: 'tpo@summitengg.edu', source: 'Referral', owner: 'founder@demo.growwings.in', dealValue: '650000', details: { programme: 'Placement Bootcamp', proposalValue: '650000', sentOn: day(-4), validTill: day(26) } }, 'proposal', 1, 0);
  call('saveLead', { id: summit, partners: 'partner@demo.growwings.in' });

  var mer = make({ company: 'Meridian Hotels', contactName: 'Asha Pillai', contactRole: 'GM HR', email: 'asha@meridianhotels.in', source: 'LinkedIn', owner: 'founder@demo.growwings.in', details: { programme: 'First Chair', objections: 'Batch size, travel costs', lastMeeting: day(-3) } }, 'negotiation', 2, 0);
  call('addVersion', mer, { value: '560000', canva: 'https://www.canva.com/', note: '4 batches of 25, in-person, travel included.' });
  call('addVersion', mer, { value: '520000', canva: 'https://www.canva.com/', note: 'Travel billed at actuals; batch size raised to 30.' });

  make({ company: 'Apex Motors', contactName: 'Neel Joshi', contactRole: 'Plant HR', email: 'neel@apexmotors.in', source: 'Referral', owner: 'team@demo.growwings.in', dealValue: '740000', details: { programme: 'StepUp!', finalValue: '740000', paymentTerms: '50% advance', startDate: day(33) } }, 'mou', 1, 1);

  var coast = make({ company: 'Coastal Realty', contactName: 'Farah Khan', contactRole: 'Admin Head', email: 'farah@coastalrealty.in', source: 'Website', owner: 'ananya@demo.growwings.in' }, 'call', 4, 9);
  call('moveStage', coast, 'parked', { revisitOn: day(8), note: 'Budget freeze until next quarter.' });
  var nova = make({ company: 'Nova Media', contactName: 'Ishaan Roy', contactRole: 'COO', email: 'ishaan@novamedia.in', source: 'Event', owner: 'founder@demo.growwings.in', dealValue: '400000', details: { programme: 'SpeakUp!', proposalValue: '400000' } }, 'proposal', 4, 12);
  call('moveStage', nova, 'parked', { revisitOn: day(32) });

  var won = make({ company: 'Tyson Foods', contactName: 'Soumya Das', contactRole: 'HR', email: 'soumya@tyson.in', source: 'Referral', owner: 'founder@demo.growwings.in', dealValue: '310000', details: { programme: 'StepUp!', finalValue: '310000' } }, 'mou', 1, 5);
  call('moveStage', won, 'won', {});
  // Its project: some design done, a few things late, a schedule with attendance.
  fresh();
  var tp = rows_('Projects').filter(function (x) { return x.leadId === won; })[0].id;
  rows_('PTasks').filter(function (t) { return t.projectId === tp; }).forEach(function (t) {
    t.startDate = t.startDate ? isoDay_(Date.parse(t.startDate) - 30 * DAY) : '';
    t.dueDate = t.dueDate ? isoDay_(Date.parse(t.dueDate) - 30 * DAY) : '';
    if (t.phase === 'design' && t.ongoing !== 'yes') t.status = 'Done';
    if (t.phase === 'ready' && +t.sort < 22) t.status = 'Done';
    if (t.title === 'Confirm venue') { t.status = 'Waiting on client'; t.dueDate = day(2); }
    if (t.title === 'Internal check-ins') t.status = 'Doing';
    write_('PTasks', t);
  });
  fresh();
  importSchedule(tok, tp, [
    { date: day(-20), batch: 'B1', module: 'M1: Discovering Myself', topic: 'Strengths', mode: 'Offline', trainers: 'Shar', hours: 4 },
    { date: day(-20), batch: 'B2', module: 'M1: Discovering Myself', topic: 'Strengths', mode: 'Offline', trainers: 'Kabir', hours: 4 },
    { date: day(-13), batch: '', module: 'Break' },
    { date: day(-6), batch: 'B1', module: 'M2: Discovering Others', topic: 'Feedback', mode: 'Online', trainers: 'Shar', hours: 2 },
    { date: day(-6), batch: 'B2', module: 'M2: Discovering Others', topic: 'Feedback', mode: 'Online', trainers: 'Kabir', hours: 2 },
    { date: day(6), batch: 'B1', module: 'M3: Discovering Business', mode: 'Offline', trainers: 'Shar', hours: 4 },
    { date: day(6), batch: 'B2', module: 'M3: Discovering Business', mode: 'Offline', trainers: 'Kabir', hours: 4 },
    { date: day(20), batch: '', module: 'Capstone', mode: 'Online / Offline', trainers: 'Shar, Kabir', hours: 6 }
  ]);
  fresh();
  rows_('Sessions').filter(function (x) { return x.projectId === tp && x.date === day(-20); }).forEach(function (x) { setAttendance(tok, x.id, x.batch === 'B1' ? '24/25' : '25/25'); fresh(); });
  fresh();
  var b1 = rows_('Sessions').filter(function (x) { return x.projectId === tp && x.date === day(-6) && x.batch === 'B1'; })[0];
  setAttendance(tok, b1.id, '22/25');
  // A second project, fresh from a signing, owned by Kabir.
  var apex2 = make({ company: 'Kestrel Foods', contactName: 'Arjun Mehta', contactRole: 'L&D Head', email: 'arjun@kestrel.in', source: 'Referral', owner: 'team@demo.growwings.in', dealValue: '620000', details: { programme: 'First Chair', finalValue: '620000' } }, 'mou', 1, 2);
  call('moveStage', apex2, 'won', {});
  fresh();
  var kp = rows_('Projects').filter(function (x) { return x.leadId === apex2; })[0].id;
  rows_('PTasks').filter(function (t) { return t.projectId === kp && +t.sort <= 3; }).forEach(function (t) { t.dueDate = day(-2); write_('PTasks', t); });
  var lost = make({ company: 'Bright Academy', contactName: 'Neha Jain', contactRole: 'Principal', email: 'neha@bright.edu', source: 'Cold outreach', owner: 'team@demo.growwings.in' }, 'call', 4, 10);
  call('moveStage', lost, 'dead', { reason: 'No budget: revisit after their funding round' });

  call('addTask', { title: 'Send Harbor the case study deck', dueAt: new Date(Date.now() - DAY).toISOString(), assignee: 'ananya@demo.growwings.in', leadId: '' });
  call('addTask', { title: 'Prep trainer brief for Apex kick-off', dueAt: new Date(Date.now() + 2 * DAY).toISOString(), assignee: 'founder@demo.growwings.in', leadId: '' });
  call('logout');
  FAKE.mail.length = 0;
  fresh();

  // google.script.run stand-in: async, JSON round trip, private functions blocked.
  // ?latency=1500 imitates a slow Google response.
  var LATENCY = Number(new URLSearchParams(location.search).get('latency')) || 80;
  function runner(ok, fail) {
    return new Proxy({}, {
      get: function (_, name) {
        if (name === 'withSuccessHandler') return function (h) { return runner(h, fail); };
        if (name === 'withFailureHandler') return function (h) { return runner(ok, h); };
        return function () {
          var args = JSON.parse(JSON.stringify([].slice.call(arguments)));
          setTimeout(function () {
            try {
              if (/_$/.test(name) || typeof window[name] !== 'function') throw new Error('Script function not found: ' + name);
              CTX_ = null;
              var r = window[name].apply(null, args);
              if (ok) ok(r === undefined ? null : JSON.parse(JSON.stringify(r)));
            } catch (e) { if (fail) fail(e); else console.error(e); }
          }, LATENCY);
        };
      }
    });
  }
  window.google = { script: { run: runner(null, null) } };

  // ?as=founder|team|partner&view=pipeline&lead=GW-1001&optic=GW-1007&theme=dark&modal=newLead
  window.previewAutoLogin = function (doLogin) {
    var p = new URLSearchParams(location.search);
    if (p.get('theme')) document.documentElement.setAttribute('data-theme', p.get('theme'));
    var as = p.get('as');
    if (!as) return;
    doLogin(as + '@demo.growwings.in', 'Preview-' + as + '1').then(function () {
      if (p.get('view')) S.view = p.get('view');
      if (p.get('tab')) S.leadsTab = p.get('tab');
      if (p.get('today')) S.today = true;
      if (p.get('lead')) S.leadId = p.get('lead');
      if (p.get('optic')) S.opticId = p.get('optic');
      if (p.get('modal')) S.modal = { type: p.get('modal') };
      if (p.get('edit')) S.edit = p.get('edit');
      render();
    });
  };
})();
