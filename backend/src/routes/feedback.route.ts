import express, { Request } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import feedbackController from "../controllers/feedback.controller.js";
import { refuseBanned } from "../middleware/access.middleware.js";
import { createFeedbackSchema } from "../schemas/feedback.schema.js";
import { validate } from "../middleware/validation.middleware.js";

// feedback shares daily mail quota!
// IP limit: new anonymous sessions cannot use up cap for everyone (whole school can share one IP)
const DAY_MS = 24 * 60 * 60 * 1000;
// without login and class session is not saved
// so its id is new on every request: count by IP
const senderKey = (req: Request): string => {
  if (req.session.account) return `account:${req.session.account.accountId}`;
  if (req.session.classId) return `session:${req.sessionID}`;
  return `ip:${ipKeyGenerator(req.ip ?? "")}`;
};
const dailyFeedbackLimiter = rateLimit({ windowMs: DAY_MS, limit: 5, keyGenerator: senderKey });
const dailyFeedbackIpLimiter = rateLimit({ windowMs: DAY_MS, limit: 20 });
const dailyFeedbackTotalLimiter = rateLimit({ windowMs: DAY_MS, limit: 50, keyGenerator: () => "total" });

const router = express.Router();

router.post(
  "/",
  refuseBanned,
  validate(createFeedbackSchema),
  dailyFeedbackLimiter,
  dailyFeedbackIpLimiter,
  dailyFeedbackTotalLimiter,
  feedbackController.createFeedback
);

export default router;
