# VerifiX | AI-Powered Deepfake Detection Platform

VerifiX is a MERN application for checking images for signs of AI generation or manipulation. It uses Reality Defender for detection and Google Gemini to explain the results in plain language. Users can review individual detection signals, keep a scan history, and reuse saved results for identical uploads to avoid unnecessary repeat scans.

## Features

- **Image analysis:** Upload a JPEG, PNG, WebP or GIF and review the detector's verdict, score, individual checks and file information.
- **AI explanations:** Gemini turns detection evidence into a short summary, limitations and a recommended next step. A local explanation is available if Gemini is disabled or fails.
- **Guest scanning:** Try one scan without an account, subject to a 24-hour network-based trial limit.
- **Account and history:** Register, sign in, browse paginated scan history, open previous reports and delete individual entries.
- **Dashboard:** View total scans, unique images, verdict counts and recent activity.
- **Duplicate detection:** SHA-256 hashing and a shared analysis cache prevent unnecessary repeat provider calls.
- **Scan recovery:** Check the result of an accepted upload again after a temporary connection failure, without uploading the image a second time.

> Detection results are estimates, not proof of an image's origin or authenticity. The application does not establish who created an image or identify exactly what was edited.

## Tech Stack

| Layer | Technologies |
| --- | --- |
| Frontend | ![React](https://img.shields.io/badge/React-20232A?style=flat-square&logo=react&logoColor=61DAFB) ![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white) ![React Router](https://img.shields.io/badge/React%20Router-CA4245?style=flat-square&logo=reactrouter&logoColor=white) ![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white) ![Axios](https://img.shields.io/badge/Axios-5A29E4?style=flat-square&logo=axios&logoColor=white) |
| Backend | ![Node.js](https://img.shields.io/badge/Node.js-339933?style=flat-square&logo=nodedotjs&logoColor=white) ![Express](https://img.shields.io/badge/Express-343434?style=flat-square&logo=express&logoColor=white) ![Sharp](https://img.shields.io/badge/Sharp-99CC00?style=flat-square&logo=sharp&logoColor=black) ![JWT](https://img.shields.io/badge/JWT-252525?style=flat-square&logo=jsonwebtokens&logoColor=white) |
| Database | ![MongoDB](https://img.shields.io/badge/MongoDB-47A248?style=flat-square&logo=mongodb&logoColor=white) ![Mongoose](https://img.shields.io/badge/Mongoose-880000?style=flat-square&logo=mongoose&logoColor=white) |
| AI services | ![Reality Defender](https://img.shields.io/badge/Reality%20Defender-20232A?style=flat-square) ![Google Gemini](https://img.shields.io/badge/Gemini-3B82F6?style=flat-square&logo=googlegemini&logoColor=white) |
| Language & tooling | ![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black) ![Vitest](https://img.shields.io/badge/Vitest-6E9F18?style=flat-square&logo=vitest&logoColor=white) ![ESLint](https://img.shields.io/badge/ESLint-4B32C3?style=flat-square&logo=eslint&logoColor=white) ![GitHub Actions](https://img.shields.io/badge/GitHub%20Actions-2088FF?style=flat-square&logo=githubactions&logoColor=white) |
| Deployment | ![Render](https://img.shields.io/badge/Render-000000?style=flat-square&logo=render&logoColor=white) |

React 19, Context API, Recharts and Lucide build the interface. The API runs on Node.js 24 with Express 5, Mongoose 9, Multer and bcrypt. Both AI services use native server-side `fetch()`.

## Architecture

The frontend and backend are separate applications. The React client communicates with the Express REST API; provider credentials and database access remain on the server.

```mermaid
flowchart TD
    UI["React client"]
    API["Express API · /api/v1"]
    AUTH["Authentication"]
    UPLOAD["Upload validation · Multer + Sharp"]
    SCAN["Scan controller · job receipts"]
    CACHE["SHA-256 · analysis cache"]
    DETECT["Reality Defender adapter"]
    REPORT["Gemini report service"]
    HISTORY["History and dashboard"]
    DB[("MongoDB")]
    RD["Reality Defender API"]
    GEMINI["Gemini API"]

    UI -->|"REST · multipart upload"| API
    API -->|"JSON · 202 + status polling"| UI
    API --> AUTH
    AUTH --> DB
    API --> UPLOAD
    UPLOAD --> SCAN
    SCAN --> CACHE
    SCAN -->|"Scan jobs and history snapshots"| DB
    CACHE <-->|"Versioned results and leases"| DB
    CACHE -->|"Missing or expired result"| DETECT
    DETECT --> RD
    DETECT --> REPORT
    CACHE -->|"Report refresh only"| REPORT
    REPORT -->|"Normalized evidence only"| GEMINI
    REPORT -->|"Validated or fallback report"| CACHE
    API --> HISTORY
    HISTORY --> DB
```

### Image scanning

1. The [upload middleware](backend/src/middleware/upload.middleware.js) checks the declared image type against the decoded format, limits the file to 10 MiB and checks dimensions and frame count. Signed-in scans also generate a small JPEG thumbnail.
2. The [scan controller](backend/src/controllers/scan.controller.js) applies account or guest limits and hashes the original image bytes with SHA-256.
3. The [analysis service](backend/src/services/analysis.service.js) looks for a reusable result in MongoDB. If a new detection is needed, it claims the cache entry before contacting the provider.
4. The [Reality Defender service](backend/src/services/realityDefender.service.js) requests a signed upload URL, sends the image and polls for the result. It normalizes verdicts and scores before passing the evidence to the application.
5. The [Gemini report service](backend/src/services/geminiReport.service.js) explains the normalized result. It does not inspect the uploaded image or choose the detection verdict.
6. For a signed-in user, the result is saved as a private history snapshot. Guest results are available through a temporary scan receipt.

### Asynchronous scans

Image analysis can outlast an ordinary HTTP request. The client submits scans with `?async=1`; the API responds with HTTP 202 and a job ID while processing continues. The [scan client](frontend/src/lib/scan.js) polls the status endpoint every three seconds.

A browser-generated receipt allows the client to recover from a lost upload acknowledgement. If polling fails temporarily, the scan screen offers a **Check result** action. Receipts expire, and an interrupted server-side job may need a new scan. This is an in-process workflow, not a durable distributed job queue.

### Analysis caching

I separated reusable detection results from user history so that submitting the same file does not require another paid detection while a valid result is cached.

- The cache key combines the detection version with the SHA-256 hash of the original file.
- New cache entries expire after seven days by default. MongoDB leases and a unique key coordinate concurrent requests for identical files.
- An accepted detector request can be resumed within its configured recovery window rather than blindly sending another upload.
- The detection is saved before requesting a Gemini explanation. A failed explanation can be retried later without repeating the detection.
- A user's history saves its own result snapshot, so previous reports remain readable after the shared cache expires.

The hash compares exact file contents; resizing, recompressing or otherwise changing an image normally produces a different key.

### Interpreting the detection

| Verdict | Meaning |
| --- | --- |
| Authentic | No clear signs of manipulation were detected. |
| Manipulated | Possible editing or AI generation was flagged. |
| Suspicious | Some signals call for further review. |
| Inconclusive | The detector did not reach a dependable conclusion. |

VerifiX preserves the provider's overall verdict. When the model summary and overall verdict disagree, the summary is shown separately rather than attaching its score to the wrong conclusion. Missing scores remain unavailable instead of being replaced with zero.

Gemini receives only normalized detection evidence (verdict, scores and categories), not the original image, filename or account information. The server requests a structured JSON explanation with three fields:

- `summary`
- `what_this_means`
- `recommended_action`

Invalid, incomplete or unavailable explanations are replaced by a deterministic local report; the detection result remains unchanged.

## Project Structure

```text
VerifiX-Deepfake-Detection-AI/
├── backend/
│   ├── src/
│   │   ├── config/            # Environment, database and provider settings
│   │   ├── controllers/       # Auth, scan, history and dashboard
│   │   ├── middleware/        # Auth, request limits and image validation
│   │   ├── models/            # Accounts, scan history, cache, jobs and quotas
│   │   ├── routes/            # REST endpoints
│   │   ├── services/          # Detection, reports, cache and quotas
│   │   ├── utils/
│   │   └── app.js
│   ├── test/
│   ├── server.js
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── build/                 # Build-time public page generation
│   ├── public/
│   ├── src/
│   │   ├── assets/
│   │   ├── components/
│   │   ├── context/           # Authentication state
│   │   ├── lib/               # API client, scanning and result formatting
│   │   ├── pages/
│   │   └── routes/
│   ├── test/
│   ├── .env.example
│   ├── vite.config.js
│   └── package.json
├── .github/workflows/ci.yml
├── .nvmrc
├── render.yaml
└── README.md
```

### Database models

| Model | Purpose |
| --- | --- |
| `User` | Profile, password hash and active session identifiers |
| `ImageAnalysis` | Versioned, shared detection/report cache and processing lease |
| `UserScan` | Owner-scoped scan snapshot, title, thumbnail and timestamp |
| `ScanJob` | Short-lived scan receipt, completion reference or failure |
| `GuestScan` | Trial reservation and expiry for a network fingerprint |
| `Quota` | Atomic daily usage counters |

History and dashboard queries are scoped to the signed-in user. The history collection uses compound indexes for newest-first pagination and counting unique images.

## Getting Started

### Prerequisites

- Node.js 24.x and npm
- A running MongoDB instance (local or hosted)
- A Reality Defender API key
- A Google Gemini API key (optional)

### 1. Clone the repository

```bash
git clone https://github.com/shivanshpawar/VerifiX-Deepfake-Detection-AI.git
cd VerifiX-Deepfake-Detection-AI
```

### 2. Install dependencies

From the repository root:

```bash
npm ci --prefix backend
npm ci --prefix frontend
```

### 3. Configure the backend

Copy [backend/.env.example](backend/.env.example) to `backend/.env` and set the database connection and API credentials.

```dotenv
NODE_ENV=development
PORT=3000
MONGO_URI=mongodb://127.0.0.1:27017/verifix
JWT_SECRET=
REALITY_DEFENDER_API_KEY=
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.8-flash
FRONTEND_ORIGINS=http://localhost:5173,http://localhost:5174
COOKIE_SAME_SITE=lax
COOKIE_SECURE=false
```

Generate a random JWT secret and paste it into `JWT_SECRET`:

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

The server requires a secret of at least 32 bytes. Use a different, private secret for deployment. Leave `GEMINI_API_KEY` blank if you only want the standard explanations. The configured Gemini model depends on availability for your API key.

### 4. Configure the frontend

Copy [frontend/.env.example](frontend/.env.example) to `frontend/.env`. For local development, replace the example API URL with:

```dotenv
VITE_API_BASE_URL=http://localhost:3000/api/v1
```

Do not put database credentials, JWT secrets or provider keys in the frontend environment.

### 5. Run both applications

Open two terminals at the repository root.

**Backend**

```bash
npm --prefix backend run dev
```

**Frontend**

```bash
npm --prefix frontend run dev
```

Open [http://localhost:5173](http://localhost:5173). The API runs on port 3000. Check readiness at [http://localhost:3000/health/ready](http://localhost:3000/health/ready).

### Other backend settings

| Variable | Default | Purpose |
| --- | --- | --- |
| `AUTH_COOKIE_MAX_AGE_MS` | 86400000 | Session lifetime (24 hours) |
| `TRUST_PROXY_HOPS` | 0 locally; 1 in production | Trusted proxy count |
| `MAX_CONCURRENT_SCANS` | 4 | In-process concurrent scan limit |
| `DAILY_ACCOUNT_SCANS` | 25 | Daily scan allowance per account |
| `DAILY_PROVIDER_SCANS` | 250 | Daily quota for new detections and, separately, report calls |
| `DETECTION_TIMEOUT_MS` | 120000 | Detection deadline |
| `REPORT_TIMEOUT_MS` | 25000 | Explanation deadline |
| `CACHE_DAYS` | 7 | New analysis cache lifetime in days |

See the environment example and [configuration validator](backend/src/config/env.js) for the accepted ranges.

## API Reference

Base URL: `/api/v1`

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/auth/register` | Public | Create an account |
| POST | `/auth/login` | Public | Sign in |
| POST | `/auth/logout` | Session | Revoke the current session |
| GET | `/auth/session` | Public | Check or restore a session |
| GET | `/auth/me` | Member | Current user and remaining session time |
| POST | `/scan/image` | Member | Analyze an image and save the report |
| POST | `/scan/guest/image` | Guest | Analyze an image using the trial |
| GET | `/scan/status/:id` | Member | Retrieve an asynchronous scan |
| GET | `/scan/guest/status/:id` | Guest | Retrieve a guest scan |
| GET | `/history?page=1&limit=10` | Member | Paginated scan history |
| GET | `/history/:id` | Member | Read a saved report |
| DELETE | `/history/:id` | Member | Delete a saved report |
| GET | `/dashboard` | Member | Scan statistics and recent activity |

Health checks live outside the API prefix: `GET /health/live` and `GET /health/ready`.

Scan requests use `multipart/form-data` with one `image` file and an optional `title` (up to 100 characters). The asynchronous endpoints respond with HTTP 202 while work is pending and JSON once the result is ready. Errors include a code and a human-readable message.

**Upload limits:** JPEG, PNG, WebP and GIF; maximum 10 MiB per file and 24 million pixels across frames.

## Authentication and Data Handling

The default session uses a signed JWT in an HTTP-only cookie. The server checks the JWT issuer, audience, expiry and active session ID in MongoDB. Logging out revokes that session. Passwords are hashed with bcrypt; new accounts require at least 12 characters and at most 72 UTF-8 bytes.

If cross-site cookies are blocked, the app can use a short-lived bearer session kept in the current tab’s memory, not localStorage.

Additional safeguards include:

- Exact-origin CORS rules, Helmet headers, request-size limits and rate limiting.
- File decoding and pixel-count validation before sending provider requests.
- Server-side quotas, guest reservation checks and bounded provider timeouts.
- Owner-scoped history and scan receipts; provider credentials and raw responses are not exposed in public reports.
- Request IDs and route-level logs without query strings or scan receipt IDs.

Uploads are processed in memory. For a new detection, the original file (including embedded metadata) is sent to Reality Defender. The application stores the image fingerprint and result; member history also stores a small preview. Reports expose only whether EXIF is present, not its contents. Removing a history entry does not delete the shared cache or data retained by an external provider.

Only upload images you have permission to share. See the application's [privacy information](https://verifix.onrender.com/privacy) and [terms](https://verifix.onrender.com/terms).

## Testing

Run the checks from the repository root:

```bash
npm --prefix backend test
npm --prefix frontend run lint
npm --prefix frontend test
```

For a local production build, set `VITE_API_BASE_URL=/api/v1` in `frontend/.env` before running:

```bash
npm --prefix frontend run build
```

That build expects an API reverse proxy at the same origin. For a split deployment, use the HTTPS API origin followed by `/api/v1` instead.

| Tests | Coverage |
| --- | --- |
| [Backend API](backend/test/api.test.js) | Authentication, ownership, uploads, concurrent duplicates, cache expiry, scan recovery and quotas |
| [Provider adapters](backend/test/providers.test.js) | Detection normalization, provider failures and report validation |
| [Frontend](frontend/test/) | Scan polling, result formatting, screen behavior and public page metadata |
| [GitHub Actions](.github/workflows/ci.yml) | Backend tests, frontend lint/tests/build and dependency audits |

The backend integration suite uses Supertest, Node's test runner and a temporary MongoDB instance through mongodb-memory-server-core. Provider calls are mocked. The temporary database may require a MongoDB binary download on the first run. The frontend uses Vitest and Testing Library.

## Deployment

The [Render configuration](render.yaml) defines a Node.js web service for the API and a static site for the frontend. Public pages receive build-generated metadata and a sitemap, while private application routes are marked noindex.

For separate HTTPS origins:

- Backend: set the required database and API credentials, `NODE_ENV=production`, `FRONTEND_ORIGINS` to the exact frontend origin, `COOKIE_SECURE=true` and `COOKIE_SAME_SITE=none`. Configure trusted proxy hops for the host.
- Frontend: set `VITE_API_BASE_URL` to the deployed HTTPS API origin followed by `/api/v1`, and `VITE_SITE_URL` to the public frontend origin.
- Keep the static rewrite rules from `render.yaml` so public pages and client-side routes resolve on direct visits.

The API has readiness checks and drains active scans on shutdown. Automatic Render deployment is disabled in the blueprint.

## Scope

VerifiX supports image files, not video or audio deepfake detection. Detection quality depends on the provider and source image. Guest reports are temporary, and no accuracy percentage is claimed.

## Author

**Shivansh Pawar**

[LinkedIn](https://www.linkedin.com/in/shivanshpawar/)

## License

[MIT](LICENSE) © 2026