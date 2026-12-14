# Faster chat: smaller prompts + thinking animation (15 Dec)

**Prompt size** (system prompt, Qwen tokenizer, measured on the 300 role-test prompts with the mock model):

| Chat | Before (median) | After (median) |
|---|---|---|
| General chat | 12,033 tokens | 5,335 tokens (−56%) |
| E-Wealth chat | 12,437 tokens | 8,388 tokens (−33%) |
| Partner copilot (unchanged, no agent.md) | 1,891 | 1,891 |

agent.md alone: 11,055 tokens. The chat core (same start on every message): 2,512 tokens.
Examples: "What is an expense ratio?" 4,346 · "How is LTCG taxed?" 3,802 ·
MF-only portfolio "Is my portfolio diversified?" 6,996 (no tax, FD/bond, stock or gold sections).

Screenshots: thinking card (en light/dark, Hindi, Gujarati mobile, E-Wealth, reduced motion),
streaming answer with caret, and `chat-thinking.gif` (E-Wealth question with a slow mock model).
