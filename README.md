# Smart Career Guidance (Single-file Node.js + React CDN)

A minimal full-stack app that provides signal-driven career recommendations using a single-file Node.js backend (native `http` module, no controllers) and a React frontend via CDN (no build tools).

## Tech Choices
- Backend: Node.js native `http` in one file (`server.js`), organized as services
- Frontend: React 18 via CDN + HTM (JSX-less) under `public/`
- No bundlers, no controllers, minimal dependencies

## Run
```bash
npm start
```
Visit `http://localhost:3000`.

## API
- `GET /api/roles` → `{ roles: [{ id, title }] }`
- `GET /api/skills` → `{ skills: [{ id, label }] }`
- `POST /api/analyze` → body `{ userSkills: string[], interests: string[], timePerWeekHours: number }`
  - Returns `{ topMatches: [ { id, title, score, demandIndex, medianSalaryUsd, missingCore, missingAdjacent, plan } ] }`

## File Structure
- `server.js` — backend (single file, services style)
- `public/index.html`, `public/app.js`, `public/styles.css` — frontend
- `package.json`, `README.md`

## Notes
- All datasets are in-memory for demo purposes.
- You can modify skills and roles in `server.js` under the data service.
