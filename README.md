# Think First

When you ask the Assistant a fresh question you can probably answer, Think First asks for your guess first. The answer is already on its way and shows as soon as you guess or skip, with how close you were and the XP it earned. The behaviour follows `../think-first-spec.md` and the mechanics update in `THINK_FIRST_MECHANICS.md`. The look: neutral greys, black for actions, green only for progress, one sans-serif font (Urbanist), plain lists instead of a card for everything. Copy and design avoid the usual AI tells listed in `../slop/img.png` (no sparkle icons, eyebrows, italic accent words, numbered sections, arrows on buttons, glows or middle dots between words).

It runs as a simulated iPhone: a home screen with the Think First widget and three working apps: Assistant, Think First and Calendar. Tap the bar at the bottom of the phone to return home.

## Run it

```
npm install
npm run dev
```

Open http://localhost:3000.

### Live answers

Copy `.env.example` to `.env.local` and fill in one of these:

```
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-4o-mini
```

```
ANTHROPIC_API_KEY=sk-ant-...
ANTHROPIC_MODEL=claude-haiku-5-5
```

If both keys are set, OpenAI is used, unless `TF_AI_PROVIDER` (`demo`, `anthropic` or `openai`) says otherwise. Keys stay on the server. Optional per-role models: `TF_TRIAGE_MODEL`, `TF_GRADE_MODEL`, `TF_DISPUTE_MODEL`, `TF_ASSISTANT_MODEL` (see `.env.example`).

### Demo mode

Without a key, or with `TF_AI_PROVIDER=demo`, or with "Demo answers" on in the demo panel, the app triages, answers and grades from built-in fixtures (`src/lib/thinkfirst/demo/fixtures.ts`) with simulated latency, and a "Demo answers" label appears under the chat title. Good questions to try: "Is it 'affect' or 'effect' in 'the rain will ___ our plans'?" (guess "affect", Pretty sure, for "= +44 XP"), "What's the capital of Australia?" (guess "Sydney" for a confident miss), "Plan my week of interview prep for a product design role" (a Sketch card).

### Demo panel

Open it with `?demo=1`, a triple tap on the status-bar clock, or You, Your data, Demo panel. It has time travel (+1 hour, +1 day, +1 week, set time, back to real time), a 12-day seeded history, Gut Score scenarios, an AI-free day, break the streak (Warm-up then repairs it), the reminder, a friend nudge, completing the Friend Quest, last week's recap, demo vs real AI, and reset.

## Tests

```
npm test          # Vitest: engines, local filter, demo grader, schemas, seeds
npm run typecheck
npm run lint
```

## Where things are

- `src/lib/thinkfirst/`: the engine, all pure functions with `now` passed in. `config.ts` holds every number. `xp.ts`, `skips.ts`, `streak.ts`, `levels.ts`, `gut.ts`, `stats.ts`, `triggers.ts`, `triage/localFilter.ts`, `guess.ts`, `warmup.ts`, `friends/sim.ts`; `actions.ts` (state transitions) and `store.ts` (localStorage `think-first-tf-v1`, migration from `think-first-v4`, cross-tab sync). `time.ts` has the app clock used for time travel.
- `src/lib/thinkfirst/ai/`: provider selection, prompts, zod schemas, grade normalisation. `demo/`: fixtures, demo grader, seeded history, demo panel transitions.
- `src/app/api/triage`, `src/app/api/grade` (grade, hint, restate, on-track, dispute), `src/app/api/answer` (the Assistant).
- `src/components/Assistant.tsx`: the chat, Guess card, reveal, Sketch card, "Guess first?" chip, pause sheet and Rush mode.
- `src/components/ThinkFirstApp.tsx`: Today, Friends (`Friends.tsx`) and You (with `Settings.tsx`). `WarmUp.tsx`, `Recap.tsx`, `Onboarding.tsx`, `CalendarApp.tsx`, `DemoPanel.tsx`.
- `src/components/ThinkFirst.tsx`: the phone shell that switches screens, toasts and the reminder. `HomeScreen.tsx`, `Phone.tsx`, `icons.tsx`.
- `src/app/globals.css`: the whole visual system.
- `AUDIT.md`: the mechanics audit and the "Needs design" list. `CHANGELOG.md`: what each milestone changed. `THINK_FIRST_MECHANICS.md`: the update spec.

Friends are simulated: six seeded friends whose days come from a PRNG of id and date. Questions, guesses and answers stay on the device, apart from the calls to the AI model.

## Future work

A real Chrome extension (one adapter per AI site, on-device triage with Chrome's Prompt API where hardware allows, Chrome Web Store disclosure rules); an iOS keyboard "lite" mode and Screen Time APIs; a server for accounts, real friends and sync; Playwright smoke tests (the flows were checked by hand, see CHANGELOG); renaming before a public launch (THINKFIRST is a registered US trademark of an injury-prevention foundation).
