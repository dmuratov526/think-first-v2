# Think First mechanics update: audit

Step 0 of `THINK_FIRST_MECHANICS.md` (kept in `../update/Think-First-Mechanics-Update-Prompt.md`). The visual design is frozen: this audit maps every current mechanic to its new rule and to the existing UI piece that carries it.

## 1. Stack

| Item | Current |
| --- | --- |
| Framework | Next.js 16.5 (App Router, `cacheComponents: true`, `partialPrefetching: true`), React 19.3, TypeScript 5 strict |
| Router | App Router. One page `src/app/page.tsx` renders `components/ThinkFirst.tsx`. API routes `src/app/api/answer`, `src/app/api/gate` |
| Styling | One global stylesheet `src/app/globals.css`, font Urbanist via `next/font` |
| State | React `useState` in `ThinkFirst.tsx` (`Loaded`), saved through `lib/store.ts` |
| Persistence | localStorage `think-first-v4` (guesses, skips, pause, passes, passDays, nudgedOn, guessOffDone) and `think-first-chats-v2` (Assistant chats) |
| AI | `@anthropic-ai/sdk` and `openai`. OpenAI wins when both keys are set, then Anthropic, else canned demo text (`lib/demo.ts`). No streaming |
| Tests | None before this update. Vitest 4 added (`npm test`) |
| Lint | `eslint` with `eslint-config-next` core-web-vitals + typescript |

## 2. Current mechanics, new rule, files, UI reused

| Current behaviour | New rule (section) | Files changed | UI reused |
| --- | --- | --- | --- |
| XP: 5 per guess, +10 spot on / +5 close, +5 calibrated, +15 solo, taper after 10 a day (`store.ts xpFor`) | Try 15 + closeness, calibrated confidence boost, stakes, hint, paste, cap (9) | `lib/thinkfirst/xp.ts` | `.s-xp`, `.status` lines |
| Level: every 100 XP (`store.ts level`) | 100 + 50 × (L − 1) curve, never drops (12) | `lib/thinkfirst/levels.ts` | Widget "Level N, X XP", `.mini` tile, `.profile`, `.ticks` |
| Streak: days with 3 guesses or a pause pass (`store.ts streak`) | 1 genuine try or an AI-free day; freezes; repair; milestones (11) | `lib/thinkfirst/streak.ts` | Widget `.w-big`, hero `.week` strip (now 14 days in two rows) |
| Daily goal fixed at 3, drives the streak | Goal 1/3/5 (default 3), +10 once, no longer drives the streak (9) | `xp.ts`, `store.ts`, settings | Widget bars, `GoalRing`, `today-pill` |
| Pause passes: 1 per 7 streak days, max 2, keep the streak on a paused day | Streak freezes: 1 per 7 streak days and per Friend Quest, max 2 (11) | `streak.ts` | "Pause passes" `.mini` tile renamed "Streak freezes", same look |
| Guess sheet opens on every new question when `/api/gate` says so | Proactive card only on a fresh thought, with caps, backoff and fail-open triage (6, 7) | `triggers.ts`, `triage/localFilter.ts`, `/api/triage` | Existing bottom `.sheet` is the Guess card |
| Guess sheet: Save guess and ask (AI asked after guessing) | Question goes to AI at once, answer hidden until guess or skip (8.1) | `components/Assistant.tsx` | `.sheet`, `.field`, `.typing` |
| Five-step confidence slider, default Fairly sure | Three stops (Not sure, Pretty sure, Certain), default Not sure, radiogroup (8.1, 20) | `GuessSheet` in `Assistant.tsx` | Same `.slider` and `.slider-ticks`, three columns |
| "Keep my answer, don't ask AI" (+15, solo) | Removed: the question now goes to AI before the guess, so there is nothing to keep it from | `Assistant.tsx` | |
| Skip is free, saved to Second chances | Skip ladder −2/−4/−6 inside 3 h, free in grace days, daily floor (10) | `skips.ts` | `.outs` "Just show me" |
| Rush nudge after 3 skips in 10 min (once a day): Pause 15 min | Pause offer after the 3rd skip in the window: 2 h or until tomorrow (−10), keep asking (8.7) | `skips.ts`, `Assistant.tsx` | `.actions` group sheet (the More options pattern) |
| Pause 15 min / Pause for today (uses a pass), "no pass" warning modal | Rush mode 1 h / 2 h / until tomorrow; first one a day free, then −10; pausing never touches the streak (8.7) | `skips.ts`, `Assistant.tsx` | `.actions` sheet, `.paused` bar |
| Second chances: skipped questions to guess later (chip in the chat, card on Today, modal) | Catch-up cards saved silently, used by Warm-up (8.5, 14.3) | `store.ts`, `components/WarmUp.tsx` | Second chance `.modal` becomes the Warm-up modal; Today card becomes the Warm-up entry |
| Choice questions ("pasta or tacos"): pick first, AI answers around it, never scored | Subjective: no confidence, 15 + agreement, "Which would you send?" (8.3) | `xp.ts`, `Assistant.tsx` | `.versus`, `.outs` |
| Reveal: one status line "Spot on: note" | Verdict with icon and label, % match, XP items, key point, missed, dispute, mute, restate (8.2) | `Assistant.tsx` | `.status`, `.inline` form, `.rc-head` text links, icons from `icons.tsx` |
| Friends board ranked by goal days (sample data) | Circle board by XP this week, 6 simulated friends, hide me (15) | `friends/sim.ts`, `ThinkFirstApp.tsx` | `.board`, `.brow` |
| "Together": shared weekly goal with Ben, shared streak with Amy | Friend Quest (one friend, target from averages, +50 and a freeze) and up to 5 friend streaks with nudges (15) | `friends/sim.ts` | `.together` card, `.ticks`, `.split` |
| Guess-off with Amy (friend's guess shown after yours) | Removed: friends never see questions or guesses (1.5, 15) | `ThinkFirstApp.tsx` | |
| You tab stats: streak, XP this week, guesses this week, average accuracy | Brain-first rate, hit rate, knew it, Gut Score tier + insight, strengths, recent wins, weekly check-in (13) | `gut.ts`, `stats.ts`, `ThinkFirstApp.tsx` | `.card.stats` grid, `.card.rows` with `.rule` |
| How it works sheet (XP table) | Same sheet, new rules and numbers | `ThinkFirstApp.tsx` | `.sheet.info`, `.earn` |
| Prototype data rows (sample history, start from zero) | Kept, plus Settings rows and the Demo panel (14.6, 18) | `components/Settings.tsx`, `components/DemoPanel.tsx` | `.card.rows`, `.link`, `.sheet.info` |
| No onboarding | Four steps: what it does, goal, privacy with "I'm in" and 13+, first sample question (14.5, 19) | `components/Onboarding.tsx` | `.modal` |
| No weekly recap | Sunday 18:00 recap, five steps (16) | `components/Recap.tsx` | `.modal` with `.modal-head` and `.pos` |
| No reminder | One a day at the chosen time if Assistant was opened without a try (11) | `ThinkFirst.tsx` | `.toast` |
| Assistant: `/api/answer` answers and, with a guess, scores in the same call | `/api/answer` answers only (it is the assistant route); grading moves to `/api/grade` with modes grade, hint, restate, ontrack, dispute (17) | `app/api/answer`, `app/api/grade`, `lib/thinkfirst/ai/*` | |
| `/api/gate` (model decides whether to open the sheet) | Replaced by `/api/triage` (route guess / sketch / quiet). `/api/gate` and `gate()` removed | `app/api/triage` | |
| "Demo answers" label when no key | Kept. Demo mode also triages and grades from fixtures (18) | `demo/fixtures.ts`, `demo/demoGrader.ts` | `.chat-top h1 small` |

## 3. Reusable UI building blocks (all in `globals.css`)

Cards `.card`, `.card.rows`, `.todo`, `.todo.quiet`, `.mini`, `.hero`, `.together`, `.board`; buttons `.btn.primary|outline|soft|text`, `.round`, `.fab`, `.outs` row, `.pair`, `.today-pill`, `.second-chip`; sheets and modals `.sheet`, `.sheet.info`, `.actions` + `.group` + `.row` + `.group.cancel`, `.modal-wrap` + `.modal` + `.modal-head` + `.pos`, `.dim`; feedback `.toast`, `.status` (+ `.s-body`, `.s-xp`), `.paused`, `.nudge`, `.msg.error`, `.verdict`; inputs `.field`, `.inline`, `.composer`, `.slider` + `.slider-ticks`; lists `.link`, `.rule`, `.brow`, `.earn`; progress `.ticks`, `GoalRing`, `.w-bars`, `.passes`, `.week` + `.day`; typography `h1.page`, `h2.label`, `.lead`, `.note`, `.fine`, `.muted`, `.muted-n`, `.hint`; avatars `.avatar`, `.avatar.big`; icons `components/icons.tsx` (Check, Help, Bulb, Flame, Pause, Skip, Shield, Clock, Retry, Chat, Link, Book, Dots, Spokes); celebration `Confetti` + `.party`. The tab bar is `.tabdock` + `.tabbar`.

## 4. Needs design

These are built from existing primitives in their plainest form. Each one wants a designer's look before launch.

1. **On/off settings rows.** There is no switch component. Settings use `.link` rows with an On/Off value (`.muted-n`) and `role="switch"`.
2. **Confidence control.** The slider keeps its look with three stops. Keyboard focus sits on the three tick bars (`role="radio"`), which show the global focus ring.
3. **Assistant header menu.** A `.round` Dots button next to Back opens the `.actions` sheet with Rush mode. The left header slot gained `display: flex; gap: 8px` so two round buttons fit.
4. **Sketch card.** Built on the `.nudge` card above the composer, with `.field`, `.pair` buttons and a text toggle for the merged prompt.
5. **"Guess first?" chip.** Uses `.second-chip` above the composer, not next to Send, because the composer has no slot for it.
6. **Reveal links** ("I think I was right", "Don't ask me about…") use the `.rc-head` underlined text buttons.
7. **Streak calendar.** The `.week` strip shows the last 14 days in two rows. Try, AI-free and freeze days use different icons (Check, Bulb, Shield); there is no separate colour for them.
8. **Calendar app.** It had no screen. It now opens a plain `.screen` with one `.card.rows` list of events.
9. **QR code.** No QR library is installed, so Add friend shows a placeholder box.
10. **Time fields** (reminder, quiet hours) use `<input type="time">` styled with `.inline input`.
11. **Demo panel** uses the `.sheet.info` sheet with `.card.rows` rows.

## 5. Assumptions in the update file that are not true here

1. There is no settings screen, onboarding, weekly recap, warm-up, reminder or Calendar screen. They are created in the app's style (see Needs design).
2. The Assistant does not stream. Answers arrive whole. The "Answer ready" indicator appears when the whole answer is in. Demo mode waits about 1.2 s to mimic it.
3. Section 19 copy uses em dashes and middle dots ("Not quite — now it'll stick.", "Day 1 of a new streak · Best"). The app's copy rules (`README.md`, `../slop/img.png`) forbid both, so new strings use commas and full stops instead, as Section 19 allows ("use the app's tone if it differs").
4. The route paths in Section 3 (`lib/thinkfirst`, `app/api/...`) live under `src/` in this repo.
5. The repo has two providers. `TF_AI_PROVIDER` picks one (`demo | anthropic | openai`). Without it the old order is kept (OpenAI, then Anthropic, then demo). The model env vars fall back to the existing `OPENAI_MODEL` / `ANTHROPIC_MODEL`.
6. **AI-free days only keep a streak that is already running.** A brand new user is not handed a streak for days they never used the app, and after a break the next credit must be a real try ("Day 1 of a new streak").
7. A frozen day keeps the streak but does not add to it.
8. Streak repair restores the broken streak and adds any days earned since the break.
9. Grace days: skips cost nothing and do not move the skip ladder during the first 3 local days after the first open.
10. The first open now starts empty with onboarding (the widget in Section 1 shows "Level 1, 0 XP", "No streak yet"). Earlier saves are migrated (Section 6 below); "Load sample history" in Prototype data and the demo panel's 12-day seed still give a full history.
11. Playwright is not installed and needs a browser download. The smoke flows in Section 22 were checked by hand in Chrome; see CHANGELOG.md.
12. The copy rules avoid the word "quiet", but the spec fixes some strings word for word: the widget's "Quiet until {time}", the "Quiet hours" setting and the pause sheet. Those keep the spec's wording; no other new string uses it.
13. The repair window ends 48 hours after the broken day ends; the Today card says "by the end of {weekday}" when that falls at midnight.
14. Card timing changed after user testing (supersedes Section 6's fresh-thought rule, 3-minute gap and 10-card cap). The first real question in every new chat gets a card; in the same chat the next card waits 5 minutes after the last one (`CHAT_GAP_MIN`). Greetings and small talk ("hello, how is it going", "im good") never get a card and never start the clock, and a greeting in front of a question is dropped from the card. A follow-up no longer makes a question quiet by itself (bare follow-ups like "why?" are still caught on the device). When the AI triage misses its 600 ms, the on-device heuristic decides instead of sending without a card. The daily cap is 30 (15 while backed off). Sensitive, time-sensitive, task and pasted messages, pause, quiet hours and cards off still mean no card.

## 6. Migration from the current keys

`think-first-v4` is read once into the new versioned store `think-first-tf-v1` and left untouched, so going back to the old build still works:

- guesses become graded attempts (match becomes agreement, rounded to 5; slider 1–2 is Not sure, 3 is Pretty sure, 4–5 is Certain; choice guesses become subjective);
- total XP is kept as earned XP; the level is the higher of the old and new curves so nothing drops;
- each day with guesses counts as a try day; the current streak is the old streak value;
- pause passes become streak freezes (max 2);
- unresolved skips become catch-up cards (their answer is fetched when Warm-up uses them);
- migrated users still see onboarding once, because the privacy step needs an explicit "I'm in" (Section 19). Their history stays.

`think-first-chats-v2` (chats) keeps its shape. New message kinds are added beside the old ones.
