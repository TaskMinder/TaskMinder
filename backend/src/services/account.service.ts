import bcrypt from "bcrypt";
import { prisma } from "../config/prisma.js";
import { Session, SessionData } from "express-session";
import {
  changePasswordTypeBody,
  changeUsernameTypeBody,
  checkUsernameTypeQuery,
  deleteAccountTypeBody,
  loginAccountTypeBody,
  registerAccountTypeBody
} from "../schemas/account.schema.js";
import { CACHE_KEY_PREFIXES, invalidateCache } from "../config/redis.js";
import { emitSocketToClass, SOCKET_EVENTS } from "../config/socket.js";
import { throwError } from "../utils/common.functions.js";
import { assertNoBlockedWord } from "../utils/word.filter.js";
import { isDemoClass } from "./demo.service.js";
import type { DecisionBasis } from "../prisma/generated/prisma/enums.js";

const SALTROUNDS = 10;

export default {
  // eslint-disable-next-line complexity
  async getAuth(session: Session & Partial<SessionData>) {
    type AuthResponse = {
      loggedIn: boolean;
      classJoined: boolean;
      classId?: number;
      account?: {
        accountId: number;
        username: string;
      };
      permissionLevel?: number;
      isDemoClass?: boolean;
      // reason: only what moderator wrote
      // (client writes rest of statement)
      ban?: { bannedAt: number; basis: DecisionBasis | null; reason: string | null };
    };

    if (!session) {
      return { loggedIn: false, classJoined: false };
    }

    const res: AuthResponse = {
      loggedIn: false,
      classJoined: false
    };

    let accountIdInDatabase: number | undefined;

    if (session.account) {
      const accountInDb = await prisma.account.findFirst({
        where: { accountId: session.account.accountId, deletedAt: null },
        select: { accountId: true, username: true, bannedAt: true, banBasis: true, banReason: true }
      });

      if (accountInDb) {
        res.loggedIn = true;
        accountIdInDatabase = accountInDb.accountId;
        res.account = { username: accountInDb.username, accountId: accountIdInDatabase };
        session.account = { accountId: accountInDb.accountId, username: accountInDb.username };
        // banned account stays logged in without class: can log out, delete itself and read the statement
        if (accountInDb.bannedAt !== null) {
          delete session.classId;
          res.ban = { bannedAt: Number(accountInDb.bannedAt), basis: accountInDb.banBasis, reason: accountInDb.banReason };
          return res;
        }
      }
      else {
        delete session.account;
      }
    }

    if (res.loggedIn && accountIdInDatabase) {
      const joinedClass = await prisma.joinedClass.findUnique({
        where: { accountId: accountIdInDatabase },
        select: { permissionLevel: true, classId: true, Class: { select: { classCodeHash: true } } }
      });

      if (joinedClass) {
        res.classJoined = true;
        res.permissionLevel = joinedClass.permissionLevel;
        res.classId = joinedClass.classId;
        res.isDemoClass = isDemoClass(joinedClass.Class);
        session.classId = joinedClass.classId.toString();
      }
      else {
        delete session.classId;
        res.classJoined = false;
      }
    }

    else if (!res.loggedIn && session.classId) {
      const classId = parseInt(session.classId, 10);
      const classInDb = await prisma.class.findUnique({
        where: { classId},
        select: { defaultPermissionLevel: true, classId: true, classCodeHash: true }
      });

      if (classInDb) {
        res.classJoined = true;
        res.classId = classInDb.classId;
        res.permissionLevel = classInDb.defaultPermissionLevel;
        res.isDemoClass = isDemoClass(classInDb);
      }
      else {
        delete session.classId;
        res.classJoined = false;
      }
    }

    return res;
  },
  async registerAccount(reqBody: registerAccountTypeBody, session: Session & Partial<SessionData>) {
    const { username, password } = reqBody;
    // always use classId instead of session.classId
    // since session.classId can change during concurrent requests
    const classId = parseInt(session.classId!, 10);
    if (session.account) {
      throwError("Bad Request", 400, "Already logged in");
    }

    const accountExists = await prisma.account.findFirst({
      where: { username: username, deletedAt: null }
    });
    if (accountExists) {
      throwError("Bad Request", 400, "The requested username is already registered!");
    }

    const hashedPassword = await bcrypt.hash(password, SALTROUNDS);
    const account = await prisma.$transaction(async tx => {
      const newAccount = await tx.account.create({
        data: {
          username,
          password: hashedPassword,
          createdAt: BigInt(Date.now())
        }
      });

      if (classId) {
        // check if class exists -> delete classId from session
        const classExists = await tx.class.findUnique({
          where: { classId }
        });
        if (!classExists) {
          delete session.classId;
          return newAccount;
        }
        await tx.joinedClass.create({
          data: {
            accountId: newAccount.accountId,
            classId,
            permissionLevel: classExists.defaultPermissionLevel,
            createdAt: BigInt(Date.now())
          }
        });
      }

      return newAccount;
    });

    session.account = {
      username,
      accountId: account.accountId
    };
  },

  async logoutAccount(session: Session & Partial<SessionData>) {
    delete session.account;
  },

  async loginAccount(reqBody: loginAccountTypeBody, session: Session & Partial<SessionData>) {
    const { username, password } = reqBody;
    // always use classId instead of session.classId
    // since session.classId can change during concurrent requests
    const classId = parseInt(session.classId!, 10);
    if (session.account) {
      throwError("Bad Request", 400, "Already logged in");
    }
    const account = await prisma.account.findFirst({
      where: {
        username: username,
        deletedAt: null
      }
    });
    if (!account) {
      throwError("Unauthorized", 401, "Invalid credentials");
    }
    const isPasswordValid = await bcrypt.compare(password, account.password);
    if (!isPasswordValid) {
      throwError("Unauthorized", 401, "Invalid credentials");
    }
    const accountId = account.accountId;
    session.account = { username, accountId };
    // banned account logs in without class
    if (account.bannedAt !== null) {
      delete session.classId;
      return;
    }

    const joinedClassExists = await prisma.joinedClass.findUnique({
      where: {
        accountId: accountId
      }
    });
    if (joinedClassExists === null && classId) {
      // find if class exists
      const classInfo = await prisma.class.findUnique({
        where: { classId},
        select: { defaultPermissionLevel: true }
      });

      if (!classInfo) {
        delete session.classId;
        return;
      }

      // create joinedClass entry if class exists
      await prisma.joinedClass.create({
        data: {
          accountId: accountId,
          classId,
          permissionLevel: classInfo.defaultPermissionLevel,
          createdAt: BigInt(Date.now())
        }
      });
    }
    else if (joinedClassExists !== null) {
      session.classId = joinedClassExists.classId.toString();
    }
  },

  async deleteAccount(
    reqBody: deleteAccountTypeBody,
    session: Session & Partial<SessionData>
  ) {
    const { password } = reqBody;
    const accountId = session.account!.accountId;

    // account is certainly not soft-deleted and if found (accessMiddleware)
    // no deletedAt query needed
    const account = await prisma.account.findUnique({
      where: {
        accountId
      }
    });

    if (!account){
      delete session.account;
      throwError("Unauthorized", 401, "Account session invalid");
    }
    // account and session.account certainly exist here 
    // -> checkAccess.checkAccount middleware
    const joinedClassAccount = await prisma.joinedClass.findUnique({
      where: {
        accountId
      }
    });
    // if user is in a class, evaluate if user is admin
    if (joinedClassAccount) {
      if (joinedClassAccount.permissionLevel === 3) {
        throwError("Conflict", 409, "The account is still an admin in a class, leave the class first");
      }
    }
    const isPasswordValid = await bcrypt.compare(password, account.password);
    if (!isPasswordValid) {
      throwError("Unauthorized", 401, "Invalid credentials");
    }
    await prisma.$transaction(async tx => {
      // mark account as deleted
      await tx.account.update({
        where: {
          accountId: account.accountId
        },
        data: {
          deletedAt: BigInt(Date.now())
        }
      });
      // delete related records in JoinedClass, JoinedTeams, and HomeworkCheck
      await tx.joinedClass.deleteMany({
        where: {
          accountId: account.accountId
        }
      });
      await tx.joinedTeams.deleteMany({
        where: {
          accountId: account.accountId
        }
      });
      await tx.homeworkCheck.deleteMany({
        where: {
          accountId: account.accountId
        }
      });
      // set relevant authorAccountId in uploads to null
      await tx.upload.updateMany({
        where: {
          authorAccountId: account.accountId
        },
        data: {
          authorAccountId: null
        }
      });
    });
    if (joinedClassAccount){
      await invalidateCache(CACHE_KEY_PREFIXES.UPLOADMETADATA, joinedClassAccount.classId.toString());
    }
    delete session.account;
  },

  async changeUsername(reqBody: changeUsernameTypeBody, session: Session & Partial<SessionData>) {
    const { password, newUsername } = reqBody;
    // soft delete needed, so prisma can find usernames which are not deleted
    // deletedAt needed
    const accountWithNewUsername = await prisma.account.findFirst({
      where: {
        username: newUsername,
        deletedAt: null
      }
    });

    if (accountWithNewUsername) {
      throwError("Conflict", 409, "Username already exists, please choose another username.");
    }
    // account is certainly not soft-deleted and if found (accessMiddleware)
    // no deletedAt query needed
    const account = await prisma.account.findUnique({
      where: {
        accountId: session.account!.accountId
      }
    });

    const isPasswordValid = await bcrypt.compare(password, account!.password);
    if (!isPasswordValid) {
      throwError("Unauthorized", 401, "Invalid credentials");
    }
    // account is certainly not soft-deleted and if found (accessMiddleware)
    // no deletedAt query needed
    await prisma.account.update({
      where: {
        accountId: session.account!.accountId
      },
      data: {
        username: newUsername
      }
    });

    // lists only hold account ids: class reloads its member list to show the new name
    const joinedClassAccount = await prisma.joinedClass.findUnique({
      where: {
        accountId: session.account!.accountId
      }
    });
    if (joinedClassAccount){
      emitSocketToClass(joinedClassAccount.classId, SOCKET_EVENTS.MEMBERS);
    }

    session.account = { username: newUsername, accountId: session.account!.accountId };
  },

  async changePassword(
    reqBody: changePasswordTypeBody,
    session: Session & Partial<SessionData>
  ) {
    const { oldPassword, newPassword } = reqBody;
    // account is certainly not soft-deleted and if found (accessMiddleware)
    // no deletedAt query needed
    const changePasswordAccount = await prisma.account.findUnique({
      where: {
        accountId: session.account!.accountId
      }
    });

    // check if newPassword contains username
    if (newPassword.toLowerCase().includes(changePasswordAccount!.username.toLowerCase())) {
      throwError("Bad Request", 400, "Password cannot contain username");
    }

    const isPasswordValid = await bcrypt.compare(oldPassword, changePasswordAccount!.password);
    if (!isPasswordValid) {
      throwError("Unauthorized", 401, "Invalid credentials");
    }
    const hashedPassword = await bcrypt.hash(newPassword, SALTROUNDS);
    // account is certainly not soft-deleted and if found (accessMiddleware)
    // no deletedAt query needed
    await prisma.account.update({
      where: {
        accountId: session.account!.accountId
      },
      data: {
        password: hashedPassword
      }
    });
  },

  async checkUsername(reqQuery: checkUsernameTypeQuery) {
    const { username } = reqQuery;
    const accountExists = await prisma.account.findFirst({
      where: { username: username, deletedAt: null }
    });
    if (!accountExists) {
      assertNoBlockedWord(username);
    }
    return accountExists !== null;
  }
};
