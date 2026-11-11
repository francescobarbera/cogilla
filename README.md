# Deficienza Artificiale

L’AI che sbaglia apposta. Tu la smascheri.

Deficienza Artificiale (D.A.) is a practice tool: you ask a factual question, the AI answers confidently with a few planted errors, and you have to find them, argue your case, then see a review. The point is to think about the answer instead of accepting it.

The app is Italian-first, with all strings in a catalogue so other languages can be added later. Sign-in is with Google. Daily use is capped.

This repository starts from the approved product stories and design mock.

- User stories (v2): [`docs/user-stories.md`](docs/user-stories.md)
- Design mock, notes, fonts, i18n and screenshots: [`design/`](design/)

## Design mock

Serve it locally:

```bash
cd design && python3 -m http.server 47391 --bind 127.0.0.1
```

Then open `/index.html`. It also works from `file://`. Every UI state is reachable from the "Stati del mock" chip, or with `index.html#s=<state>`. Add `?shot` to hide the chip. Screenshots live in `design/screenshots/`; regenerate them with `node capture.cjs`. Keyboard smoke test: `node kbd.cjs`.
