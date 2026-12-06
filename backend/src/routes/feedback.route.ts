import express, { Request } from "express";
import rateLimit from "express-rate-limit";
import feedbackController from "../controllers/feedback.controller.js";
import checkAccess from "../middleware/access.middleware.js";
import { createFeedbackSchema } from "../schemas/feedback.schema.js";
import { validate } from "../middleware/validation.middleware.js";

// feedback shares daily mail quota!
// IP limit: new anonymous sessions cannot use up cap for everyone (whole school can share one IP)
const DAY_MS = 24 * 60 * 60 * 1000;
const senderKey = (req: Request): string => req.session.account ? `account:${req.session.account.accountId}` : `session:${req.sessionID}`;
const dailyFeedbackLimiter = rateLimit({ windowMs: DAY_MS, limit: 5, keyGenerator: senderKey });
const dailyFeedbackIpLimiter = rateLimit({ windowMs: DAY_MS, limit: 20 });
const dailyFeedbackTotalLimiter = rateLimit({ windowMs: DAY_MS, limit: 50, keyGenerator: () => "total" });

const router = express.Router();

router.post(
  "/",
  checkAccess(["CLASS"]),
  validate(createFeedbackSchema),
  dailyFeedbackLimiter,
  dailyFeedbackIpLimiter,
  dailyFeedbackTotalLimiter,
  feedbackController.createFeedback
);

export default router;
