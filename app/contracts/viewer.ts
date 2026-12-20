import { z } from "zod";

/**
 * The signed-in user, or null when nobody is signed in (decision D1).
 *
 * Like `ProfileOutput`, it has no `email` (decision D3): the auth service
 * returns it, and parsing drops it.
 */
export const ViewerOutput = z
  .object({
    id: z.string(),
    username: z.string(),
    bio: z.string().nullable(),
    avatarUrl: z.string().nullable(),
  })
  .nullable();

export type ViewerOutput = z.infer<typeof ViewerOutput>;
