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
