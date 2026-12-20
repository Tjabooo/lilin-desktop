'use strict';
// AppImages aren't installed, so nothing tells the desktop about them. On every start from an AppImage the app writes
// its own launcher (~/.local/share/applications/lilin-desktop.desktop) pointing at wherever the AppImage is now, with
// its icon, and makes itself the handler for lilin:// links (the "Open in the app" link on Lilin's download button).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');

const DESKTOP_ID = 'lilin-desktop';

function desktopEntry(appImage) {
  const exec = `"${appImage.replace(/(["`$\\])/g, '\\$1')}" %U`;
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Name=Lilin',
    'Comment=Your Lilin media server in its own window',
    `Exec=${exec}`,
    `Icon=${DESKTOP_ID}`,
    'Terminal=false',
    'Categories=AudioVideo;Video;Player;',
    'MimeType=x-scheme-handler/lilin;',
    `StartupWMClass=${DESKTOP_ID}`,
    'X-AppImage-Integrate=false',
    '',
  ].join('\n');
}

function integrate({ appImage = process.env.APPIMAGE, iconFile, home = os.homedir(), run = execFile } = {}) {
  if (!appImage) return false;
  const data = process.env.XDG_DATA_HOME || path.join(home, '.local', 'share');
  const apps = path.join(data, 'applications');
  const icons = path.join(data, 'icons', 'hicolor', '512x512', 'apps');
  const file = path.join(apps, `${DESKTOP_ID}.desktop`);
  const entry = desktopEntry(appImage);
  try {
    fs.mkdirSync(apps, { recursive: true });
    fs.mkdirSync(icons, { recursive: true });
    if (iconFile && fs.existsSync(iconFile)) fs.copyFileSync(iconFile, path.join(icons, `${DESKTOP_ID}.png`));
    let before = null;
    try { before = fs.readFileSync(file, 'utf8'); } catch { /* not there yet */ }
    if (before === entry) return true;
    fs.writeFileSync(file, entry);
    const quiet = () => {};
    run('xdg-mime', ['default', `${DESKTOP_ID}.desktop`, 'x-scheme-handler/lilin'], quiet);
    run('update-desktop-database', [apps], quiet);
    return true;
  } catch (err) {
    console.error('[linux] could not add the launcher:', err.message);
    return false;
  }
}

module.exports = { integrate, desktopEntry, DESKTOP_ID };
