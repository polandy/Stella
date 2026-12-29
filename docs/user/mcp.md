# Connecting a chat client over MCP

Stella speaks the **Model Context Protocol** (MCP), so a chat client that supports it — Claude
Code, opencode, Open WebUI, LM Studio and others — can look things up in your household and, if
you allow it, write to it: *"When is Mia's birthday?"*, *"Note that Noah is now in 5th grade."*

The client acts as **you**: it sees what you see in Stella, and what it writes is yours, with the
same checks, history and undo as an edit in the app. It never writes in one step: it first
**proposes** the changes, which writes nothing, shows them to you, and only then **confirms** the
ones you agreed to.

## 1. Make a token

1. Open **Settings → API tokens**.
2. Give the token a name that says which client it is for (*Laptop chat*), and pick how long it
   lasts.
3. Choose what it may do:
   - **Only read** — the client can look people, dates and records up, and changes nothing.
   - **Read and write** — it can also propose changes and confirm them: everything *Sort it out*
     can do on the Home page, from a note or a gift with its givers to a new person, a relationship
     or a circle. Stella cannot check that the client really showed you the proposal before it
     confirmed it, so give this only to a client you trust to ask you.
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
| `person` | read | everything recorded about one person, found by name; with the ids also their dates, contact details, job, relationships, circles and tags |
| `upcoming` | read | birthdays and other dates in the next days |
| `search` | read | records holding the words asked for, presents in the gift stock among them |
| `circles` | read | the circles you may see, with their ids |
| `list_stock` | read | the presents bought ahead, with their free pieces and who has one, each with its product code, the day it was added and its description (cut short unless `full`) |
| `suggest_stock` | read | for a stock item the people it could suit, or for a person the free items; your client does the matching |
| `propose_changes` | read and write | up to 30 changes; writes nothing, and answers what each would do |
| `confirm_changes` | read and write | applies the changes you agreed to, all together or none |
| `undo_changes` | read and write | takes those changes back, within 24 hours |

Besides people, notes, gifts, to-dos, dates and relationships, a proposal can log a call or visit
(`contact_log`), note one gift for several (`gift_group`, with its giver as `otherId` and `coGiverIds` if you name one), say who gives an idea (`gift_assign`), add to the
gift stock or hand a piece out (`stock_add`, which also takes a product code as `ean` and a `description`;
a code already in the stock counts that item up, and the proposal says so; `stock_give`), and change or book what is there (`gift_change`,
`todo_change`, `outing_change`, `outing_book`). It can also correct or remove a moment you wrote (`moment_change`,
`moment_remove`), correct your own note (`note_change`), and set a person's description or gender (`describe`,
`gender_set`). It can make a circle (`circle_create`, the name as `text`), rename one (`circle_rename`, `circleId` and the new name as `text`)
and set somebody's role in one (`circle_role`, `personId`, `circleId` and the role as `text`); a circle you can't see, and a role for somebody who is not in
the circle, are refused. Moments and notes of others are refused, and so is removing a moment that holds photos. Saying who gives shows the givers it replaces, and a gift not yet
given takes no occasion or day.

### A change in two calls

You tell the client *"Noah gets a kite from Hans for Christmas"*. It looks Noah and Hans up with
`person`, then proposes:

```json
{ "name": "propose_changes",
  "arguments": { "changes": [
    { "key": "kite", "action": "gift_wish", "personId": "c-noah", "text": "Kite",
      "otherId": "c-hans" } ] } }
```

Nothing is written yet. Stella answers what the change would do, and a `proposalId` that holds
for 10 minutes:

```json
{ "proposalId": "01KD…", "expiresAt": "2026-12-23T10:10:00.000Z",
  "changes": [ { "key": "kite", "action": "gift_wish",
    "person": { "id": "c-noah", "name": "Noah Brunner" },
    "fields": [ { "name": "title", "before": null, "after": "Kite" },
                { "name": "from", "before": null, "after": "c-hans" } ],
    "effects": [], "risk": "adds" } ] }
```

A good client shows you this and asks. When you agree, it confirms the keys you kept:

```json
{ "name": "confirm_changes",
  "arguments": { "proposalId": "01KD…", "keep": ["kite"] } }
```

Now the gift idea stands on Noah's page, and the answer names the `changeSetId` that
`undo_changes` takes back. A change that removes something is only applied when its key is in
`keep`. If somebody changed the same value in the meantime, nothing is written and the answer
holds a new proposal to show you. A client names people and records by the ids a read gave and
days as real dates, so it reads first. Something already on record — the same phone number, the
same anniversary — is marked `onRecord` and left alone on confirming. One proposal holds one
moment at most. What it adds is shared with the household unless the
change says `"visibility": "private"`. A gift with a giver that is still to come and is for someone
who uses Stella is kept from them; the proposal shows it as the effect `surprise`. A client can
archive a person (`person_archive`) and bring them back (`person_restore`). People cannot be deleted
or merged over MCP.

## When it does not work

- **401** — the token is missing, mistyped, expired or revoked. Make a new one.
- **The change tools are missing**, or a call answers *This token may only read* — the token is
  *Only read*. Make a *Read and write* one.
- **The client still calls `add_note`, `add_gift` or another old tool** — those are gone; it picks
  up `propose_changes` and `confirm_changes` once it reconnects to Stella.
- ***This proposal has expired; propose again.*** — more than 10 minutes passed between the two
  calls, or the proposal was made with another member's token. The client proposes again.
- **403** from a browser-based tool — Stella refuses requests sent by another website's page. Use
  a client that calls from its own server or app.

When you stop using a client, revoke its token under **Settings → API tokens**; it stops working
at once.
