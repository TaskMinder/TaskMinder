import { Session, SessionData } from "express-session";
import { Db, prisma } from "../config/prisma.js";
import { ALL_TEAMS, OTHER_SUBJECT } from "../config/constants.js";
import logger from "../config/logger.js";
import { CACHE_KEY_PREFIXES, invalidateCache } from "../config/redis.js";
import { emitSocketToClass, SOCKET_EVENTS } from "../config/socket.js";
import { ROLES } from "../middleware/access.middleware.js";
import { encryptionManager } from "../utils/encryption.manager.js";
import { Prisma } from "../prisma/generated/prisma/client.js";

// Demo class: class with code "demo" (set by hand in db)
// Homework and events its admins leave behind are saved as DemoItem, changes of all others are undone every 15 minutes.

const DEMO_CLASS_CODE_HASH = encryptionManager.hash("demo");
const DEMO_USERNAME = "demo";

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
// 1970-01-04, weeks start on Sunday 00:00 UTC
const FIRST_SUNDAY = 3 * DAY_MS;

// set by every reset (also at start, before server listens); null without demo class
let demoClassId: number | null = null;

type Authors = { authorAccountId: number | null; lastEditorAccountId: number | null };

type SavedHomework = Authors & {
  isPinned: boolean;
  content: string;
  subjectId: number;
  teamId: number;
  assignmentDate: number;
  submissionDate: number;
  createdAt: number | null;
};

type SavedEvent = Authors & {
  eventTypeId: number;
  isPinned: boolean;
  name: string;
  description: string | null;
  startDate: number;
  endDate: number | null;
  lesson: string | null;
  teamId: number;
  createdAt: number | null;
};

type DemoItem = Prisma.DemoItemGetPayload<object>;
type NewDemoItem = Prisma.DemoItemCreateManyInput;

type DemoClass = {
  classId: number;
  demoSavedAt: bigint | null;
  teamIds: number[];
  subjectIds: number[];
  eventTypeIds: number[];
  memberIds: number[];
  // longest admin first
  adminIds: number[];
  demoAccountId: number | null;
};

export function isDemoClass(aClass: { classCodeHash: string } | null): boolean {
  return aClass?.classCodeHash === DEMO_CLASS_CODE_HASH;
}

export function isDemoAccount(account: { username: string; JoinedClass: { Class: { classCodeHash: string } } | null }): boolean {
  return account.username === DEMO_USERNAME && isDemoClass(account.JoinedClass?.Class ?? null);
}

async function isDemoAdmin(session: Session & Partial<SessionData>): Promise<boolean> {
  if (!session.account) {
    return false;
  }
  const membership = await prisma.joinedClass.findUnique({
    where: { accountId: session.account.accountId },
    select: { permissionLevel: true, Class: { select: { classCodeHash: true } } }
  });
  return membership?.permissionLevel === ROLES.ADMIN && isDemoClass(membership.Class);
}

async function findDemoClass(): Promise<DemoClass | null> {
  const demoClass = await prisma.class.findUnique({
    where: { classCodeHash: DEMO_CLASS_CODE_HASH },
    select: {
      classId: true,
      demoSavedAt: true,
      Team: { select: { teamId: true } },
      Subjects: { select: { subjectId: true } },
      EventType: { select: { eventTypeId: true } },
      JoinedClass: {
        select: { accountId: true, permissionLevel: true, Account: { select: { username: true } } },
        orderBy: { joinedClassId: "asc" }
      }
    }
  });
  demoClassId = demoClass?.classId ?? null;
  if (!demoClass) {
    return null;
  }
  const members = demoClass.JoinedClass;
  return {
    classId: demoClass.classId,
    demoSavedAt: demoClass.demoSavedAt,
    teamIds: [ALL_TEAMS, ...demoClass.Team.map(team => team.teamId)],
    subjectIds: [OTHER_SUBJECT, ...demoClass.Subjects.map(subject => subject.subjectId)],
    eventTypeIds: demoClass.EventType.map(eventType => eventType.eventTypeId),
    memberIds: members.map(member => member.accountId),
    adminIds: members.filter(member => member.permissionLevel === ROLES.ADMIN).map(member => member.accountId),
    demoAccountId: members.find(member => member.Account.username === DEMO_USERNAME)?.accountId ?? null
  };
}

// ---------- Save what admins leave behind ----------
// shared homework as it is now: one, or all without homeworkId
async function currentHomework(classId: number, homeworkId?: number): Promise<NewDemoItem[]> {
  const homework = await prisma.homework.findMany({
    where: { classId, homeworkId, isPersonal: false },
    select: {
      homeworkId: true,
      isPinned: true,
      content: true,
      subjectId: true,
      teamId: true,
      assignmentDate: true,
      submissionDate: true,
      createdAt: true,
      authorAccountId: true,
      lastEditorAccountId: true
    }
  });
  return homework.map(({ homeworkId: itemId, ...row }) => {
    const data: SavedHomework = {
      ...row,
      assignmentDate: Number(row.assignmentDate),
      submissionDate: Number(row.submissionDate),
      createdAt: row.createdAt === null ? null : Number(row.createdAt)
    };
    return { itemType: "homework", itemId, classId, data, savedAt: Date.now() };
  });
}

// shared events as they are now: one, or all without eventId
async function currentEvents(classId: number, eventId?: number): Promise<NewDemoItem[]> {
  const events = await prisma.event.findMany({
    where: { classId, eventId, isPersonal: false },
    select: {
      eventId: true,
      eventTypeId: true,
      isPinned: true,
      name: true,
      description: true,
      startDate: true,
      endDate: true,
      lesson: true,
      teamId: true,
      createdAt: true,
      authorAccountId: true,
      lastEditorAccountId: true
    }
  });
  return events.map(({ eventId: itemId, ...row }) => {
    const data: SavedEvent = {
      ...row,
      startDate: Number(row.startDate),
      endDate: row.endDate === null ? null : Number(row.endDate),
      createdAt: row.createdAt === null ? null : Number(row.createdAt)
    };
    return { itemType: "event", itemId, classId, data, savedAt: Date.now() };
  });
}

// Nothing saved yet: the whole class as it is now is the original. Has to happen before the first reset, otherwise that
// reset would delete the class; items admins saved before stay as they are
// demoSavedAt instead of counting items: an empty class is an original state too, not a reason to save what visitors added
async function saveOriginalState({ classId, adminIds, demoAccountId }: DemoClass): Promise<void> {
  const data = [...await currentHomework(classId), ...await currentEvents(classId)];
  // from now on demo account gets the teams of the longest admin (restoreJoinedTeams), who therefore joins its current ones
  const demoTeams = demoAccountId === null || adminIds.length === 0
    ? []
    : await prisma.joinedTeams.findMany({ where: { accountId: demoAccountId, Team: { is: { classId } } }, select: { teamId: true } });
  // one transaction, so never only a part is saved
  const [{ count }] = await prisma.$transaction([
    prisma.demoItem.createMany({ data, skipDuplicates: true }),
    prisma.joinedTeams.createMany({
      data: demoTeams.map(({ teamId }) => ({ teamId, accountId: adminIds[0], createdAt: Date.now() })),
      skipDuplicates: true
    }),
    prisma.class.update({ where: { classId }, data: { demoSavedAt: Date.now() }, select: { classId: true } })
  ]);
  logger.info(`Saved ${count} homework and events as original state of demo class ${classId}`);
}

// current is empty when item was deleted or made personal
async function replaceItem(itemType: DemoItem["itemType"], itemId: number, current: NewDemoItem[]): Promise<void> {
  await prisma.$transaction([
    prisma.demoItem.deleteMany({ where: { itemType, itemId } }),
    prisma.demoItem.createMany({ data: current, skipDuplicates: true })
  ]);
}

// never throws: item is already saved for the class, a failed copy only means the next reset undoes the change
async function saveDemoItem(
  itemType: DemoItem["itemType"],
  itemId: number,
  session: Session & Partial<SessionData>,
  current: (classId: number, itemId: number) => Promise<NewDemoItem[]>
): Promise<void> {
  // no query for other classes
  if (demoClassId === null || session.classId !== demoClassId.toString()) {
    return;
  }
  try {
    if (await isDemoAdmin(session)) {
      await replaceItem(itemType, itemId, await current(demoClassId, itemId));
    }
  }
  catch (error) {
    logger.error(`Saving ${itemType} ${itemId} of demo class failed, next reset undoes the change: ${error}`);
  }
}

// call after homework was added, edited, pinned or deleted; does nothing unless by admin of demo class
export async function saveDemoHomework(homeworkId: number, session: Session & Partial<SessionData>): Promise<void> {
  await saveDemoItem("homework", homeworkId, session, currentHomework);
}

// call after event was added, edited, pinned or deleted; does nothing unless by admin of demo class
export async function saveDemoEvent(eventId: number, session: Session & Partial<SessionData>): Promise<void> {
  await saveDemoItem("event", eventId, session, currentEvents);
}

// ---------- Undo what visitors changed ----------
// full weeks in ms, added to saved dates so that demo class never looks abandoned
function weeksSince(savedAt: bigint): number {
  const weekOf = (time: number): number => Math.floor((time - FIRST_SUNDAY) / WEEK_MS);
  return (weekOf(Date.now()) - weekOf(Number(savedAt))) * WEEK_MS;
}

// accounts that left the class may be deleted by now
function remainingAuthors({ authorAccountId, lastEditorAccountId }: Authors, { memberIds }: DemoClass): Authors {
  const memberOrNull = (accountId: number | null): number | null => accountId !== null && memberIds.includes(accountId) ? accountId : null;
  return { authorAccountId: memberOrNull(authorAccountId), lastEditorAccountId: memberOrNull(lastEditorAccountId) };
}

// without homework of deleted teams and subjects, it was deleted with them
function originalHomework(demoClass: DemoClass, items: DemoItem[]): Prisma.HomeworkCreateManyInput[] {
  return items.filter(item => item.itemType === "homework").flatMap(({ itemId, data, savedAt }) => {
    const row = data as SavedHomework;
    if (!demoClass.teamIds.includes(row.teamId) || !demoClass.subjectIds.includes(row.subjectId)) {
      return [];
    }
    return [{
      ...row,
      ...remainingAuthors(row, demoClass),
      homeworkId: itemId,
      classId: demoClass.classId,
      // only shared homework is saved
      isPersonal: false,
      assignmentDate: row.assignmentDate + weeksSince(savedAt),
      submissionDate: row.submissionDate + weeksSince(savedAt)
    }];
  });
}

// without events of deleted teams and event types, they were deleted with them
function originalEvents(demoClass: DemoClass, items: DemoItem[]): Prisma.EventCreateManyInput[] {
  return items.filter(item => item.itemType === "event").flatMap(({ itemId, data, savedAt }) => {
    const row = data as SavedEvent;
    if (!demoClass.teamIds.includes(row.teamId) || !demoClass.eventTypeIds.includes(row.eventTypeId)) {
      return [];
    }
    return [{
      ...row,
      ...remainingAuthors(row, demoClass),
      eventId: itemId,
      classId: demoClass.classId,
      // only shared events are saved
      isPersonal: false,
      startDate: row.startDate + weeksSince(savedAt),
      endDate: row.endDate === null ? null : row.endDate + weeksSince(savedAt)
    }];
  });
}

// items keep their ids: anonymous visitors store checked homework by id in their browser
// for accounts (also admins) all homework is unchecked again, checks are deleted with the homework
// returns accounts whose personal items were deleted
async function restoreItems(tx: Db, demoClass: DemoClass): Promise<number[]> {
  const { classId, adminIds } = demoClass;
  const items = await tx.demoItem.findMany({ where: { classId } });

  // all shared items and personal ones of visitors; personal ones of admins stay
  const personalInClass = { some: { classId, isPersonal: true } };
  const visitors = await tx.account.findMany({
    where: { accountId: { notIn: adminIds }, OR: [{ AuthoredHomework: personalInClass }, { AuthoredEvents: personalInClass }] },
    select: { accountId: true }
  });
  const visitorIds = visitors.map(({ accountId }) => accountId);
  const undone = { classId, OR: [{ isPersonal: false }, { isPersonal: true, authorAccountId: { in: visitorIds } }] };
  await tx.homework.deleteMany({ where: undone });
  await tx.event.deleteMany({ where: undone });
  await tx.homework.createMany({ data: originalHomework(demoClass, items), skipDuplicates: true });
  await tx.event.createMany({ data: originalEvents(demoClass, items), skipDuplicates: true });
  return visitorIds;
}

// demo account is in the same teams as the longest admin
async function restoreJoinedTeams(tx: Db, { classId, adminIds, demoAccountId }: DemoClass): Promise<void> {
  if (demoAccountId === null || adminIds.length === 0) {
    return;
  }
  const teams = await tx.joinedTeams.findMany({ where: { accountId: adminIds[0], Team: { is: { classId } } }, select: { teamId: true } });
  await tx.joinedTeams.deleteMany({ where: { accountId: demoAccountId } });
  // a visitor may join the same team right now
  await tx.joinedTeams.createMany({
    data: teams.map(({ teamId }) => ({ teamId, accountId: demoAccountId, createdAt: Date.now() })),
    skipDuplicates: true
  });
}

// uploads have no saved copy: demoSavedAt is in the week their dates belong to, so missed weeks are caught up
async function moveUploadDates(tx: Db, classId: number, demoSavedAt: bigint): Promise<boolean> {
  const missedWeeks = weeksSince(demoSavedAt);
  if (missedWeeks === 0) {
    return false;
  }
  await tx.upload.updateMany({ where: { classId }, data: { createdAt: { increment: missedWeeks } } });
  await tx.class.update({ where: { classId }, data: { demoSavedAt: Date.now() }, select: { classId: true } });
  return true;
}

async function restoreDemoClass(): Promise<void> {
  const demoClass = await findDemoClass();
  if (demoClass === null) {
    return;
  }
  const { classId, demoSavedAt } = demoClass;
  if (demoSavedAt === null) {
    await saveOriginalState(demoClass);
    return;
  }
  const { visitorIds, uploadsMoved } = await prisma.$transaction(async tx => {
    const restored = await restoreItems(tx, demoClass);
    await restoreJoinedTeams(tx, demoClass);
    return { visitorIds: restored, uploadsMoved: await moveUploadDates(tx, classId, demoSavedAt) };
  });

  for (const prefix of [CACHE_KEY_PREFIXES.HOMEWORK, CACHE_KEY_PREFIXES.EVENT]) {
    await invalidateCache(prefix, classId.toString());
    for (const accountId of visitorIds) {
      await invalidateCache(prefix, classId.toString(), accountId.toString());
    }
  }
  if (uploadsMoved) {
    await invalidateCache(CACHE_KEY_PREFIXES.UPLOADMETADATA, classId.toString());
  }
  emitSocketToClass(classId, SOCKET_EVENTS.HOMEWORK);
  emitSocketToClass(classId, SOCKET_EVENTS.HOMEWORK_CHECK);
  emitSocketToClass(classId, SOCKET_EVENTS.EVENTS);
  emitSocketToClass(classId, SOCKET_EVENTS.JOINED_TEAMS);
  logger.info(`Demo class ${classId} was reset`);
}

/**
 * Restores homework and events of demo class as its admins left them, moves dates (also of uploads) on with every week
 */
export async function resetDemoClass(): Promise<void> {
  try {
    await restoreDemoClass();
  }
  catch (error) {
    logger.error(`Error during reset of demo class: ${error}`);
  }
}
