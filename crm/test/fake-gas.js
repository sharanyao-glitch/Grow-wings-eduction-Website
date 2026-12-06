/*
 * A small in-memory stand-in for the Google Apps Script services Code.gs uses,
 * so the backend can run on a computer (Node tests) and in the browser (preview).
 * It behaves like Sheets in the ways that matter here: text cells, a leading
 * apostrophe stored as plain text, and formulas rejected outright.
 */
(function (g) {
  'use strict';

  // ---------------------------------------------------------------- SHA-256 (sync)
  var K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  function utf8(s) { var out = []; s = unescape(encodeURIComponent(s)); for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i)); return out; }
  function sha256(bytes) {
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var l = bytes.length, m = bytes.slice();
    m.push(0x80);
    while ((m.length % 64) !== 56) m.push(0);
    var bits = l * 8;
    for (var i = 7; i >= 0; i--) m.push(i > 3 ? 0 : (bits >>> (i * 8)) & 255);
    var w = new Array(64);
    for (var o = 0; o < m.length; o += 64) {
      for (var t = 0; t < 16; t++) w[t] = (m[o + t * 4] << 24) | (m[o + t * 4 + 1] << 16) | (m[o + t * 4 + 2] << 8) | m[o + t * 4 + 3];
      for (t = 16; t < 64; t++) {
        var a0 = w[t - 15], a1 = w[t - 2];
        var s0 = ((a0 >>> 7) | (a0 << 25)) ^ ((a0 >>> 18) | (a0 << 14)) ^ (a0 >>> 3);
        var s1 = ((a1 >>> 17) | (a1 << 15)) ^ ((a1 >>> 19) | (a1 << 13)) ^ (a1 >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], gg = H[6], h = H[7];
      for (t = 0; t < 64; t++) {
        var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        var ch = (e & f) ^ (~e & gg);
        var t1 = (h + S1 + ch + K[t] + w[t]) | 0;
        var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        var mj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + mj) | 0;
        h = gg; gg = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + gg) | 0; H[7] = (H[7] + h) | 0;
    }
    var out = [];
    H.forEach(function (x) { for (var i = 3; i >= 0; i--) { var v = (x >>> (i * 8)) & 255; out.push(v > 127 ? v - 256 : v); } });
    return out; // signed bytes, like Apps Script
  }

  // ---------------------------------------------------------------- sheets
  var FAKE = g.FAKE = { mail: [], triggers: [], props: {}, activeUser: '', webContext: false, now: null };

  function Range(sheet, r, c, nr, nc) { this.s = sheet; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
  Range.prototype.getValues = function () {
    var out = [];
    for (var i = 0; i < this.nr; i++) {
      var row = [];
      for (var j = 0; j < this.nc; j++) { var v = (this.s.data[this.r - 1 + i] || [])[this.c - 1 + j]; row.push(v === undefined ? '' : v); }
      out.push(row);
    }
    return out;
  };
  Range.prototype.setValues = function (vals) {
    if (vals.length !== this.nr || vals[0].length !== this.nc) throw new Error('setValues: size mismatch');
    for (var i = 0; i < this.nr; i++) {
      var ri = this.r - 1 + i;
      while (this.s.data.length <= ri) this.s.data.push([]);
      for (var j = 0; j < this.nc; j++) {
        var v = vals[i][j];
        if (typeof v === 'string' && v.charAt(0) === '=') throw new Error('Formula written to the Sheet: ' + v);
        if (typeof v === 'string' && v.charAt(0) === "'") v = v.slice(1);
        this.s.data[ri][this.c - 1 + j] = v;
      }
    }
    this.s.writes++;
    return this;
  };
  Range.prototype.setNumberFormat = function (f) { this.s.formats.push(f); return this; };
  Range.prototype.setFontWeight = function () { return this; };

  function Sheet(name) { this.name = name; this.data = []; this.formats = []; this.writes = 0; this.reads = 0; this.maxRows = 1000; }
  Sheet.prototype.getName = function () { return this.name; };
  Sheet.prototype.getLastRow = function () {
    for (var i = this.data.length - 1; i >= 0; i--) if ((this.data[i] || []).some(function (v) { return v !== '' && v !== undefined && v !== null; })) return i + 1;
    return 0;
  };
  Sheet.prototype.getLastColumn = function () { var m = 0; this.data.forEach(function (r) { for (var j = r.length - 1; j >= 0; j--) if (r[j] !== '' && r[j] !== undefined) { m = Math.max(m, j + 1); break; } }); return m; };
  Sheet.prototype.getMaxRows = function () { return Math.max(this.maxRows, this.data.length); };
  Sheet.prototype.insertRowsAfter = function (after, n) { this.maxRows += n; this.inserted = (this.inserted || 0) + n; };
  Sheet.prototype.getMaxColumns = function () { return Math.max(26, this.getLastColumn()); };
  Sheet.prototype.getRange = function (r, c, nr, nc) {
    if (r + (nr || 1) - 1 > this.getMaxRows()) throw new Error('The coordinates of the range are outside the dimensions of the sheet.');
    return new Range(this, r, c, nr || 1, nc || 1);
  };
  Sheet.prototype.getDataRange = function () { this.reads++; return new Range(this, 1, 1, Math.max(this.getLastRow(), 1), Math.max(this.getLastColumn(), 1)); };
  Sheet.prototype.setFrozenRows = function () { return this; };
  Sheet.prototype.deleteRow = function (r) { this.data.splice(r - 1, 1); };

  function Spreadsheet(id, name) { this.id = id; this.name = name; this.sheets = [new Sheet('Sheet1')]; this.opens = 0; }
  Spreadsheet.prototype.getId = function () { return this.id; };
  Spreadsheet.prototype.getName = function () { return this.name; };
  Spreadsheet.prototype.getUrl = function () { return 'https://docs.google.com/spreadsheets/d/' + this.id; };
  Spreadsheet.prototype.getSheetByName = function (n) { return this.sheets.filter(function (s) { return s.name === n; })[0] || null; };
  Spreadsheet.prototype.insertSheet = function (n) { var s = new Sheet(n); this.sheets.push(s); return s; };
  Spreadsheet.prototype.getSheets = function () { return this.sheets.slice(); };
  Spreadsheet.prototype.deleteSheet = function (s) { this.sheets.splice(this.sheets.indexOf(s), 1); };

  var books = {};
  FAKE.newSpreadsheet = function (id, name) { var ss = new Spreadsheet(id, name || id); books[id] = ss; return ss; };
  FAKE.bound = FAKE.newSpreadsheet('bound-sheet', 'Grow Wings CRM');

  g.SpreadsheetApp = {
    openById: function (id) { if (!books[id]) throw new Error('No spreadsheet ' + id); books[id].opens++; return books[id]; },
    getActiveSpreadsheet: function () { return FAKE.webContext ? null : FAKE.bound; },
    getActive: function () { return g.SpreadsheetApp.getActiveSpreadsheet(); },
    getUi: function () {
      return {
        createMenu: function () { var m = { addItem: function () { return m; }, addToUi: function () { return m; } }; return m; },
        alert: function (title, msg) { FAKE.lastAlert = msg; return 'OK'; }, ButtonSet: { OK: 'OK' }
      };
    }
  };

  // ---------------------------------------------------------------- other services
  g.PropertiesService = { getScriptProperties: function () { return { getProperty: function (k) { return FAKE.props.hasOwnProperty(k) ? FAKE.props[k] : null; }, setProperty: function (k, v) { FAKE.props[k] = String(v); } }; } };
  var cache = {};
  FAKE.cache = cache;
  g.CacheService = {
    getScriptCache: function () {
      return {
        get: function (k) { var e = cache[k]; if (!e) return null; if (e.until < Date.now()) { delete cache[k]; return null; } return e.v; },
        put: function (k, v, ttl) { cache[k] = { v: String(v), until: Date.now() + (ttl || 600) * 1000 }; },
        remove: function (k) { delete cache[k]; }
      };
    }
  };
  g.LockService = { getScriptLock: function () { return { waitLock: function () { FAKE.locks = (FAKE.locks || 0) + 1; }, releaseLock: function () {} }; } };
  function uuid() {
    if (g.crypto && g.crypto.randomUUID) return g.crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
  }
  g.Utilities = {
    DigestAlgorithm: { SHA_256: 'SHA_256' }, Charset: { UTF_8: 'UTF_8' },
    computeDigest: function (alg, s) { return sha256(typeof s === 'string' ? utf8(s) : s); },
    getUuid: uuid,
    sleep: function (ms) { var t = Date.now() + ms; while (Date.now() < t) { /* wait */ } },
    formatDate: function (d, tz, pattern) {
      if (pattern === 'yyyy-MM-dd') return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
      if (pattern === 'XXX') {
        try {
          var p = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(d).filter(function (x) { return x.type === 'timeZoneName'; })[0].value;
          var m = /GMT([+-]\d{2}:\d{2})/.exec(p); return m ? m[1] : 'Z';
        } catch (e) { return '+05:30'; }
      }
      throw new Error('formatDate pattern not faked: ' + pattern);
    }
  };
  g.Session = {
    getScriptTimeZone: function () { return 'Asia/Kolkata'; },
    getActiveUser: function () { return { getEmail: function () { return FAKE.activeUser; } }; },
    getEffectiveUser: function () { return { getEmail: function () { return 'owner@growwings.in'; } }; }
  };
  g.MailApp = { sendEmail: function (o) { FAKE.mail.push(o); } };
  g.ScriptApp = {
    getProjectTriggers: function () { return FAKE.triggers.slice(); },
    deleteTrigger: function (t) { FAKE.triggers.splice(FAKE.triggers.indexOf(t), 1); },
    newTrigger: function (fn) {
      var t = { fn: fn, getHandlerFunction: function () { return fn; } };
      var b = { timeBased: function () { return b; }, everyMinutes: function (n) { t.every = n + 'm'; return b; }, everyDays: function (n) { t.every = n + 'd'; return b; }, atHour: function (h) { t.at = h; return b; }, create: function () { FAKE.triggers.push(t); return t; } };
      return b;
    }
  };
  g.HtmlService = { createHtmlOutputFromFile: function (n) { var o = { file: n, title: '', metas: {}, setTitle: function (t) { o.title = t; return o; }, addMetaTag: function (k, v) { o.metas[k] = v; return o; }, setFaviconUrl: function (u) { o.favicon = u; return o; } }; return o; } };
  g.ContentService = { MimeType: { TEXT: 'text/plain' }, createTextOutput: function (t) { var o = { text: t, setMimeType: function () { return o; } }; return o; } };
})(typeof globalThis !== 'undefined' ? globalThis : window);
