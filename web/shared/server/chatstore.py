"""Saved chats of the three apps, in the same SQLite file as the saved scans (XRAY_DB_FILE).

Every chat has an owner and, in the Partner app, the client it is about:

    owner       user:<id>      General app, logged in with a mobile (accounts.py)
                client:<id>    Client app, from the NJ E-Wealth session
                partner:<id>   Partner app, from the NJ Partner Desk session
    client_id   Partner app only: the client, or "" for the whole book

Both come from the session on the server, and every query has both in its WHERE. So nobody
reads another person's chat, and a partner's chat about one client is "not found" while
another client is open. server.py also builds the AI's memory of a partner chat from here
(context()), never from what the browser sends.

    GET    .../chats                     -> {chats: [{id, title, clientId, createdAt, updatedAt}]} newest first
    GET    .../chats/{id}                -> the chat with its messages
    POST   .../chats/{id} {messages}     -> adds the messages (the first call creates the chat)
    DELETE .../chats/{id}  |  .../chats  -> deletes one chat, or all in this list

Messages are added one by one and never replaced as a whole, so two chats, or two browser
tabs on the same chat, can save at the same time without losing anything. Chats are
deleted XRAY_CHAT_DAYS (default 30) days after their last message.
"""
import json
import os
import re
import sqlite3
import time
from datetime import datetime, timedelta, timezone

ID = re.compile(r"[A-Za-z0-9-]{8,64}")
MAX_CHATS = 200       # per owner and client; the oldest go first
MAX_MESSAGES = 400    # per chat
MAX_TEXT = 40_000
MAX_CHART = 200_000   # JSON of the charts in one answer
TITLE = 60
MARKS = {"stopped", "cut"}


class ChatError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status, self.message = status, message


def _now():
    return datetime.now(timezone.utc)


def _iso(dt):
    return dt.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def clean_message(m):
    """Only the fields the chats use, each with a limit."""
    if not isinstance(m, dict) or m.get("role") not in ("user", "assistant") or not ID.fullmatch(str(m.get("id") or "")):
        raise ChatError(400, "bad message")
    text = lambda v, n: str(v)[:n]  # noqa: E731
    out = {"id": m["id"], "role": m["role"], "content": text(m.get("content") or "", MAX_TEXT)}
    if not out["content"].strip():
        raise ChatError(400, "empty message")
    for key, n in (("model", MAX_TEXT), ("re", 64), ("scan", 200), ("mode", 20), ("lang", 5)):
        if m.get(key):
            out[key] = text(m[key], n)
    if m.get("mark") in MARKS:
        out["mark"] = m["mark"]
    if isinstance(m.get("tools"), list):
        out["tools"] = [{"name": text(t["name"], 60)} for t in m["tools"][:30] if isinstance(t, dict) and t.get("name")]
    if isinstance(m.get("chart"), dict) and len(json.dumps(m["chart"])) <= MAX_CHART:
        out["chart"] = m["chart"]
    return out


class ChatStore:
    def __init__(self, path, days=None):
        self.path = str(path)
        self.ttl = timedelta(days=int(days if days is not None else os.environ.get("XRAY_CHAT_DAYS", "30") or 30))  # 0 = keep
        self.purged = 0.0
        os.makedirs(os.path.dirname(os.path.abspath(self.path)), exist_ok=True)
        with self._db() as c:
            c.executescript("""
                CREATE TABLE IF NOT EXISTS chat (
                    owner TEXT NOT NULL, id TEXT NOT NULL, client_id TEXT NOT NULL DEFAULT '', title TEXT NOT NULL,
                    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (owner, id));
                CREATE INDEX IF NOT EXISTS ix_chat_list ON chat (owner, client_id, updated_at);
                CREATE TABLE IF NOT EXISTS chat_message (
                    seq INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL, chat_id TEXT NOT NULL, id TEXT NOT NULL,
                    body TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE (owner, chat_id, id),
                    FOREIGN KEY (owner, chat_id) REFERENCES chat (owner, id) ON DELETE CASCADE);
            """)

    def _db(self):
        return _Db(self.path)

    def purge(self):
        t = time.monotonic()
        if not self.ttl or (self.purged and t - self.purged < 3600):
            return
        self.purged = t
        with self._db() as c:
            c.execute("DELETE FROM chat WHERE updated_at < ?", (_iso(_now() - self.ttl),))

    @staticmethod
    def _summary(r):
        return {"id": r["id"], "title": r["title"], "clientId": r["client_id"] or None, "createdAt": r["created_at"], "updatedAt": r["updated_at"]}

    def list(self, owner, client=""):
        with self._db() as c:
            return [self._summary(r) for r in c.execute("SELECT * FROM chat WHERE owner = ? AND client_id = ? ORDER BY updated_at DESC LIMIT ?",
                                                        (owner, client, MAX_CHATS))]

    def get(self, owner, client, chat_id):
        with self._db() as c:
            r = c.execute("SELECT * FROM chat WHERE owner = ? AND client_id = ? AND id = ?", (owner, client, chat_id)).fetchone()
            if r is None:
                raise ChatError(404, "Chat not found")
            rows = c.execute("SELECT body, created_at FROM chat_message WHERE owner = ? AND chat_id = ? ORDER BY seq", (owner, chat_id)).fetchall()
        return {**self._summary(r), "messages": [{**json.loads(x["body"]), "at": x["created_at"]} for x in rows]}

    def add(self, owner, client, chat_id, messages):
        if not ID.fullmatch(chat_id):
            raise ChatError(400, "bad chat id")
        if not isinstance(messages, list) or not 0 < len(messages) <= MAX_MESSAGES:
            raise ChatError(400, "messages are required")
        messages = [clean_message(m) for m in messages]
        t = _iso(_now())
        with self._db() as c:
            c.execute("BEGIN IMMEDIATE")
            r = c.execute("SELECT client_id FROM chat WHERE owner = ? AND id = ?", (owner, chat_id)).fetchone()
            if r is None:
                title = re.sub(r"\s+", " ", next((m["content"] for m in messages if m["role"] == "user"), messages[0]["content"])).strip()
                c.execute("INSERT INTO chat (owner, id, client_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
                          (owner, chat_id, client, title[:TITLE], t, t))
                c.execute("DELETE FROM chat WHERE owner = ? AND client_id = ? AND id NOT IN "
                          "(SELECT id FROM chat WHERE owner = ? AND client_id = ? ORDER BY updated_at DESC, rowid DESC LIMIT ?)",
                          (owner, client, owner, client, MAX_CHATS))
            elif r["client_id"] != client:
                raise ChatError(404, "Chat not found")  # a chat never moves to another client
            for m in messages:
                c.execute("INSERT INTO chat_message (owner, chat_id, id, body, created_at) VALUES (?, ?, ?, ?, ?) "
                          "ON CONFLICT (owner, chat_id, id) DO UPDATE SET body = excluded.body",
                          (owner, chat_id, m["id"], json.dumps(m, ensure_ascii=False), t))
            if c.execute("SELECT COUNT(*) FROM chat_message WHERE owner = ? AND chat_id = ?", (owner, chat_id)).fetchone()[0] > MAX_MESSAGES:
                raise ChatError(413, "This chat is full. Start a new one")
            c.execute("UPDATE chat SET updated_at = ? WHERE owner = ? AND id = ?", (t, owner, chat_id))
            return self._summary(c.execute("SELECT * FROM chat WHERE owner = ? AND id = ?", (owner, chat_id)).fetchone())

    def delete(self, owner, client, chat_id=None):
        with self._db() as c:
            n = c.execute("DELETE FROM chat WHERE owner = ? AND client_id = ?" + (" AND id = ?" if chat_id else ""),
                          (owner, client) + ((chat_id,) if chat_id else ())).rowcount
        if chat_id and not n:
            raise ChatError(404, "Chat not found")
        return {"ok": True}

    def forget(self, owner):
        """Every chat of a person who deletes their account."""
        with self._db() as c:
            c.execute("DELETE FROM chat WHERE owner = ?", (owner,))

    def context(self, owner, client, chat_id):
        """The answered questions of a chat, in order, as the model gets them; [] when the
        chat is new or is not this owner's chat about this client."""
        try:
            messages = self.get(owner, client, str(chat_id or ""))["messages"]
        except ChatError:
            return []
        answers = {m.get("re"): m for m in messages if m["role"] == "assistant"}
        return [{"role": m["role"], "content": m.get("model") or m["content"]}
                for q in messages if q["role"] == "user" and q["id"] in answers for m in (q, answers[q["id"]])]

    def handle(self, method, rest, body, owner, client=""):
        """(status, payload) for a chats request; rest is the path after .../chats."""
        try:
            self.purge()
            rest = rest.strip("/")
            if method == "GET":
                return 200, self.get(owner, client, rest) if rest else {"chats": self.list(owner, client)}
            if method == "POST" and rest:
                return 200, self.add(owner, client, rest, body.get("messages"))
            if method == "DELETE":
                return 200, self.delete(owner, client, rest or None)
            return 404, {"error": "not found"}
        except ChatError as e:
            return e.status, {"error": e.message}


class _Db:
    """A connection that commits, or rolls back on an error, and always closes."""
    def __init__(self, path):
        self.c = sqlite3.connect(path, timeout=10)
        self.c.row_factory = sqlite3.Row
        self.c.execute("PRAGMA foreign_keys = ON")

    def __enter__(self):
        return self.c

    def __exit__(self, kind, *_):
        try:
            self.c.rollback() if kind else self.c.commit()
        finally:
            self.c.close()
