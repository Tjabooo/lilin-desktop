'use strict';
// Runs in every page of the app, sandboxed. Lilin's own pages get nothing extra: they know the app by its user agent.
// The app's local pages (the server setup, the "can't reach" page) get a tiny bridge to the main process.
const { contextBridge, ipcRenderer } = require('electron');

if (location.protocol === 'file:') {
  contextBridge.exposeInMainWorld('lilinDesktop', {
    state: () => ipcRenderer.invoke('setup:state'),
    connect: (address) => ipcRenderer.invoke('setup:connect', address),
    retry: () => ipcRenderer.invoke('setup:retry'),
  });
}

// Mouse back/forward buttons move through Lilin's pages like in a browser.
window.addEventListener('mouseup', (e) => {
  if (e.button === 3) { e.preventDefault(); history.back(); }
  else if (e.button === 4) { e.preventDefault(); history.forward(); }
});
