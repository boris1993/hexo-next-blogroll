# Hexo Blogroll Generator

## Description

This is a Hexo plugin aimed for generating blogroll links on the specific page.

The project contains 2 components:

- hexo-plugin-blogroll-generator:
  - A Hexo plugin which provides a blogroll submission form on the specific page.
  - Also acting as a generator which will load the approved blogroll links from the backend and append to the existing blogroll items in `{% linkgrid %}...{% endlinkgrid %}` block.
- Backend:
  - Providing APIs for submitting, managing, and fetching the approved blogroll links.
  - Providing an admin page for the site owner to manage the blogroll items.
  - Submit API will be protected by captcha for preventing bot abusing.
  - API for fetching approved blogrolls will be protected by a shared key stored in the environment variable.
  - Management APIs will be protected by a session cookie.
