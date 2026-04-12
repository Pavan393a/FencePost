/**
 * DASHBOARD — Vanilla JS
 * Atom: fetch REST API + SSE stream + DOM manipulation. No framework.
 *
 * DATA FLOW:
 *   Page load   → fetch /api/agents     → render sidebar
 *   Page load   → fetch /api/events/stats → render stat cards
 *   Page load   → GET  /api/events (SSE) → subscribe to real-time audit stream
 *   New event   → prepend row to audit table
 *   Click agent → show detail modal
 */

const BASE = "";
let agents = [];
let activeAgentId = null;
let currentDetailAgentId = null;

// ─── AGENT TYPE METADATA (mirrors backend AGENT_TYPES config) ─────────────────

const AGENT_TYPE_META = {
  gmail: {
    label: "Email Agent",
    emoji: "📧",
    requiresBudget: false,
    services: ["gmail"],
    rulesPreview: [
      {
        method: "POST",
        pattern: "*/messages/send*",
        action: "require_approval",
      },
      { method: "DELETE", pattern: "*", action: "require_approval" },
    ],
    description:
      "Monitors outbound email sends and deletions. Every send requires your approval.",
  },
  shopping: {
    label: "Shopping Bot",
    emoji: "🛒",
    requiresBudget: true,
    services: ["stripe"],
    rulesPreview: [
      { method: "POST", pattern: "*/checkout*", action: "require_approval" },
      { method: "POST", pattern: "*/order*", action: "require_approval" },
      { method: "POST", pattern: "*/purchase*", action: "require_approval" },
    ],
    description:
      "Blocks all checkout, order, and purchase calls until you approve. Budget enforced on-chain.",
  },
  calendar: {
    label: "Calendar Agent",
    emoji: "📅",
    requiresBudget: false,
    services: ["gcalendar"],
    rulesPreview: [
      { method: "POST", pattern: "*/events*", action: "require_approval" },
      { method: "DELETE", pattern: "*/events*", action: "require_approval" },
      { method: "PATCH", pattern: "*/events*", action: "require_approval" },
    ],
    description:
      "Requires approval before creating, modifying, or deleting calendar events.",
  },
  slack: {
    label: "Slack Bot",
    emoji: "💬",
    requiresBudget: false,
    services: ["slack"],
    rulesPreview: [
      {
        method: "POST",
        pattern: "*/chat.postMessage",
        action: "require_approval",
      },
      { method: "POST", pattern: "*/channels.*", action: "require_approval" },
    ],
    description:
      "Gates every message post and channel action behind a human approval.",
  },
  payment: {
    label: "Payment Agent",
    emoji: "💳",
    requiresBudget: true,
    services: ["stripe"],
    rulesPreview: [
      { method: "POST", pattern: "*/charges*", action: "require_approval" },
      { method: "POST", pattern: "*/payment*", action: "require_approval" },
      { method: "DELETE", pattern: "*", action: "require_approval" },
    ],
    description:
      "All charges and payment intents require approval. Budget is tracked and enforced on Hedera.",
  },
  custom: {
    label: "Custom Agent",
    emoji: "🔧",
    requiresBudget: true,
    services: [],
    rulesPreview: [
      { method: "DELETE", pattern: "*", action: "require_approval" },
      { method: "POST", pattern: "*/send*", action: "require_approval" },
    ],
    description: "Generic agent. Configure your own rules after creation.",
  },
};

// ─── BOOTSTRAP ────────────────────────────────────────────────────────────────

async function init() {
  await Promise.all([loadAgents(), loadStats(), loadApprovals()]);
  connectEventStream();

  // After Google OAuth redirect, re-select the agent so provider panel refreshes
  const params = new URLSearchParams(window.location.search);
  const connectedAgentId = params.get("agent_id");
  const connectedService = params.get("connected");
  if (connectedAgentId && connectedService) {
    window.history.replaceState({}, "", "/"); // clean URL
    selectAgent(connectedAgentId);
  }
}

// ─── AGENTS ───────────────────────────────────────────────────────────────────

async function loadAgents() {
  const res = await fetch(`${BASE}/api/agents`);
  agents = await res.json();
  renderAgentList();
}

function renderAgentList() {
  const container = document.getElementById("agent-list");
  if (!agents.length) {
    container.innerHTML = `<div class="empty-copy">No agents yet. Register one to start.</div>`;
    updateAgentContext(null);
    return;
  }

  container.innerHTML = agents
    .map((a) => {
      const isFrozen = a.status === "frozen";
      const isRevoked = !!a.revoked_at;
      const budgetPct =
        a.limit_usd > 0 ? Math.round((a.spent_usd / a.limit_usd) * 100) : 0;
      const budgetColor =
        budgetPct > 80 ? "red" : budgetPct > 50 ? "yellow" : "green";
      const statusLabel = isFrozen
        ? "Frozen"
        : isRevoked
          ? "Revoked"
          : "Active";
      const statusColor = isFrozen ? "yellow" : isRevoked ? "red" : "green";
      const typeInfo = AGENT_TYPE_META[a.agent_type] ?? AGENT_TYPE_META.custom;

      const freezeBtn = !isRevoked
        ? isFrozen
          ? `<button class="btn btn-primary btn-mini" onclick="event.stopPropagation();unfreezeAgent('${a.id}')">Unfreeze</button>`
          : `<button class="btn btn-warning btn-mini" onclick="event.stopPropagation();freezeAgent('${a.id}')">Freeze</button>`
        : "";

      const budgetBadge =
        a.limit_usd > 0
          ? `<span class="badge badge-${budgetColor}">$${(a.spent_usd ?? 0).toFixed(2)} / $${a.limit_usd}</span>`
          : "";

      return `
      <div class="agent-card ${a.id === activeAgentId ? "active" : ""} ${isFrozen ? "agent-frozen" : ""}"
           onclick="selectAgent('${a.id}')">
        <div class="agent-card-top">
          <span class="agent-emoji">${typeInfo.emoji}</span>
          <div>
            <div class="agent-name">${a.name}</div>
            <div class="agent-meta">${a.owner} · ${typeInfo.label}</div>
          </div>
        </div>
        <div class="agent-badges agent-badges-tight">
          <span class="badge badge-${statusColor}">${statusLabel}</span>
          ${budgetBadge}
          ${a.nft_serial ? `<span class="badge badge-blue">NFT #${a.nft_serial}</span>` : ""}
        </div>
        ${freezeBtn}
      </div>`;
    })
    .join("");

  updateAgentContext(activeAgentId);
}

function selectAgent(id) {
  activeAgentId = id;
  renderAgentList();
  updateAgentContext(id);
  loadAgentAudit(id);
}

function updateAgentContext(agentId) {
  const el = document.getElementById("agent-context");
  if (!el) return;

  const agent = agents.find((entry) => entry.id === agentId);
  if (!agent) {
    el.textContent = "No agent selected";
    el.className = "context-chip context-chip-neutral";
    return;
  }

  const typeInfo = AGENT_TYPE_META[agent.agent_type] ?? AGENT_TYPE_META.custom;
  const isFrozen = agent.status === "frozen";
  const isRevoked = !!agent.revoked_at;
  const statusLabel = isFrozen ? "Frozen" : isRevoked ? "Revoked" : "Active";

  el.textContent = `${typeInfo.emoji} ${agent.name} · ${typeInfo.label} · ${statusLabel}`;
  el.className = `context-chip ${isFrozen ? "context-chip-warning" : isRevoked ? "context-chip-danger" : "context-chip-active"}`;
}

async function loadAgentAudit(agentId) {
  const agent = agents.find((a) => a.id === agentId);
  if (!agent) return;

  document.getElementById("audit-title").textContent =
    `${agent.name} — Audit Log`;

  // Show HashScan link to agent's HCS topic
  const hcsLink = document.getElementById("hcs-topic-link");
  if (agent.hcs_topic_id) {
    const network = "testnet";
    hcsLink.href = `https://hashscan.io/${network}/topic/${agent.hcs_topic_id}`;
    hcsLink.style.display = "inline";
  } else {
    hcsLink.style.display = "none";
  }

  // Load audit events
  const res = await fetch(`${BASE}/api/agents/${agentId}`);
  const { recent_events } = await res.json();
  renderAuditRows(recent_events, true);

  // Load and show rules panel
  const rules = await loadRules(agentId);

  updateAgentOverview(agent, recent_events, rules);
}

function updateAgentOverview(agent, recentEvents = [], rules = []) {
  const overview = document.getElementById("agent-overview");
  if (!overview) return;

  const typeInfo = AGENT_TYPE_META[agent.agent_type] ?? AGENT_TYPE_META.custom;
  const spentUsd = agent.spent_usd ?? 0;
  const limitUsd = agent.limit_usd ?? 0;
  const budgetText = limitUsd > 0 ? `$${spentUsd.toFixed(2)} / $${limitUsd.toFixed(2)}` : "No limit";
  const lastEvent = recentEvents[0];
  const lastActivityText = lastEvent
    ? `${new Date(lastEvent.ts || lastEvent.created_at * 1000).toLocaleString()} · ${lastEvent.decision} on ${lastEvent.service ?? ""}`.trim()
    : "No activity yet";

  setText("overview-owner", `${agent.owner} · ${typeInfo.label}`);
  setText("overview-budget", budgetText);
  setText("overview-rules", `${rules.length} rule${rules.length === 1 ? "" : "s"}`);
  setText("overview-last-activity", lastActivityText, !lastEvent);

  overview.classList.remove("is-hidden");
}

function setText(id, value, isDimmed = false) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = value;
  el.classList.toggle("dimmed", isDimmed);
}

// ─── RULES ────────────────────────────────────────────────────────────────────

async function loadRules(agentId) {
  const res = await fetch(`${BASE}/api/agents/${agentId}/rules`);
  const rules = await res.json();

  document.getElementById("rules-panel").style.display = "block";
  const list = document.getElementById("rules-list");

  if (!rules.length) {
    list.innerHTML = `<div class="empty-copy">No rules — all requests auto-allowed by default.</div>`;
    return rules;
  }

  list.innerHTML = `
    <table class="rules-table">
      <thead>
        <tr>
          <th>Method</th>
          <th>Path Pattern</th>
          <th>Action</th>
          <th>Priority</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        ${rules
          .map((r) => {
            const actionColor =
              r.action === "allow"
                ? "green"
                : r.action === "deny"
                  ? "red"
                  : "yellow";
            const actionLabel =
              r.action === "require_approval"
                ? "Require Approval"
                : r.action.charAt(0).toUpperCase() + r.action.slice(1);
            return `
            <tr>
              <td class="mono-cell">${r.method}</td>
              <td class="mono-cell mono-cell-primary">${r.path_pattern}</td>
              <td><span class="badge badge-${actionColor}">${actionLabel}</span></td>
              <td class="muted-cell">${r.priority}</td>
              <td class="table-action-cell">
                <button onclick="deleteRule('${agentId}','${r.id}')"
                  class="icon-button"
                  title="Delete rule">×</button>
              </td>
            </tr>`;
          })
          .join("")}
      </tbody>
    </table>`;

  return rules;
}

function toggleAddRule() {
  const form = document.getElementById("add-rule-form");
  form.style.display = form.style.display === "none" ? "block" : "none";
}

async function addRule() {
  if (!activeAgentId) return;
  const method = document.getElementById("rule-method").value;
  const path_pattern =
    document.getElementById("rule-pattern").value.trim() || "*";
  const action = document.getElementById("rule-action").value;
  const priority =
    parseInt(document.getElementById("rule-priority").value) || 0;

  await fetch(`${BASE}/api/agents/${activeAgentId}/rules`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ method, path_pattern, action, priority }),
  });

  document.getElementById("add-rule-form").style.display = "none";
  document.getElementById("rule-pattern").value = "";
  await loadRules(activeAgentId);
}

async function deleteRule(agentId, ruleId) {
  if (!confirm("Delete this rule?")) return;
  await fetch(`${BASE}/api/agents/${agentId}/rules/${ruleId}`, {
    method: "DELETE",
  });
  await loadRules(agentId);
}

// ─── STATS ────────────────────────────────────────────────────────────────────

async function loadStats() {
  const res = await fetch(`${BASE}/api/events/stats`);
  const s = await res.json();
  document.getElementById("stat-agents").textContent = s.total_agents ?? 0;
  document.getElementById("stat-approved").textContent = s.approved_today ?? 0;
  document.getElementById("stat-blocked").textContent = s.blocked_today ?? 0;
  document.getElementById("stat-pending").textContent =
    s.pending_approvals ?? 0;
  document.getElementById("stat-cost").textContent =
    `$${(s.cost_today ?? 0).toFixed(4)}`;
}

// ─── SSE STREAM ───────────────────────────────────────────────────────────────

function connectEventStream() {
  const es = new EventSource(`${BASE}/api/events`);

  es.onmessage = (e) => {
    const event = JSON.parse(e.data);

    // Replay events on load — populate table
    if (event._replay) {
      delete event._replay;
      renderAuditRows([event], false);
      return;
    }

    // Approval request — show in pending panel
    if (event._type === "approval_request") {
      loadApprovals();
      return;
    }

    // Approval resolved — refresh pending panel + add row to audit table
    if (event._type === "approval_resolved") {
      loadApprovals();
      prependAuditRow(event);
      updateStatCount(event);
      return;
    }

    // Live event — prepend to table
    prependAuditRow(event);
    updateStatCount(event);

    // Refresh agent list budget badge
    loadAgents();
  };

  es.onerror = () => {
    console.warn("[SSE] Stream error — will retry");
  };
}

// ─── AUDIT TABLE ──────────────────────────────────────────────────────────────

function renderAuditRows(events, clear) {
  const tbody = document.getElementById("audit-body");
  if (clear) tbody.innerHTML = "";

  if (!events.length) {
    document.getElementById("empty-state").style.display = "flex";
    return;
  }

  document.getElementById("empty-state").style.display = "none";
  events.forEach((ev) => {
    const row = buildRow(ev);
    tbody.insertAdjacentHTML("beforeend", row);
  });
}

function prependAuditRow(event) {
  document.getElementById("empty-state").style.display = "none";
  const tbody = document.getElementById("audit-body");
  tbody.insertAdjacentHTML("afterbegin", buildRow(event));

  // Flash animation on new row
  tbody.firstElementChild?.classList.add("new-row");
  setTimeout(() => tbody.firstElementChild?.classList.remove("new-row"), 1000);
}

function buildRow(ev) {
  const time = new Date(ev.ts || ev.created_at * 1000).toLocaleTimeString();
  const agentName =
    agents.find((a) => a.id === ev.agent_id)?.name ?? ev.agent_id.slice(0, 8);
  const decisionClass =
    ev.decision === "approved" ? "decision-approved" : "decision-blocked";
  const proofCell = ev.hcs_tx_id
    ? `<a class="proof-link" href="${ev.proof_url || "#"}" target="_blank">HashScan ↗</a>`
    : `<span class="muted-dash">—</span>`;

  return `
    <tr>
      <td class="audit-time">${time}</td>
      <td>${agentName}</td>
      <td>${ev.service}</td>
      <td class="audit-endpoint">${ev.endpoint}</td>
      <td class="${decisionClass}">${ev.decision}${ev.reason ? ` <span class="audit-reason">(${ev.reason})</span>` : ""}</td>
      <td>${ev.cost_usd > 0 ? `$${ev.cost_usd.toFixed(6)}` : "—"}</td>
      <td>${proofCell}</td>
    </tr>`;
}

function updateStatCount(event) {
  if (event.decision === "approved") {
    const el = document.getElementById("stat-approved");
    el.textContent = (parseInt(el.textContent) || 0) + 1;
  } else {
    const el = document.getElementById("stat-blocked");
    el.textContent = (parseInt(el.textContent) || 0) + 1;
  }
}

// ─── MODALS ───────────────────────────────────────────────────────────────────

function openRegisterModal() {
  // Reset to default type on open
  document.getElementById("reg-type").value = "custom";
  onTypeChange();
  document.getElementById("register-modal").classList.add("open");
}

function onTypeChange() {
  const type = document.getElementById("reg-type").value;
  const typeInfo = AGENT_TYPE_META[type] ?? AGENT_TYPE_META.custom;

  // Show budget field only for types that need it
  document.getElementById("reg-budget-group").style.display =
    typeInfo.requiresBudget ? "block" : "none";
}

function openDetailModal(agent) {
  currentDetailAgentId = agent.id;
  // Wire "Done" button to select this agent in the sidebar
  const doneBtn = document.getElementById("detail-done-btn");
  if (doneBtn) {
    doneBtn.onclick = () => { closeModal("detail-modal"); selectAgent(agent.id); };
  }
  document.getElementById("detail-name").textContent = agent.name;
  document.getElementById("detail-token").textContent = agent.token;

  // Connection config — use the snippet from registration if available (shows correct provider)
  const snippet = agent.env_snippet || `OPENAI_API_KEY=${agent.token}
OPENAI_BASE_URL=http://localhost:3000/openai`;
  document.getElementById("detail-snippet").textContent = snippet;
  document.getElementById("detail-modal").classList.add("open");
}

function copyToken() {
  const token = document.getElementById("detail-token").textContent.trim();
  navigator.clipboard.writeText(token).then(() => {
    const btn = document.querySelector(
      "#detail-modal .btn-primary:not(:last-child)",
    );
    if (btn) {
      btn.textContent = "Copied!";
      setTimeout(() => (btn.textContent = "Copy"), 2000);
    }
  });
}

function closeModal(id) {
  document.getElementById(id).classList.remove("open");
}

// ─── REGISTER AGENT ───────────────────────────────────────────────────────────

async function registerAgent() {
  const name = document.getElementById("reg-name").value.trim();
  const owner = document.getElementById("reg-owner").value.trim();
  const agent_type = document.getElementById("reg-type").value;

  if (!name || !owner) {
    alert("Name and owner are required.");
    return;
  }

  const budgetGroup = document.getElementById("reg-budget-group");
  const budget_usd =
    budgetGroup.style.display !== "none"
      ? parseFloat(document.getElementById("reg-budget").value) || 10
      : undefined;

  const body = { name, owner, agent_type };
  if (budget_usd !== undefined) body.budget_usd = budget_usd;

  const res = await fetch(`${BASE}/api/agents`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const agent = await res.json();

  // Reset modal fields
  document.getElementById("reg-name").value = "";
  document.getElementById("reg-owner").value = "";
  document.getElementById("reg-type").value = "custom";
  onTypeChange();

  closeModal("register-modal");
  await loadAgents();
  openDetailModal(agent);
}

// ─── APPROVALS ────────────────────────────────────────────────────────────────

async function loadApprovals() {
  const res = await fetch(`${BASE}/api/approvals`);
  const approvals = await res.json();
  const pending = approvals.filter((a) => a.status === "pending");

  const panel = document.getElementById("approvals-panel");
  const list = document.getElementById("approvals-list");
  const count = document.getElementById("approvals-count");
  const flag = document.getElementById("approval-flag");

  if (!pending.length) {
    panel.style.display = "none";
    if (flag) {
      flag.textContent = "0 approvals pending";
      flag.className = "context-chip context-chip-warning is-hidden";
    }
    return;
  }

  panel.style.display = "block";
  count.textContent = pending.length;
  if (flag) {
    flag.textContent = `${pending.length} approval${pending.length === 1 ? "" : "s"} pending`;
    flag.className = "context-chip context-chip-danger";
  }
  list.innerHTML = pending
    .map((a) => {
      let preview = "";
      try {
        preview = JSON.parse(a.body_preview ?? "{}");
        preview = JSON.stringify(preview, null, 2).slice(0, 200);
      } catch {
        preview = a.body_preview ?? "";
      }
      return `
      <div class="approval-card">
        <div class="approval-head">
          <div>
            <span class="approval-agent">${a.agent_name}</span>
            <span class="approval-meta">${a.method} ${a.service}${a.endpoint}</span>
          </div>
          <div class="approval-actions">
            <button class="btn btn-warning btn-sm"
              onclick="resolveApproval('${a.id}','deny',event)">Deny</button>
            <button class="btn btn-primary btn-sm"
              onclick="resolveApproval('${a.id}','approve',event)">Approve</button>
          </div>
        </div>
        ${preview ? `<pre class="approval-preview">${preview}</pre>` : ""}
        ${a.schedule_id ? `<div class="approval-schedule">Hedera Schedule: ${a.schedule_id}</div>` : ""}
      </div>`;
    })
    .join("");
}

async function resolveApproval(id, action, ev) {
  const btn = ev.target;
  btn.disabled = true;
  btn.textContent = action === "approve" ? "Approving..." : "Denying...";

  await fetch(`${BASE}/api/approvals/${id}/${action}`, { method: "POST" });
  await loadApprovals();
  await loadStats();
}

// ─── FREEZE / UNFREEZE ────────────────────────────────────────────────────────

async function freezeAgent(agentId) {
  const agent = agents.find((a) => a.id === agentId);
  if (
    !confirm(
      `Freeze "${agent?.name}"? All their requests will be blocked immediately.`,
    )
  )
    return;

  await fetch(`${BASE}/api/agents/${agentId}/freeze`, { method: "POST" });
  await loadAgents();
}

async function unfreezeAgent(agentId) {
  await fetch(`${BASE}/api/agents/${agentId}/unfreeze`, { method: "POST" });
  await loadAgents();
}

// Close modals on overlay click
document.querySelectorAll(".modal-overlay").forEach((el) => {
  el.addEventListener("click", (e) => {
    if (e.target === el) el.classList.remove("open");
  });
});

init();
