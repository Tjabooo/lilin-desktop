'use strict';
// Settings in one JSON file in the app's user-data folder: the server, the window's size and place, preferences.
const fs = require('node:fs');
const path = require('node:path');

class Store {
  constructor(file, defaults = {}) {
    this.file = file;
    this.data = { ...defaults };
    try { Object.assign(this.data, JSON.parse(fs.readFileSync(file, 'utf8'))); } catch { /* first run, or unreadable: defaults */ }
  }

  get(key) { return this.data[key]; }

  set(key, value) {
    if (value === undefined) delete this.data[key]; else this.data[key] = value;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
      fs.renameSync(tmp, this.file);
    } catch (err) {
      console.error('[settings] could not save:', err.message);
    }
  }
}

module.exports = { Store };
