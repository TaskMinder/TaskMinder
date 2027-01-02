import { NextFunction, Request, Response } from "express";
import { prisma } from "../config/prisma.js";
import { assertPermissionLevel, ROLES } from "./access.middleware.js";
import { isDemoAccount, isDemoClass } from "../services/demo.service.js";
import { throwError } from "../utils/common.functions.js";

// login of demo account is public: no visitor may lock out the others
export async function protectDemoAccount(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (req.session.account) {
    const account = await prisma.account.findUnique({
      where: { accountId: req.session.account.accountId },
      select: { username: true, JoinedClass: { select: { Class: { select: { classCodeHash: true } } } } }
    });
    if (account && isDemoAccount(account)) {
      throwError("Forbidden", 403, "The demo account cannot be changed, deleted or removed from its class");
    }
  }
  next();
}

// visitors cannot change files: demo class would be public file hosting, and deleted files could not be restored
export async function protectDemoUploads(req: Request, res: Response, next: NextFunction): Promise<void> {
  const aClass = await prisma.class.findUnique({
    where: { classId: parseInt(req.session.classId!, 10) },
    select: { classCodeHash: true }
  });
  if (isDemoClass(aClass)) {
    await assertPermissionLevel(req.session, ROLES.ADMIN);
  }
  next();
}
