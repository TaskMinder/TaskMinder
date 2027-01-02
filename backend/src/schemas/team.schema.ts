import z from "zod";

export const setTeamsSchema = z.object({
  params: z.object({}),
  query: z.object({}),
  body: z.strictObject({
    teams: z.array(
      z.object({
        teamId: z.union([z.literal(""), z.coerce.number().int()]),
        name: z.string().trim().min(1).max(256)
      })
    )
  })
});

export const setJoinedTeamsSchema = z.object({
  params: z.object({}),
  query: z.object({}),
  body: z.strictObject({
    teams: z.array(z.number().int())
  })
});

export type setJoinedTeamsTypeBody = z.infer<typeof setJoinedTeamsSchema>["body"];
export type setTeamsTypeBody = z.infer<typeof setTeamsSchema>["body"];