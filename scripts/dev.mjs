// Runs the API, worker and web app together, using the variables in .env.
import { spawn } from "node:child_process";

process.loadEnvFile(".env");
const commands = [
  ["node", ["--watch", "apps/api/src/main.ts"]],
  ["node", ["--watch", "apps/worker/src/main.ts"]],
  ["npm", ["run", "dev", "-w", "@frictionless/web"]],
];
const migration = spawn("node", ["packages/db/src/migrate-cli.ts"], { stdio: "inherit" });
migration.on("exit", (code) => {
  if (code !== 0) process.exit(code ?? 1);
  const children = commands.map(([bin, args]) => spawn(bin, args, { stdio: "inherit" }));
  const stop = () => children.forEach((child) => child.kill());
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  children.forEach((child) => child.on("exit", (code) => { stop(); process.exitCode = code ?? 0; }));
});
