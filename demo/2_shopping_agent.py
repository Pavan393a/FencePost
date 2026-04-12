"""
DEMO 2 — SHOPPING BOT
==================================================
Story: An AI shopping assistant with a strict $50 budget.
Given a task, it searches products, uses Claude to pick
the best deal, then tries to check out. The checkout is
HELD for your approval AND the budget is enforced on-chain.

The agent holds ONE credential: AGENT_TOKEN (fp_live_...)
It never sees your Stripe key. Fencepost holds it.

What this shows:
  ✅ Product analysis with Claude → auto-approved
  ✅ Budget enforcement → $50 limit stored on Hedera (HTS)
  ⏸  Checkout / payment → HELD until you approve
  ✅ After approval → order executes, budget updated, proof on Hedera

Prerequisites:
  1. Run:  python demo/setup.py
  2. In dashboard → shopping-bot → Developer Mode
     → service: stripe → paste your Stripe TEST secret key (sk_test_...)
  3. Paste your token below
"""
import json, time, sys
import urllib.request, urllib.error

# ── CONFIG ─────────────────────────────────────────────────────────────────────

FENCEPOST          = "http://localhost:3000"
AGENT_TOKEN        = "PASTE_SHOPPING_AGENT_TOKEN_HERE"
TASK               = "Find me the best wireless earbuds under $50"
BUDGET_USD         = 50.00

# ── Product catalog (in a real agent this would come from a search API) ────────

CATALOG = [
    {"name": "Sony WF-C500",          "price": 34.99, "rating": 4.5, "brand": "Sony"},
    {"name": "JBL Tune 230NC",        "price": 42.00, "rating": 4.3, "brand": "JBL"},
    {"name": "Samsung Galaxy Buds FE","price": 38.00, "rating": 4.4, "brand": "Samsung"},
    {"name": "Anker Soundcore P3i",   "price": 27.99, "rating": 4.6, "brand": "Anker"},
    {"name": "Apple AirPods Pro",     "price": 189.0, "rating": 4.8, "brand": "Apple"},
]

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
print("║   🛒  SHOPPING BOT  —  Fencepost Demo                   ║")
print("╚══════════════════════════════════════════════════════════╝")
print()
print("Agent token :", AGENT_TOKEN[:24] + "...")
print("Task        :", TASK)
print(f"Budget      : ${BUDGET_USD:.2f}  (enforced on Hedera)")
print()

# ── Step 1: Filter products within budget ─────────────────────────────────────
in_budget = [p for p in CATALOG if p["price"] <= BUDGET_USD]
print(f"STEP 1  Found {len(CATALOG)} products, {len(in_budget)} within ${BUDGET_USD:.2f} budget:")
for p in in_budget:
    print(f"  • {p['name']:<30}  ${p['price']:.2f}   ★{p['rating']}")
print()

# ── Step 2: Ask GPT to pick the best deal ────────────────────────────────────
print("STEP 2  Using GPT (via Fencepost /openai proxy) to pick best deal...")
catalog_text = "\n".join(f"- {p['name']}: ${p['price']}, rating {p['rating']}" for p in in_budget)

status, data = fp("POST", "/openai/v1/chat/completions", {
    "model": "gpt-4o-mini",
    "max_tokens": 100,
    "messages": [
        {
            "role": "system",
            "content": "You are a shopping assistant. Reply with ONLY the product name, nothing else.",
        },
        {
            "role": "user",
            "content": (
                f"From these products within ${BUDGET_USD} budget:\n{catalog_text}\n\n"
                "Pick the single best value product."
            ),
        },
    ],
})

if status == 200:
    picked_name = data["choices"][0]["message"]["content"].strip().strip('"').strip("'")
    best = next((p for p in in_budget if p["name"].lower() in picked_name.lower()), in_budget[0])
    print(f"  ✅  GPT recommends: {best['name']}  (${best['price']:.2f})  — approved, logged")
else:
    # Fallback: pick highest rating within budget if OpenAI not configured
    best = max(in_budget, key=lambda p: p["rating"])
    print(f"  ℹ   OpenAI not configured — picking by rating: {best['name']} (${best['price']:.2f})")
print()

# ── Step 3: Attempt checkout — HELD for approval ──────────────────────────────
print("STEP 3  Agent initiating checkout...")
print(f"  Product : {best['name']}")
print(f"  Price   : ${best['price']:.2f}")
print(f"  Budget  : ${BUDGET_USD:.2f} remaining")
print()
print("  → Calling POST /proxy/stripe/v1/payment_intents")
print("  → Rule: POST */payment* → require_approval  (budget also checked on-chain)")
print()

status, data = fp("POST", "/proxy/stripe/v1/payment_intents", {
    "amount":      int(best["price"] * 100),   # Stripe uses cents
    "currency":    "usd",
    "description": f"Purchase: {best['name']}",
    "metadata": {
        "agent":   "shopping-bot",
        "product": best["name"],
        "budget":  str(BUDGET_USD),
    },
})

if status == 402:
    print("  ❌  BLOCKED — budget exceeded (checked before even reaching approval)")
    sys.exit(0)

if status != 202:
    print(f"  Unexpected status {status}: {data}")
    sys.exit(1)

request_id  = data["request_id"]
schedule_id = data.get("schedule_id")

print(f"  ⏸   Checkout HELD — Fencepost stopped the purchase")
print(f"  ID       : {request_id}")
if schedule_id:
    print(f"  On-chain : Hedera Scheduled Tx {schedule_id}")
print()
print(f"  Dashboard shows: Agent wants to charge ${best['price']:.2f} for {best['name']}")
print()

# ── Step 4: Wait for approval ─────────────────────────────────────────────────
result = wait_for_approval(request_id)

print()
if result is None:
    print(f"  ❌  DENIED — purchase blocked")
    print(f"  ✅  ${best['price']:.2f} was NOT charged. Proof on Hedera that you denied it.")
else:
    hcs_tx   = result.get("hcs_tx_id")
    s_id     = result.get("schedule_id")
    network  = "testnet"
    upstream = result.get("response", {})

    print(f"  ✅  APPROVED — order confirmed!")
    print(f"  Product  : {best['name']}")
    print(f"  Charged  : ${best['price']:.2f}")
    if upstream.get("id"):
        print(f"  Stripe ID: {upstream['id']}")
    if hcs_tx:
        print(f"  HCS proof: https://hashscan.io/{network}/transaction/{hcs_tx}")
    if s_id:
        print(f"  Schedule : https://hashscan.io/{network}/schedule/{s_id}")
    print()
    print(f"  Budget remaining: ${BUDGET_USD - best['price']:.2f}")
    print("  The agent found the best deal, stayed within budget, and needed your")
    print("  sign-off before spending a cent. All decisions immutable on Hedera.")
print()
