'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { normalizeServer, parseDeepLink, deepLinkIn, sameOrigin, appUserAgent, openableExternally } = require('../src/lib');
const { desktopEntry, integrate } = require('../src/linux-integration');
const { Store } = require('../src/store');

test('server addresses as people type them', () => {
  assert.equal(normalizeServer('lilin.example.com'), 'https://lilin.example.com');
  assert.equal(normalizeServer('  https://lilin.example.com/#discover '), 'https://lilin.example.com');
  assert.equal(normalizeServer('https://lilin.example.com/some/path?x=1'), 'https://lilin.example.com');
  assert.equal(normalizeServer('192.168.1.20:8080'), 'http://192.168.1.20:8080');
  assert.equal(normalizeServer('localhost:8080'), 'http://localhost:8080');
  assert.equal(normalizeServer('mediabox:8080'), 'http://mediabox:8080');
  assert.equal(normalizeServer('nas.local'), 'http://nas.local');
  assert.equal(normalizeServer('http://lilin.example.com'), 'http://lilin.example.com', 'an explicit scheme is kept');
  for (const bad of ['', '   ', 'two words', 'ftp://example.com', 'javascript:alert(1)', 'file:///etc/passwd', 'https://user:pw@example.com', null]) {
    assert.equal(normalizeServer(bad), null, String(bad));
  }
});

test('lilin://connect links hand over a server, nothing else', () => {
  assert.equal(parseDeepLink('lilin://connect?server=https%3A%2F%2Flilin.example.com'), 'https://lilin.example.com');
  assert.equal(parseDeepLink('lilin://connect/?server=lilin.example.com'), 'https://lilin.example.com');
  assert.equal(parseDeepLink('lilin://connect?server=javascript%3Aalert(1)'), null);
  assert.equal(parseDeepLink('lilin://other?server=https%3A%2F%2Flilin.example.com'), null);
  assert.equal(parseDeepLink('https://connect?server=x'), null);
  assert.equal(parseDeepLink('not a url'), null);
  assert.equal(deepLinkIn(['/opt/Lilin.AppImage', '--flag', 'lilin://connect?server=a.b']), 'lilin://connect?server=a.b');
  assert.equal(deepLinkIn(['/opt/Lilin.AppImage']), null);
});

test('origins, external links and the user agent', () => {
  assert.ok(sameOrigin('https://a.example/x', 'https://a.example'));
  assert.ok(!sameOrigin('https://a.example', 'https://a.example.evil.com'));
  assert.ok(!sameOrigin('http://a.example', 'https://a.example'));
  assert.ok(!sameOrigin('nonsense', 'https://a.example'));
  assert.ok(openableExternally('https://www.themoviedb.org/movie/1'));
  assert.ok(openableExternally('mailto:someone@example.com'));
  assert.ok(!openableExternally('file:///etc/passwd'));
  assert.ok(!openableExternally('smb://share'));
  const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Lilin/0.1.0 Chrome/142.0.7444.59 Electron/45.8.2 Safari/537.36';
  const out = appUserAgent(ua, '0.1.0');
  assert.equal(out, 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.7444.59 Safari/537.36 LilinDesktop/0.1.0');
  assert.doesNotMatch(out, /Electron|Firefox/);
});

test('the Linux launcher points at the AppImage and handles lilin:// links', () => {
  const entry = desktopEntry('/home/me/Apps/Lilin "new".AppImage');
  assert.match(entry, /^Exec="\/home\/me\/Apps\/Lilin \\"new\\"\.AppImage" %U$/m);
  assert.match(entry, /^MimeType=x-scheme-handler\/lilin;$/m);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'lilin-desktop-'));
  const ran = [];
  const old = process.env.XDG_DATA_HOME;
  delete process.env.XDG_DATA_HOME;
  try {
    assert.equal(integrate({ appImage: null, home }), false, 'not an AppImage: nothing written');
    assert.ok(integrate({ appImage: '/tmp/Lilin.AppImage', home, iconFile: path.join(__dirname, '..', 'src', 'icon.png'), run: (cmd) => ran.push(cmd) }));
    const file = path.join(home, '.local/share/applications/lilin-desktop.desktop');
    assert.match(fs.readFileSync(file, 'utf8'), /Exec="\/tmp\/Lilin\.AppImage" %U/);
    assert.ok(fs.existsSync(path.join(home, '.local/share/icons/hicolor/512x512/apps/lilin-desktop.png')));
    assert.deepEqual(ran, ['xdg-mime', 'update-desktop-database']);
    integrate({ appImage: '/tmp/Lilin.AppImage', home, run: (cmd) => ran.push(cmd) });
    assert.equal(ran.length, 2, 'unchanged launcher: not registered again');
  } finally {
    if (old != null) process.env.XDG_DATA_HOME = old;
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('settings survive a restart', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lilin-desktop-store-'));
  try {
    const file = path.join(dir, 'settings.json');
    const a = new Store(file, { hardwareDecoding: true });
    a.set('server', 'https://lilin.example.com');
    const b = new Store(file, { hardwareDecoding: true });
    assert.equal(b.get('server'), 'https://lilin.example.com');
    assert.equal(b.get('hardwareDecoding'), true);
    fs.writeFileSync(file, '{broken');
    assert.equal(new Store(file).get('server'), undefined, 'unreadable file: defaults');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
