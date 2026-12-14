# Live web search in the chat (14 December)

Screenshots from a local run with a fake search engine (tests/mock_search.py) and
the mock model (tests/mock_llm.py), so the answer text and the 127.0.0.1 source
links are test data. With a real backend the links show the real sites
(e.g. chittorgarh.com, nseindia.com).

- general-chat-web.jpg: General role, "Top 10 IPO which has given highest return in 2026", answer ends with web sources.
- partner-chat-web.jpg: Partner Copilot, same question, same sources line.

Setup and the privacy rule (only the question is sent): web/README.md, "Live web search".
