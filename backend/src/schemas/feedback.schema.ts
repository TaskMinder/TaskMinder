import z from "zod";

export const createFeedbackSchema = z.object({
  params: z.object({}),
  query: z.object({}),
  body: z.strictObject({
    type: z.enum(["bug", "feedback"]),
    title: z.string().trim().min(1).max(100).regex(/^\P{Cc}*$/u, "Title must be a single line"),
    description: z.string().trim().min(1).max(2000),
    contactEmail: z.email().max(254).optional()
  })
});

export type createFeedbackTypeBody = z.infer<typeof createFeedbackSchema>["body"];
