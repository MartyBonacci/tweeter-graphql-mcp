import { z } from "zod";

import { signupSchema } from "~/utils/validation";

import { IsoDateTime } from "./date";

/** The input for reading a profile: a username that follows the signup rule. */
export const ProfileInput = z.object({
  username: signupSchema.shape.username,
});

/**
 * A public profile, or null when no user has that name.
 *
 * Decision D3: there is no `email`. The service still returns it, and a Zod
 * object drops keys it does not list, so parsing removes it. Not `.strict()`
 * (it would reject the service's real output) and not `.passthrough()` (it
 * would leak the email).
 */
export const ProfileOutput = z
  .object({
    id: z.string(),
    username: z.string(),
    bio: z.string().nullable(),
    avatarUrl: z.string().nullable(),
    createdAt: IsoDateTime,
  })
  .nullable();

export type ProfileInput = z.infer<typeof ProfileInput>;
export type ProfileOutput = z.infer<typeof ProfileOutput>;
