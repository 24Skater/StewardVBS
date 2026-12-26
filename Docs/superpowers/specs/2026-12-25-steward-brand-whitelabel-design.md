# Steward Brand rebuild and white-labelling

Status: approved 2026-12-25. Each stage is its own pull request.

## Problem

- `layout.tsx` sets `data-theme="vbs"`. The tokens package matches `data-product="vbs"`, so the VBS theme has never applied.
- `globals.css` never loads the `@steward-apps/ui` styles or Tailwind preset, so the shared components render without most of their styling.
- 17 files use the shared components. About 30 hardcode greys, blues or hex colours.
- `AppSettings.primaryColor` and `secondaryColor` are stored but cannot be edited and are never shown.

## Decisions

| Topic | Decision | Why |
|---|---|---|
| Approach | Restyle screen by screen. Data and server logic stay as they are. | The app works; its styling does not. |
| Church colour | One colour. The server validates the hex and works out button text, hover, focus and active colours. Links, body text and status colours stay fixed. | One colour is the brand kit's rule. Allergy and warning colours must not change by church. |
| Old saved colours | Treat both old column defaults (`#2563eb`, `#E8B847`) as "not set". Not set means the VBS theme. | The first migration defaulted to blue. A later one changed the default but not existing rows. The stage 3 migration moves the blue rows to gold, so blue can be chosen again. |
| Theme overrides | A church colour also overrides `--st-primary-hover` and `--st-fg-on-primary`, and the unprefixed aliases. | The VBS theme fixes both, so a blue button would turn gold on hover. |
| Admins can change | Colour, logo (also the browser icon), site and church names, tagline, welcome and footer text, contact details, social links, Google Forms. Name and logo carry into badges and emails. | Nearly all of it is stored already. |
| Fixed | Layout, fonts, status colours, roles, security wording, sender address. | Safety and supportability. |
| New on/off switches | None. Google Forms keeps its switch. | A hidden link is not a disabled feature, and check-in could be switched off mid-event. |
| Navigation | Top bar. Phones also get a bottom bar: Check-In, Students, Attendance, More. | A sidebar takes width from check-in tablets. |
| Dark mode | None. The page is pinned to light. | VBS has no dark mode, and the 1.6 themes ship one. |

## Stages

1. **Foundation and navigation.** Upgrade tokens and ui to 1.6, load their styles, fix the theme attribute, rebuild the navigation and footer.
2. **Check-in, attendance and students.**
3. **White-label settings** with a live preview, and badges. The printed badge must use `emergencyContactsOf`, as the profile does, so a contact typed on the student form is not missing from it. It never prints the form's parent, who may have been taken off the list for a custody reason. Includes a database migration.
4. **Home, dashboard, admin and reports.**
5. **Sign-in, invitations and emails.** Waits for #25 and #26, which change the same screens.

A unit test lists finished files and fails if a hardcoded colour returns to one. Each stage adds its files. The rebuild is done when the list covers every screen.

## Rules for every stage

- At least as many test lines as code lines, spent on behaviour: contrast, church isolation, check-in flows.
- Keyboard and screen reader access, and touch targets of at least 44px for staff actions.
- No release during a church's VBS week.

## Risks

- The app looks half old and half new until stage 5.
- Stage 3 changes the database. Back it up before deploying.
