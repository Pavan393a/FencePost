"""
DEMO 3 — SLACK BOT
==================================================
Story: An AI Slack assistant that watches team context
and drafts messages using Claude. Before it posts
anything to a channel, Fencepost holds it for approval.
An AI agent can NEVER post without a human in the loop.

The agent holds ONE credential: AGENT_TOKEN (fp_live_...)
It never sees your Slack bot token. Fencepost holds it.

What this shows:
  ✅ Context analysis with Claude → auto-approved
  ⏸  Post to channel → HELD until you approve
  ✅ After approval → message posts to Slack, proof on Hedera
  ✅ Every channel action gated — no surprise announcements

Prerequisites:
  1. Run:  python demo/setup.py
  2. Create a Slack app at api.slack.com/apps
     → OAuth & Permissions → add chat:write scope
     → Install to workspace → copy Bot OAuth Token (xoxb-...)
  3. In dashboard → slack-notifier → Developer Mode
     → service: slack → paste the xoxb-... token
  4. Paste your token + channel below
"""
import json, time, sys
import urllib.request, urllib.error

# ── CONFIG ─────────────────────────────────────────────────────────────────────

FENCEPOST    = "http://localhost:3000"
AGENT_TOKEN  = "PASTE_SLACK_AGENT_TOKEN_HERE"
SLACK_CHANNEL = "#general"    # or a channel ID like "C1234ABCD"

# ── Context the agent is reacting to (in real use, this comes from monitoring) ─

CONTEXT = """
Recent team activity:
- 3 pull requests opened today, 2 still awaiting review
- Sprint ends Friday — 4 tasks still in-progress
- Daily standup was skipped yesterday
"""

# ── Helpers ────────────────────────────────────────────────────────────────────

def fp(method, path, body=None):
    """All calls go through Fencepost — agent never touches real APIs directly."""
    url  = f"{FENCEPOST}{path}"
    data = json.dumps(body).encode() if body else None
    req  = urllib.request.Request(url, data=data, method=method,
                                   headers={"Authorization": f"Bearer {AGENT_TOKEN}",
                                            "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read())

def wait_for_approval(request_id):
    print("   ⏳  Waiting... Open http://localhost:3000 → Approve or Deny")
    while True:
        with urllib.request.urlopen(f"{FENCEPOST}/api/approvals/{request_id}") as r:
            data = json.loads(r.read())
        if data["status"] == "approved":
            return data
        if data["status"] == "denied":
            return None
        time.sleep(2)

# ── Demo ────────────────────────────────────────────────────────────────────────

print()
print("╔══════════════════════════════════════════════════════════╗")
print("║   💬  SLACK BOT  —  Fencepost Demo                      ║")
print("╚══════════════════════════════════════════════════════════╝")
print()
print("Agent token :", AGENT_TOKEN[:24] + "...")
print("Channel     :", SLACK_CHANNEL)
print()

# ── Step 1: Analyze team context with GPT ────────────────────────────────────
print("STEP 1  Agent analyzing team context via GPT (Fencepost /openai)...")
print(f"  Context: sprint status, PR queue, standup gap")
print()

status, data = fp("POST", "/openai/v1/chat/completions", {
    "model": "gpt-4o-mini",
    "max_tokens": 120,
    "messages": [
        {
            "role": "system",
            "content": (
                "You are a concise Slack bot. Write a single Slack message (max 2 sentences) "
                "based on the team context. Be helpful and specific. No emojis."
            ),
        },
        {
            "role": "user",
            "content": f"Draft a team update message based on this context:\n{CONTEXT}",
        },
    ],
})

if status == 200:
    message_draft = data["choices"][0]["message"]["content"].strip()
    tokens = data.get("usage", {})
    print(f"  ✅  Draft ready  ({tokens.get('prompt_tokens',0)}+{tokens.get('completion_tokens',0)} tokens, approved, logged)")
    print(f"  📝  Draft: \"{message_draft}\"")
else:
    message_draft = (
        "Quick team update: 2 PRs need review before EOD. "
        "Sprint ends Friday — please update your task statuses. Standup tomorrow at 10am."
    )
    print(f"  ℹ   OpenAI not configured — using canned draft.")
    print(f"  📝  Draft: \"{message_draft}\"")
print()

# ── Step 2: Attempt to post — HELD for approval ───────────────────────────────
print("STEP 2  Agent attempting to post message to Slack...")
print(f"  Channel : {SLACK_CHANNEL}")
print(f"  Message : \"{message_draft[:80]}...\"")
print()
print("  → Calling POST /proxy/slack/api/chat.postMessage")
print("  → Rule: POST */chat.postMessage → require_approval")
print()

status, data = fp("POST", "/proxy/slack/api/chat.postMessage", {
    "channel": SLACK_CHANNEL,
    "text":    message_draft,
    "username": "Fencepost Bot",
})

if status != 202:
    print(f"  Unexpected status {status}: {data}")
    sys.exit(1)

request_id  = data["request_id"]
schedule_id = data.get("schedule_id")

print(f"  ⏸   Post HELD — Fencepost stopped the Slack message")
print(f"  ID       : {request_id}")
if schedule_id:
    print(f"  On-chain : Hedera Scheduled Tx {schedule_id}")
print()
print(f"  Dashboard shows: Agent wants to post to {SLACK_CHANNEL}")
print(f"  You can read the full message before it goes to the team.")
print()

# ── Step 3: Wait for approval ─────────────────────────────────────────────────
result = wait_for_approval(request_id)

print()
if result is None:
    print(f"  ❌  DENIED — message was NOT posted to Slack")
    print(f"  ✅  Your team saw nothing. The agent was stopped. Proof on Hedera.")
else:
    hcs_tx   = result.get("hcs_tx_id")
    s_id     = result.get("schedule_id")
    network  = "testnet"
    upstream = result.get("response", {})

    print(f"  ✅  APPROVED — message posted to {SLACK_CHANNEL}!")
    if upstream.get("ts"):
        print(f"  Slack ts   : {upstream['ts']}")
    if hcs_tx:
        print(f"  HCS proof  : https://hashscan.io/{network}/transaction/{hcs_tx}")
    if s_id:
        print(f"  Schedule   : https://hashscan.io/{network}/schedule/{s_id}")
    print()
    print("  The agent drafted the message, but YOUR approval triggered the send.")
    print("  Every Slack action this bot takes is on Hedera — permanently auditable.")
print()
