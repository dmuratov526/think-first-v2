# Changelog

All changes from the mechanics update (`THINK_FIRST_MECHANICS.md`). The visual design is unchanged; new pieces are built from existing components (see `AUDIT.md`, "Needs design").

## Milestone 0: audit and foundations

- `AUDIT.md`: current mechanics, new rules, files, reused UI, Needs design, wrong assumptions, migration plan.
- `src/lib/thinkfirst/config.ts`: every tunable from Section 4.
- `src/lib/thinkfirst/types.ts`: the data model from Section 5 plus the stored state.
- `src/lib/thinkfirst/time.ts`: local dates and an injectable clock (demo time travel).
- `src/lib/thinkfirst/events.ts`: append-only event log with ids; replaying an id never double-counts.
- Vitest 4 (`npm test`) and `npm run typecheck`. Vitest 5 needs `@types/node` 22+, the repo uses 20, so 4 is pinned.
- `zod` added as a direct dependency.

## Milestone 1: engines and unit tests

- `xp.ts` (Section 9): try 15 + closeness, confidence boost earned through calibration (Pretty sure needs 60%, Certain needs 80% over its last 20 calls; 1.5 until 5 calls), Pretty sure misses halve accuracy, Certain misses stake 10, hint −5, restate +5, paste and repeats earn try XP only, half XP after 20 graded tries a day, floor 5. All 18 table cases and the honest-vs-always-Certain property test pass.
- `levels.ts` (Section 12): 100 + 50 × (L − 1) per level; the level never drops.
- `skips.ts` (Section 10): −2/−4/−6 ladder inside 3 hours, pause offer on the 3rd skip and every 3 after, pause −10, first Rush Pass a day free, grace days free, Sketch/chip/catch-up skips free.
- `streak.ts` (Section 11): one try or an AI-free day earns credit; freezes every 7 days (max 2); repair within 48 hours once every 30 days; milestones once; widget lines; 14-day calendar; time-zone safe.
- `gut.ts`, `stats.ts` (Section 13): Gut Score tiers and insights, brain-first rate, hit rate, knew it, strengths, recent wins.
- `triggers.ts` (Section 6): fresh thought, 3-minute gap, 10 a day, backoff to 5 for 24 hours, quiet hours, chip threshold.
- `triage/localFilter.ts` (Section 7.1): short, greeting, follow-up, task, pasted, sensitive, time-sensitive.
- `guess.ts`: quality gate, paste detection, genuine sketch, sketch merge template (Section 17.5).
- `friends/sim.ts` (Section 15): six seeded friends from a PRNG of id + date, shared streaks, quest target, activity.
- `actions.ts`: pure transitions (guess, skip, pause, Rush, restate, dispute, sketch, catch-up, warm-up, quest, nudges, recap, settings, reminders). `store.ts`: versioned store `think-first-tf-v1`, migration from `think-first-v4` (old key left untouched), cross-tab sync through `storage` events, export and delete.
- 114 Vitest tests.

## Milestone 2: AI layer

- `ai/provider.ts`: `TF_AI_PROVIDER` (demo | anthropic | openai), else the old order (OpenAI, Anthropic, demo). Per-role models from `TF_TRIAGE_MODEL`, `TF_GRADE_MODEL`, `TF_DISPUTE_MODEL`, `TF_ASSISTANT_MODEL`, falling back to `OPENAI_MODEL` / `ANTHROPIC_MODEL`; Anthropic defaults are `claude-haiku-5-5` (triage, grade, hint, on-track) and `claude-sonnet-5-5` (dispute, answers when `ANTHROPIC_MODEL` is unset). Sonnet 5.5 calls use server-side refusal fallbacks (`fallbacks: "default"`). Timeouts, no retries, latency logged in development.
- `ai/prompts.ts`: the prompts from Section 17, user text inside tags.
- `ai/schemas.ts`: zod for every model reply and request body; invalid JSON is retried once, then the call fails open.
- `ai/grade.ts`: clamp, round to 5, hedge cap 50, numeric bands, verdict recomputed on the server, one re-grade for a suspicious 95+.
- `POST /api/triage`: local filter, then AI or demo triage; the route is recomputed from the fields; muted categories are quiet; any failure returns `{ ok: false }` so the client sends the message untouched.
- `POST /api/grade`: modes grade, hint, restate, ontrack, dispute.
- `POST /api/answer` is now the Assistant route and only answers (grading moved to `/api/grade`). The answer rules are unchanged.
- `demo/fixtures.ts`, `demo/demoGrader.ts`: the 15 fixtures from Section 18, the demo grader (95 / 65 / 20, hedge ≤ 50, wrong-answer 10, numeric rules), simulated latency. The first version's sample answers still work in demo mode.
- `.env.example` lists the new variables.
- 145 tests.

## Milestone 3: Assistant rewired

- `components/Assistant.tsx` replaces the old chat logic in `ThinkFirst.tsx`, which is now a thin shell (screens, widget, store wiring).
- Messages go through `/api/triage`. A guess card opens only for eligible questions (fresh thought, 3-minute gap, daily cap, backoff, quiet hours). With `legacyGuessOnEveryMessage` on, every non-quiet message opens it.
- The question goes to the AI at once and the answer stays hidden ("Answer hidden until you guess or skip"), with an "Answer ready" mark.
- Guess card in the existing sheet: 3-stop confidence (`ConfidenceControl.tsx`, default Not sure), "Check my guess", "Just show me", "Need a hint? (−5)", the skip cost line. Esc or a tap on the dim area skips.
- Quality gate and paste detection before grading; the reveal shows the verdict line, % match, XP lines, key point, what was missed, dispute, mute and the restate form. Subjective questions show both takes and a Mine / AI's / Mix pick.
- Sketch card above the composer for big questions, "Guess first?" chip from a typing prefetch, catch-up saving, the pause offer, Rush mode from the header menu, "Quiet until X" bar.
- The home widget line comes from `widgetLine`.
- Removed: the solo flow, the no-pass modal, the Second chances chip, `/api/gate` and `gate()`.

## Milestone 4: home stats, widget states, reminder

- `ThinkFirstApp.tsx` now reads the new store. The first version's data module (`lib/store.ts`), `lib/ask.ts` and `lib/demo.ts` are gone; their data was migrated in Milestone 0.
- Today: the hero shows tries left against the chosen goal (1, 3 or 5), the streak line ("One try keeps your {n}-day streak", "Day 1 of a new streak, best: N days", "Quiet until X") and the last 14 days in two rows of the existing week strip (Check for a try day, Bulb for an AI-free day, Shield for a freeze, Retry for a repair).
- Tiles: level with progress, and "Streak freezes" (was Pause passes) with days to the next one.
- This week: brain-first rate with the change from last week, hit rate with the close share, knew it, tries; the Gut Score card with tier and insight; recent wins.
- Day-1 empty state: "Your first guess starts your streak" with a button that opens the Assistant and sends the sample question.
- You: streak, best streak, XP and tries this week, strengths and "Leaning on AI most", recent guesses with verdicts. How it works shows the new rules.
- Home widget: the big line comes from `widgetLine` (no streak, active, AI-free today, one quick guess, quiet until).
- Reminder: once a day at the chosen time (default 20:00), only if the Assistant was opened that day without a try, as the existing toast.
- `demo/seed.ts`: a deterministic 12-day history (with a freeze day and Gut Score scenarios) behind "Load sample history".
- One CSS line: `.week + .week` spacing for the second calendar row.
- 148 tests.

## Milestone 5: Friends

- `components/Friends.tsx` replaces the old Friends tab. Six seeded friends (Sam, Maya, Leo, Priya, Jonah, Ava) from `friends/sim.ts`, stable from a PRNG of id + date.
- Friend streaks (up to 5) in the existing `.board` rows: shared days, who tried today, "Start a streak" for open slots. Tapping a friend opens the `.actions` sheet with history, the three Nudge presets (one per friend a day), Remove and Block.
- Simulated friends nudge you at most 3 times a day, only after 18:00 without credit (toast; mutable in settings).
- Friend Quest in the `.together` card: each person's share, days left, "Change friend"; done gives +50 XP and a freeze.
- Board by XP this week with your row pinned and highlighted, top 3 marked, hidden friends left out, "Show me on the board" switch.
- Activity: friends' streak milestones with a one-tap high five.
- Add a friend (username search over the seeded friends, invite link copy, QR placeholder) and Invite a friend. With no friends: the "Thinking is better together" invite card and a solo weekly count.
- The guess-off and the old shared goal are gone: friends never see questions or guesses.
- One CSS line: `.link > span.muted-n { flex: none; }` so On/Off and short values sit at the row's end.

## Milestone 6: Warm-up, recap, onboarding, settings

- Warm-up (`components/WarmUp.tsx`, `lib/thinkfirst/warmup.ts`) in the modal the Second chances flow used: pick a topic (Mixed, then categories with counts), five questions (catch-up cards first seen a day or more ago, then recent guesses, then fixtures), the same guess and confidence steps, no skip costs, a hint after the first miss and then the answer, a summary with score out of 5 and XP. Finishing gives +20 and repairs a streak broken within 48 hours (once every 30 days). The Today tab has the Warm-up entry ("Interview or quiz soon?") and shows the repair deadline when one is open.
- Calendar: the home screen Calendar app opens a plain event list (`components/CalendarApp.tsx`). One sample event, "Interview with Northwind", is added tomorrow at 10:00; an hour before it a toast suggests a warm-up.
- Weekly recap (`components/Recap.tsx`): five steps in the modal (tries, right and brain-first change; three things you knew; Gut Score change and insight; quest result and board place; the 1 to 5 check-in). Open from Sunday 18:00, again on Monday if unseen.
- Onboarding (`components/Onboarding.tsx`): what Think First does, the daily goal (1, 3, 5) with "Commit to my goal", the Section 19 disclosure with a 13+ check and "I'm in", then the Assistant opens with "What's the capital of Australia?". The sample question uses its fixture triage, so its Guess card never loses to a slow triage call.
- Settings on the You tab (`components/Settings.tsx`): guess cards, daily goal, reminder and its time, quiet hours, Rush mode, confidence control, no timers, muted topics, show me on boards, friend nudges, guess card on every message; Export my data (JSON) and Delete everything (with a confirm).
- `actions.useCatchUps` is now `markCatchUpsUsed` (the hooks lint rule read it as a hook). New `actions.seedCalendar`.
- 151 tests.

## Milestone 7: demo panel, checks, README

- Demo panel (`components/DemoPanel.tsx`, `demo/panel.ts`): opened with `?demo=1`, a triple tap on the status-bar clock, or Settings. Time travel (+1 hour, +1 day, +1 week, set time, back to real time), a 12-day seeded history, Gut Score scenarios, an AI-free day, break the streak, reminder, friend nudge, complete the Friend Quest, last week's recap, demo vs real AI, reset.
- The status-bar clock shows the app clock, so time travel is visible.
- Recap: the Gut Score line says Up or Down correctly; quest copy for past weeks.
- Week strip labels are three letters again (Mon, Tue), as before the update.
- README: demo mode, env vars, the demo panel, tests, file map, future work. AUDIT.md: assumptions 12 and 13.
- 155 tests.

### Manual smoke checks (Chrome, in place of Playwright, see AUDIT.md assumption 11)

- Onboarding (3 steps, 13+ check, "I'm in") opens the Assistant with "What's the capital of Australia?" and its Guess card; "Canberra" with Pretty sure shows Right, 100% match, "+15 tried, +20 accuracy, x1.5 Pretty sure = +45 XP".
- Demo answers: "affect" with Pretty sure on the affect/effect fixture shows "= +44 XP".
- Three skips an hour apart (after the grace days) cost 2, 4, 6 and open the pause sheet; "Quiet for 2 hours" shows "Quiet until 9:53 pm" and the next question gets no card.
- Today, Friends, You and Settings render with migrated data and with the seeded history; the freeze day shows the Shield.
- Break the streak shows "Day 1 of a new streak, best: 11 days" and the Warm-up repair card; the Warm-up runs topic, guess, hint after a miss, answer, summary (+20).
- Weekly recap shows all five steps; the Calendar app lists the sample interview; Friends sheets (nudge presets, remove, block) open and close.
- The migrated layout matches `../think-first-screens.png`: same header, hero, ring, week strip (now two rows), board rows, sheets and tab bar.

## After launch: card timing from user testing

- Every new chat gets a card on its first real question; the same chat waits 5 minutes after its last card (`chatReady`, `CHAT_GAP_MIN: 5`). The last card time is stored on each chat.
- Greetings and small talk are filtered on the device ("hello. how is it going", "hey, how are you?", "im good, you?"); `stripChatter` drops a greeting in front of a question, so "im good. how to say hello in french" shows "how to say hello in french".
- `routeFrom` no longer turns every follow-up quiet.
- Triage that misses 600 ms falls back to the on-device heuristic (`source: "timeout"`) instead of skipping the card.
- Daily cap 30 (was 10). Removed `isFreshThought`, `MIN_GAP_MIN` and `IDLE_NEW_THOUGHT_MIN`.
- Fix: model booleans sent as 0/1 or "true"/"false" were rejected, so about half of live triage calls failed and showed no card. All AI output schemas now accept them.
- Checked in Chrome against the live provider: greeting, no card; greeting plus question, card in about 0.7 s; second question in the same chat, no card; new chat, card; same chat after an hour, card. 162 tests pass.


## After launch: You tab milestones

- You > Next milestones: the next step on five ladders (streak milestones, next level, guesses 1/10/25/50…, right when Certain 1/5/20…, warm-ups 1/5/10…), each with "n of m". Computed from the stored state (`milestones.ts`), nothing new is saved. A new user sees "3-day streak", "Level 2", "First guess", "Right when Certain once" and "First warm-up".
- Strengths shows a hint until the first strength: how many graded guesses the closest topic still needs.
- Built from existing `.card.rows` / `.rule` rows; no new CSS.

## Fix: "Which would you send?"

- The pick was saved but the chosen button only turned bold, so it looked like nothing happened. The chosen option now uses the primary dark style, and a line under the buttons confirms it ("A mix of both. Saved to your stats, tap another to change it.").

## Reveal actions as chips

- "I think I was right" and "Don't ask me about {topic}" were underlined links that wrapped onto two lines. They are now one row of outlined chips with icons: "I was right" and "Mute {topic}". After muting, the chip becomes a check with "Muted {topic}".

## Fix: cards stopping after a mute

- The on-device fallback (used when AI triage misses 600 ms) labelled every question "general knowledge", so muting general knowledge silenced almost every card whenever the AI was slow, cooking questions included. Its unknown topic is now "other", which no mute matches, and the reveal hides the Mute chip for it.
- Muted topics are applied when a triage result is read, not baked into the prefetch cache, so unmuting works without a reload.
- The muted chip on a reveal now has Undo; the toast says where else to undo ("Undo here or in You > Settings").
- Checked in Chrome: with general knowledge muted, a slow-triage cooking question still gets a card; Mute then Undo works; 8 new chats in a row, each skipped, all got a card (backoff turns on after 7 skips, as specified).

## Fix: hint, on-track and second look failed with a live AI

- With OpenAI, the hint, Sketch on-track check and "I was right" second look always failed at once ("No hint this time. Go with your gut."): JSON mode needs the word "JSON" in the prompt and those three prompts did not say it. They now say "Return ONLY JSON". A test checks every system prompt.
