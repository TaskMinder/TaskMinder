import { Session, SessionData } from "express-session";
import { prisma } from "../config/prisma.js";
import { SUPPORT_EMAIL } from "../config/mail.js";
import { encryptionManager } from "../utils/encryption.manager.js";
import { processMailQueue, queueMails } from "../utils/mail.queue.js";
import { createFeedbackTypeBody } from "../schemas/feedback.schema.js";

const TYPE_LABELS: Record<createFeedbackTypeBody["type"], string> = {
  bug: "Bug",
  feature: "Feature"
};
const USER_AGENT_MAX_LENGTH = 300;

type ClientInfo = { apiVersion: string | undefined; userAgent: string | undefined };

const feedbackService = {
  async createFeedback(
    reqBody: createFeedbackTypeBody,
    session: Session & Partial<SessionData>,
    { apiVersion, userAgent }: ClientInfo
  ) {
    const { type, title, description, contactEmail } = reqBody;
    const text = [
      `Account: ${session.account?.accountId ?? "none"}`,
      `Class: ${session.classId}`,
      `Contact: ${contactEmail ?? "none"}`,
      `API version: ${apiVersion}`,
      `User agent: ${userAgent?.slice(0, USER_AGENT_MAX_LENGTH) ?? "unknown"}`,
      "",
      description
    ].join("\n");
    await queueMails(prisma, [{
      recipient: encryptionManager.encrypt(SUPPORT_EMAIL),
      subject: `[${TYPE_LABELS[type]}] ${title}`,
      text
    }]);
    void processMailQueue();
  }
};

export default feedbackService;
