'use strict';
// Small pure helpers for the main process (tested in tests/lib.test.js, no Electron needed).

const PROTOCOL = 'lilin';

// What someone typed as their server ("lilin.example.com", "192.168.1.20:8080", "https://lilin.example.com/#discover")
// to the origin the app loads, or null. Lilin lives at the root of its address, so any path is dropped.
// No scheme: https, except for addresses that are clearly on the home network (IPs, localhost, *.local, *.lan,
// *.home.arpa, single-label names), which usually have no certificate and get http.
function normalizeServer(input) {
  let text = String(input ?? '').trim();
  if (!text || /\s/.test(text)) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    const host = text.split(/[/:?#]/)[0].toLowerCase();
    text = `${isHomeHost(host) ? 'http' : 'https'}://${text}`;
  }
  let url;
  try { url = new URL(text); } catch { return null; }
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) return null;
  return url.origin;
}

function isHomeHost(host) {
  return host === 'localhost' || /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || /^\[[0-9a-f:]+\]$/i.test(host)
    || /\.(local|lan|home\.arpa|internal)$/.test(host) || (Boolean(host) && !host.includes('.'));
}

// lilin://connect?server=https%3A%2F%2Flilin.example.com: the server a Lilin page handed over (its download button),
// or null for anything else.
function parseDeepLink(link) {
  let url;
  try { url = new URL(String(link)); } catch { return null; }
  if (url.protocol !== `${PROTOCOL}:`) return null;
  const action = (url.hostname || url.pathname.replace(/^\/+/, '')).replace(/\/+$/, '').toLowerCase();
  if (action !== 'connect') return null;
  return normalizeServer(url.searchParams.get('server'));
}

const deepLinkIn = (argv) => (argv || []).find((a) => typeof a === 'string' && a.toLowerCase().startsWith(`${PROTOCOL}://`)) || null;

function sameOrigin(a, b) {
  try { return new URL(a).origin === new URL(b).origin; } catch { return false; }
}

// Chromium's user agent without Electron's own tokens, plus LilinDesktop/<version>: Lilin's pages see a plain Chrome
// (so nothing treats it as an odd browser) and know they're in the app (no download button, "Lilin app" in device lists).
function appUserAgent(ua, version) {
  const clean = String(ua).replace(/\s(Electron|Lilin|lilin-desktop)\/\S+/g, '').replace(/\s+/g, ' ').trim();
  return `${clean} LilinDesktop/${version}`;
}

// Chromium features for hardware video decoding on Linux (VA-API: Intel and AMD; HEVC and AV1 where the GPU has them).
// Chromium only reports a codec as playable when the GPU's decoder takes it, so this never claims more than it can do.
const LINUX_DECODE_FEATURES = [
  'AcceleratedVideoDecodeLinuxGL',
  'AcceleratedVideoDecodeLinuxZeroCopyGL',
  'VaapiVideoDecoder',
  'VaapiIgnoreDriverChecks',
  'PlatformHEVCDecoderSupport',
];

// Links that leave the app for the default browser: http(s) and mail only.
const openableExternally = (url) => /^(https?|mailto):/i.test(String(url));

module.exports = { PROTOCOL, normalizeServer, isHomeHost, parseDeepLink, deepLinkIn, sameOrigin, appUserAgent, LINUX_DECODE_FEATURES, openableExternally };
