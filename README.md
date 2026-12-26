<div align="center">

<img src="Docs/banner.svg" alt="Steward VBS — self-hosted Vacation Bible School management covering registration, daily check-in and reporting" width="100%"/>

<br/><br/>

<a href="https://github.com/24Skater/StewardVBS/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/24Skater/StewardVBS/ci.yml?style=flat-square&label=CI&labelColor=0D1B2E&color=F97316" alt="CI"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-F97316?style=flat-square&labelColor=0D1B2E" alt="MIT licence"></a>
<img src="https://img.shields.io/badge/self--hosted-yes-6B7A8D?style=flat-square&labelColor=0D1B2E" alt="Self-hosted">
<img src="https://img.shields.io/badge/docker-ready-6B7A8D?style=flat-square&labelColor=0D1B2E" alt="Docker ready">

<br/><br/>

**[Quick start](#quick-start)** &nbsp;·&nbsp;
**[What it does](#what-it-does)** &nbsp;·&nbsp;
**[Architecture](#architecture)** &nbsp;·&nbsp;
**[Status](#status)** &nbsp;·&nbsp;
**[Docs](#documentation)**

</div>

---

Vacation Bible School runs for one week a year, and the software for it is
usually a spreadsheet, a clipboard, and one volunteer who knows where everything
is. Steward VBS replaces that with something a church runs on its own server:
register students, check them in each morning, and print the roster the
children's director actually asked for.

Free, self-hosted, and built by someone who volunteers in ministry.

> *"Whatever you do, work at it with all your heart, as working for the Lord."* — Colossians 3:23

---

## Contents

- [Screenshots](#screenshots)
- [What it does](#what-it-does)
- [Quick start](#quick-start)
- [First-time setup](#first-time-setup)
- [Deployment](#deployment)
- [Configuration](#configuration)
- [Architecture](#architecture)
- [User roles](#user-roles)
- [Integrations](#integrations)
- [Status](#status)
- [The Steward family](#the-steward-family)
- [Documentation](#documentation)
- [Security](#security)
- [Contributing](#contributing)
- [Licence](#licence)

---

## Screenshots

<div align="center">

**Dashboard — live stats, enrollment tracking, and recent activity**

<img src="Docs/screenshots/dashboard.png" alt="Dashboard" width="900"/>

</div>

<br/>

<table align="center">
<tr>
<td align="center">
<strong>Student roster</strong><br/>
<img src="Docs/screenshots/students.png" alt="Students" width="440"/>
</td>
<td align="center">
<strong>Reports &amp; exports</strong><br/>
<img src="Docs/screenshots/reports.png" alt="Reports" width="440"/>
</td>
</tr>
<tr>
<td align="center">
<strong>Daily check-in</strong><br/>
<img src="Docs/screenshots/checkin.png" alt="Check-In" width="440"/>
</td>
<td align="center">
<strong>Branding &amp; settings</strong><br/>
<img src="Docs/screenshots/admin-settings.png" alt="Admin Settings" width="440"/>
</td>
</tr>
</table>

---

## What it does

<table>
  <tr>
    <td align="center" valign="top" width="220">
      <img src="Docs/icons/students.svg" width="48" height="48" alt="Students"/>
      <br/><strong>Student Management</strong>
      <br/><sub>Register students with categories, shirt sizes, teacher assignments, and payment status. Full search and filter support.</sub>
    </td>
    <td align="center" valign="top" width="220">
      <img src="Docs/icons/checkin.svg" width="48" height="48" alt="Check-In"/>
      <br/><strong>Quick Check-In</strong>
      <br/><sub>Fast daily attendance tracking. Search by name, filter by category, and mark present with a single tap.</sub>
    </td>
    <td align="center" valign="top" width="220">
      <img src="Docs/icons/analytics.svg" width="48" height="48" alt="Analytics"/>
      <br/><strong>Dashboard Analytics</strong>
      <br/><sub>Visual charts for enrollment by category, age distribution, payment status, and teacher assignments.</sub>
    </td>
  </tr>
  <tr>
    <td align="center" valign="top" width="220">
      <img src="Docs/icons/reports.svg" width="48" height="48" alt="Reports"/>
      <br/><strong>Reports &amp; Exports</strong>
      <br/><sub>Generate student rosters, attendance records, schedule exports, and enrollment summaries on demand.</sub>
    </td>
    <td align="center" valign="top" width="220">
      <img src="Docs/icons/roles.svg" width="48" height="48" alt="Roles"/>
      <br/><strong>Role-Based Access</strong>
      <br/><sub>Admin, Staff, and Viewer roles. Granular permissions enforced on every route and server action.</sub>
    </td>
    <td align="center" valign="top" width="220">
      <img src="Docs/icons/selfhosted.svg" width="48" height="48" alt="Self-Hosted"/>
      <br/><strong>Fully Self-Hosted</strong>
      <br/><sub>Your data stays on your server. No third-party storage, no subscription fees, no vendor lock-in.</sub>
    </td>
  </tr>
  <tr>
    <td align="center" valign="top" width="220">
      <img src="Docs/icons/security.svg" width="48" height="48" alt="Security"/>
      <br/><strong>Security-First</strong>
      <br/><sub>Rate limiting, account lockout, RBAC, IDOR protection, Zod validation, and webhook secret enforcement.</sub>
    </td>
    <td align="center" valign="top" width="220">
      <img src="Docs/icons/forms.svg" width="48" height="48" alt="Google Forms"/>
      <br/><strong>Google Forms Integration</strong>
      <br/><sub>Parents self-register via a Google Form. Students sync to Steward VBS automatically via Apps Script webhook.</sub>
    </td>
    <td align="center" valign="top" width="220">
      <img src="Docs/icons/analytics.svg" width="48" height="48" alt="Branding"/>
      <br/><strong>Church Branding</strong>
      <br/><sub>Customize the site name, logo, primary colors, contact info, and welcome message from the admin panel.</sub>
    </td>
  </tr>
</table>

---

## Quick start

**Requirements:** Node.js 20+ (Node 24 recommended; the Docker image uses 24), Docker

```bash
git clone https://github.com/24Skater/StewardVBS
cd vbs-app
npm install
cp .env.example .env   # fill in DATABASE_URL, NEXTAUTH_URL, NEXTAUTH_SECRET
```

```bash
docker compose up -d        # start PostgreSQL
npx prisma migrate dev      # apply schema
npm run dev                 # http://localhost:3000
```

The setup wizard launches automatically on first visit.

<details>
<summary>Seed with sample data</summary>

```bash
npx tsx prisma/seed.ts
```

Creates 20+ sample students, a VBS event, and category assignments so you can explore the full UI immediately.

</details>

<details>
<summary>Generate NEXTAUTH_SECRET</summary>

**macOS / Linux / Git Bash**
```bash
openssl rand -base64 32
```

**Windows PowerShell**
```powershell
[Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Minimum 0 -Maximum 256 }))
```

</details>

<details>
<summary>Run the test suite</summary>

```bash
npm test              # unit tests (Vitest)
npm run test:e2e      # end-to-end tests (Playwright)
npm run test:coverage # coverage report
```

</details>

---

## First-time setup

The setup wizard appears automatically on first launch — no manual database seeding or config file editing required.

| Step | Where | What to do |
|------|-------|------------|
| 1 | `/setup` | Create the first admin account |
| 2 | `/auth/signin` | Sign in with your new credentials |
| 3 | `/admin/settings` | Set church name, logo, and brand colors |
| 4 | `/admin/events/new` | Create your VBS event with dates and theme |
| 5 | `/admin/events` | Mark the event active to enable check-in |
| 6 | `/admin/integrations/google-forms` | *(Optional)* Enable parent self-registration |

---

## Deployment

### Docker Compose

The recommended path for any production deployment.

```bash
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml exec app npx prisma migrate deploy
```

<details>
<summary>Traefik with automatic SSL (Let's Encrypt)</summary>

```bash
docker compose -f docker-compose.traefik.yml up -d --build
```

Set `TRAEFIK_EMAIL` and your domain in `.env`. Traefik handles certificate provisioning automatically — no manual cert management.

</details>

<details>
<summary>Cloudflare Tunnel — zero open ports (recommended for home servers)</summary>

1. Create a tunnel in the [Cloudflare Zero Trust dashboard](https://one.dash.cloudflare.com)
2. Point the tunnel to `http://localhost:3000`
3. Free SSL and DDoS protection handled by Cloudflare automatically

No router port-forwarding required. See [`Docs/PRODUCTION_ENV_EXAMPLE.md`](Docs/PRODUCTION_ENV_EXAMPLE.md) for the full configuration reference.

</details>

<details>
<summary>Manual / bare metal</summary>

```bash
npm ci
npx prisma migrate deploy
npm run build
npm start
```

Use `pm2` or a `systemd` unit to keep the process running across reboots.

</details>

---

## Configuration

All configuration is via environment variables. Start from `.env.example`.

**Upgrading: open registration is gone.** Invite people from **Admin → Users → Invite User**. Until now anybody who could reach the site could make themselves a Viewer account, so go through `/admin/users`, look at every account, Admin and Staff as well as Viewer, and **Remove** anybody you do not recognise. Then look at the pending invitations on `/admin/users/invite` and cancel any you did not expect. Upgrading changes and deletes no accounts.

**Upgrading?** Check that `NEXTAUTH_URL` is set to the address people use. Production no longer emails a link without it. With Microsoft sign-in, also set `AZURE_AD_TENANT_ID` to your organisation: without one, Microsoft sign-in does not accept invitations. With password login off, somebody who accepts an invitation loses their old password: if you turn passwords back on, they must reset it.

### Required

| Variable | Description |
|----------|-------------|
| `DATABASE_URL` | PostgreSQL connection string — `postgresql://user:pass@host:5432/db` |
| `NEXTAUTH_URL` | Full public URL of the app — `https://vbs.yourchurch.org`. Needed in production: without it no sign-in, password reset or invitation email is sent |
| `NEXTAUTH_SECRET` | Randomly generated 32-byte base64 string |

Also set `TZ` to your church's time zone, such as `America/Chicago`. Without it the server uses UTC, and an evening check-in in America counts as the next day. Set it before you type the schedule: changing it later moves the times of sessions already entered.

### Email — sign-in links, password resets and invitations

VBS emails three things: magic sign-in links, password reset links and invitations to new users. Each carries the church's name, colour and logo from Admin → Settings; the sender stays what `EMAIL_FROM` says. Without a mail server everything else works:

| Without email | What happens |
|---------------|--------------|
| Invitations | Created as usual. The page says nothing was emailed and gives you the link to send yourself. |
| Password reset | Nothing is sent, and the log records the failure. |
| Magic link | In development the link is written to the log. In production nothing is sent: the sign-in page leaves the choice out, or says so when it is the only form there is. The exception is when email and password sign-in is off and no other provider is set, in which case the link is logged so you are not locked out. |

`smtp.example.com`, the host in `.env.example`, counts as no mail server.

**Locked out because the mail server broke, with password sign-in off?** Clear `EMAIL_SERVER_HOST` and `EMAIL_SERVER` and restart. Ask for a sign-in link again and take it from the log. If Google, Microsoft or single sign-on is configured the link is not logged: sign in with that, or remove `ALLOW_LOCAL_PASSWORD_LOGIN=false` to use a password.

One address is mailed at most 3 invitations in 10 minutes, and one church at most 50 an hour. Over that, invitations are still created and the page gives you the link.

| Variable | Default | Description |
|----------|---------|-------------|
| `EMAIL_FROM` | — | Sender address — `noreply@yourchurch.org` |
| `EMAIL_SERVER_HOST` | — | SMTP host (Gmail, SendGrid, AWS SES, etc.) |
| `EMAIL_SERVER_PORT` | `587` | SMTP port |
| `EMAIL_SERVER_USER` | — | SMTP username |
| `EMAIL_SERVER_PASSWORD` | — | SMTP password |
| `EMAIL_SERVER_SECURE` | `false` | Set `true` for TLS from the start on a custom port. Port 465 does this by itself |

Leave `EMAIL_SERVER_USER` empty for a relay that takes no sign-in. The connection must be encrypted (STARTTLS, or port 465) when there is a user name, and always for sign-in links, except to a relay on the same machine or private network. A public relay with no user name and no STARTTLS still carries password resets and invitations, but not sign-in links.

### OAuth — optional

| Variable | Description |
|----------|-------------|
| `GOOGLE_CLIENT_ID` | Google OAuth app client ID |
| `GOOGLE_CLIENT_SECRET` | Google OAuth app client secret |
| `MICROSOFT_CLIENT_ID` | Azure AD / Microsoft Entra app client ID |
| `MICROSOFT_CLIENT_SECRET` | Azure AD / Microsoft Entra app client secret |

### Google Forms — optional

| Variable | Description |
|----------|-------------|
| `GOOGLE_FORMS_WEBHOOK_SECRET` | Shared secret validated on each incoming webhook request |

---

## Architecture

```
Browser (React + Tailwind CSS)
        │
        ▼
Next.js 15 App Router ──── NextAuth.js v5
        │                       │
        │              ┌────────┴────────┐
        │              │ Magic Link      │
        │              │ Google OAuth    │
        │              │ Microsoft OAuth │
        │              │ Credentials     │
        │              └─────────────────┘
        │
        ├── Server Actions & API Routes
        │
        ▼
Prisma ORM ──── PostgreSQL 16
```

```
src/
├── app/
│   ├── admin/            Admin panel
│   │   ├── events/       Event management
│   │   ├── integrations/ Google Forms webhook config
│   │   ├── settings/     Branding & church info
│   │   └── users/        User & role management
│   ├── api/              REST endpoints + webhook receiver
│   ├── attendance/       Attendance record views
│   ├── checkin/          Daily check-in interface
│   ├── dashboard/        Analytics & stats
│   ├── reports/          Export center
│   ├── schedule/         Event schedule management
│   ├── setup/            First-launch wizard
│   └── students/         Student CRUD
├── components/           Shared UI components
└── lib/                  Auth config, Prisma client, utilities
prisma/
├── schema.prisma         Database schema
└── migrations/           Migration history
```

---

## User roles

| Role | Capabilities |
|------|-------------|
| **Admin** | Full access — admin panel, settings, events, user management, all data |
| **Staff** | Manage students, run check-in, view schedules and attendance |
| **Viewer** | Read-only — the dashboard |

Accounts are by invitation only. After the first administrator is set up, nobody can register or sign in for the first time without one.

To invite somebody, open **Admin → Users → Invite User** (`/admin/users/invite`), enter their email address and pick a role. The invitation is emailed; if email is not set up, or sending fails, the page shows the link for you to copy and send yourself. A link works once, for that address, for 7 days.

To take somebody's access away, choose **Remove** next to them on `/admin/users`. This removes them from your church and cancels unused invitations addressed to them or sent by them; it does not delete records they entered. Changing an administrator to another role cancels the unused administrator invitations they sent.

---

## Integrations

### Google Forms self-registration

Parents register children through a Google Form — no Steward VBS account needed on their end.

1. Enable in **Admin → Integrations → Google Forms**
2. Create a Google Form with the required student fields
3. Open **Script Editor** in Google Forms and paste the provided Apps Script
4. Students appear automatically in Steward VBS on each form submission

Full walkthrough: [`Docs/GOOGLE_FORMS_INTEGRATION.md`](Docs/GOOGLE_FORMS_INTEGRATION.md)

### Sign-in providers

| Provider | What to configure |
|----------|-------------------|
| Email magic link | SMTP variables only |
| Email + password | No additional setup |
| Google OAuth | `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` |
| Microsoft / Azure AD | `MICROSOFT_CLIENT_ID` + `MICROSOFT_CLIENT_SECRET` |

---

## Status

Pre-production. No church has yet run a live VBS week on it, which is the honest
framing for software whose busiest day is a Monday morning with forty children
in a queue.

**Shipped and working:** student management with categories, shirt sizes,
teacher assignment and payment status; daily check-in and attendance records;
dashboard analytics; the reports and export centre; Google Forms
self-registration through the Apps Script webhook; Google and Microsoft OAuth;
church branding; and the first-launch setup wizard.

**Planned:** email reminders and confirmations, a PWA with mobile-optimised
check-in, multi-language support, Planning Center integration, and online
payment processing.

**Worth knowing before a live week:** check-in has not been load-tested against a
real morning rush, and there is no offline mode — if the network drops, check-in
stops. Take a database backup before every update.

---

## The Steward family

Steward is five applications on one design system. Each one runs standalone and
self-hosted — nothing here requires the others, or us.

| Application                                                 | What it does                                 |
| ----------------------------------------------------------- | -------------------------------------------- |
| **[Congregation](https://github.com/24Skater/StewardChMS)** | Members, giving, worship planning, reporting |
| **[StewardPOS](https://github.com/24Skater/stewardpos)**    | Point of sale, inventory, returns            |
| **[Table](https://github.com/24Skater/steward-table)**      | Food orders, kitchen display, delivery       |
| **[VBS](https://github.com/24Skater/StewardVBS)**           | Registration, check-in, reporting            |
| **[Display](https://github.com/24Skater/steward-display)**  | Lobby screens, announcements, TV pairing     |

They share one design system — [Steward Brand](https://github.com/24Skater/steward-brand),
the tokens, components and icons every screen is built from.

---

## Documentation

| Document | What is in it |
| --- | --- |
| [`Docs/HOSTING.md`](Docs/HOSTING.md) | Running it in production, and the invariants that matter |
| [`Docs/GOOGLE_FORMS_INTEGRATION.md`](Docs/GOOGLE_FORMS_INTEGRATION.md) | Parent self-registration, start to finish |
| [`Docs/ADMIN_PANEL.md`](Docs/ADMIN_PANEL.md) | Every admin screen and what it controls |
| [`Docs/SECURITY_COMPLETE.md`](Docs/SECURITY_COMPLETE.md) | The full security posture |
| [`Docs/PRODUCTION_ENV_EXAMPLE.md`](Docs/PRODUCTION_ENV_EXAMPLE.md) | Production configuration reference |

---

## Security

Steward VBS is built with multiple layers of defense:

- **Input validation** — all inputs validated via Zod schemas before processing
- **SQL injection** — prevented by Prisma's parameterized queries
- **XSS** — output escaped; no raw `dangerouslySetInnerHTML`
- **CSRF** — protected via NextAuth and Next.js Server Actions
- **Rate limiting** — enforced on authentication and sensitive endpoints
- **Account lockout** — triggered after repeated failed login attempts
- **RBAC** — enforced on every API route and server action, not just the UI
- **IDOR protection** — users can only access resources they are authorized for
- **Webhook validation** — Google Forms webhook requires a shared secret
- **Upload validation** — image type and size limits enforced server-side

Full security documentation: [`Docs/SECURITY_COMPLETE.md`](Docs/SECURITY_COMPLETE.md)

**Recommended production hardening:**

```
1. Cloudflare Tunnel      — no open ports on your network
2. HTTPS everywhere       — via Traefik or Cloudflare (free)
3. Strong NEXTAUTH_SECRET — 32+ random bytes, rotated on breach
4. Regular DB backups     — before every update
```

---

## Contributing

Contributions are welcome — especially from those in ministry who understand the real-world needs of VBS volunteers and coordinators.

```bash
git clone https://github.com/24Skater/StewardVBS
cd vbs-app && npm install
npm run dev          # dev server with hot reload
npm test             # unit tests
npm run test:e2e     # Playwright end-to-end
```

Before opening a pull request, please read [CONTRIBUTING.md](CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md). For significant changes, open an issue first so the approach can be discussed.

---

## Licence

[MIT](./LICENSE) — free to use, modify, and self-host.

> *"Let the little children come to me, and do not hinder them,*
> *for the kingdom of heaven belongs to such as these."*
> — Matthew 19:14

Built with prayer and purpose for the Church.
