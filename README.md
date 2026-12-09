# Think First

Before the AI answers an everyday question, you write your own guess first. Then the AI answers and shows how close you were. The behaviour follows `../think-first-spec.md`. The look: neutral greys, black for actions, green only for progress, one sans-serif font (Urbanist), plain lists instead of a card for everything. Copy and design avoid the usual AI tells listed in `../slop/img.png` (no sparkle icons, eyebrows, italic accent words, numbered sections, arrows on buttons, glows or middle dots between words).

It runs as a simulated iPhone: a home screen with the Think First widget and two working apps, Assistant and Think First. Tap the bar at the bottom of the phone to return home.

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

If both keys are set, OpenAI is used. Keys stay on the server. Without a key the app runs in demo mode: the sample questions have built-in answers, and a "Demo answers" label appears under the chat title.

## Where things are

- `src/lib/store.ts`: rules from the spec (goal, streak, pause passes, XP, ranking) and storage in localStorage.
- `src/app/api/gate/route.ts`: decides whether the guess sheet opens (spec 3.2, 6.2). `src/app/api/answer/route.ts`: answers and scores the guess (6.1).
- `src/components/ThinkFirst.tsx`: the Assistant chat, guess sheet, more options, the "no pass" warning, the rush nudge, the pause banner and Second chances.
- `src/components/ThinkFirstApp.tsx`: the Think First app with its Today, Friends and You tabs, plus the How it works and Why guess first sheets.
- `src/components/HomeScreen.tsx`, `Phone.tsx`: the phone shell and home widget. `icons.tsx`: line icons.
- `src/app/globals.css`: the whole visual system.

Friends, the guess-off, the shared goal and the shared streak use sample data, as the spec allows.
