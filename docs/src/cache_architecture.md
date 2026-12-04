# Redis Cache Architecture

TaskMinder uses one Redis instance (`redisClient`). Connection, key prefixes and queue helpers are in `backend/src/config/redis.ts`; in the same folder, `redis.session.ts` has the session store and `session.ts` the session middlewares and the moderation session store.

| Key                                         | Value                                                | TTL                                              | Set by              |
| :------------------------------------------ | :--------------------------------------------------- | :----------------------------------------------- | :------------------ |
| `cache:<baseKey>:<classId>`                 | Cached query result, shared by the class             | See section 1                                    | `generateCacheKey`  |
| `cache:<baseKey>:<classId>:acc:<accountId>` | Same, personal (only homework and events)            | See section 1                                    | `generateCacheKey`  |
| `auth_class:<classId>`                      | `"true"`                                             | 15 min                                           | access middleware   |
| `sess:<sid>`                                | `SessionData` (JSON)                                 | Cookie expiry, default 30 days                   | `RedisStore`        |
| `mod_sess:<sid>`                            | Moderation session: login end, CSRF token (JSON)     | Cookie expiry, 3 hours                           | `RedisStore`        |
| `class_sessions:<classId>`                  | Set of the session keys of a class                   | At least the longer of session TTL and 30 days   | `RedisStore`        |
| `file_processing_queue`                     | List of jobs (JSON)                                  | None                                             | `QUEUE_KEYS`        |
| `report_mail:<hash(email)>`                 | Rate limit counter                                   | 1 day                                            | `report.service.ts` |

---

## 1. Data Cache

A hit returns the cached value. A miss queries the database, writes the result with a TTL and returns it. BigInts are stored as strings. `updateCacheData` and `invalidateCache` only log Redis errors, so a Redis failure there acts as a cache miss instead of failing the request.

| Base key (`CACHE_KEY_PREFIXES`)                                                                          | Value                                  | TTL                                 |
| :------------------------------------------------------------------------------------------------------- | :------------------------------------- | :---------------------------------- |
| `homework_data`, `event_data`                                                                            | Rows (JSON), shared and personal       | 3600 s (`cacheExpiration`)          |
| `event_type_data`, `subject_data`, `lesson_data`, `teams_data`, `upload_metadata`, `upload_requests`     | Rows (JSON)                            | 3600 s                              |
| `event_type_styles`                                                                                      | Rendered CSS, sent to the client as is | 3600 s                              |
| `substitutions_data`                                                                                     | `{ data, timestamp }`                  | 60 s / 600 s                        |
| `substitutions_snapshot`                                                                                 | Last fetched plan 1 and 2 (JSON)       | 30 days                             |
| `site_statistics`                                                                                        | JSON object                            | 300 s (`statisticsCacheExpiration`) |

**Homework and events**: team-scoped items are in the shared key of the class, personal ones in one key per account. Reads merge both and sort them again; anonymous viewers only get the shared one. Writes only invalidate the key they touched.

**Authors** (homework, events, uploads):

- A global `omit` in `config/prisma.ts` leaves `authorAccountId` (homework, events) and `lastEditorAccountId` (all three) out of every query, so the ids are never cached or returned. Only queries that `select` them (reports) read them.
- The lists hold usernames instead: `authorName` and `lastEditorName` (homework, events), `accountName` (uploader of the current files) and `lastEditorName` (uploads). They are `null` after an anonymous create or edit and for accounts that left, were kicked, banned or deleted (`utils/author.names.ts`).
- When a member is renamed, leaves, is kicked, banned or deleted, `invalidateAuthorNames` deletes the upload, homework and event keys (shared and the account's personal ones). A member who joins again is named again after the next refresh.

No list says whether an item has an open report; only the moderation panel shows reports.

**Substitutions** come from the external DSB Mobile service and are never invalidated explicitly. The key is `cache:substitutions_data:<dsbMobileUser>`, because the data is per school.

- **TTL**: 60 s in the peak window (weekdays 06:00-09:00 local time), otherwise 600 s.
- **Refresh**: `timestamp` gives the age independently of the TTL. Outside the peak window, entries older than 600 s are refreshed on demand.
- **Failed fetch**: the cached entry is served instead of an error.
- **Prefetch**: every minute in the peak window, a background job loads every DSB-activated school (once per `dsbMobileUser`, batches of 5, always 60 s TTL).
- **Change detection**: after each successful fetch and cache write, the plans are swapped into `cache:substitutions_snapshot:<dsbMobileUser>` (`SET … GET`, 30-day TTL, so the last known plan survives holidays). If the previous snapshot exists and differs, every DSB-activated class of that school gets the `updateSubstitutions` socket event. The first fetch after the snapshot expired never notifies. Errors are only logged.

**Site statistics** use one global key, `cache:site_statistics`, because `/stats` covers the whole database. The TTL matches the route's `Cache-Control: public, max-age=300`. The key is never invalidated explicitly, since too many code paths change the numbers.

---

## 2. Auth Gate

`auth_class:<classId>` limits the check whether a class still exists to one Postgres query per 15 minutes and class. Only `"true"` passes. It is deleted on class deletion and member removal (`class.service.ts`) and class cleanup (`db.cleanup.ts`).

Accounts are not cached: every request reads the account by primary key, so deletions and bans apply at once.

---

## 3. Sessions

`RedisStore` implements the `express-session` store.

**Class sessions**: `class_sessions:<classId>` is used to find and destroy all sessions of a class (class cleanup, kicked members).

- `set` adds the session key and removes it from the previous class after a class switch, `destroy` removes it, `touch` only refreshes TTLs.
- The TTL of the set is only raised, never shortened. Expired sessions are removed from it when it is read (`getClassSessionKeys`).

**Moderation sessions** have their own store and cookie (`TaskMinderModeration`, path `/moderation`, `SameSite=Strict`, 3 hours), so the 30-day app session never carries moderator rights. They belong to no class and are in no class set. The panel is at the root of `moderation.<domain>` in production and at `/moderation` in development. Its API is at `/moderation/api` on both; the app host answers 404.

---

## 4. Job Queue

`file_processing_queue` is first in, first out: `queueJob` adds jobs (`lPush`), the upload worker takes them with `dequeueJob` (`rPop`), `lLen` gives the length.

---

## 5. Reports and Feedback

**Rate limits**

- **Per email address** (Redis): 3 reports a day, then 429; the report can still be sent without an address. Fixed window, `INCR` and `EXPIRE <window> NX` in one `MULTI`, so a crash cannot leave a counter without expiry. Refused requests count too. The address is hashed in the key.
- **`POST /api/reports`** (in memory, `express-rate-limit`): 5 per minute and 20 per day per reporter (account or session), and 60 per minute per IP against new anonymous sessions. The daily limit keeps one reporter from using up the daily mail quota.
- **`POST /api/feedback`** (in memory): 5 a day per account or session, 20 a day per IP and 50 a day in total, as feedback shares the daily mail quota with the mails owed to reporters. Invalid requests do not count.

**No locks** (Postgres)

- **Duplicate reports**: a partial unique index on open reports (`reporterKey`, `targetType`, `targetId`) refuses a second open report by the same reporter, which is then treated as reported.
- **Parallel decisions**: a decision first resolves its reports with a conditional update (`resolvedAt` still empty) in its transaction. A parallel decision on one of them waits for that row, finds it resolved and gets `410 Gone`.
- **Reports on a class** have no `reporterKey`, so one reporter can report several of its texts, and a decision resolves only that one report. The panel cannot delete texts of a class: the operator overwrites the text in the database and deletes its cache key (e.g. `cache:subject_data:<classId>`) before choosing `remove`.

**Mail queue** (Postgres)

- Receipts and decision mails to reporters are stored in `mailQueue` in the same transaction as the report or decision. `processMailQueue` sends them every minute and right after queueing, and skips a run while another is still sending (in-process flag, one server process).
- Feedback is queued as a mail to the operator and stored nowhere else.
- A failed mail (Brevo error, also the daily quota of the free plan) is tried again an hour later and dropped with an error log once it has failed for 7 days.
- The operator digest (hourly, only if reports came in during the last full hour) is sent directly and only logged when it fails.
