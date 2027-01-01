// Moderation panel, NOT part of the app shell
declare const bootstrap: typeof import("bootstrap");

type ModerationAction = "dismiss" | "remove" | "ban" | "remove_and_ban" | "rotate_class_code";
type Basis = "terms" | "illegal";
// timestamps from the database arrive as strings (BigInt)
type Timestamp = string;
type AccountInfo = { username: string; deleted: boolean; isDemo: boolean; bannedAt: Timestamp | null } | null;
// file of reported upload, downloadable from panel
type CurrentFile = { fileMetaDataId: number; mimeType: string; size: number };

type Report = {
  reportId: number;
  classId: number | null;
  targetType: string;
  targetId: number;
  targetAccountId: number | null;
  editorAccountId: number | null;
  hasReporterContact: boolean;
  category: string;
  description: string | null;
  snapshot: Record<string, unknown>;
  action: ModerationAction | null;
  decisionBasis: Basis | null;
  decisionReason: string | null;
  resolvedAt: Timestamp | null;
  createdAt: Timestamp;
};

type Overview = {
  loginUntil: number;
  open: Pick<Report, "reportId" | "category" | "targetType" | "targetId" | "classId" | "description" | "createdAt">[];
  resolved: (Pick<Report, "reportId" | "decisionBasis" | "decisionReason"> & { action: ModerationAction; resolvedAt: Timestamp })[];
  banned: {
    accountId: number;
    username: string;
    banBasis: Basis | null;
    banReason: string | null;
    bannedAt: Timestamp;
  }[];
};

type ReportDetails = {
  loginUntil: number;
  report: Report;
  // the content as it is now; null when it is gone or the account left the class
  current: { files?: CurrentFile[]; [key: string]: unknown } | null;
  changedSinceReport: boolean;
  author: AccountInfo;
  editor: AccountInfo;
  earlierOnTarget: number;
  earlierOnAuthor: number;
  otherOpenOnTarget: number;
  actions: ModerationAction[];
};

const BAN = {
  hint: "Sperrt den Account für ganz TaskMinder und entfernt ihn aus seiner Klasse. "
    + "Hat die Klasse dadurch keinen Admin mehr, wird das Mitglied Admin, das am längsten dabei ist.",
  reason: "Pflichtfeld. Deine Begründung erhalten die gesperrte Person und alle, die bei ihrer Meldung eine E-Mail-Adresse angegeben haben.",
  rotate: "Ohne neuen Klassencode kann sich die gesperrte Person erneut anonym anmelden."
};

// done: label of a made decision, reason: who reads the reason, confirm: before decisions the panel cannot undo,
// rotate: why to change the class code as well, submit: text of the submit button when it differs from label
const ACTIONS: Record<ModerationAction, {
  label: string; done: string; hint: string; reason: string; icon: string; color: "primary" | "danger" | "warning";
  submit?: string; confirm?: string; rotate?: string;
}> = {
  dismiss: {
    label: "Keine Maßnahme",
    done: "Keine Maßnahme",
    hint: "Inhalt und Account bleiben unverändert.",
    reason: "Optional. Wer bei der Meldung eine E-Mail-Adresse angegeben hat, erhält deine Begründung.",
    icon: "fa-check",
    color: "primary",
    submit: "Ohne Maßnahme abschließen"
  },
  remove: {
    label: "Inhalt löschen",
    done: "Inhalt gelöscht",
    hint: "Löscht den Inhalt für die ganze Klasse.",
    reason: "Pflichtfeld. Wer bei der Meldung eine E-Mail-Adresse angegeben hat, erhält deine Begründung.",
    icon: "fa-trash",
    color: "danger",
    confirm: "Inhalt wirklich löschen?",
    rotate: "Sinnvoll, wenn der Inhalt anonym erstellt oder bearbeitet wurde."
  },
  ban: {
    ...BAN,
    label: "Account sperren",
    done: "Account gesperrt",
    icon: "fa-ban",
    color: "danger",
    confirm: "Account wirklich sperren?"
  },
  remove_and_ban: {
    ...BAN,
    label: "Löschen und sperren",
    done: "Gelöscht und gesperrt",
    hint: `Löscht den Inhalt. ${BAN.hint}`,
    icon: "fa-user-slash",
    color: "danger",
    confirm: "Inhalt wirklich löschen und Account sperren?"
  },
  rotate_class_code: {
    label: "Klassencode ändern",
    done: "Klassencode geändert",
    hint: "Erstellt einen neuen Klassencode und meldet alle anonymen Mitglieder ab.",
    reason: "Pflichtfeld. Wer bei der Meldung eine E-Mail-Adresse angegeben hat, erhält deine Begründung.",
    icon: "fa-key",
    color: "warning",
    confirm: "Klassencode wirklich ändern?"
  }
};

// panel cannot delete texts of class, so "remove" only resolves report
const REMOVE_CLASS_TEXT = {
  label: "Entfernung des Textes bestätigen",
  done: "Text entfernt",
  submit: "Entfernung bestätigen",
  hint: "Entferne den gemeldeten Text zuerst manuell in der Datenbank und leere den Cache der Klasse. "
    + "Diese Maßnahme dokumentiert nur die Entfernung. "
    + "Wer bei der Meldung eine E-Mail-Adresse angegeben hat, wird darüber informiert, dass der Text bereits entfernt wurde.",
  confirm: "Hast du den Text bereits manuell entfernt?"
};

const BASIS_LABELS: Record<Basis, string> = {
  terms: "Nutzungsbedingungen Nr. 3",
  illegal: "Rechtswidrig"
};

const CATEGORY_LABELS: Record<string, string> = {
  illegal: "Rechtswidrig",
  harassment: "Belästigung",
  hate: "Hass",
  sexual: "Sexuelle Inhalte",
  spam: "Spam",
  privacy: "Privatsphäre",
  other: "Sonstiges"
};

// categories that need quick look get stronger color
const CATEGORY_COLORS: Record<string, string> = {
  illegal: "danger",
  hate: "danger",
  harassment: "warning",
  sexual: "warning",
  privacy: "warning"
};

const TARGET_TYPE_LABELS: Record<string, string> = {
  homework: "Hausaufgabe",
  event: "Ereignis",
  upload: "Datei",
  account: "Account",
  class: "Klasse"
};

// fields of reported content in display order
const CONTENT_LABELS: Record<string, string> = {
  username: "Benutzername",
  className: "Klassenname",
  name: "Name",
  uploadName: "Name",
  content: "Text",
  description: "Beschreibung",
  uploadDescription: "Beschreibung",
  subject: "Fach",
  eventType: "Ereignisart",
  uploadType: "Dateiart",
  team: "Team",
  assignmentDate: "Aufgegeben am",
  submissionDate: "Abzugeben am",
  startDate: "Beginn",
  endDate: "Ende",
  lesson: "Stunde",
  uploader: "Hochgeladen von",
  createdAt: "Hochgeladen am",
  files: "Dateien"
};
const CONTENT_DATES = ["assignmentDate", "submissionDate", "startDate", "endDate"];

const UPLOAD_TYPE_LABELS: Record<string, string> = {
  LESSON_NOTE: "Hefteintrag",
  WORKSHEET: "Arbeitsblatt",
  INFO_SHEET: "Infozettel",
  TEXT: "Text",
  FILE: "Andere Datei"
};

// only homework, events and uploads have editor besides author
const EDITABLE_TARGET_TYPES = ["homework", "event", "upload"];
// reports open for this long are highlighted
const OLD_REPORT_HOURS = 24;
// page path: / on the panel's own host in production, /moderation in development;
// API stays at /moderation/api on both
const PANEL_PATH = location.pathname;

class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

function create(tag: string, className = "", text?: string): HTMLElement {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function createIcon(name: string, className = ""): HTMLElement {
  const icon = create("i", `fa-solid ${name} ${className}`.trim());
  icon.ariaHidden = "true";
  return icon;
}

function createCell(content: string | HTMLElement, className = "text-nowrap"): HTMLElement {
  const cell = create("td", className);
  cell.append(content);
  return cell;
}

function setBusy(button: HTMLButtonElement, busy: boolean): void {
  button.disabled = busy;
  if (busy) button.prepend(create("span", "spinner-border me-2"));
  else button.querySelector(".spinner-border")?.remove();
}

function labelOf(labels: Record<string, string>, key: string | null): string {
  return key === null ? "–" : labels[key] ?? key;
}

function formatDateTime(timestamp: Timestamp | number, style: Intl.DateTimeFormatOptions = { dateStyle: "short", timeStyle: "short" }): string {
  return new Date(Number(timestamp)).toLocaleString("de-DE", { timeZone: "Europe/Berlin", ...style });
}

function ageCell(createdAt: Timestamp): HTMLElement {
  const hours = Math.floor((Date.now() - Number(createdAt)) / (60 * 60 * 1000));
  const text = hours < 1 ? "gerade eben" : hours < 48 ? `vor ${hours} Std.` : `vor ${Math.floor(hours / 24)} Tagen`;
  return createCell(text, hours >= OLD_REPORT_HOURS ? "text-nowrap text-warning-emphasis fw-bold" : "text-nowrap");
}

function categoryBadge(category: string, badge = create("span")): HTMLElement {
  badge.className = `badge rounded-pill text-bg-${CATEGORY_COLORS[category] ?? "secondary"}`;
  badge.textContent = labelOf(CATEGORY_LABELS, category);
  return badge;
}

function targetText(targetType: string, targetId: number): string {
  return `${labelOf(TARGET_TYPE_LABELS, targetType)} #${targetId}`;
}

function accountText(accountId: number | null, account: AccountInfo): string {
  if (accountId === null || account === null) {
    return "unbekannt oder anonym";
  }
  return `#${accountId} ${account.username}${account.deleted ? " (gelöscht)" : ""}${account.bannedAt ? " (gesperrt)" : ""}`;
}

// an account that can still be banned: neither deleted nor banned yet, and not the public login of the demo class
function isBannable(account: AccountInfo): boolean {
  return account !== null && !account.deleted && !account.isDemo && account.bannedAt === null;
}

function isBanAction(action: ModerationAction): boolean {
  return action === "ban" || action === "remove_and_ban";
}

function formatSize(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileText(file: CurrentFile, index: number): string {
  return `Datei ${index + 1} (${file.mimeType}, ${formatSize(file.size)})`;
}

// ---------- API ----------

// expected errors come as plain text, failed validation as JSON with `message` and `error`
async function errorText(res: Response): Promise<string> {
  const text = await res.text();
  if (!res.headers.get("content-type")?.includes("application/json")) {
    return text;
  }
  try {
    const { message, error } = JSON.parse(text) as { message?: string; error?: string };
    return [message, error].filter(Boolean).join(": ") || text;
  }
  catch {
    return text;
  }
}

async function api<T>(method: "GET" | "POST", path: string, body?: object): Promise<T> {
  const res = await fetch(`/moderation/api${path}`, {
    method,
    headers: { Accept: "application/json", ...(method === "POST" ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store"
  });
  if (!res.ok) {
    throw new ApiError(res.status, await errorText(res));
  }
  return (res.status === 204 ? null : await res.json()) as T;
}

// ---------- Views ----------

const VIEWS = ["loading-view", "login-view", "overview-view", "report-view"] as const;
type View = typeof VIEWS[number];

let activeView: View | null = null;
// the view the login interrupted; shown again as it was after logging in, so typed text survives
let interruptedView: View | null = null;
let logoutTimer: number | undefined;

function showView(view: View): void {
  for (const id of VIEWS) {
    byId(id).hidden = id !== view;
  }
  activeView = view;
  confirmModal.hide();
  byId("session-controls").hidden = view === "login-view";
}

// null hides the alert
function showAlert(id: string, message: string | null): void {
  byId(id).querySelector("span")!.textContent = message;
  byId(id).hidden = message === null;
}

function showSuccess(message: string): void {
  byId("success-toast-text").textContent = message;
  bootstrap.Toast.getOrCreateInstance(byId("success-toast")).show();
}

const confirmModal = new bootstrap.Modal(byId("confirm-modal"));

// false when closed in any other way than with the confirm button
async function confirmAction(title: string, effects: string[], button: { text: string; color: string }): Promise<boolean> {
  byId("confirm-title").textContent = title;
  byId("confirm-effects").replaceChildren(...effects.map(effect => create("li", "", effect)));
  const confirmButton = byId("confirm-button");
  confirmButton.className = `btn btn-${button.color} fw-bold w-100`;
  confirmButton.textContent = button.text;
  return await new Promise(resolve => {
    let confirmed = false;
    confirmButton.onclick = () => {
      confirmed = true;
      confirmModal.hide();
    };
    byId("confirm-modal").addEventListener("hidden.bs.modal", () => resolve(confirmed), { once: true });
    confirmModal.show();
  });
}

function setLoginUntil(loginUntil: number): void {
  byId("login-until").textContent = `angemeldet bis ${formatDateTime(loginUntil, { timeStyle: "short" })}`;
  // shows the login when it runs out, keeping the page below it
  window.clearTimeout(logoutTimer);
  logoutTimer = window.setTimeout(() => showLogin(true, true), Math.max(loginUntil - Date.now(), 0));
}

// `resume`: after logging in, show the current view again as it is instead of loading the URL
function showLogin(expired: boolean, resume: boolean): void {
  window.clearTimeout(logoutTimer);
  if (activeView !== "login-view") {
    interruptedView = resume ? activeView : null;
  }
  byId("login-expired").hidden = !expired;
  showAlert("login-error", null);
  showAlert("page-error", null);
  showView("login-view");
  byId("login-password").focus();
}

// ---------- Overview ----------

// table "<name>-table" with body "<name>-rows", or "<name>-empty" when there are no rows
function fillTable(name: string, rows: HTMLElement[]): void {
  byId(`${name}-rows`).replaceChildren(...rows);
  byId(`${name}-empty`).hidden = rows.length > 0;
  byId(`${name}-table`).hidden = rows.length === 0;
}

function reportRow(reportId: number, cells: HTMLElement[]): HTMLElement {
  const row = create("tr", "cursor-pointer");
  const link = create("a", "fw-bold", `#${reportId}`) as HTMLAnchorElement;
  link.href = `${PANEL_PATH}?report=${reportId}`;
  link.dataset.nav = "";
  row.append(createCell(link), ...cells);
  row.addEventListener("click", ev => {
    if (!(ev.target as Element).closest("a, button")) void navigate(link.href);
  });
  return row;
}

function classCell(classId: number | null): HTMLElement {
  const cell = createCell(classId === null ? "–" : `#${classId}`);
  cell.dataset.label = "Klasse";
  return cell;
}

function descriptionCell(text: string | null): HTMLElement {
  return createCell(text ?? "", "text-truncate description-cell");
}

function renderOverview(data: Overview): void {
  byId("open-count").textContent = String(data.open.length);
  byId("banned-count").textContent = String(data.banned.length);

  fillTable("open", data.open.map(report => reportRow(report.reportId, [
    ageCell(report.createdAt),
    createCell(categoryBadge(report.category)),
    createCell(targetText(report.targetType, report.targetId)),
    classCell(report.classId),
    descriptionCell(report.description)
  ])));

  fillTable("banned", data.banned.map(account => {
    const unban = create("button", "btn btn-sm btn-primary fw-bold", "Entsperren") as HTMLButtonElement;
    unban.addEventListener("click", () => void unbanAccount(account.accountId, account.username, unban));
    const row = create("tr");
    row.append(
      createCell(`#${account.accountId} ${account.username}`),
      createCell(formatDateTime(account.bannedAt)),
      createCell(labelOf(BASIS_LABELS, account.banBasis)),
      descriptionCell(account.banReason),
      createCell(unban, "text-end ms-auto")
    );
    return row;
  }));

  fillTable("resolved", data.resolved.map(report => reportRow(report.reportId, [
    createCell(formatDateTime(report.resolvedAt)),
    createCell(ACTIONS[report.action].done),
    createCell(labelOf(BASIS_LABELS, report.decisionBasis)),
    descriptionCell(report.decisionReason)
  ])));
}

async function unbanAccount(accountId: number, username: string, button: HTMLButtonElement): Promise<void> {
  const confirmed = await confirmAction(
    `${username} entsperren?`,
    ["Der Account kann TaskMinder wieder nutzen.", "Die Person wird nicht automatisch wieder Mitglied ihrer früheren Klasse."],
    { text: "Entsperren", color: "primary" }
  );
  if (!confirmed) return;
  setBusy(button, true);
  try {
    await api("POST", `/accounts/${accountId}/unban`);
    showSuccess(`${username} ist entsperrt.`);
    await route();
  }
  catch (error) {
    handleError(error);
  }
  finally {
    setBusy(button, false);
  }
}

// ---------- Report ----------

let currentReport: ReportDetails | null = null;

type Fact = [term: string, value: string, changed?: boolean];

function fillFacts(listId: string, facts: Fact[]): void {
  byId(listId).replaceChildren(...facts.flatMap(([term, value, changed]) => {
    const description = create("dd");
    description.append(changed ? create("mark", "", value) : value);
    return [create("dt", "", term), description];
  }));
}

function contentValue(key: string, value: unknown): string {
  if (value === null || value === "") return "–";
  if (CONTENT_DATES.includes(key)) return formatDateTime(value as Timestamp, { dateStyle: "short" });
  if (key === "createdAt") return formatDateTime(value as Timestamp);
  if (key === "uploadType") return labelOf(UPLOAD_TYPE_LABELS, String(value));
  if (key === "files") return (value as CurrentFile[]).map(fileText).join("\n") || "–";
  return typeof value === "string" ? value : JSON.stringify(value);
}

// snapshot comes from a JSONB column, which reorders keys
function sortedJson(value: unknown): string {
  return JSON.stringify(value, (_key, nested: unknown) => nested !== null && typeof nested === "object" && !Array.isArray(nested)
    ? Object.fromEntries(Object.entries(nested).sort(([a], [b]) => a.localeCompare(b)))
    : nested);
}

// `before`: mark fields that differ from it
function contentFacts(content: Record<string, unknown>, before = content): Fact[] {
  const known = Object.keys(CONTENT_LABELS).filter(key => key in content);
  const unknown = Object.keys(content).filter(key => !(key in CONTENT_LABELS));
  return [...known, ...unknown].map(key => [
    labelOf(CONTENT_LABELS, key),
    contentValue(key, content[key]),
    sortedJson(content[key]) !== sortedJson(before[key])
  ]);
}

function editorText(report: Report, editor: AccountInfo): string {
  const editorIsAuthor = report.editorAccountId !== null && report.editorAccountId === report.targetAccountId;
  return editorIsAuthor ? "der Autor" : accountText(report.editorAccountId, editor);
}

function reportFacts(data: ReportDetails): Fact[] {
  const { report, author, editor } = data;
  const editorFact: Fact[] = EDITABLE_TARGET_TYPES.includes(report.targetType)
    ? [["Letzter Bearbeiter", editorText(report, editor)]]
    : [];
  return [
    ["Eingegangen", formatDateTime(report.createdAt)],
    ["Inhalt", targetText(report.targetType, report.targetId)],
    ["Klasse", report.classId === null ? "–" : `#${report.classId}`],
    ["Autor", accountText(report.targetAccountId, author)],
    ...editorFact,
    ["E-Mail des Melders", report.hasReporterContact ? "angegeben" : "keine"],
    ["Frühere Meldungen", `${data.earlierOnTarget} zum Inhalt, ${data.earlierOnAuthor} zum Autor`]
  ];
}

// current content is shown only when it differs from the snapshot
function renderCurrent(data: ReportDetails): void {
  const { report, current, changedSinceReport } = data;
  const status = byId("report-current-status");
  if (current === null) {
    status.className = "badge rounded-pill text-bg-secondary";
    status.textContent = report.targetType === "account" ? "nicht mehr in der Klasse" : "gelöscht";
  }
  else {
    status.className = `badge rounded-pill ${changedSinceReport ? "text-bg-warning" : "text-bg-success"}`;
    // of a class only its name is compared
    const compared = report.targetType === "class" ? "Klassenname " : "";
    status.textContent = compared + (changedSinceReport ? "seit der Meldung geändert" : "unverändert");
  }
  byId("report-current").hidden = current === null || !changedSinceReport;
  fillFacts("report-current", current === null ? [] : contentFacts(current, report.snapshot));

  const files = current?.files ?? [];
  byId("report-files-group").hidden = files.length === 0;
  byId("report-files").replaceChildren(...files.map((file, index) => {
    const link = create("a", "btn btn-sm btn-tertiary fw-bold") as HTMLAnchorElement;
    link.append(createIcon("fa-download", "me-2"), fileText(file, index));
    link.href = `/moderation/api/reports/${report.reportId}/files/${file.fileMetaDataId}`;
    link.download = "";
    return link;
  }));
}

function renderReport(data: ReportDetails): void {
  currentReport = data;
  const { report } = data;
  byId("report-title").textContent = `Meldung #${report.reportId}`;
  categoryBadge(report.category, byId("report-category"));
  fillFacts("report-facts", reportFacts(data));
  byId("report-description").hidden = !report.description;
  byId("report-description").textContent = report.description;
  fillFacts("report-snapshot", contentFacts(report.snapshot));
  renderCurrent(data);

  const decided = report.resolvedAt !== null;
  byId("report-decided").hidden = !decided;
  byId("decision-form").hidden = decided;
  if (decided) {
    fillFacts("report-decision-facts", [
      ["Entschieden am", formatDateTime(report.resolvedAt!)],
      ["Entscheidung", report.action === null ? "–" : ACTIONS[report.action].done],
      ["Grund", labelOf(BASIS_LABELS, report.decisionBasis)],
      ["Begründung", report.decisionReason ?? "–"]
    ]);
  }
  else {
    renderDecisionForm(data);
  }
}

function otherReportsText(count: number): string {
  return count === 1 ? "eine weitere offene Meldung" : `${count} weitere offene Meldungen`;
}

// null when decision only affects this report anyway
function decisionScopeText({ report, otherOpenOnTarget }: ReportDetails): string | null {
  if (report.targetType === "class") {
    return "Die Entscheidung gilt nur für diese Meldung. Andere Meldungen zur selben Klasse können sich auf andere Texte beziehen.";
  }
  return otherOpenOnTarget > 0 ? `Die Entscheidung gilt auch für ${otherReportsText(otherOpenOnTarget)} zu diesem Inhalt.` : null;
}

// texts of an action for the current report
function actionTexts(action: ModerationAction): (typeof ACTIONS)[ModerationAction] {
  const removesClassText = action === "remove" && currentReport?.report.targetType === "class";
  return removesClassText ? { ...ACTIONS.remove, ...REMOVE_CLASS_TEXT } : ACTIONS[action];
}

function renderDecisionForm(data: ReportDetails): void {
  const { report, author, editor } = data;
  showAlert("decision-scope", decisionScopeText(data));

  byId("decision-actions").replaceChildren(...data.actions.map(action => {
    const { label, hint, icon, color } = actionTexts(action);
    const input = create("input", "form-check-input") as HTMLInputElement;
    input.type = "radio";
    input.name = "decision-action";
    input.value = action;
    input.checked = action === "dismiss";
    input.addEventListener("change", updateDecisionForm);
    const option = create("label", "action-option");
    option.style.setProperty("--action-rgb", `var(--bs-${color}-rgb)`);
    option.append(input, createIcon(icon, "text-center"), create("span", "fw-bold", label), create("span", "form-text mt-1", hint));
    return option;
  }));

  // only accounts not banned or deleted yet
  const banTarget = byId<HTMLSelectElement>("decision-ban-target");
  banTarget.replaceChildren();
  if (report.targetAccountId !== null && isBannable(author)) {
    banTarget.append(new Option(`Autor ${accountText(report.targetAccountId, author)}`, "author"));
  }
  const editorIsAuthor = report.editorAccountId === report.targetAccountId;
  if (report.editorAccountId !== null && !editorIsAuthor && isBannable(editor)) {
    banTarget.append(new Option(`Letzter Bearbeiter ${accountText(report.editorAccountId, editor)}`, "editor"));
  }
  byId<HTMLSelectElement>("decision-basis").value = "";
  byId<HTMLTextAreaElement>("decision-reason").value = "";
  clearDecisionError();
  updateReasonCount();
  updateDecisionForm();
}

function selectedAction(): ModerationAction {
  const checked = document.querySelector<HTMLInputElement>("input[name=decision-action]:checked");
  return (checked?.value ?? "dismiss") as ModerationAction;
}

function updateDecisionForm(): void {
  const action = selectedAction();
  const { reason, rotate, color, label, submit } = actionTexts(action);
  byId("decision-reason-hint").textContent = reason;
  byId("decision-basis-group").hidden = action === "dismiss";
  byId("decision-ban-group").hidden = !isBanAction(action);
  byId("decision-rotate-group").hidden = rotate === undefined || !currentReport?.actions.includes("rotate_class_code");
  byId("decision-rotate-hint").textContent = rotate ?? "";
  // a banned account still knows the class code, so bans change it unless the operator unticks it
  byId<HTMLInputElement>("decision-rotate").checked = isBanAction(action);
  const submitButton = byId("decision-submit");
  submitButton.className = `btn btn-${color} fw-bold w-100`;
  submitButton.textContent = submit ?? label;
}

function updateReasonCount(): void {
  const { value, maxLength } = byId<HTMLTextAreaElement>("decision-reason");
  byId("decision-reason-count").textContent = `${value.length} / ${maxLength}`;
}

const REQUIRED_FIELDS = ["decision-basis", "decision-reason"] as const;

function showDecisionError(message: string, field?: typeof REQUIRED_FIELDS[number]): void {
  showAlert("decision-error", message);
  if (field) {
    byId(field).classList.add("is-invalid");
    byId(field).focus();
  }
}

function clearDecisionError(): void {
  showAlert("decision-error", null);
  for (const field of REQUIRED_FIELDS) {
    byId(field).classList.remove("is-invalid");
  }
}

function rotateChecked(): boolean {
  return !byId("decision-rotate-group").hidden && byId<HTMLInputElement>("decision-rotate").checked;
}

// request body, or message why form cannot be sent yet
function readDecisionForm(): { body: Record<string, unknown> } | { error: string; field: typeof REQUIRED_FIELDS[number] } {
  const action = selectedAction();
  const basis = byId<HTMLSelectElement>("decision-basis").value;
  const reason = byId<HTMLTextAreaElement>("decision-reason").value.trim();
  if (action === "dismiss") {
    return { body: { action, reason } };
  }
  if (basis === "") {
    return { error: "Wähle einen Grund.", field: "decision-basis" };
  }
  if (reason === "") {
    return { error: "Gib eine Begründung an.", field: "decision-reason" };
  }
  return {
    body: {
      action,
      basis,
      reason,
      ...(!byId("decision-rotate-group").hidden ? { rotateClassCode: rotateChecked() } : {}),
      ...(isBanAction(action) ? { banTarget: byId<HTMLSelectElement>("decision-ban-target").value } : {})
    }
  };
}

function removalEffect({ report, current }: ReportDetails): string {
  if (report.targetType === "class") {
    return "Der gemeldete Text wird durch diese Aktion nicht gelöscht.";
  }
  const target = targetText(report.targetType, report.targetId);
  return current === null ? `${target} ist bereits gelöscht.` : `${target} wird für die ganze Klasse gelöscht.`;
}

function decisionEffects(data: ReportDetails): string[] {
  const { report, otherOpenOnTarget } = data;
  const action = selectedAction();
  const effects: string[] = [];
  if (action === "remove" || action === "remove_and_ban") {
    effects.push(removalEffect(data));
  }
  if (isBanAction(action)) {
    const account = byId<HTMLSelectElement>("decision-ban-target").selectedOptions[0]?.text ?? "Account";
    effects.push(`${account} wird gesperrt und aus seiner Klasse entfernt.`);
  }
  if (action === "rotate_class_code" || rotateChecked()) {
    effects.push("Der Klassencode wird geändert und alle anonymen Mitglieder werden abgemeldet.");
  }
  if (report.targetType !== "class" && otherOpenOnTarget > 0) {
    effects.push(`Die Entscheidung gilt auch für ${otherReportsText(otherOpenOnTarget)}.`);
  }
  return effects;
}

async function submitDecision(ev: SubmitEvent): Promise<void> {
  ev.preventDefault();
  if (currentReport === null) return;
  clearDecisionError();

  const form = readDecisionForm();
  if ("error" in form) {
    showDecisionError(form.error, form.field);
    return;
  }
  const { reportId } = currentReport.report;
  const { confirm, label, submit, color, done } = actionTexts(selectedAction());
  if (confirm && !await confirmAction(confirm, decisionEffects(currentReport), { text: submit ?? label, color })) return;

  const submitButton = byId<HTMLButtonElement>("decision-submit");
  setBusy(submitButton, true);
  try {
    await api("POST", `/reports/${reportId}/resolve`, form.body);
    showSuccess(`Meldung #${reportId}: ${done}`);
    await navigate(PANEL_PATH);
  }
  catch (error) {
    if (error instanceof ApiError && error.status !== 401) {
      showDecisionError(error.message);
    }
    else {
      handleError(error);
    }
  }
  finally {
    setBusy(submitButton, false);
  }
}

// ---------- Routing ----------

function reportIdFromUrl(): number | null {
  const id = new URLSearchParams(location.search).get("report");
  return id !== null && /^\d+$/.test(id) ? Number(id) : null;
}

let latestRoute = 0;

async function route(): Promise<void> {
  const currentRoute = ++latestRoute;
  showAlert("page-error", null);
  document.body.ariaBusy = "true";
  const reportId = reportIdFromUrl();
  try {
    const data = await api<Overview | ReportDetails>("GET", reportId === null ? "/overview" : `/reports/${reportId}`);
    if (currentRoute !== latestRoute) return;
    if ("report" in data) renderReport(data);
    else renderOverview(data);
    setLoginUntil(data.loginUntil);
    showView("report" in data ? "report-view" : "overview-view");
    document.title = `${reportId === null ? "Moderation" : `Meldung #${reportId}`} · TaskMinder`;
  }
  catch (error) {
    if (currentRoute === latestRoute) handleError(error, false);
  }
  finally {
    if (currentRoute === latestRoute) document.body.ariaBusy = null;
  }
}

async function navigate(url: string): Promise<void> {
  history.pushState(null, "", url);
  await route();
  window.scrollTo({ top: 0, behavior: "instant" });
}

function errorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return "Keine Verbindung zum Server. Überprüfe deine Internetverbindung und lade die Seite neu.";
  }
  return error.status === 429 ? "Zu viele Anfragen. Warte kurz und lade die Seite dann neu." : error.message;
}

function handleError(error: unknown, resume = true): void {
  if (error instanceof ApiError && error.status === 401) {
    const wasLoggedIn = activeView !== null && activeView !== "login-view";
    showLogin(wasLoggedIn, resume && wasLoggedIn);
    return;
  }
  showAlert("page-error", errorMessage(error));
  if (activeView === null || activeView === "login-view") {
    // nothing to show below the error
    for (const id of VIEWS) byId(id).hidden = true;
  }
}

// ---------- Login ----------

async function submitLogin(ev: SubmitEvent): Promise<void> {
  ev.preventDefault();
  const input = byId<HTMLInputElement>("login-password");
  showAlert("login-error", null);
  if (input.value === "") {
    input.focus();
    return;
  }
  const button = byId<HTMLButtonElement>("login-button");
  setBusy(button, true);
  try {
    const login = await api<{ loginUntil: number }>("POST", "/login", { password: input.value });
    input.value = "";
    updatePasswordToggle();
    if (interruptedView !== null) {
      showView(interruptedView);
      setLoginUntil(login.loginUntil);
      interruptedView = null;
    }
    else {
      await route();
    }
  }
  catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      byId("login-expired").hidden = true;
      showAlert("login-error", "Das Passwort ist falsch!");
      input.select();
    }
    else if (error instanceof ApiError && error.status === 429) {
      showAlert("login-error", "Zu viele Versuche. Versuche es später erneut.");
    }
    else {
      handleError(error);
    }
  }
  finally {
    setBusy(button, false);
  }
}

let passwordVisible = false;

function updatePasswordToggle(): void {
  const input = byId<HTMLInputElement>("login-password");
  const toggle = byId<HTMLButtonElement>("login-password-toggle");
  if (input.value === "") passwordVisible = false;
  toggle.hidden = input.value === "";
  input.type = passwordVisible ? "text" : "password";
  toggle.setAttribute("aria-label", passwordVisible ? "Passwort verbergen" : "Passwort anzeigen");
  const icon = toggle.querySelector("i")!;
  icon.classList.toggle("fa-eye", !passwordVisible);
  icon.classList.toggle("fa-eye-slash", passwordVisible);
}

async function logout(): Promise<void> {
  try {
    await api("POST", "/logout");
  }
  catch (error) {
    if (!(error instanceof ApiError && error.status === 401)) {
      handleError(error);
      return;
    }
  }
  interruptedView = null;
  history.replaceState(null, "", PANEL_PATH);
  showLogin(false, false);
}

// ---------- Start ----------

// same rule as app: stored choice first, then system setting
function applyColorTheme(): void {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem("colorTheme");
  }
  catch {
    // storage can be blocked, system setting is used then
  }
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const theme = stored === "dark" || stored === "light" ? stored : prefersDark ? "dark" : "light";
  document.documentElement.dataset.bsTheme = theme;
  document.body.dataset.bsTheme = theme;
  document.documentElement.style.background = theme === "dark" ? "#212529" : "#ffffff";
}

applyColorTheme();

// overview links of page markup point to /moderation
for (const link of document.querySelectorAll<HTMLAnchorElement>("a[data-nav][href=\"/moderation\"]")) {
  link.href = PANEL_PATH;
}

byId("login-form").addEventListener("submit", ev => void submitLogin(ev));
byId("login-password").addEventListener("input", updatePasswordToggle);
byId("login-password-toggle").addEventListener("click", () => {
  passwordVisible = !passwordVisible;
  updatePasswordToggle();
  byId("login-password").focus();
});
byId("decision-form").addEventListener("submit", ev => void submitDecision(ev));
byId("decision-form").addEventListener("input", clearDecisionError);
byId("decision-reason").addEventListener("input", updateReasonCount);
byId("logout-button").addEventListener("click", () => void logout());
byId("reload-button").addEventListener("click", () => void route());
byId("open-report-form").addEventListener("submit", ev => {
  ev.preventDefault();
  const id = byId<HTMLInputElement>("open-report-id").value;
  if (/^\d+$/.test(id)) void navigate(`${PANEL_PATH}?report=${id}`);
});

// links inside panel switch views without reloading page
document.addEventListener("click", ev => {
  const link = (ev.target as Element).closest<HTMLAnchorElement>("a[data-nav]");
  if (!link || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
  ev.preventDefault();
  void navigate(link.href);
});
window.addEventListener("popstate", () => void route());

void route();

// make this file module, so helper names stay out of global scope
export {};
