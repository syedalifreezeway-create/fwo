# Task Portal — Angular + TypeScript

This is a frontend conversion of the supplied single-file HTML/JavaScript Task Portal.

## Google Sheets connection

The existing Google Apps Script endpoint is preserved in:

`src/app/app.component.ts` → `apiUrl`

The Angular frontend continues to send the same POST payload shape:

`{ action, p: { token, ...payload } }`

No Google Sheet, Apps Script, sheet columns, or backend code was changed. Keep the Apps Script deployment active and accessible to the same users.

## Run locally

1. Install Node.js (LTS).
2. Open this folder in VS Code.
3. Run `npm install`.
4. Run `npm start`.
5. Open `http://localhost:4200`.

## Build for GitHub Pages

Run:

`npm run build:github`

Then publish the contents of `dist/task-portal/browser` to the GitHub Pages branch/folder configured for your repository. The `./` base href is included to support project pages hosted under a repository path.

If you use a GitHub Actions deployment workflow, configure it to upload the contents of `dist/task-portal/browser` as the Pages artifact.

## Login background videos

The login page plays a muted 720p montage of construction and site safety footage, loading one clip at a time. Keep the five `src/assets/*-hd.mp4` montage files in the repository. The clips play in order: [construction workforce](https://www.pexels.com/video/blue-collar-workers-on-construction-site-10810473/), [workers on site](https://www.pexels.com/video/workers-walking-in-construction-site-5434223/), [construction safety briefing](https://www.pexels.com/video/engineers-having-a-discussion-8964378/), [construction teamwork](https://www.pexels.com/video/construction-workers-collaborating-on-site-30331740/), and [scaffolding safety inspection](https://www.pexels.com/video/construction-workers-inspecting-building-site-scaffolding-32244795/).

## Design

The original colour palette, spacing, cards, responsive table-to-mobile layout, buttons, status pills, and logo are retained. Styling is now isolated in `src/app/app.component.css`, while page structure is in the HTML template and application logic/types are in the TypeScript component.

## Important

The original frontend used a client-side login flow that calls the existing Apps Script endpoint. This conversion preserves that behaviour; it does not redesign authentication or change backend security.
