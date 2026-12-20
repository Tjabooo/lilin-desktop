# Lilin desktop

[![CI](https://github.com/Tjabooo/lilin-desktop/actions/workflows/ci.yml/badge.svg)](https://github.com/Tjabooo/lilin-desktop/actions/workflows/ci.yml) [![Release](https://img.shields.io/github/v/release/Tjabooo/lilin-desktop?include_prereleases&sort=semver)](https://github.com/Tjabooo/lilin-desktop/releases) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Lilin for Windows and Linux: your [Lilin](https://github.com/Tjabooo/lilin) media server in a window of its own, playing more files as they are so the server makes fewer live streams.

## Features

- **Its own window.** Remembers its size and place, opens once (starting it again brings the window forward), goes full screen from the player, and Alt shows the menu.
- **Plays more files as they are.** It's Chromium with the codecs turned on: H.264, HEVC (Windows through the system's decoder, Linux through VA-API), AV1 and VP9 wherever the computer decodes them. Lilin sees that from what the app reports and sends the file itself instead of converting it while you watch.
- **Asks for your server once.** Type the address you'd open in a browser. *Lilin → Change server* switches it later.
- **Hand-off from the site.** Lilin's download button (left of the search box) has an *Open Lilin in the app* link (`lilin://connect?server=…`) that connects the app to that server. It asks before switching away from the server you already use.
- **Links to other sites** open in your default browser. Sign-ins through another site (Cloudflare Access, single sign-on) stay in the app.
- **Updates itself** from this repo's GitHub releases (Windows installer and AppImage).
- **Linux launcher.** Started from the AppImage, it adds itself to your app menu (`~/.local/share/applications/lilin-desktop.desktop`) and handles `lilin://` links.

## Install

Download from the [latest release](https://github.com/Tjabooo/lilin-desktop/releases/latest):

| System | File | Notes |
| --- | --- | --- |
| Windows 10/11 (x64) | [`Lilin-Setup.exe`](https://github.com/Tjabooo/lilin-desktop/releases/latest/download/Lilin-Setup.exe) | Installs for your user only, no admin rights. The installer isn't code-signed yet, so SmartScreen may warn: *More info → Run anyway*. |
| Linux (x86-64) | [`Lilin.AppImage`](https://github.com/Tjabooo/lilin-desktop/releases/latest/download/Lilin.AppImage) | `chmod +x Lilin.AppImage && ./Lilin.AppImage`. Needs FUSE 2 (`fuse2` on Arch, `libfuse2t64` on Ubuntu 24.04). |

No macOS build yet.

## Usage

1. Start Lilin. It asks for your server's address, e.g. `lilin.example.com` or `192.168.1.20:8080`. Addresses without `http(s)://` get `https://`, except home-network ones (IP addresses, `localhost`, `*.local`, `*.lan`, single names), which get `http://`.
2. Sign in as you would in the browser.
3. To switch servers: *Lilin → Change server…* (press Alt if the menu is hidden), or use *Open Lilin in the app* on another server's download button.

Keyboard: Alt+Left / Alt+Right go back and forward, F11 toggles full screen, Ctrl+R reloads, Ctrl+Plus/Minus zoom. Mouse back/forward buttons work too.

## Configuration

The app keeps its settings in `settings.json` in its user-data folder (`%APPDATA%\Lilin` on Windows, `~/.config/Lilin` on Linux): the server, the window's size, and on Linux whether hardware video decoding is on.

**On the Lilin server:** set `DESKTOP_APP_URL` to where the installers are, and Lilin shows the download button to Windows and Linux visitors:

```env
DESKTOP_APP_URL=https://github.com/Tjabooo/lilin-desktop/releases/latest/download
```

A mirror works too, as long as it serves the same file names (`Lilin-Setup.exe`, `Lilin.AppImage`). Phones, tablets, Macs, TVs and the app itself never see the button.

## How it works

Lilin asks every browser what it can decode (`plays=` on its play links) and picks per file:

| The file | What the app gets |
| --- | --- |
| H.264 (8-bit) with AAC/MP3 | the file as it is |
| HEVC (`hvc1`) with AAC, including 4K HDR | the file as it is, when the computer decodes HEVC (Windows: a GPU with an HEVC decoder, most since 2016; Linux: VA-API on Intel or AMD). Windows shows HDR10 on an HDR screen and tone-maps it on others. |
| AV1 / VP9 | the file as it is, when the computer decodes them smoothly at 4K 10-bit (Chromium's own answer) |
| any of the above with AC-3, E-AC-3, DTS or TrueHD sound | the picture copied as it is and only the sound made live (cheap: no GPU) |
| HEVC tagged `hev1` | copied and relabelled live (no GPU) |
| a picture the computer can't decode (10-bit H.264, HEVC/AV1 without a decoder) | H.264 made live on the server's GPU, up to 1080p |

Chromium can't decode Dolby or DTS sound, and the app doesn't pretend it can: those always get their sound made live, which costs the server a CPU core rather than a GPU encoder.

The app tells Lilin it's the app by adding `LilinDesktop/<version>` to Chromium's user agent (without Electron's tokens), which hides the download button inside it and shows it as "Lilin app" in Lilin's device lists.

On Linux the app turns on Chromium's VA-API decoding (`AcceleratedVideoDecodeLinuxGL`, `VaapiVideoDecoder`, `PlatformHEVCDecoderSupport` and friends). If video shows up black or garbled on your GPU, untick *View → Hardware video decoding*. *Help → Video playback details* opens `chrome://gpu` to see what's accelerated. NVIDIA's proprietary driver has no VA-API of its own; files it can't decode in hardware fall back to the server's live stream as in any browser.

## Building

```sh
npm ci
npm start            # run from source
npm test
npm run dist:linux   # dist/Lilin.AppImage
npm run dist:win     # dist/Lilin-Setup.exe (on Windows, or Linux with Wine)
```

Releases are built by GitHub Actions (`.github/workflows/release.yml`): publish a GitHub release tagged `vX.Y.Z` matching `package.json`'s version, and the Windows and Linux jobs attach the installers, the AppImage and the updater's `latest*.yml` files.

## License

[MIT](LICENSE)
