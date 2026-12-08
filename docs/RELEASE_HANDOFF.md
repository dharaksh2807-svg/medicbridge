# Release handoff

## Submission identity

Task `FINAL-SUBMISSION`. Export source branch `codex/final-optimization` at accepted SHA `a389585f1abc1e336af43ed8dae09cf1b0dd6f42` into `/Users/dharaksh/Projects/MediBridge-Submission`. The submission repository uses `main` with clean packaging history. Its initial commit includes documentation and the focused Gemini explanation fixes.

Repository destination is [dharaksh2807-svg/medicbridge](https://github.com/dharaksh2807-svg/medicbridge). Stable production URL is [MediBridge](https://medibridge-theta-eight.vercel.app).

## Observed production baseline

Read-only Vercel inspection on December 9, 2026 confirmed project `medibridge`, ID `prj_GGffOw4t1ATbijQnxo4BS2WfVoYy`, under team `team_N4tysAjB1MoLaZ8r3UdlknCJ`. Node is 22.x. The project has no native Git repository link.

The current READY production deployment and rollback target is **`dpl_3natotTat5U6wjJLwFydY2RGBZRv`**, with immutable URL `https://medibridge-j8cwp730x-dharaksh2807-svgs-projects.vercel.app`. The deployment was created through the CLI and has no native Git source. Its reported source/release commit is `9a0389ed1e47958b49e00211c3c2343e110324f3` from the original repository's `codex/phase-6a-release` branch. These metadata identify the existing release and remain distinct from the submission commit.

Production environment key inventory contains `DATABASE_URL`, `AUTH_SECRET`, `NEXTAUTH_URL`, `APP_ENV` and `SCENARIO_AS_OF`, all targeted to production. Database/auth values are sensitive. Gemini variables are absent. Existing `/api/health` and `/api/health/ready` returned HTTP 200 during read-only inspection.

## Owner approval required

The owner explicitly requires approval before changing production integration or deploying. The prepared release requires authorization for these concrete steps.

1. Connect the existing Vercel project to `dharaksh2807-svg/medicbridge` using native Git integration and set production branch `main`.
2. Configure server-only Gemini values securely using the authorized private key, enabled flag, verified `gemini-3.1-flash-lite` model and 15,000 ms timeout. Retain the existing production database, auth secret, canonical origin and scenario clock.
3. Deploy the exact published submission commit from the GitHub repository to the existing project and stable URL.
4. Verify Vercel source repository/ref/SHA and GitHub deployment association. Check liveness/readiness, login/session protection, the five core capabilities, desktop/mobile states and a fresh authorized Gemini explanation.
5. Authorize a safe evaluator-access arrangement. A dedicated read-only account supports inspection. An owner-supervised session or separately scoped authorized account is needed for generation and lifecycle demonstrations. Share access through the private event channel.

Native integration may require the owner to grant the Vercel GitHub App access to the new repository. The exact authorization state must be checked during the approved connection step. The current project environment exposes production configuration only, so automatic previews need a separate isolated database/auth configuration before use.

## Rollback and data preservation

Keep the recorded READY deployment as the rollback target. If acceptance fails, restore that deployment through the existing project's rollback controls and verify the stable URL again. A deployment rollback restores application code. Database history persists separately.

The submission's schema and migrations match the accepted source. Local checks used fresh isolated PostgreSQL. Production inventory, seeding and operational records remain outside this release procedure. No production reset or seed is part of the approval request.

## Acceptance status

Local packaging and verification evidence is in the submission report. New production deployment ID, source commit association, live Gemini and evaluator credential delivery remain pending owner approval. The current verdict is **CONDITIONAL** until the approved hosted acceptance and private access handoff finish.
