import { z } from "zod";

/**
 * The signed-in user, or null when nobody is signed in (decision D1).
 *
 * Like `ProfileOutput`, it has no `email` (decision D3) and no `id`
 * (decision D10): the auth service returns both, and parsing drops them.
 */
export const ViewerOutput = z
  .object({
    username: z.string(),
    bio: z.string().nullable(),
    avatarUrl: z.string().nullable(),
  })
  .nullable();

export type ViewerOutput = z.infer<typeof ViewerOutput>;
