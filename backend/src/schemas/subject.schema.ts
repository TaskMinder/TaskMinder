import z from "zod";

export const setSubjectsSchema = z.object({
  params: z.object({}),
  query: z.object({}),
  body: z.strictObject({
    subjects: z.array(
      z.object({
        subjectId: z.union([z.literal(""), z.coerce.number().int()]),
        subjectNameLong: z.string().trim().min(1).max(256),
        subjectNameShort: z.string().trim().min(1).max(256),
        subjectNameSubstitution: z.array(z.string()).nullable(),
        teacherGender: z.enum(["d", "f", "m"]),
        teacherNameLong: z.string().trim().min(1).max(256),
        teacherNameShort: z.string().trim().min(1).max(256),
        teacherNameSubstitution: z.array(z.string()).nullable(),
        teamId: z.coerce.number().int()
      })
    )
  })
});

export type setSubjectsTypeBody = z.infer<typeof setSubjectsSchema>["body"];