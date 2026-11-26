# Agent Operating Rules

1. **Plan before coding** each phase: write a 5-10 line plan in `docs/PROGRESS.md`, then execute.
2. **Gates are law.** Never advance with a red test. Never delete or weaken a test to pass a gate; fix the code or log a decision.
3. **Smallest vertical slice first**, then deepen. Avoid building all of a layer before anything runs end-to-end.
4. **Determinism:** temp 0, seeds fixed, deps pinned, no network calls in unit tests (use record/replay).
5. **Safety first:** any code path that could execute a mutating action must not exist. Add/keep the safety tests in `tests/safety/`.
6. **Typed boundaries:** Pydantic models for all LLM I/O and API payloads; reject and retry malformed model output (max 2 retries), then fail safe (escalate).
7. **Fail safe = escalate to human**, never guess, never silently drop.
8. **Config over constants:** thresholds and bounds live in `config.yaml`, not scattered in code.
9. **Small commits**, one logical change each, message format `phaseN: what/why`.
10. **Keep docs current:** update `PROGRESS.md` (checklist) and `DECISIONS.md` as you go.
11. **Prefer simple over clever.** No frameworks beyond Section 6.1 without a logged reason.
12. **Honest reporting:** the benchmark report must include failures and limitations.
