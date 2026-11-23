# Repository Guidelines

## Description

This is a Hexo plugin targeted to Hexo theme NexT. The project contains 2 components in the `packages` folder:
- server: a backend service providing versioned APIs (start from `/v1`) for
  - submitting blog link exchange request (submitted links will be stored in a relational database (currently supported are MySQL and Postgres while keeping the ability to support more databases like D1 or MongoDB));
  - fetching approved links;
  - admin APIs for approving / deleting blog exchange requests with an admin panel;
- plugin:
  - providing a form in your blogroll page, allowing the visitors submit their site for blogroll exchange;
  - providing a customized tag `{% generate_linkgrid %}`, site owner can add it between the `{% linkgrid %}...{% endlinkgrid %}` or `{% lg %}...{% endlg %}` block for indicating where the generated blogroll links should be inserted at;
  - fetching the approved blogroll links

## Design

### plugin

- Targeted for [Hexo theme NexT](https://github.com/next-theme/hexo-theme-next) only
- Vanilla JavaScript, no framework allowed

### server

## Testing

- Use `node:test`
- Name files `*.test.js` and place them in the matching feature directory under `test/`
- Use jsdom for browser behavior and `test/integration/lifecycle.test.js` for Hexo and NexT generation behavior
- Add focused regression cases for behavior changes
- Minimal test coverage is 80%
- If lifecycle tests report `Cannot find module 'css'`, check whether the workspace install supplies NexT 8.29.1 with its undeclared `css` dependency
- For a manual rendering check, install the local plugin in a Hexo site using NexT. Set `enable: true`, `blogrollPage`, `serverURL`, and `turnstileSiteKey` under `blogroll` in `_config.next.yml`. From the site root, run `pnpm exec hexo generate --bail` to generate pages or `pnpm exec hexo server` to preview the site. [Hexo commands](https://hexo.io/docs/commands.html)

## Setup commands

- Install deps: `pnpm install`
- Run tests: `pnpm test`

## Code style

- Respect .editorconfig
- JavaScript strict mode
- Single quotes
- Always semicolons
- Always add trailing comma when multiline
- Always add the final new line
- Use functional patterns when possible
- Keep plugin modules in CommonJS (`require`, `module.exports`)
- Kebab-case for filenames, camelCase for identifiers, SCREAMING_SNAKE_CASE for constants
- Update `en`, `zh-hans`, and `zh-hant` together when adding a translation key.

## Commits and Pull Requests

- Use semantic commit messaage
- Keep changes focused
- In the pull request, explain the behavior change, report the checks you ran, link any related issue, and include screenshots when the rendered form or link grid changes visually
