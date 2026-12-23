# whatsapp-cloud-bot

A WhatsApp chatbot on Meta's Cloud API, built step by step in the series
[WhatsApp chatbots with the Cloud API](https://nicolasduque.com/blog/whatsapp-bot-1-setup/)
on nicolasduque.com. Each part of the series is a tag (`part-2`, `part-3`, …).

## Part 2: the webhook service

Part 1 ended with an express snippet that acks every webhook POST and logs
the payload. This part replaces it with the three things a webhook endpoint
needs once it's handling real retries:

- **Signature verification** (`src/signature.ts`) — every POST is signed by
  Meta with the app's secret as `X-Hub-Signature-256: sha256=<hex>`.
  Verifying it with a timing-safe comparison is what stops anyone who finds
  the callback URL from posting fake messages.
- **A queue that sits between the ack and the work** (`src/queue.ts`) — the
  handler responds `200` first, always, then processes the message in the
  background with its own retry policy (exponential backoff, a capped
  number of attempts). "Answer in under five seconds" and "don't lose work
  because a downstream call was slow" stop fighting each other.
- **Idempotency on the wamid** (`src/idempotency.ts`) — Meta resends a
  webhook POST whenever it doesn't get a fast `200`. Without dedup, a retry
  during a slow moment turns one customer message into two processed
  messages. A TTL map keyed by `wamid` fixes that without a database.

Status updates (`sent` / `delivered` / `read` / `failed`) are routed
separately from messages, since they're a different `value.statuses` array
in the same payload shape and need none of the above beyond the one
signature check.

### How to run it

```bash
npm install
cp .env.example .env   # fill in VERIFY_TOKEN and WHATSAPP_APP_SECRET
npm run build
npm start               # or: npm run dev
npm test
```

### Results

`npm test` on this branch:

```
Test Files  4 passed (4)
     Tests  19 passed (19)
```

19 tests cover: signature verification (valid, wrong secret, tampered body,
missing/malformed header), idempotency (new id, repeat id, independent ids,
TTL expiry), the queue (success, retry-then-succeed, exhausts attempts and
gives up, in-order processing), and the HTTP layer end to end (handshake,
rejected signature, ack-then-process, duplicate wamid collapsed to one
call, status routed away from the message handler).

Hitting the built server with a correctly signed POST, timed with `curl -w
%{time_total}`, the webhook handler returned `HTTP 200` in **5.6ms** on this
machine — comfortably inside Meta's five-second budget, which is the whole
point of acking before doing any real work.

### What I'd add next

This queue is in-memory and single-process, which is enough for a tutorial
and for part 2 itself but not for production: a crash between ack and
processing silently drops the message, and nothing survives a restart. Part
3 picks up conversation state, which is the natural point to move this onto
something durable (Redis, or a real queue) instead.

## Part 3: the conversation engine

Part 2 turned "a POST arrived" into "a message reached `onMessage` exactly
once." Part 3 is what `onMessage` actually does: decide what to say back,
and — separately — decide *how* it's allowed to say anything at all.

- **A small state machine** (`src/conversation.ts`) with two steps, `idle`
  and `awaiting_order_id`. A rule-based intent matcher (`src/intents.ts`)
  reads the message text; the current step decides what the intent means
  ("cancel" only does something mid-flow) and what step comes next.
- **Per-sender session state with a sliding TTL** (`src/session.ts`) — the
  same shape as part 2's idempotency map, generalized to hold a value
  instead of a flag. A half-finished flow more than ten minutes old resets
  to `idle` on the next message instead of resuming.
- **Meta's 24-hour customer service window.** A business can send free-form
  text only while replying — within 24 hours of that user's last message.
  An unprompted send (a shipping update nobody asked for right now) has to
  be a pre-approved template instead. `notifyOrderUpdate` (still in
  `src/conversation.ts`) checks the same per-sender timestamp the state
  machine already tracks and returns a `session` or `template` reply
  accordingly; `src/outbound.ts` turns either one into the exact JSON body
  `POST /{phone-number-id}/messages` expects.

```ts
notifyOrderUpdate(to: string, orderId: string, status: string, now = new Date()): Reply {
  const entry = this.lastInbound.getEntry(to, now.getTime());
  const withinWindow = entry !== undefined && now.getTime() - entry.touchedAt < SESSION_WINDOW_MS;

  if (withinWindow) {
    return { to, kind: "session", body: `Update on order ${orderId}: ${status}.` };
  }
  return { to, kind: "template", template: "order_status_update", params: { order_id: orderId, status } };
}
```

There's no real order database and no call to the Graph API here — `src/server.ts`
logs the outbound JSON instead of sending it, since that needs a real access
token. The flow, the TTLs, and the window check are the actual subject.

### How to run it

```bash
npm install
cp .env.example .env   # set VERIFY_TOKEN and WHATSAPP_APP_SECRET
npm run build
npm test
```

### Results

`npm test` on this branch:

```
Test Files  8 passed (8)
     Tests  51 passed (51)
```

19 of those are part 2's (signature, idempotency, queue, the HTTP layer).
The other 32 are part 3's: intent matching (12), the sliding-TTL session
store (6), the conversation flow end to end — greeting, the order-status
flow to a known and an unknown order, a malformed order id that re-prompts
without losing the flow, cancel, a stale flow falling back to idle, and
both branches of the 24-hour window check (10), and turning a `Reply` into
the Graph API's exact JSON shape for both message kinds (4).

I also ran the built server and played a short conversation through it —
signed POSTs, the same way part 2's test does — to see the state machine
actually drive a reply, not just pass a unit test in isolation:

```
>> sent "hola"                       -> HTTP 200
>> sent "quiero rastrear mi pedido"  -> HTTP 200
>> sent "xx"                         -> HTTP 200
>> sent "A1001"                      -> HTTP 200
```

and the server's own log of what it would have sent back:

```
-> {"type":"text","text":{"body":"Hi! I can check an order's status. Say \"order\" to start, or \"cancel\" to stop."}}
-> {"type":"text","text":{"body":"Sure — what's your order ID?"}}
-> {"type":"text","text":{"body":"That doesn't look like an order ID. Try again, or say \"cancel\"."}}
-> {"type":"text","text":{"body":"Order A1001: shipped."}}
```

(trimmed to `type`/`text` here; the full lines carry `messaging_product` and
`to` as well — see `src/outbound.ts`.)

### What I'd add next

The intent matcher is keyword regexes, which is honest for "order status
or not" and nothing more — anything less structured needs an actual NLU
step or an LLM in front of the state machine, which is part 4's subject
("adding an LLM without losing control"). The order lookup and the Graph
API send are both still stubs; wiring the second one to a real access
token, with the template-vs-session choice already made here, is the
other piece part 4 picks up.
