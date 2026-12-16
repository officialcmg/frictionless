// Runs a command against a throwaway PostgreSQL cluster, so tests never touch a real database.
// If TEST_DATABASE_URL is set (as in CI), that server is used instead.
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";

const command = process.argv.slice(2);
let url = process.env.TEST_DATABASE_URL;
let cleanup = () => {};

if (!url) {
  const run = (bin, args) => {
    const result = spawnSync(bin, args, { encoding: "utf8", env: { ...process.env, LC_ALL: "C" } });
    if (result.status !== 0) throw new Error(`${bin} failed: ${result.error?.message ?? result.stderr}`);
  };
  const port = await new Promise((resolve) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
  const root = mkdtempSync(join(tmpdir(), "fl-pg-"));
  const data = join(root, "data");
  cleanup = () => {
    spawnSync("pg_ctl", ["-D", data, "-m", "immediate", "stop"]);
    rmSync(root, { recursive: true, force: true });
  };
  try {
    run("initdb", ["-D", data, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--locale=C", "--no-sync"]);
    run("pg_ctl", ["-D", data, "-w", "-l", join(root, "log"), "-o", `-p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories= -c fsync=off`, "start"]);
  } catch (error) {
    cleanup();
    throw error;
  }
  url = `postgres://postgres@127.0.0.1:${port}/postgres`;
}

const child = spawn(command[0], command.slice(1), { stdio: "inherit", env: { ...process.env, TEST_DATABASE_URL: url } });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("error", (error) => { console.error(error.message); cleanup(); process.exit(1); });
child.on("exit", (code) => { cleanup(); process.exit(code ?? 1); });
