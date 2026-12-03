#!/usr/bin/env node
/* zad-content: sign the content of «زاد المنتظرين» before it is uploaded.  Needs Node.js 18 or later, nothing else.

   node sign.js init      once: makes your private key (kept outside this folder, protected by a password)
                          and writes public-key.txt (safe to share: it can only check signatures)
   node sign.js           after changing files in files/: gives each changed file a new version,
                          then signs manifest.json with your private key
   node sign.js check     checks manifest.json and every file, exactly as the app does
   node sign.js level 2 DATA EN   (rare) only app releases that support content level 2 may take these files
   node sign.js update 65 42          ask phones older than Android build 65 / iOS build 42 to update («Update / Later»)
   node sign.js update 65 42 force    the same, but required: the old version stops until it is updated (serious problems only)
   node sign.js update off            no update notice
   node sign.js update                show the current notice

   Options:  --key <path>   where the private key is (default: zad-content-private.pem in your home folder)

   The private key never goes into this folder, never to GitHub, and never by email or chat. Keep a copy on a USB stick. */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const DIR = __dirname, FILES = path.join(DIR, 'files'), MAN = path.join(DIR, 'manifest.json'), PUB = path.join(DIR, 'public-key.txt');
const args = process.argv.slice(2);
const ki = args.indexOf('--key'); const KEY = ki >= 0 ? path.resolve(args.splice(ki, 2)[1]) : path.join(os.homedir(), 'zad-content-private.pem');
const cmd = args[0] || 'sign';
const MAX = 15 * 1024 * 1024;            // the app refuses files bigger than this

function die(m) { console.error('\n✗ ' + m + '\n'); process.exit(1); }
function ok(m) { console.log('✓ ' + m); }

/* the formatting the app allows inside texts; anything else stops the signing (the app would refuse the file) */
const TAGS = {b: ['class'], em: [], i: [], span: ['class'], a: ['class', 'data-go', 'href'], sup: ['class', 'data-act', 'data-n'], br: [], p: ['class'], h2: [], ul: [], li: [], small: ['class']};
function badText(s) {
  if (s.indexOf('<') < 0) return null;
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[a-zA-Z-]+\s*=\s*"[^"<>]*")*)\s*\/?>/g;
  let rest = s.replace(re, function (all, close, tag, attrs) {
    const allow = TAGS[tag.toLowerCase()]; if (!allow) return '\u0000';
    if (close && attrs.trim()) return '\u0000';
    const ar = /([a-zA-Z-]+)\s*=\s*"([^"]*)"/g; let m;
    while ((m = ar.exec(attrs))) {
      const n = m[1].toLowerCase(), v = m[2];
      if (allow.indexOf(n) < 0) return '\u0000';
      if (n === 'class' && !/^[\w -]*$/.test(v)) return '\u0000';
      if (n === 'data-go' && !/^#\/[\w\/-]*$/.test(v)) return '\u0000';
      if (n === 'data-act' && v !== 'fn') return '\u0000';
      if (n === 'data-n' && !/^\d{1,4}$/.test(v)) return '\u0000';
      if (n === 'href' && !/^(mailto:[\w.+-]+@[\w.-]+|https:\/\/[\w.\/?=&%#-]+)$/.test(v)) return '\u0000';
    }
    return '';
  });
  if (rest.indexOf('\u0000') >= 0 || rest.indexOf('<') >= 0) {
    const i = Math.max(rest.indexOf('\u0000'), rest.indexOf('<'));
    return 'formatting the app does not allow, near: ' + JSON.stringify(s.slice(Math.max(0, i - 30), i + 50));
  }
  return null;
}
function checkJson(name, text) {
  if (text.charCodeAt(0) === 0xFEFF) return name + ': starts with a BOM (save it as UTF-8 without BOM)';
  if (/[\r\n]$/.test(text)) return name + ': ends with a new line (remove the last empty line)';
  let o; try { o = JSON.parse(text); } catch (e) { return name + ': not valid JSON (' + e.message + ')'; }
  let err = null;
  (function walk(x) { if (err) return; if (typeof x === 'string') { const b = badText(x); if (b) err = name + ': ' + b; } else if (x && typeof x === 'object') for (const k in x) walk(x[k]); })(o);
  return err;
}
function list() {
  if (!fs.existsSync(FILES)) die('no files/ folder next to sign.js');
  return fs.readdirSync(FILES).filter(f => /^[A-Z][A-Z0-9_]*\.json$/.test(f)).sort();
}
function readMan() {
  if (!fs.existsSync(MAN)) return null;
  const o = JSON.parse(fs.readFileSync(MAN, 'utf8')); return {outer: o, body: JSON.parse(o.body)};
}
function pubKey() {
  if (!fs.existsSync(PUB)) die('public-key.txt is missing: run  node sign.js init  first');
  const raw = Buffer.from(fs.readFileSync(PUB, 'utf8').trim(), 'base64');
  if (raw.length !== 65 || raw[0] !== 4) die('public-key.txt is not a valid key');
  return crypto.createPublicKey({key: {kty: 'EC', crv: 'P-256', x: raw.slice(1, 33).toString('base64url'), y: raw.slice(33).toString('base64url')}, format: 'jwk'});
}
const LINES = {buf: ''};
function ask(q, hidden) {
  return new Promise(function (res) {
    const out = process.stdout, inp = process.stdin; out.write(q);
    if (!hidden || !inp.isTTY) {        // piped input: one line per question
      const take = function () { const i = LINES.buf.indexOf('\n'); if (i < 0) return false; const l = LINES.buf.slice(0, i).replace(/\r$/, ''); LINES.buf = LINES.buf.slice(i + 1); inp.pause(); res(l); return true; };
      if (take()) return;
      inp.setEncoding('utf8'); inp.resume();
      const on = function (c) { LINES.buf += c; if (take()) inp.removeListener('data', on); };
      inp.on('data', on); inp.once('end', function () { LINES.buf += '\n'; take(); });
      return;
    }
    let s = ''; inp.setRawMode(true); inp.resume(); inp.setEncoding('utf8');
    const on = function (c) {
      for (const ch of c) {
        if (ch === '\r' || ch === '\n') { inp.setRawMode(false); inp.pause(); inp.removeListener('data', on); out.write('\n'); return res(s); }
        if (ch === '\u0003') { out.write('\n'); process.exit(1); }
        if (ch === '\u007f' || ch === '\b') { if (s.length) { s = s.slice(0, -1); out.write('\b \b'); } }
        else if (ch >= ' ') { s += ch; out.write('*'); }      // a star for each character (control keys are ignored)
      }
    };
    inp.on('data', on);
  });
}

async function init() {
  if (fs.existsSync(KEY)) die('a private key already exists at ' + KEY + '\n  (delete or move it first if you really want a new one; the app only accepts the key whose public part is inside it)');
  const p1 = await ask('Choose a password for the private key (at least 10 characters): ', true);
  if (p1.length < 10) die('the password is too short');
  const p2 = await ask('Type it again: ', true);
  if (p1 !== p2) die('the two passwords are different');
  const k = crypto.generateKeyPairSync('ec', {namedCurve: 'P-256'});
  fs.writeFileSync(KEY, k.privateKey.export({type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase: p1}), {mode: 0o600});
  const j = k.publicKey.export({format: 'jwk'});
  const raw = Buffer.concat([Buffer.from([4]), Buffer.from(j.x, 'base64url'), Buffer.from(j.y, 'base64url')]).toString('base64');
  fs.writeFileSync(PUB, raw + '\n');
  ok('private key saved at  ' + KEY + '   (copy it to a USB stick; never upload it)');
  ok('public key saved in  public-key.txt');
  console.log('\nSend this public key to be put inside the app (it is safe to share):\n\n  ' + raw + '\n');
}

function verify(quiet) {
  const m = readMan(); if (!m) die('manifest.json is missing: run  node sign.js  first');
  const good = crypto.verify('sha256', Buffer.from(m.outer.body, 'utf8'), {key: pubKey(), dsaEncoding: 'ieee-p1363'}, Buffer.from(m.outer.sig, 'base64'));
  if (!good) die('the signature of manifest.json is NOT valid');
  let n = 0;
  for (const g in m.body.files) {
    const f = m.body.files[g], p = path.join(DIR, f.f);
    if (!fs.existsSync(p)) die(f.f + ' is in the manifest but missing');
    const b = fs.readFileSync(p);
    if (b.length !== f.n) die(f.f + ': size differs from the manifest (changed after signing? run  node sign.js  again)');
    if (crypto.createHash('sha256').update(b).digest('hex') !== f.sha) die(f.f + ': content differs from the manifest (run  node sign.js  again)');
    n++;
  }
  if (!quiet) ok('manifest.json is signed correctly; ' + n + ' files match (publish ' + m.body.seq + ', ' + m.body.at + ')');
  return m;
}

async function sign() {
  const prev = readMan(), pf = prev ? prev.body.files : {}, files = {}, changed = [];
  for (const name of list()) {
    const g = name.replace(/\.json$/, ''), b = fs.readFileSync(path.join(FILES, name));
    if (b.length > MAX) die(name + ' is larger than ' + (MAX >> 20) + ' MB');
    const e = checkJson(name, b.toString('utf8')); if (e) die(e);
    const sha = crypto.createHash('sha256').update(b).digest('hex'), o = pf[g];
    const v = !o ? 1 : o.sha === sha ? o.v : o.v + 1;
    if (!o || o.sha !== sha) changed.push(g + ' v' + v);
    files[g] = {f: 'files/' + name, v: v, sha: sha, n: b.length, lv: o && o.lv || 1};
  }
  const gone = Object.keys(pf).filter(g => !files[g]);
  if (prev && !changed.length && !gone.length) { verify(true); ok('nothing changed since publish ' + prev.body.seq + '; manifest.json is already signed'); return; }
  if (!fs.existsSync(KEY)) die('private key not found at ' + KEY + '\n  (plug in your USB stick and use  --key <path>,  or run  node sign.js init  the first time)');
  const pass = await ask('Password of the private key: ', true);
  let key; try { key = crypto.createPrivateKey({key: fs.readFileSync(KEY, 'utf8'), format: 'pem', passphrase: pass}); } catch (e) { die('wrong password (' + pass.length + ' characters typed), or the key file is damaged\n  check the keyboard language (English) and Caps Lock, then try again'); }
  const o = {fmt: 1, seq: prev ? prev.body.seq + 1 : 1, at: new Date().toISOString(), files: files};
  if (prev && prev.body.app) o.app = prev.body.app;          // the update notice stays as it was
  const body = JSON.stringify(o);
  const sig = crypto.sign('sha256', Buffer.from(body, 'utf8'), {key: key, dsaEncoding: 'ieee-p1363'}).toString('base64');
  fs.writeFileSync(MAN, JSON.stringify({fmt: 1, body: body, sig: sig}, null, 1));
  const m = verify(true);
  ok('signed publish ' + m.body.seq + ': ' + (changed.length ? changed.join(', ') : 'no file changed') + (gone.length ? '; removed: ' + gone.join(', ') : ''));
  console.log('\nNow upload the changed files and manifest.json to GitHub (see README.md).\n');
}

async function setLevel() {
  const build = parseInt(args[1], 10), names = args.slice(2);
  if (!build || build < 1 || !names.length) die('usage:  node sign.js level <number> NAME [NAME...]');
  const m = readMan(); if (!m) die('sign once before using level');
  for (const g of names) { if (!m.body.files[g]) die(g + ' is not in the manifest'); }
  if (!fs.existsSync(KEY)) die('private key not found at ' + KEY);
  const pass = await ask('Password of the private key: ', true);
  let key; try { key = crypto.createPrivateKey({key: fs.readFileSync(KEY, 'utf8'), format: 'pem', passphrase: pass}); } catch (e) { die('wrong password, or the key file is damaged'); }
  for (const g of names) m.body.files[g].lv = build;
  m.body.seq++; m.body.at = new Date().toISOString();
  const body = JSON.stringify(m.body), sig = crypto.sign('sha256', Buffer.from(body, 'utf8'), {key: key, dsaEncoding: 'ieee-p1363'}).toString('base64');
  fs.writeFileSync(MAN, JSON.stringify({fmt: 1, body: body, sig: sig}, null, 1));
  verify(true); ok('only app releases with content level ' + build + ' or higher will take: ' + names.join(', '));
}

function appText(a) { return !a ? 'no update notice' : (a.f ? 'REQUIRED' : 'recommended') + ' update for Android builds below ' + (a.a || '-') + ' and iOS builds below ' + (a.i || '-'); }
async function setUpdate() {
  const m = readMan(); if (!m) die('sign once before using update');
  if (!args[1]) { verify(true); ok('now: ' + appText(m.body.app)); return; }
  let app = null;
  if (args[1] !== 'off') {
    const a = parseInt(args[1], 10), i = parseInt(args[2], 10), f = args[3] === 'force';
    if (!(a > 0) || !(i > 0) || (args[3] && !f)) die('usage:  node sign.js update <android build> <ios build> [force]   or   node sign.js update off');
    app = {a: a, i: i, f: f};
    if (f) {
      console.log('\nREQUIRED update: phones with an older version will show only «يُرجى تحديث التطبيق» until they update.');
      console.log('Use it only after the new version is live on BOTH Google Play and the App Store.');
      const y = await ask('Type YES to continue: ', false); if (y !== 'YES') die('cancelled');
    }
  }
  if (!fs.existsSync(KEY)) die('private key not found at ' + KEY);
  const pass = await ask('Password of the private key: ', true);
  let key; try { key = crypto.createPrivateKey({key: fs.readFileSync(KEY, 'utf8'), format: 'pem', passphrase: pass}); } catch (e) { die('wrong password (' + pass.length + ' characters typed), or the key file is damaged'); }
  if (app) m.body.app = app; else delete m.body.app;
  m.body.seq++; m.body.at = new Date().toISOString();
  const body = JSON.stringify(m.body), sig = crypto.sign('sha256', Buffer.from(body, 'utf8'), {key: key, dsaEncoding: 'ieee-p1363'}).toString('base64');
  fs.writeFileSync(MAN, JSON.stringify({fmt: 1, body: body, sig: sig}, null, 1));
  verify(true); ok('signed publish ' + m.body.seq + ': ' + appText(app));
  console.log('\nNow upload manifest.json to GitHub.\n');
}

(async function () {
  const [maj] = process.versions.node.split('.').map(Number);
  if (maj < 18) die('Node.js 18 or later is needed (you have ' + process.versions.node + ')');
  if (cmd === 'init') await init();
  else if (cmd === 'check') verify(false);
  else if (cmd === 'level') await setLevel();
  else if (cmd === 'update') await setUpdate();
  else if (cmd === 'sign') await sign();
  else die('unknown command: ' + cmd + '   (use: init, check, level, update, or nothing to sign)');
})();
