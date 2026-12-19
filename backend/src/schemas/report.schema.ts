import z from "zod";
import { ReportCategory, ReportTargetType } from "../prisma/generated/prisma/enums.js";

export const createReportSchema = z.object({
  params: z.object({}),
  query: z.object({}),
  body: z.strictObject({
    targetType: z.enum(ReportTargetType),
    targetId: z.coerce.number().int().positive(),
    category: z.enum(ReportCategory),
    description: z.string().trim().max(1000).optional(),
    contactEmail: z.email().max(254).optional()
  }).refine(body => body.targetType !== "class" || !!body.description, {
    // class has many texts, only description can say which one is meant
    path: ["description"],
    message: "Description is required when reporting a class"
  })
});

export type createReportTypeBody = z.infer<typeof createReportSchema>["body"];
