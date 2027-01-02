# Data Processing

## Introduction

This document provides a comprehensive overview of data processing practices for our educational management system. As part of our commitment to data protection and privacy compliance (GDPR/DSGVO), we document what personal and operational data is intentionally collected, stored, and processed, as well as identify potential unintentional data capture points across all system tables.

### Scope

This documentation describes all database tables defined in the current Prisma schema, with particular attention to the processing of personal data and related privacy implications. It also details the data stored in the Redis-powered cache, as well as the information collected during server monitoring (logs).

---

## Data Processing Analysis by Table

### 1. Account Table

**Purpose**: User authentication and access management.

| Field     | Data Type | Intentionally Stored                | Potentially Unintentional                            |
| :-------- | :-------- | :---------------------------------- | :--------------------------------------------------- |
| accountId | Integer   | Unique user identifier              | Could enable cross-system tracking                   |
| username  | String    | **Personal identifier** for login   | May reveal real names or personal info               |
| password  | String    | Encrypted authentication credential | Hash algorithms may become vulnerable                |
| createdAt | BigInt    | Account creation timestamp          | -                                                    |
| deletedAt | BigInt    | Account deletion timestamp          | -                                                    |
| bannedAt  | BigInt?   | Time of a moderation ban            | Records a moderation decision against the user       |
| banBasis  | Enum?     | Basis of a ban: `terms` (terms of use no. 3) or `illegal` | Records a moderation decision against the user |
| banReason | String?   | Statement of reasons shown to the banned user | May describe the user's misconduct          |

**Privacy Concerns**:

- Usernames might contain real names or other identifying information.
- Password security is critically dependent on the strength and implementation of the hashing algorithm.
- Personal data (`username`, `password`) is retained after the user has initiated deletion, creating a risk if the cleanup process fails.
- `bannedAt`, `banBasis` and `banReason` are a moderation decision about the user and are deleted with the account. A banned account can still log in, log out and delete itself; everything else is refused with 403. `/auth` gives it `bannedAt`, `basis` (the stored `banBasis`) and `reason` (`banReason`), from which the client writes the statement.

**Solutions**:

- Hashing using bcrypt: bcrypt automatically generates a unique random salt per password, making rainbow table attacks ineffective. We use a sufficient number of salt rounds (`SALT_ROUNDS = 10`).
- Implemented a robust, automated cron job to ensure permanent deletion after the 30-day period.

---

### 2. Class Table

**Purpose**: Defines a class, acting as a central hub for all related data like students, subjects, events, homework and upload data.

| Field                  | Data Type | Intentionally Stored                           | Potentially Unintentional                                    |
| :--------------------- | :-------- | :--------------------------------------------- | :----------------------------------------------------------- |
| classId                | Integer   | Unique class identifier                        | -                                                            |
| className              | String    | The name of the class                          | May identify a specific group of students                    |
| classCode              | String    | Unique encrypted code for students to join the class     | Could lead to abusive joins if class code is breached        |
| classCodeHash          | String    | Unique hashed code for students to join the class (fast lookup)    | Could lead to abusive joins if class code is breached        |
| createdAt              | BigInt    | Timestamp of class creation                    | -                                                            |
| isTestClass            | Boolean   | Flag to identify test/demo classes             | -                                                            |
| defaultPermissionLevel | Integer   | Default user permission level for new members  | -                                                            |
| storageUsedBytes       | BigInt    | Current storage usage by the class             | May reveal class activity level and content volume           |
| storageQuotaBytes      | BigInt    | Storage limit allocated to the class           | -                                                            |
| dsbMobileActivated     | Boolean   | Flag if DSBMobile is active                    | -                                                            |
| dsbMobileUser          | String    | **Third-party service username (DSB Mobile)**  | **Risk**: Credentials for external system                    |
| dsbMobilePassword      | String    | **Third-party service password (DSB Mobile)**  | **Risk**: Enables account compromise                         |
| dsbMobileClass         | String    | Class Name to filter in substitution data      | May identify the specific class                              |
| demoSavedAt            | BigInt    | When the demo class was first saved as DemoItem or its upload dates were last moved, empty for all other classes | -                              |


**Privacy Concerns**:
- `Class` centralizes all student data, making profile-building easier.

**Solutions**:
- Implemented change class code function/button for class members.
- Implemented strict access controls for rows containing third-party credentials.
- Implemented secure (aes-256-gcm) server-side encryption for class codes, 3rd-party (DSB Mobile) migration coming soon

---

### 3. Event & EventType Tables

**Purpose**: Management of class-specific events (e.g., exams, holidays) and their categories.

| Table.Field             | Data Type | Intentionally Stored                       | Potentially Unintentional                                                  |
| :---------------------- | :-------- | :----------------------------------------- | :------------------------------------------------------------------------- |
| Event.eventId           | Integer   | Unique event identifier                    | -                                                                          |
| Event.classId           | Integer   | Links event to a specific class            | -                                                                          |
| Event.eventTypeId       | Integer   | Links event to a specific event type       | -                                                                          |
| Event.name / desc.      | String    | Event title and details                    | **Risk**: May contain personal info (student names, sensitive topics)      |
| Event.isPinned          | Boolean   | Event pinning                              | -                                                                          |
| Event.startDate/endDate | BigInt    | Event scheduling                           | Reveals attendance/activity patterns                                       |
| Event.lesson            | String    | Specific lesson block reference            | -                                                                          |
| Event.teamId            | Integer   | Links event to a specific team             | Reveals group-specific activities                                          |
| Event.isPersonal        | Boolean   | `true` for personal events, only their author sees them; `false` for shared events | -                                              |
| Event.createdAt         | BigInt    | Record creation timestamp                  | -                                                                          |
| Event.authorAccountId   | Integer?  | Account that created the event and owner of a personal event; changes only when someone makes a shared event personal; `null` after an anonymous create | Links shared content to the person who wrote it; links personal events to their owner, may enable activity profiling |
| Event.lastEditorAccountId | Integer? | Last account that created or edited the event; `null` after an anonymous edit | Links shared content to the person who last changed it |
| EventType.eventTypeId   | Integer   | Unique event type identifier               | -                                                                          |
| EventType.classId       | Integer   | Links type to a specific class             | -                                                                          |
| EventType.name          | String    | Category name (e.g., "Exam", "Field Trip") | Adds context that could have privacy implications (e.g., "Detention")      |
| EventType.color         | String    | Event type color configuration             | -                                                                          |
| EventType.createdAt     | BigInt    | Record creation timestamp                  | -                                                                          |

**Privacy Concerns**:

- Free-text fields (`name`, `description`) are high-risk for unintentional storage of personal data.
- The combination of event data, when linked to a `Class`, can reveal detailed schedules and activities for a specific group of students.
- For personal events (`isPersonal`), `authorAccountId` links the event and its contents to the owning account and restricts visibility to that user. They are deleted together with the account when it is permanently deleted.
- `authorAccountId` and `lastEditorAccountId` record who created and who last changed an event. The API returns them to class members and they are part of the cached event data in Redis; clients show the username only while the account is a member of the class (from the member list). On shared events the ids are set to `null` when the account is permanently deleted.

**Solutions**:

- Provided clear guidance or input masks to discourage users from entering personal data in event names and descriptions.
- Regularly audit event data for inappropriate content.

---

### 4. Homework & HomeworkCheck Tables

**Purpose**: Management of homework assignments and tracking student completion.

| Table.Field              | Data Type | Intentionally Stored   | Potentially Unintentional                                            |
| :----------------------- | :-------- | :--------------------- | :------------------------------------------------------------------- |
| Homework.homeworkId      | Integer   | Assignment identifier  | -                                                                    |
| Homework.classId         | Integer   | Links homework to a specific class | -                                                        |
| Homework.isPinned        | Boolean   | Homework pinning       | -                                                                    |
| Homework.content         | String    | Assignment details     | May contain student-specific instructions or references              |
| Homework.subjectId       | Integer   | Links homework to a specific subject | -                                                      |
| Homework.assignmentDate  | BigInt    | Assignment date        | Reveals grading/teaching pacing                                      |
| Homework.submissionDate  | BigInt    | Deadline management    | Reveals individual work patterns                                     |
| Homework.teamId          | Integer   | Links homework to a specific team  | Reveals team-based assignments                           |
| Homework.isPersonal      | Boolean   | `true` for personal homework, only its author sees it; `false` for shared homework | -                                        |
| Homework.createdAt       | BigInt    | Record creation timestamp | -                                                                 |
| Homework.authorAccountId | Integer? | Account that created the homework and owner of personal homework; changes only when someone makes shared homework personal; `null` after an anonymous create | Links shared content to the person who wrote it; links personal homework to its owner, may enable activity profiling |
| Homework.lastEditorAccountId | Integer? | Last account that created or edited the homework; `null` after an anonymous edit | Links shared content to the person who last changed it |
| HomeworkCheck.checkId    | Integer   | Unique check identifier| -                                                                    |
| HomeworkCheck.accountId  | Integer   | Student identifier     | Direct link to student performance                                   |
| HomeworkCheck.homeworkId | Integer   | Assignment reference   | Creates detailed academic profile when combined with `accountId`     |
| HomeworkCheck.createdAt  | BigInt    | Record creation timestamp | -                                                                 |

**Privacy Concerns**:

- The `HomeworkCheck` table creates a direct, persistent record of individual student performance and behavior (completion status).
- This data is highly valuable for academic analytics but is privacy-sensitive and can be used for student profiling.
- For personal homework (`isPersonal`), `authorAccountId` links the assignment and its contents to the owning account and restricts visibility to that user. It is deleted together with the account when it is permanently deleted.
- `authorAccountId` and `lastEditorAccountId` record who created and who last changed a homework entry. The API returns them to class members and they are part of the cached homework data in Redis; clients show the username only while the account is a member of the class (from the member list). On shared homework the ids are set to `null` when the account is permanently deleted.

---

### 5. JoinedClass & JoinedTeams Tables

**Purpose**: Manage the relationship between `Account`s and the `Class` or `Team` they belong to.

| Table.Field                 | Data Type | Intentionally Stored                 | Potentially Unintentional                              |
| :-------------------------- | :-------- | :----------------------------------- | :----------------------------------------------------- |
| JoinedClass.joinedClassId   | Integer   | Unique joined class identifier       | -                                                      |
| JoinedClass.accountId       | Integer   | Student/user identifier              | Links a specific user to a class                       |
| JoinedClass.classId         | Integer   | Class identifier                     | -                                                      |
| JoinedClass.permissionLevel | Integer   | User's role/permissions in the class | -                                                      |
| JoinedClass.createdAt       | BigInt    | Record creation timestamp            | -                                                      |
| JoinedTeams.joinedTeamId    | Integer   | Unique joined team identifier        | -                                                      |
| JoinedTeams.accountId       | Integer   | Student/user identifier              | Creates social network mapping within a class          |
| JoinedTeams.teamId          | Integer   | Group association                    | Could reveal social connections and group dynamics     |
| JoinedTeams.createdAt       | BigInt    | Record creation timestamp            | -                                                      |

**Privacy Concerns**:

- **Social Graph**: The `JoinedTeams` table explicitly maps out social connections and group affiliations within a class, which can be highly sensitive.
- This data can be used to analyze social dynamics, peer relationships, and potential cliques.

---

### 6. Lesson Table

**Purpose**: Defines the weekly class schedule, including subjects, times, and locations.

| Field                | Data Type | Intentionally Stored   | Potentially Unintentional                    |
| :------------------- | :-------- | :--------------------- | :------------------------------------------- |
| lessonId             | Integer   | Unique lesson identifier | -                                          |
| lessonNumber/weekDay | Integer   | Schedule structure     | Reveals attendance patterns                  |
| classId/teamId       | Integer   | Class/group assignment | Links schedule to specific groups            |
| subjectId            | Integer   | Subject reference      | -                                            |
| room                 | String    | Location management    | **May reveal physical presence patterns**    |
| startTime/endTime    | BigInt    | Time management        | **Enables detailed daily schedule tracking** |
| createdAt            | BigInt    | Record creation timestamp | -                                         |

**Privacy Concerns**:

- The combination of fields in this table allows for the reconstruction of a detailed daily schedule for student groups, including their physical location (`room`) at specific times.

---

### 7. Subjects Table

**Purpose**: Stores information about school subjects and their assigned teachers for a specific class.

| Field          | Data Type         | Intentionally Stored              | Potentially Unintentional                                   |
| :------------- | :---------------- | :-------------------------------- | :---------------------------------------------------------- |
| subjectId      | Integer           | Unique subject identifier         | -                                                           |
| subjectName... | String / String[] | Subject name and variations       | -                                                           |
| teacherGender  | String            | Teacher gender for display/admin  | **Privacy concern**: May enable discrimination or profiling |
| teacherName... | String / String[] | **Full and short teacher name**   | **Direct personal identifiers** of staff                    |
| classId        | Integer           | Links subject to a specific class | -                                                           |
| createdAt      | BigInt            | Record creation timestamp         | -                                                           |

**Privacy Concerns**:

- **Teacher's Personal Data**: This table directly stores identifiable personal data about teachers (`teacherNameLong`, `teacherNameShort`, `teacherGender`).
- **Consent**: Ensure teacher consent is obtained for storing and displaying this information.

---

### 8. Team Table

**Purpose**: Defines a specific group (team) within a class.

| Field   | Data Type | Intentionally Stored           | Potentially Unintentional                                     |
| :------ | :-------- | :----------------------------- | :------------------------------------------------------------ |
| teamId  | Integer   | Unique team identifier         | -                                                             |
| name    | String    | Name of the team               | May be revealing (e.g., "Advanced Group", "Remedial Reading") |
| classId | Integer   | Links team to a specific class | -                                                             |
| createdAt | BigInt  | Record creation timestamp      | -                                                             |

**Privacy Concerns**:

- The `name` of a team could imply academic level, behavioral status, or other sensitive classifications about its members.

---

### 9. Upload & FileMetadata Tables

**Purpose**: Management of file uploads, upload requests and their metadata. An upload can contain one or multiple files.

| Table.Field             | Data Type | Intentionally Stored                         | Potentially Unintentional                                           |
| :---------------------- | :-------- | :------------------------------------------- | :------------------------------------------------------------------ |
| Upload.uploadId         | Integer   | Unique upload job identifier                 | -                                                                   |
| Upload.uploadName       | String    | User-provided name for the upload            | **May contain personal info or sensitive content descriptions**     |
| Upload.uploadDescription| String    | User-provided description for the upload     | **May contain personal info or sensitive content descriptions**     |
| Upload.uploadType       | String    | Category/type of upload                      | Could reveal the nature of shared content                           |
| Upload.isPinned         | Boolean   | Upload pinning                               | -                                                                   |
| Upload.status           | String    | Processing state of upload                   | Reveals system usage patterns                                       |
| Upload.errorReason      | String    | Error details if upload failed               | **May leak technical details or file content information**          |
| Upload.reservedBytes    | BigInt    | Storage space reserved for upload            | Indicates size/scope of content being shared                        |
| Upload.createdAt        | BigInt    | Upload timestamp                             | **Reveals user activity patterns and collaboration timing**         |
| Upload.teamId           | Integer   | Links upload to a specific team              | **Creates connection between users and shared content**             |
| Upload.authorAccountId  | Integer?  | Account that uploaded the current files; changes when files are replaced; `null` after an anonymous upload | **Direct link to user and their shared content**                    |
| Upload.classId          | Integer   | Links upload to a specific class             | -                                                                   |
| Upload.lastEditorAccountId | Integer? | Last account that uploaded or edited the upload (also only its name or description); `null` after an anonymous edit | Links shared content to the person who last changed it |
| UploadRequest.uploadRequestId   | Integer   | Unique upload request identifier             | -                                                         |
| UploadRequest.uploadRequestName | String    | User-provided title of the upload request    | **May contain personal or sensitive descriptions**        |
| UploadRequest.classId           | Integer   | Links request to a specific class            | Reveals class involvement                                 |
| UploadRequest.teamId            | Integer   | Links request to a specific team             | Maps request to social/working groups                     |
| FileMetadata.fileMetaDataId | Integer | Unique file metadata identifier            | -                                                                   |
| FileMetadata.uploadId   | Integer   | Links file to its upload job                 | -                                                                   |
| FileMetadata.storedFileName | String | UUID-based filename on disk                 | Prevents direct file access but enables file tracking               |
| FileMetadata.mimeType   | String    | File type information                        | **Reveals nature of content** (documents, images, videos, etc.)     |
| FileMetadata.size       | Integer   | File size in bytes                           | Combined with mime type, may identify specific content              |
| FileMetadata.createdAt  | BigInt    | File creation timestamp                      | Enables detailed activity tracking                                  |

**Privacy Concerns**:

- **Content Profiling**: The combination of `uploadName`, `uploadDescription`, `uploadType`, `mimeType`, and `size` can create detailed profiles of what type of content users and teams are sharing.
- **User Attribution**: The `authorAccountId` field directly links uploaded content to specific users, creating a record of who shared what. It is set to `null` when the account leaves the class, is kicked, banned or permanently deleted.
- `lastEditorAccountId` records who last changed an upload. The API returns it to class members and it is part of the cached upload metadata in Redis; clients show the username only while the account is a member of the class (from the member list). The id is set to `null` when the account is permanently deleted.
- **Team Dynamics**: Upload patterns (frequency, size, type) can reveal team collaboration dynamics and potentially identify active vs. inactive members.
- **Temporal Tracking**: Timestamps enable detailed analysis of when users are active and how they collaborate over time.

**Solutions**:

- Implement strict file type validation and size limits to prevent abuse.
- Ensure `errorReason` messages are sanitized and do not expose sensitive details.
- Implement retention policies for old uploads and automatic cleanup.
- Monitor storage usage patterns to detect potential abuse.

---

### 10. Report Table

**Purpose**: Reporting content and users (EU DSA notice-and-action, Art. 16) and keeping the decision for appeals; a banned account gets its statement of reasons (Art. 17) from its ban fields (see Account).

| Table.Field                     | Data Type | Intentionally Stored                                          | Potentially Unintentional                                        |
| :------------------------------ | :-------- | :------------------------------------------------------------ | :--------------------------------------------------------------- |
| Report.reportId                 | Integer   | Unique report identifier                                      | -                                                                |
| Report.classId                  | Integer?  | Class the report was filed in                                 | -                                                                |
| Report.targetType / targetId    | Enum / Integer | Reported shared homework, event, upload, account or the reporter's class (any of its texts without own target, e.g. class name or timetable) | -                                                                |
| Report.targetAccountId          | Integer?  | Original author of the reported content, or the reported account | **Links a user to an accusation**, even if it is dismissed    |
| Report.editorAccountId          | Integer?  | Last editor of the reported homework, event or upload at report time (the author's id when the author edited last, empty after an anonymous edit) | **Links a user to an accusation**, even if it is dismissed |
| Report.reporterKey              | String?   | `account:<id>` or HMAC of the session id for anonymous reporters; prevents duplicate reports; cleared once the report is resolved, never stored for reports on a class | Reveals who reported whom to the operator while the report is open |
| Report.reporterContact          | String?   | Optional reporter email, encrypted (aes-256-gcm)              | **Personal contact data**                                        |
| Report.category / description   | Enum / String | Report reason and free-text explanation (required for a class, names the reported text) | **Free text may contain personal data about others**             |
| Report.snapshot                 | JSON      | Copy of the reported content (text, subject/team/event type names, file metadata, uploader name; of a class only its name; never file contents) | **Keeps content after it was deleted** |
| Report.action / decisionReason  | Enum / String | Moderation decision and its reasons                       | -                                                                |
| Report.decisionBasis            | Enum?     | `terms` (terms of use no. 3) or `illegal`; empty for dismissed reports | -                                                       |
| Report.resolvedAt / createdAt   | BigInt    | Report and decision timestamps; `resolvedAt` is empty while the report is open | -                                               |

**Privacy Concerns**:

- Reports link a user to an accusation and keep a copy of the reported content, even after the content or the reporter's account is deleted.
- Reporters can enter any email address, so the service could be used to send mails to third parties.

**Solutions**:

- **Contact data**: `reporterContact` is encrypted and cleared once the report is resolved; mails wait encrypted in `MailQueue`. One address can be given on at most 3 reports a day (429), so the form cannot be used to mail third parties.
- **Retention**: open reports until decided, resolved ones for **six months** (to check appeals), then deleted by the daily cleanup. Appeals have no deadline (DSA Art. 20 does not apply to small providers, Art. 19(1)).
- **Legal basis**: Art. 6(1)(c) GDPR with DSA Art. 16 and 17; Art. 6(1)(f) GDPR for keeping decisions. Stated in the privacy policy (no. 6).
- **Reporter identity**: `reporterKey` only prevents duplicate open reports and is cleared with the decision; on account deletion, references become `null`.
- **Visibility**: class members cannot see reports; the API returns author and last editor ids, clients name only current class members. Operator mails about reports hold only report counts, never content.
- **Panel**: shared password, 3-hour login; each login and decision is logged with IP address and a hash of the panel session id.
- **Word filter**: words containing a blocked word (`config/blocked.words.ts`) are replaced with `***` in texts other users can see; new usernames with one are refused (422), already by the username check before registering; older accounts can still log in. No report or ban follows. Not checked: personal homework and events, file contents and reports. Described in terms of use no. 5 (DSA Art. 14(1)).
- **Decisions and appeals**: made by a person; the decision mail and ban page state decision, basis, reasons and how to appeal (support@taskminder.de, also for reports from outside a class). A ban removes the account from its class like a kick.

### 11. MailQueue Table

**Purpose**: Mails reporters are owed (receipt, DSA Art. 16(4); decision, Art. 16(5)), queued in the same transaction as the report or decision so neither commits without its mail, then sent and retried until they go out. Also feedback to the operator (`POST /api/feedback`), which is stored nowhere else.

| Table.Field                     | Data Type | Intentionally Stored                                          | Potentially Unintentional                                        |
| :------------------------------ | :-------- | :------------------------------------------------------------ | :--------------------------------------------------------------- |
| MailQueue.mailId                | Integer   | Unique mail identifier                                        | -                                                                |
| MailQueue.recipient             | String    | Reporter email, encrypted (aes-256-gcm); for feedback the operator address, not encrypted | **Personal contact data**            |
| MailQueue.subject / text        | String    | Receipt or decision text: report number, decision, basis, reasons, way to appeal | Decision reasons may describe the reported user's misconduct |
| MailQueue.subject / text (feedback) | String | Type, title, description, optional contact email, account id and class id (if any), API version and user agent; not encrypted | **Contact data**, **free text may contain personal data about others** |
| MailQueue.nextAttemptAt / createdAt | BigInt | When to send next and when the mail was queued      | -                                                                |

**Solutions**:

- **Retention**: a mail is deleted as soon as it is sent. One that fails (also past Brevo's daily quota) is tried again an hour later, and dropped once it has failed for 7 days, or right away when Brevo refuses it as invalid (`400`) (logged with its subject, for feedback the title, but without the address). Feedback mails are deleted from the operator inbox after six months at the latest (in the mailbox, not by the backend).
- **Key rotation**: the rotation script (`encrypt:rotate`) re-encrypts every reporter contact (also as recipient of a queued mail) and class code that is not yet under the new primary key. Contacts that neither key decrypts are unusable and removed; such class codes are left as they are and listed in the log (an admin can generate a new class code).

---

### 12. DemoItem Table

**Purpose**: Homework and events of the demo class as its admins left them, restored every 15 minutes. Empty without a demo class; no other class is stored here.

| Table.Field                     | Data Type | Intentionally Stored                                          | Potentially Unintentional                                        |
| :------------------------------ | :-------- | :------------------------------------------------------------ | :--------------------------------------------------------------- |
| DemoItem.itemType / itemId      | Enum / Integer | Homework or event the copy belongs to                    | -                                                                |
| DemoItem.classId                | Integer   | Demo class                                                    | -                                                                |
| DemoItem.data                   | JSON      | Text, dates, subject or event type, team, author and last editor (account ids) | -                                               |
| DemoItem.savedAt                | BigInt    | When the copy was made; saved dates move on one week per week since then | -                                                     |

**Solutions**:

- **Visitors**: what they enter in the demo class, also personal homework and events, is deleted with the next reset and never copied (unless an admin edits it).
- **Retention**: until an admin deletes the homework or event, or the class is deleted.

---

## Cross-Table Privacy Risks

The `Class` schema as a central entity increases cross-table risks.

### 1. Granular Profile Building

Combining data across tables enables the creation of highly detailed user profiles:

- Student Profile: Academic performance (`HomeworkCheck`) + social connections (`JoinedTeams`) + daily schedule and location (`Lesson`) + specific activities (`Event`). All this data can be correlated through a combination of `accountId` and `classId`.

### 2. Behavioral and Social Analytics

- The normalized structure allows for analytics on student behavior, such as correlating homework completion (`HomeworkCheck`) with team membership (`JoinedTeams`) or specific lessons (`Lesson`).
- Social network graphs can be generated from the `JoinedTeams` and `Account` tables, revealing peer influence and group dynamics.

---

## Data Collected and Stored in Redis and Telemetry Systems (Prometheus/Loki)

### Redis

Our Redis architecture serves as a cache to temporarily store data, reducing database load and improving performance. Cached data is automatically cleared when the corresponding data is deleted from the database. The following types of content are stored:

* Homework, events, lessons, timetables, teams, substitutions and upload metadata for each class (with the account ids of authors, uploaders and last editors)
* Authenticated user and class information
* User sessions (from express-session) and moderation panel sessions (3 hours)
* Daily counters of reports per contact address, keyed by a hash of the email address (expire after 24 hours)

---

### Email (Brevo)

Moderation and feedback mails are sent through [Brevo](https://www.brevo.com) (Brevo SAS, Paris), which acts as a processor under the data processing agreement in its [terms of service](https://www.brevo.com/legal/termsofuse/#appendix-3-data-processing-agreement-dpa). Its servers are in France and Belgium; sub-processors may in individual cases act outside the EU, safeguarded by standard contractual clauses and the EU-US Data Privacy Framework. Brevo keeps a log of each sent mail (recipient, subject, time and a preview of the content, which can be turned off in the Brevo settings). It receives:

* Operator mails to support@taskminder.de: at most one per hour with the number of new and open reports and the address of the moderation panel
* Feedback mails to support@taskminder.de: at most 50 a day with the content listed under `MailQueue`
* For reporters who entered an email: the address, plus the receipt and the decision text with its reasons and the way to appeal

---

### Telemetry Data

To maintain and improve our service quality, we collect certain telemetry data, which is stored in server logs:

* Date and time of the request
* Endpoint path and HTTP method
* HTTP status code
* Size of the returned data
* Referrer information
* User agent details (e.g., browser name and version, operating system, etc.)
* For moderation panel logins and decisions: the IP address and a hash of the panel session id

**Retention:** Logs are stored for **14 days (±2h)** and are permanently deleted thereafter.

---

- **Document Version:** 2.8
- **Stable Version Alignment:** v2.4.0
- **Last Updated:** December 20th, 2026
- **Next Scheduled Review:** Quarterly – March 31st, 2027
- **Technical Contact:** [info@taskminder.de](mailto:info@taskminder.de)
