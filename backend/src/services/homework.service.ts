import { redisClient, CACHE_KEY_PREFIXES, generateCacheKey } from "../config/redis.js";
import { emitSocketToClass, SOCKET_EVENTS } from "../config/socket.js";
import { prisma } from "../config/prisma.js";
import { PERSONAL_TEAM_ID } from "../config/constants.js";
import { isValidTeamId, isValidSubjectId, dateChecker } from "../utils/validate.functions.js";
import { BigIntreplacer, personalOwnerId, throwError } from "../utils/common.functions.js";
import { updateCacheData, invalidateCache } from "../config/redis.js";
import { assertPermissionLevel, ROLES } from "../middleware/access.middleware.js";
import { Session, SessionData } from "express-session";
import { RequestError } from "../@types/requestError.js";
import logger from "../config/logger.js";
import {
  editHomeworkTypeParams,
  deleteHomeworkTypeParams,
  checkHomeworkTypeParams,
  pinHomeworkTypeParams,
  addHomeworkTypeBody,
  editHomeworkTypeBody,
  checkHomeworkTypeBody,
  pinHomeworkTypeBody
} from "../schemas/homework.schema.js";
import { Prisma } from "../prisma/generated/prisma/client.js";
import { saveDemoHomework } from "./demo.service.js";

// canonical ordering used for both DB queries and the in-memory merge of the
// shared and personal cache partitions; compareHomework() must mirror this
const HOMEWORK_ORDER_BY: Prisma.HomeworkOrderByWithRelationInput[] = [
  { isPinned: "desc" },
  { submissionDate: "asc" },
  { assignmentDate: "asc" },
  { subjectId: "asc" },
  { content: "asc" }
];

// shape needed to re-sort cached rows after JSON round-trips bigints into strings
type SortableHomework = {
  isPinned: boolean;
  submissionDate: bigint | string | number;
  assignmentDate: bigint | string | number;
  subjectId: number;
  content: string;
  [key: string]: unknown;
};

// in-memory comparator mirroring HOMEWORK_ORDER_BY, used when merging the shared
// and personal partitions read from the cache into a single ordered list
function compareHomework(a: SortableHomework, b: SortableHomework): number {
  if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
  const subA = Number(a.submissionDate), subB = Number(b.submissionDate);
  if (subA !== subB) return subA - subB;
  const asgA = Number(a.assignmentDate), asgB = Number(b.assignmentDate);
  if (asgA !== asgB) return asgA - asgB;
  if (a.subjectId !== b.subjectId) return a.subjectId - b.subjectId;
  return String(a.content).localeCompare(String(b.content));
}

// read one cache partition (shared or a single account's personal homework);
// on a miss, query the matching subset, refresh the cache and return it
async function fetchHomeworkPartition(
  cacheKey: string,
  where: Prisma.HomeworkWhereInput
): Promise<SortableHomework[]> {
  const cached = await redisClient.get(cacheKey);
  if (cached) {
    try {
      return JSON.parse(cached);
    }
    catch (error) {
      logger.error(`Error parsing Redis data: ${error}`);
      // fall through to prevent crashes and rely on DB
    }
  }

  const rows = await prisma.homework.findMany({
    where,
    orderBy: HOMEWORK_ORDER_BY
  });
  await updateCacheData(rows, cacheKey);
  return JSON.parse(JSON.stringify(rows, BigIntreplacer));
}

// resolve owner + team scope for a create/edit and authorize accordingly:
// personal => requires a logged-in account (any member of the class);
// shared   => requires EDITOR permission and a valid team
async function resolveHomeworkScope(
  isPersonal: boolean,
  teamId: number,
  session: Session & Partial<SessionData>
): Promise<{ ownerAccountId: number | null; storedTeamId: number }> {
  if (isPersonal) {
    if (!session.account) {
      throwError("Unauthorized", 401, "An account is required to create or modify personal homework");
    }
    // ensure the account actually belongs to this class (also repairs stale session state)
    await assertPermissionLevel(session, ROLES.MEMBER);
    return { ownerAccountId: session.account.accountId, storedTeamId: PERSONAL_TEAM_ID };
  }

  await assertPermissionLevel(session, ROLES.EDITOR);
  await isValidTeamId(teamId, session);
  return { ownerAccountId: null, storedTeamId: teamId };
}

// authorize a mutation (edit/delete/pin) on an existing row by its current ownership:
// personal items may only be touched by their owner; shared items require EDITOR
async function authorizeHomeworkMutation(
  ownerAccountId: number | null,
  session: Session & Partial<SessionData>
): Promise<void> {
  if (ownerAccountId !== null) {
    // 404 (not 403) so the existence of another user's personal item is not revealed
    if (!session.account || session.account.accountId !== ownerAccountId) {
      throwError("Not Found", 404, "Homework not found");
    }
    return;
  }
  await assertPermissionLevel(session, ROLES.EDITOR);
}

// after a homework was deleted (deleteHomework, moderation)
export async function announceHomeworkRemoval(classId: number, ownerAccountId: number | null): Promise<void> {
  // invalidate cache
  await invalidateCache(CACHE_KEY_PREFIXES.HOMEWORK, classId.toString(), ownerAccountId?.toString());
  // send socket update
  emitSocketToClass(classId, SOCKET_EVENTS.HOMEWORK);
}

const homeworkService = {
  async addHomework(
    reqBody: addHomeworkTypeBody,
    session: Session & Partial<SessionData>
  ) {
    const { subjectId, content, assignmentDate, submissionDate, teamId, isPersonal } = reqBody;
    // always use classId instead of session.classId
    // since session.classId can change during concurrent requests
    const classId = parseInt(session.classId!, 10);
    dateChecker(assignmentDate, submissionDate);
    await isValidSubjectId(subjectId, session);
    // authorize + resolve owner/team for shared vs personal
    const { ownerAccountId, storedTeamId } = await resolveHomeworkScope(isPersonal, teamId, session);
    const creatorAccountId = session.account?.accountId ?? null;
    let homeworkId: number;
    try {
      ({ homeworkId } = await prisma.homework.create({
        data: {
          classId,
          isPinned: false,
          content: content,
          subjectId: subjectId,
          assignmentDate: assignmentDate,
          submissionDate: submissionDate,
          teamId: storedTeamId,
          isPersonal,
          // owner of personal homework (personal requires account)
          authorAccountId: creatorAccountId,
          lastEditorAccountId: creatorAccountId,
          createdAt: BigInt(Date.now())
        }
      }));
    }
    catch (err) {
      if (err instanceof Prisma.PrismaClientValidationError) {
        throwError("Bad Request", 400, "Invalid data format");
      }

      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2003") {
        throwError("Bad Request", 400, "Invalid relation reference");
      }

      logger.error(`addHomework failed with unexpected database error: ${err}`);
      throw err;
    }

    // invalidate cache
    await invalidateCache(CACHE_KEY_PREFIXES.HOMEWORK, classId.toString(), ownerAccountId?.toString());
    // send socket update
    emitSocketToClass(classId, SOCKET_EVENTS.HOMEWORK);
    await saveDemoHomework(homeworkId, session);
  },

  async checkHomework(reqParams: checkHomeworkTypeParams, reqBody: checkHomeworkTypeBody, session: Session & Partial<SessionData>) {
    const { checkStatus } = reqBody;
    const { id: homeworkId } = reqParams;

    const accountId = session.account!.accountId;
    const classId = parseInt(session.classId!, 10);

    const homework = await prisma.homework.findFirst({
      where: { homeworkId, classId },
      select: { homeworkId: true, teamId: true, isPersonal: true, authorAccountId: true }
    });

    if (!homework) {
      throwError("Not Found", 404, "Homework not found");
    }

    // a personal homework can only be checked off by its owner (404 to avoid leaking it)
    if (homework.isPersonal && homework.authorAccountId !== accountId) {
      throwError("Not Found", 404, "Homework not found");
    }

    // shared items keep the team-membership check (personal items use PERSONAL_TEAM_ID)
    if (!homework.isPersonal) {
      await isValidTeamId(homework.teamId, session);
    }

    await prisma.$transaction(async tx => {
      if (checkStatus) {
        await tx.homeworkCheck.upsert({
          where: {
            accountId_homeworkId: { accountId, homeworkId }
          },
          create: {
            accountId,
            homeworkId,
            createdAt: BigInt(Date.now())
          },
          update: {} // no-op update
        });
      }
      else {
        await tx.homeworkCheck.deleteMany({
          where: { accountId, homeworkId }
        });
      }
    });

    emitSocketToClass(classId, SOCKET_EVENTS.HOMEWORK_CHECK);
  },

  async deleteHomework(reqParams: deleteHomeworkTypeParams, session: Session & Partial<SessionData>) {
    const { id: homeworkId } = reqParams;
    // always use classId instead of session.classId
    // since session.classId can change during concurrent requests
    const classId = parseInt(session.classId!, 10);

    const existing = await prisma.homework.findFirst({
      where: { homeworkId, classId },
      select: { isPersonal: true, authorAccountId: true }
    });

    if (!existing) {
      throwError("Not Found", 404, "Homework not found");
    }
    const ownerAccountId = personalOwnerId(existing);

    // owner may delete personal; editor may delete shared
    await authorizeHomeworkMutation(ownerAccountId, session);

    await prisma.homework.deleteMany({
      where: {
        homeworkId: homeworkId,
        classId
      }
    });
    await announceHomeworkRemoval(classId, ownerAccountId);
    await saveDemoHomework(homeworkId, session);
  },

  // eslint-disable-next-line complexity
  async editHomework(
    reqParams: editHomeworkTypeParams,
    reqBody: editHomeworkTypeBody,
    session: Session & Partial<SessionData>
  ) {
    const { subjectId, content, assignmentDate, submissionDate, teamId, isPersonal } = reqBody;
    const { id: homeworkId } = reqParams;
    // always use classId instead of session.classId
    // since session.classId can change during concurrent requests
    const classId = parseInt(session.classId!, 10);
    dateChecker(assignmentDate, submissionDate);
    await isValidSubjectId(subjectId, session);

    // load current ownership to authorize the edit and know which caches to clean
    const existing = await prisma.homework.findFirst({
      where: { homeworkId, classId },
      select: { isPersonal: true, authorAccountId: true }
    });

    if (!existing) {
      throwError("Not Found", 404, "Homework not found");
    }
    const oldOwnerAccountId = personalOwnerId(existing);

    // authorize against the CURRENT state (who may touch this row)
    await authorizeHomeworkMutation(oldOwnerAccountId, session);
    // authorize against the TARGET state and resolve the new owner/team (allows toggling)
    const { ownerAccountId: newOwnerAccountId, storedTeamId } = await resolveHomeworkScope(isPersonal, teamId, session);

    try {
      const updated = await prisma.homework.updateMany({
        where: {
          homeworkId: homeworkId,
          classId
        },
        data: {
          content: content,
          subjectId: subjectId,
          assignmentDate: assignmentDate,
          submissionDate: submissionDate,
          teamId: storedTeamId,
          isPersonal,
          // whoever makes shared homework personal becomes author
          // otherwise author stays (undefined = unchanged)
          authorAccountId: newOwnerAccountId ?? undefined,
          // null after anonymous edit
          lastEditorAccountId: session.account?.accountId ?? null
        }
      });

      // if affected rows is 0 -> throw error
      if (updated.count === 0) {
        throwError("Not Found", 404, "Homework not found for update");
      }
    }
    catch (err) {
      if ((err as RequestError)?.expected) throw err;

      if (err instanceof Prisma.PrismaClientValidationError) {
        throwError("Bad Request", 400, "Invalid data format");
      }

      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2003") {
        throwError("Bad Request", 400, "Invalid relation reference");
      }

      logger.error(`editHomework failed with unexpected database error: ${err}`);
      throw err;
    }

    // clean every partition this edit could have touched (old owner + new owner/shared)
    await invalidateCache(CACHE_KEY_PREFIXES.HOMEWORK, classId.toString(), oldOwnerAccountId?.toString());
    await invalidateCache(CACHE_KEY_PREFIXES.HOMEWORK, classId.toString(), newOwnerAccountId?.toString());
    // send socket update
    emitSocketToClass(classId, SOCKET_EVENTS.HOMEWORK);
    await saveDemoHomework(homeworkId, session);
  },

  async getHomeworkData(session: Session & Partial<SessionData>) {
    // always use classId instead of session.classId
    // since session.classId can change during concurrent requests
    const classId = parseInt(session.classId!, 10);
    const accountId = session.account?.accountId;

    // shared (team-scoped) homework, cached per class
    const sharedKey = generateCacheKey(CACHE_KEY_PREFIXES.HOMEWORK, session.classId!);
    const shared = await fetchHomeworkPartition(sharedKey, { classId, isPersonal: false });

    // anonymous / no-account viewers only ever see shared homework
    if (accountId === undefined) {
      return shared;
    }

    // this account's personal homework, cached per account
    const personalKey = generateCacheKey(CACHE_KEY_PREFIXES.HOMEWORK, session.classId!, accountId.toString());
    const personal = await fetchHomeworkPartition(personalKey, { classId, isPersonal: true, authorAccountId: accountId });

    // merge the two partitions and re-sort to preserve the canonical order
    return [...shared, ...personal].sort(compareHomework);
  },

  async pinHomework(reqParams: pinHomeworkTypeParams, reqBody: pinHomeworkTypeBody, session: Session & Partial<SessionData>) {
    // always use classId instead of session.classId
    // since session.classId can change during concurrent requests
    const classId = parseInt(session.classId!, 10);
    const { pinStatus } = reqBody;
    const { id: homeworkId } = reqParams;

    const existingHomework = await prisma.homework.findFirst({
      where: {
        homeworkId: homeworkId,
        classId
      },
      select: {
        teamId: true,
        isPersonal: true,
        authorAccountId: true
      }
    });

    if (!existingHomework) {
      throwError("Not Found", 404, "Homework not found");
    }
    const ownerAccountId = personalOwnerId(existingHomework);

    // owner may pin personal items; editor may pin shared items
    await authorizeHomeworkMutation(ownerAccountId, session);
    if (!existingHomework.isPersonal) {
      await isValidTeamId(existingHomework.teamId, session);
    }

    try {
      await prisma.homework.update({
        where: {
          homeworkId: homeworkId
        },
        data: {
          isPinned: pinStatus
        }
      });
    }
    catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
        throwError("Not Found", 404, "Homework not found");
      }
      throw err;
    }

    await invalidateCache(CACHE_KEY_PREFIXES.HOMEWORK, classId.toString(), ownerAccountId?.toString());
    emitSocketToClass(classId, SOCKET_EVENTS.HOMEWORK);
    await saveDemoHomework(homeworkId, session);
  },

  async getHomeworkCheckedData(session: Session & Partial<SessionData>) {
    const accountId = session.account!.accountId;

    const homework = await prisma.homeworkCheck.findMany({
      where: { accountId: accountId },
      select: {
        homeworkId: true
      }
    });

    const homeworkIds = homework.map(homework => {
      return homework.homeworkId;
    });

    return homeworkIds;
  }
};

export default homeworkService;
