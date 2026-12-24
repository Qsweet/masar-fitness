const health = await fetch("http://127.0.0.1:3000/api/health");
const state = await health.json();
if (!health.ok || state.db !== "up" || state.version !== process.env.APP_VERSION) {
  throw Error("Preview health check failed");
}
process.stdout.write(`preview healthy ${String(state.version)}\n`);
