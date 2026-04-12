import "dotenv/config";
import express from "express";
import { checkIdentity } from "./middleware/identity";
import { checkScope } from "./middleware/scope";
import { checkBudget } from "./middleware/budget";
import { proxyToAnthropic, proxyToOpenAI } from "./proxy/forward";

const app = express();
app.use(express.json());

// Fencepost middleware chain — runs on every agent call
// Order matters: identity → scope → budget → forward
app.use("/anthropic", checkIdentity, checkScope, checkBudget, proxyToAnthropic);
app.use("/openai",    checkIdentity, checkScope, checkBudget, proxyToOpenAI);

app.get("/health", (_req, res) => res.json({ status: "ok" }));

const PORT = process.env.PORT ?? 3000;
app.listen(PORT, () => {
  console.log(`Fencepost proxy running on :${PORT}`);
});
