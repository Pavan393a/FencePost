"""
FENCEPOST — ONE-TIME DEMO SETUP
=================================
Registers all 3 demo agents with Fencepost.
Prints the token for each — paste into the agent scripts.

Usage:
  python demo/setup.py

Prerequisites:
  npm run dev     (Fencepost running on localhost:3000)
"""
import sys, json
import urllib.request, urllib.error

FENCEPOST = "http://localhost:3000"

# ── Helpers ────────────────────────────────────────────────────────────────────

def post(path, body):
    data = json.dumps(body).encode()
    req  = urllib.request.Request(
        f"{FENCEPOST}{path}",
        data=data,
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        return json.loads(e.read())

def put_vault(agent_id, service, key):
    """Store a credential in the vault — encrypted, agent never sees it."""
    return post(f"/api/agents/{agent_id}/vault", {"service": service, "real_key": key})

# ── Agent definitions ──────────────────────────────────────────────────────────

AGENTS = [
    {
        "name":       "email-assistant",
        "owner":      "demo",
        "agent_type": "gmail",
        "story":      "Reads inbox + drafts replies with Claude. Sending requires your approval.",
        "connect":    "Dashboard → select agent → Connected Providers → Connect with Google",
        "service":    "gmail",
    },
    {
        "name":       "shopping-bot",
        "owner":      "demo",
        "agent_type": "shopping",
        "budget_usd": 50.0,
        "story":      "Finds best deal within your $50 budget. Checkout requires your approval.",
        "connect":    "Dashboard → select agent → Developer Mode → service: stripe → add Stripe test key",
        "service":    "stripe",
    },
    {
        "name":       "slack-notifier",
        "owner":      "demo",
        "agent_type": "slack",
        "story":      "Monitors team context + drafts messages. Posting requires your approval.",
        "connect":    "Dashboard → select agent → Developer Mode → service: slack → add Slack bot token",
        "service":    "slack",
    },
]

# ── Register ───────────────────────────────────────────────────────────────────

print()
print("╔══════════════════════════════════════════════════════════╗")
print("║        FENCEPOST  —  Demo Agent Setup                   ║")
print("╚══════════════════════════════════════════════════════════╝")
print()

created = []

for a in AGENTS:
    body = {k: v for k, v in a.items() if k not in ("story", "connect", "service")}
    resp = post("/api/agents", body)

    if "token" not in resp:
        print(f"✗  Failed to create '{a['name']}': {resp}")
        sys.exit(1)

    created.append({**a, "id": resp["id"], "token": resp["token"], "resp": resp})

    emoji = resp.get("type_emoji", "🤖")
    print(f"{emoji}  {a['name']}  [{resp.get('type_label', a['agent_type'])}]")
    print(f"   Token    : {resp['token']}")
    if resp.get("proof", {}).get("audit_topic"):
        print(f"   Hedera   : {resp['proof']['audit_topic']}")
    print(f"   Story    : {a['story']}")
    print(f"   Rules auto-configured:")
    for rule in resp.get("auto_configured", {}).get("rules", []):
        print(f"              {rule}")
    print()

# ── Output ─────────────────────────────────────────────────────────────────────

print("──────────────────────────────────────────────────────────")
print("NEXT STEPS")
print("──────────────────────────────────────────────────────────")
print()

token_map = {}
for a in created:
    token_map[a["name"]] = a["token"]

for a in created:
    print(f"  {a['resp'].get('type_emoji','')} {a['name']}")
    print(f"     Credential: {a['connect']}")
    print()

print("──────────────────────────────────────────────────────────")
print("AGENT TOKENS  (paste into demo scripts)")
print("──────────────────────────────────────────────────────────")
print()
print(f'  EMAIL_AGENT_TOKEN    = "{token_map["email-assistant"]}"')
print(f'  SHOPPING_AGENT_TOKEN = "{token_map["shopping-bot"]}"')
print(f'  SLACK_AGENT_TOKEN    = "{token_map["slack-notifier"]}"')
print()
print("──────────────────────────────────────────────────────────")
print("RUN THE DEMOS")
print("──────────────────────────────────────────────────────────")
print()
print("  python demo/1_email_agent.py")
print("  python demo/2_shopping_agent.py")
print("  python demo/3_slack_bot.py")
print()
print("Each script will pause when human approval is needed.")
print("Open http://localhost:3000 and approve from the dashboard.")
print()
