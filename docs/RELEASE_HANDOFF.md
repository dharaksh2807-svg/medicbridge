# Release handoff

## Current production

The [public submission repository](https://github.com/dharaksh2807-svg/medicbridge) has one remote branch, `main`, at `c033ee395ab9b7531fabb3dc5276b686eeaea2c8`. Its [GitHub CI run](https://github.com/dharaksh2807-svg/medicbridge/actions/runs/48224875160) passed.

Native Git integration deployed the exact SHA to existing Vercel project `medibridge`, ID `prj_GGffOw4t1ATbijQnxo4BS2WfVoYy`, team `team_N4tysAjB1MoLaZ8r3UdlknCJ`. Production deployment `dpl_7EtvTzkK3o99WLssvQfwJMy4Ytgc` serves the [stable URL](https://medibridge-theta-eight.vercel.app). Its immutable URL is `https://medibridge-fjie9vx0w-dharaksh2807-svgs-projects.vercel.app`.

Hosted health/readiness, authentication, operational APIs and all five capability screens passed. Hosted Gemini observed a timeout and an invalid citation, with deterministic fallback. Production inventory, ledger counts/latest entries, transfers and purchase orders matched before/after acceptance. Existing pricing, authentication, scenario and provider configuration were preserved.

## Local candidate awaiting approval

Branch `codex/final-excellence` starts at the published foundation. Its exact local commit, changed-file manifest, consolidated verification, multiple fresh Gemini results and limitations are reported in [Final excellence](FINAL_EXCELLENCE.md).

After owner approval of the exact diff, publish through a non-force fast-forward to `main`, monitor the single existing CI workflow and verify the native Git deployment source SHA. Preserve the stable domain and existing production database/authentication/scenario settings. No production reset, migration or seed is required for this candidate because schema and migrations are unchanged.

Targeted hosted acceptance must verify health/readiness, protected sessions, private evaluator access, the five capabilities and several fresh uncached Gemini generations across distinct recommendations or authorized visibility scopes. Recommendations have deterministic identities, so repeating generation for the same facility/medicine can reuse its explanation cache. Failed model results have a short recovery cooldown in the local candidate.

## Rollback and private evaluator access

The published foundation remains local branch `rollback/published-c033ee3`. Preserve production deployment `dpl_7EtvTzkK3o99WLssvQfwJMy4Ytgc` as the candidate rollout rollback target. The preceding production deployment `dpl_3natotTat5U6wjJLwFydY2RGBZRv` and first-submission commit `b03bd893c33d7c2cdcbb45aeabe9c3829db777c9` remain historical rollback identities. Application rollback does not undo database history.

The existing auditor account supports inspection and scoped advisory explanations. The owner must supply access through a private event channel or an owner-supervised session. The shared privileged password remains private. Simulation execution and inventory-changing lifecycle demonstrations require their proper authorization and should use isolated synthetic data.

The final Hack2Skill attempt has not been used. Current production retains its observed Gemini limitation until an approved candidate release passes hosted acceptance.
