'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

class LinkSource {
  constructor(filePath) {
    this.filePath = filePath;
  }

  async getBlogrollLinks() {
    const rawText = await fs.readFile(path.resolve(__dirname, 'fixture.json'), 'utf-8');
    const records = JSON.parse(rawText);

    if (!Array.isArray(records)) {
      throw new TypeError('Records must be an array');
    }

    return records;
  }
}

module.exports = {
  LinkSource
}
