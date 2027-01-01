import express from "express";
import { rateLimit } from "express-rate-limit";
import reportController from "../controllers/report.controller.js";
import checkAccess from "../middleware/access.middleware.js";
import { createReportSchema } from "../schemas/report.schema.js";
import { validate } from "../middleware/validation.middleware.js";
import { createRequestError } from "../utils/common.functions.js";

const DAY_MS = 24 * 60 * 60 * 1000;

// per IP, not per reporter: new anonymous session only takes a join. Caps the receipt mails one IP can cause
const dailyReportIpLimiter = rateLimit({ windowMs: DAY_MS, limit: 20 });
// reporters can type in any address: few receipts per address and day, so no mail bombing of others.
// Only filed reports count (201), and over the cap the report can still be sent without address
const dailyReportContactLimiter = rateLimit({
  windowMs: DAY_MS,
  limit: 3,
  keyGenerator: req => String(req.body.contactEmail).toLowerCase(),
  skip: req => req.body.contactEmail === undefined,
  skipFailedRequests: true,
  requestWasSuccessful: (req, res) => res.statusCode === 201,
  handler: (req, res, next) => next(createRequestError(
    "Too Many Requests",
    429,
    "Too many reports with this email address today. Send it without email address or try again tomorrow"
  ))
});

const router = express.Router();

// anonymous members may report too
router.post(
  "/",
  checkAccess(["CLASS"]),
  validate(createReportSchema),
  dailyReportIpLimiter,
  dailyReportContactLimiter,
  reportController.createReport
);

export default router;
