# Connecting a chat client over MCP

Stella speaks the **Model Context Protocol** (MCP), so a chat client that supports it — Claude
Code, opencode, Open WebUI, LM Studio and others — can look things up in your household and, if
you allow it, write to it: *"When is Mia's birthday?"*, *"Note that Noah is now in 5th grade."*

The client acts as **you**: it sees what you see in Stella, and what it writes is yours, with the
same checks, history and undo as an edit in the app.

## 1. Make a token

1. Open **Settings → API tokens**.
2. Give the token a name that says which client it is for (*Laptop chat*), and pick how long it
   lasts.
3. Choose what it may do:
   - **Only read** — the client can look people, dates and records up, and changes nothing.
   - **Read and write** — it can also add moments, notes, gifts (with who gives them), to-dos,
     yearly dates and outings, set a birthday or a school stage, mark a gift bought or given and
     tick a to-do.
4. Press **Create token** and copy it straight away; Stella shows it this once. The panel also
   shows the **MCP address** to connect to: your Stella's address followed by `/api/v1/mcp`.

> A chat client that runs **in the cloud** sends what it reads from your household out of the
> house, to whoever runs that model. A client with a model on your own machine or network keeps
> it at home.

## 2. Tell the client

Every client needs the same two things: the address, and the token as an HTTP header
`Authorization: Bearer stella_…`. The transport is **Streamable HTTP** (sometimes just *HTTP*);
not *SSE* and not *stdio*. In the examples, replace `https://stella.example.org` with your Stella's
address and `stella_…` with your token.

**Claude Code**

```sh
claude mcp add --transport http stella https://stella.example.org/api/v1/mcp \
  --header "Authorization: Bearer stella_…"
```

**opencode** — in `opencode.json`:

```json
{
  "mcp": {
    "stella": {
      "type": "remote",
      "url": "https://stella.example.org/api/v1/mcp",
      "headers": { "Authorization": "Bearer stella_…" }
    }
  }
}
```

**LM Studio** — in its `mcp.json`:

```json
{
  "mcpServers": {
    "stella": {
      "url": "https://stella.example.org/api/v1/mcp",
      "headers": { "Authorization": "Bearer stella_…" }
    }
  }
}
```

**Open WebUI** — add a tool server of type *MCP (Streamable HTTP)* with the address, and the
token as a *Bearer* key.

Other clients: look for *remote MCP server*, *HTTP* or *Streamable HTTP*, and a place for a
header or a bearer token.

## What the client gets

| Tool | Token | What it does |
|---|---|---|
| `person` | read | everything recorded about one person, found by name |
| `upcoming` | read | birthdays and other dates in the next days |
| `search` | read | records holding the words asked for |
| `add_moment`, `add_note`, `add_gift`, `add_todo` | read and write | adds one to a person; a gift can name who gives it and who gives with them, and may be given on a coming day |
| `add_date`, `add_plan` | read and write | adds a yearly date (an anniversary or one with its own name) or an outing to a person |
| `set_birthday`, `set_school` | read and write | sets a person's birthday (or age) or school stage, replacing the one there; marked as destructive, so a client that asks before such calls asks here |
| `mark_gift_bought`, `mark_gift_given`, `tick_todo` | read and write | marks a gift idea as bought (where it is kept, what it cost) or given (on a coming day too), ticks a to-do |

A write names the person (and the gift, the to-do, or who gives a gift) by the id a read returned, so a good client
reads first. What it adds is shared with the household. Nothing can be deleted over MCP.

## When it does not work

- **401** — the token is missing, mistyped, expired or revoked. Make a new one.
- **The write tools are missing**, or a write answers *This token may only read* — the token is
  *Only read*. Make a *Read and write* one.
- **403** from a browser-based tool — Stella refuses requests sent by another website's page. Use
  a client that calls from its own server or app.

When you stop using a client, revoke its token under **Settings → API tokens**; it stops working
at once.
