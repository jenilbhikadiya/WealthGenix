# AI chat and generated answers: fixes (13 December)

Qwen is not reachable from the cloud sandbox, so every screenshot was taken against
`web/tests/mock_llm.py`, a fake OpenAI-compatible model. "Small model" = its `dumb`
mode, which behaves like a small or quantised model: markdown, echoed prompt tags,
`<|im_end|>`, repeated sentences, broken JSON, wrong tool names and arguments.

| Before | After | What changed |
|---|---|---|
| before-small-model-chat | after-small-model-chat | Markdown, `(Question type: GENERAL)`, `<|im_end|>` and the repetition loop are cleaned out |
| before-model-down-chat | after-model-down-chat | Model down: a built-in answer marked "Quick answer · AI model unavailable" instead of an error |
| before-small-model-partner | after-small-model-partner | The copilot ran the botched tool call, then used the rules-based answer from the same data because the model's answer had no figures |
| before-small-model-report | after-small-model-report | The report JSON had a trailing comma: before, the whole AI part was dropped; after, the AI headline is used and malformed fields fall back |
| | after-qwen3-thinking-chat | Qwen3 thinking switched off, so short chat answers are no longer empty |
| | after-hermes-tool-text-partner | `<tool_call>` text from vLLM without a tool parser is run, not shown |
| | after-small-model-ewealth-chat | E-Wealth chat answers from NJ data with the small model |

Role tests (300 prompts) against the small model: General 62, E-Wealth 94, Partner 98 of 100.
The remaining "fails" are content checks on the fake model's fixed text; no answer was empty or
showed raw tool calls, JSON or tokens. Offline: 300 of 300, same answers as before.
