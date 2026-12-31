# TaskMinder mobile release plan

The iOS Swift project lives in a separate repository. Sections 1-7 are in work order.

## Release path

| Step | Scope | Status |
|------|-------|--------|
| v2.4.0 (web/backend) | Reports, moderation, word filter, feedback; required before any public iOS build | Complete on `develop` (backend, moderation panel, report/feedback UI), not released yet; live is still v2.3.2 |
| Public beta (iOS, no notifications) | TestFlight external testing; web hardening in 2.4.x/2.5.0 (TBD) | iOS shell basics done; no paid Apple account |
| Store release v2.5.0 (iOS, notifications) | App Store Germany, push via APNs | Not started |

## Decisions

- iOS App Store first, Germany only.
- Reports and moderation ship in v2.4.0, before any public iOS build.
- Beta without notifications; v2.5.0 adds them, sent directly through APNs.
- Free on web and iOS: no paid tiers, subscriptions, IAP, or StoreKit.
- Support iOS N and N-1 (iOS 26+ as of Sept 2026); re-evaluate.
- Manual validation through TestFlight; no automated iOS tests for v1.
- App loads the live `https://app.taskminder.de`; no `file://` copy, no custom URL scheme. Web fixes reach the app only after a deploy.

## Open decisions

- [ ] iOS release owner + backup (App Store Connect, signing keys, submissions, incidents).
- [ ] Native bridge small and versioned; web/backend stay compatible with the oldest supported app version.
- [ ] Back navigation: standalone mode replaces history (`loadingBar.ts:122`), so swipe-back (currently on in the shell) has nothing to return to. Decide before enabling standalone.

## Product scope

- [ ] Native offline/retry screens and enough native integration to be more than a website wrapper.
- [ ] Anonymous class sessions and accounts behave exactly as on the web.
- [ ] Durable homework/event routes (only `/join` and the uploads query parameter exist). Universal Links open the item after cold start/login, safe fallback if access is gone. Notifications reuse them.
- [ ] Beta: no notification entitlements, permissions, handlers, settings, store copy, or privacy declarations. No browser Web Push.

---

## 1. Moderation, policy, privacy (blocks any public build)

- [x] Backend for guideline 1.2 (v2.4.0, on `develop`): reports on items, accounts and the own class; bans and moderation panel; blocked words censored to `***` (usernames refused); DSA contact points; `support@taskminder.de` on legal pages and landing.
- [x] In-app report and feedback UI (v2.4.0, on `develop`): "Melden" on homework, events, uploads, members and the class; `/contact` for reports, bugs and feedback. Support contact visible in the app (`/contact`, footer), not only on legal pages.
- [ ] Block/hide design for shared class data.
- [x] Terms cover user-generated content: reports, moderation, appeals, word filter, feedback (v2.4.0). Keep upload filtering, rate limits, audit data, response procedures.
- [ ] Qualified review: target age, "16 or parental permission" rule, age rating, minors, teacher names, files, parental consent, German/EU data protection.
- [ ] Privacy policy and in-app text cover the iOS app: Apple processing, purpose, retention, deletion, transfers; APNs tokens at store release. Done in v2.4.0: reports, moderation, feedback, Brevo mails (third-party section now names the exception).
- [ ] Account deletion handles shared content, is easy to find in-app, later removes push installations.
- [ ] Remove or externally open Ko-fi links (`navbar.html:150-151`).
- [ ] AGPL-3.0-only and asset obligations for the iOS repo and App Store.

## 2. Account and App Store setup

- [ ] Enroll in the Apple Developer Program (99 €/year). Free Personal Team: simulator and own device (7-day profiles) only; no Associated Domains, push, TestFlight, App Store. Then verify account type, legal/seller name; record owner, backup, key rotation.
- [ ] App Store Connect record for `de.taskminder.app` (locks the bundle ID). Signing with the paid team ID (project's `5VQF8A72J4` is probably the Personal Team). APNs key after the beta.
- [ ] Build with the SDK required at submission (iOS 26 SDK+; recheck).
- [ ] iPhone only or iPhone + iPad (currently `TARGETED_DEVICE_FAMILY = "1,2"`); match screenshots and layouts.
- [ ] Review account + example class with safe data. Candidate: public `demo` account/class (v2.4.0: visitors edit homework/events, reset every 15 min; uploads admin-only). Document sign-in, membership, offline, files, sharing, reporting, deep links. External TestFlight needs beta app review.

## 3. Web hardening (beta gate)

**Offline data isolation** (blocks the beta)
- [ ] Per-identity cache names; currently version-only (`sw.ts:181-182`), so isolation relies on v2.4.0 clearing caches/queue on identity change (`syncOfflineIdentity`, `global.ts:1451`). Verify account switching on web and iOS.
- [ ] Tag queued writes with account/class (`queueRequest`, `global.ts:789`), surface discarded/failed writes.
- [ ] Keep session routes out of private caching; audit cached API routes (`API_ROUTES`, `sw.ts:64`).
- [ ] Service worker compatible across active pages, maintenance, backend changes, two deployments.

**Shell detection**
- [ ] Detect the native bridge only on the trusted origin; hide install prompts and donation links in the shell.
- [ ] Treat the shell as standalone. `isStandalone` (`global.ts:39`) is false in `WKWebView`: internal links use `window.open` (`richTextarea.ts:55`, `fileViewer.ts:271`), navigation pushes history (`loadingBar.ts:125`), Settings shows the add-to-Home-Screen notice (`settings.ts:986`). Use the bridge; user-agent suffix only for cosmetics. Depends on the back-navigation decision.

**Universal Links**
- [ ] Serve `/.well-known/apple-app-site-association` as `application/json` on `app.taskminder.de`, no redirects (nginx only has `acme-challenge` there). Needs the paid team ID.

**Verify**
- [ ] In the shell: Service Worker, Cache API, IndexedDB, login persistence, warm offline reload; sessions independent from Safari.
- [ ] Flows: `/join`, `/main`, `/banned`, demo class, homework, events, uploads, settings, PJAX/history, back, socket reconnect, external links, downloads, PDFs, file selection, upload progress, session expiry, account switching, termination, maintenance, cold/warm offline, overlays near status bar/home indicator (offcanvas/modal safe-area fix ships with v2.4.0).
- [ ] All core flows on physical devices, every supported iOS version.

## 4. iOS app

**Configuration**
- [ ] Entitlements with `applinks:app.taskminder.de` (needs the paid account).
- [ ] Beta: no push entitlement, APNs registration, prompts, or handlers.

**Shell and bridge**
- [ ] Bridge: platform/version, sharing, incoming Universal Links (store release: notification state, token registration). Trusted main frame only; validate origin and message shape.
- [ ] Outside links: Safari (current) or `SFSafariViewController`.
- [ ] Queue Universal Link targets until WebView and login are ready; no private content before authorization.
- [ ] `applicationNameForUserAgent` replaces the default, so keep `Mobile/15E148` (e.g. `Mobile/15E148 TaskMinderiOS/<version>`).

**WebView behavior**
- [ ] Native retry screen for failed main-frame loads and the SW offline page (503 + `X-TaskMinder-Offline: 1`).
- [ ] Observe `WKWebView.themeColor` for status bar and background.
- [ ] `<a download href="blob:…">` via `WKDownload` + share sheet/QuickLook (`.ics` in `events.ts:457-461`, uploads in `uploads.ts:562`).

**Polish**
- [ ] Loading states, sharing/copying, PDF preview, keyboard, accessibility, launch appearance, release logging. Optional dark/tinted icons.
- [ ] If rejected under rule 4.2, add a real native feature (next-item widget, quick action), not a cosmetic screen.

## 5. Public beta gate (needs 1-4)

- [ ] v2.4.0 live, including report UI.
- [ ] Builds, lint, migrations pass; rollback ready. Deploy compatible web/backend before dependent app binaries.
- [ ] External TestFlight: crashes, offline, deep links, files, auth/session, reviewer issues.
- [ ] Physical devices, current and oldest supported iOS: slow/no network, termination, account switching, expired sessions.
- [ ] Block if any offline data or queued write can cross accounts/classes/teams.

## 6. Notifications (store release gate, after beta)

Ship with matching privacy disclosures, review notes, operations, tests.

**Backend**
- [ ] Per-installation records: account, installation ID, encrypted APNs token + lookup hash, enabled, environment, locale/time zone, app/bridge version, last seen, failure status. Multiple devices; delete with account.
- [ ] Authenticated, CSRF-protected register/update/unregister bound to the current account. Refresh on launch/rotation; disable on logout, account switch, class exit, deletion, opt-out.
- [ ] Recipients resolved server-side at send time: scope, class/team membership, author suppression, dedup, removals, bans, permission changes.
- [ ] Durable outbox after DB commit: retry/backoff, idempotency, rate limits, invalid-token cleanup, metrics. Push failure never fails item creation.
- [ ] Preferences per account, delivery state per installation. Decide on quiet hours (time zone, DST).

**App and content**
- [ ] App-only settings: explanation, enable action, OS permission state, category toggles, settings link after denial. No dead toggle on the website.
- [ ] Generic lock-screen text (no names, class details, descriptions, filenames). Opaque item ID/type; recheck authorization on open; durable routes.

**Testing and ops**
- [ ] Test denial/revocation, multiple devices, rotation, duplicates, offline devices, deleted items, removed/banned members, logout, account deletion, stale app versions.
- [ ] Document APNs key access, token retention, alerts, global push kill switch.

## 7. Store release gate (v2.5.0, needs 1-6)

- [ ] Section 6 tested on physical devices, including the kill switch.
- [ ] EU DSA trader status, export/encryption answers, support/privacy URLs, content rights, permission disclosures. Recheck App Store rules.
- [ ] German store text, real screenshots (incl. notification settings), age rating, App Privacy answers (incl. APNs tokens), support links, release notes.
- [ ] Reviewer notes: recurring school-organizer use, native integrations, reporting/moderation, demo login, why it is more than a repackaged website.
- [ ] Phased release. Monitor reviews, crashes, offline/auth/deep-link/push failures, support reports.

**Done when:** Germany listing live; deep links, notifications, account deletion work in production; moderation reports reach the operator; no offline data or queued write crosses identities; web app still works.
