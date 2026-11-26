'use strict';

class LinkSource {
  constructor(serverURL) {
    this.endpoint = new URL('/api/v1/sites', serverURL);
  }

  async getBlogrollLinks() {
    const secret = process.env.BLOGROLL_BUILD_SECRET;
    if (!secret?.trim()) {
      throw new Error('BLOGROLL_BUILD_SECRET is required to generate blogroll links');
    }

    let response;
    try {
      response = await fetch(this.endpoint, {
        headers: {Authorization: `Bearer ${secret}`},
        redirect: 'error',
      });
    } catch {
      throw new Error('Could not request the approved blogroll links');
    }

    if (!response.ok) {
      throw new Error(`Could not fetch approved blogroll links (HTTP ${response.status})`);
    }

    let records;
    try {
      records = await response.json();
    } catch {
      throw new Error('Approved blogroll links response is invalid JSON');
    }

    if (!Array.isArray(records)) {
      throw new TypeError('Approved blogroll links response must be an array');
    }

    return records;
  }
}

module.exports = LinkSource;
