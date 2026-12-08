import { z } from "zod";
export function seedConfiguration(env: Record<string, string | undefined>) {
  const config = z
    .object({
      DATABASE_URL: z.url(),
      APP_ENV: z.enum(["development", "demo"]),
      ALLOW_DEMO_SEED: z.literal("true"),
      SEED_DATABASE_HOST: z.string().min(1),
      SEED_DATABASE_NAME: z.string().min(1),
      DEMO_SEED_PASSWORD: z.string().min(16).max(128),
      SCENARIO_AS_OF: z.iso.datetime(),
    })
    .safeParse(env);
  if (
    !config.success ||
    env.NODE_ENV === "production" ||
    env.VERCEL_ENV === "production"
  )
    throw new Error(
      "Seed refused: explicit demo environment, target, password and fixed clock are required.",
    );
  const url = new URL(config.data.DATABASE_URL);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    url.hostname !== config.data.SEED_DATABASE_HOST ||
    decodeURIComponent(url.pathname.slice(1)) !== config.data.SEED_DATABASE_NAME
  )
    throw new Error(
      "Seed refused: database target does not match acknowledgement.",
    );
  return config.data;
}
