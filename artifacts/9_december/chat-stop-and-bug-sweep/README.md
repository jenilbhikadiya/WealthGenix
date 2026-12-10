# Chat Stop button and bug sweep (9 Dec)

Tested against a mock Qwen that is deliberately slow (4 to 15 s before answering).

- `web-stop-while-streaming.jpg`: Send turns into Stop while an answer streams.
- `web-stop-and-send.jpg`: Stop before any text, then a new question sent mid-answer (the old answer is kept and marked Stopped).
- `mobile-chat-stop-send.jpg`: the same in the Flutter app: busy, stopped, typing while busy, answer.
- `mobile-scan-show-report-now.jpg`: the scan offers "Show my report now" when the model is slow.
