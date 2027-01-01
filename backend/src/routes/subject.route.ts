import express from "express";
import { rateLimit } from "express-rate-limit";
import subjectController from "../controllers/subject.controller.js";
import checkAccess from "../middleware/access.middleware.js";
import { validate } from "../middleware/validation.middleware.js";
import { filterWords } from "../middleware/word.filter.middleware.js";
import { setSubjectsSchema } from "../schemas/subject.schema.js";

// subject rate limiters
const readSubjectLimiter = rateLimit({ windowMs: 1000, limit: 30 });
const writeSubjectLimiter = rateLimit({ windowMs: 1000, limit: 10 });

const router = express.Router();

router.get("/", readSubjectLimiter, checkAccess(["CLASS"]), subjectController.getSubjects);
router.put(
  "/",
  writeSubjectLimiter,
  checkAccess(["CLASS", "MANAGER"]),
  validate(setSubjectsSchema),
  filterWords("subjects"),
  subjectController.setSubjects
);

export default router;
