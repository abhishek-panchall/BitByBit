# BitByBit Platform v1.0 Foundation

## What is included
- Responsive BitByBit front-end
- Student registration/login and dashboard
- Learning modules + progress
- Applications and project submissions
- Mentor accounts, assignments and project reviews
- Admin console and application management
- Completion-gated certificate issuance
- Public certificate verification page + API
- Terms, privacy and refund policy starter pages
- CSRF protection for state-changing APIs
- Helmet security middleware + rate limiting
- URL validation for project links
- Health endpoint
- Docker + Render deployment configuration
- Payment-ready checkout endpoint that intentionally does NOT collect money until a real payment provider is configured

## Run locally
1. Install Node.js 20+
2. Copy `.env.example` to `.env`
3. Set a long random `SESSION_SECRET`
4. Set `ADMIN_EMAIL` and a strong `ADMIN_PASSWORD`
5. Run `npm install`
6. Run `npm start`
7. Visit `http://localhost:3000`

## Main pages
- `/index.html` — public site
- `/login.html` — student login/register
- `/dashboard.html` — student dashboard
- `/learn.html` — learning workspace
- `/mentor.html` — mentor workspace
- `/admin.html` — admin console
- `/verify.html` — public certificate verification

## Before a real public launch
1. Put the site behind HTTPS.
2. Use a managed production database/backups rather than local SQLite if scale requires it.
3. Add email verification and password reset.
4. Add production-grade CSRF/session/audit controls and dependency scanning.
5. Configure secure file storage if students upload documents.
6. Integrate a legitimate payment gateway only after finalizing prices, invoices, refunds and tax requirements.
7. Get legal review of terms, privacy, refunds, intellectual property and certificate wording.
8. Publish real mentor identities/credentials and a transparent assessment rubric.
9. Clearly disclose what the certificate means and does not mean.
10. Do not claim VTU/university/government accreditation, placement guarantees or company affiliation without genuine written authorization.
11. Add accessibility, backup/restore, monitoring and incident-response testing.
