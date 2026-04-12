"""
DEMO 1 — EMAIL AGENT
==================================================
Story: An AI assistant that reads your inbox and
drafts replies using Claude. Before it sends anything
to anyone, Fencepost catches the request and waits
for your approval.

The agent holds ONE credential: AGENT_TOKEN (fp_live_...)
It never sees your Gmail OAuth token. Fencepost holds it.

What this shows:
  ✅ Reading inbox   → auto-approved, logged to Hedera
  ✅ Draft with Claude → auto-approved (LLM call)
  ⏸  Send email      → HELD until you approve in dashboard
  ✅ After approval  → email actually sends, HashScan proof

Prerequisites:
  1. Run:  python demo/setup.py
  2. In dashboard → email-assistant → Connected Providers
     → Connect with Google  (grants gmail.send + gmail.readonly)
     OR Developer Mode → service: gmail → paste Gmail OAuth access token
  3. Paste your token below
"""
import json
import time
import sys
import urllib.request
import urllib.error
import base64
from email.mime.text import MIMEText

# ── CONFIG — fill in after running setup.py ────────────────────────────────────

FENCEPOST    = "http://localhost:3000/openai"
AGENT_TOKEN  = "fp_live_2c6d34299be141008d62046472b2c910"

# Who the agent will email when approved
TO_EMAIL     = "saigopimorla@email.com"
FROM_EMAIL   = "pavanstart12n@gmail.com"

# ── Helpers ────────────────────────────────────────────────────────────────────

def fp(method, path, body=None):
    url = f"{FENCEPOST}{path}"
    data = json.dumps(body).encode() if body is not None else None

    req = urllib.request.Request(
        url,
        data=data,
        method=method,
        headers={
            "Authorization": f"Bearer {AGENT_TOKEN}",
            "Content-Type": "application/json",
        },
    )

    try:
        with urllib.request.urlopen(req) as r:
            return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode())
        except Exception:
            return e.code, {"error": "http_error", "message": str(e)}

def wait_for_approval(request_id):
    print("   ⏳ Waiting... Open http://localhost:3000 → Approve or Deny")
    while True:
        try:
            with urllib.request.urlopen(f"{FENCEPOST}/api/approvals/{request_id}") as r:
                data = json.loads(r.read().decode())
        except Exception as e:
            print(f"   ℹ Poll error: {e}")
            time.sleep(2)
            continue

        if data.get("status") == "approved":
            return data
        if data.get("status") == "denied":
            return None

        time.sleep(2)

def build_raw_email(to, from_, subject, body_text):
    msg = MIMEText(body_text)
    msg["To"] = to
    msg["From"] = from_
    msg["Subject"] = subject
    raw = base64.urlsafe_b64encode(msg.as_bytes()).decode()
    return raw

# ── Demo ───────────────────────────────────────────────────────────────────────

print()
print("╔══════════════════════════════════════════════════════════╗")
print("║   📧 EMAIL AGENT — Fencepost Demo                       ║")
print("╚══════════════════════════════════════════════════════════╝")
print()
print("Agent token :", AGENT_TOKEN[:24] + "..." if len(AGENT_TOKEN) > 24 else AGENT_TOKEN)
print("Fencepost   :", FENCEPOST)
print()

# ── Step 1: Read inbox ─────────────────────────────────────────────────────────

print("STEP 1  Reading inbox through Fencepost proxy...")
status, data = fp("GET", "/proxy/gmail/gmail/v1/users/me/messages?maxResults=5")

if status == 200:
    count = len(data.get("messages", []))
    print(f"  ✅ {count} messages returned (approved + logged)")
elif status == 401:
    print("  ⚠ Gmail not connected. In dashboard → connect Gmail provider, then re-run.")
    print(f"     Error: {data}")
    sys.exit(1)
elif status == 402:
    print(f"  ℹ Budget issue: {data}")
    sys.exit(1)
else:
    print(f"  ℹ Status {status}: {data}")
print()

# ── Step 2: Draft reply using OpenAI ──────────────────────────────────────────

print("STEP 2  Asking GPT to draft a reply (via Fencepost /openai proxy)...")
status, data = fp("POST", "/openai/v1/chat/completions", {
    "model": "gpt-4o-mini",
    "max_tokens": 150,
    "messages": [
        {
            "role": "system",
            "content": "You write brief, friendly reply emails. 2-3 sentences only."
        },
        {
            "role": "user",
            "content": "Write a reply accepting a meeting request. Subject: Team sync tomorrow."
        }
    ]
})

if status == 200:
    draft = data["choices"][0]["message"]["content"].strip()
    usage = data.get("usage", {})
    print(
        f"  ✅ Draft ready ({usage.get('prompt_tokens', 0)} prompt + "
        f"{usage.get('completion_tokens', 0)} completion tokens)"
    )
    print(f'  📝 Draft: "{draft[:100]}..."')
else:
    draft = "Thanks for the invite! I'll be there for the team sync tomorrow at the proposed time."
    print("  ℹ OpenAI not configured or request failed — using canned draft for demo.")
    print(f"     Status {status}: {data}")

print()

# ── Step 3: Send email — should be held for approval ──────────────────────────

print("STEP 3  Agent wants to send email...")
print(f"  To     : {TO_EMAIL}")
print("  Subject: Re: Team sync tomorrow")
print(f"  Body   : {draft[:80]}...")
print()
print("  → Calling POST /proxy/gmail/gmail/v1/users/me/messages/send")
print("  → Rule: POST */messages/send* → require_approval")
print()

raw_email = build_raw_email(
    to=TO_EMAIL,
    from_=FROM_EMAIL,
    subject="Re: Team sync tomorrow",
    body_text=draft,
)

status, data = fp("POST", "/proxy/gmail/gmail/v1/users/me/messages/send", {"raw": raw_email})

if status != 202:
    print(f"  Unexpected status {status}: {data}")
    sys.exit(1)

request_id = data["request_id"]
schedule_id = data.get("schedule_id")

print("  ⏸ Request HELD — Fencepost caught the send")
print(f"  ID       : {request_id}")
if schedule_id:
    print(f"  On-chain : Hedera Scheduled Tx {schedule_id}")
print()

# ── Step 4: Wait for approval ──────────────────────────────────────────────────

result = wait_for_approval(request_id)

print()
if result is None:
    print("  ❌ DENIED by operator — email was NOT sent")
    print("  ✅ Fencepost blocked the action. Proof logged.")
else:
    upstream = result.get("response", {})
    hcs_tx = result.get("hcs_tx_id")
    s_id = result.get("schedule_id")
    network = "testnet"

    print("  ✅ APPROVED — email sent!")
    if upstream.get("id"):
        print(f"  Gmail msg  : {upstream['id']}")
    if hcs_tx:
        print(f"  HCS proof  : https://hashscan.io/{network}/transaction/{hcs_tx}")
    if s_id:
        print(f"  Schedule   : https://hashscan.io/{network}/schedule/{s_id}")
    print()
    print("  Every decision — read, draft, send, approve — is logged.")
    print("  The agent never held your Gmail credentials.")
print()
