# Agent instructions (mora)

Workspace rules in `../AGENTS.md` also apply (small files, English in code, no em dash, no co-author, minimal UI copy).

Read `context.md` first. Keep it current when the structure or the rules change.

## Code layout: keep files small
- Pure logic goes in `src/core/` (with tests). Store state goes in the matching slice in
  `src/store/slices/`. `src/platform/` holds browser and Firebase adapters only and never
  imports the store.

## Map
- Pure domain & timer math: `src/core/`, tests in `src/test/` (`npm run test:emu` for `firestore.rules`).
- State & UI: `src/store/slices/`, `src/ui/`, motion hooks in `src/hooks/{usePresence,useFlip}.ts`.
- Cloud Functions (live session sync with logi): `functions/src/live.ts`.
