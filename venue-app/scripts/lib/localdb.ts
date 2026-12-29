import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import net from "node:net";
import EmbeddedPostgres from "embedded-postgres";

/** A real Postgres server that lives in a folder: no Docker, nothing installed system-wide. */
export async function startPostgres(opts: { dir: string; url: string; persistent?: boolean }) {
  const u = new URL(opts.url);
  const port = Number(u.port);
  const db = u.pathname.slice(1);
  let there = await whatIsOn(port);
  if (there === "other" && process.platform === "win32") {
    endLeftover(port);
    there = await whatIsOn(port);
  }
  if (there === "postgres") return { started: false, stop: async () => {} };
  if (there === "other") throw new Error(`Another program uses port ${port}, so the database cannot start. Close that program and try again.`);
  const logs: string[] = [];
  const pg = new EmbeddedPostgres({
    databaseDir: opts.dir,
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    port,
    persistent: opts.persistent ?? true,
    authMethod: "scram-sha-256",
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: (m) => void logs.push(String(m)),
    onError: (m) => void logs.push(String(m)),
  });
  try {
    if (!existsSync(`${opts.dir}/PG_VERSION`)) await pg.initialise();
    await pg.start();
  } catch (e) {
    throw new Error(`Could not start Postgres on port ${port}.\n${logs.slice(-8).join("\n")}`, { cause: e });
  }
  if (process.platform === "win32") askBeforeForce(pg, opts.dir);
  const c = pg.getPgClient();
  await c.connect();
  const exists = await c.query("select 1 from pg_database where datname = $1", [db]);
  if (!exists.rowCount) await c.query(`create database ${c.escapeIdentifier(db)}`);
  await c.end();
  return { started: true, stop: () => pg.stop() };
}

/** Asks as a database program would, whether an encrypted connection is possible. A Postgres server says S or N at once. */
function whatIsOn(port: number): Promise<"nothing" | "postgres" | "other"> {
  return new Promise((resolve) => {
    const s = net.connect({ port, host: "127.0.0.1" });
    let open = false;
    const say = (what: "nothing" | "postgres" | "other") => (s.destroy(), resolve(what));
    s.setTimeout(3000, () => say("other"));
    s.once("connect", () => ((open = true), s.write(Buffer.from([0, 0, 0, 8, 4, 210, 22, 47]))));
    s.once("data", (d) => say(d[0] === 83 || d[0] === 78 ? "postgres" : "other"));
    s.once("error", () => say(open ? "other" : "nothing"));
    s.once("close", () => say("other"));
  });
}

// On Windows the package ends the server by force. The next start then has to repair the files first. And now and then
// a half-started process stays behind: it never runs, but it holds the port and the memory of its dead server,
// so that everything waits for a database that is not there. Both functions below are only for Windows.

/** Asks the server to stop, and uses force only when it does not. The package calls `stop` too, when this program ends. */
function askBeforeForce(pg: EmbeddedPostgres, dir: string) {
  const inner = pg as unknown as { process?: ChildProcess };
  const force = pg.stop.bind(pg);
  let ending: Promise<void> | undefined;
  const ask = async () => {
    const server = inner.process;
    if (!server) return;
    const gone = new Promise<boolean>((resolve) => (server.exitCode === null ? server.once("exit", () => resolve(true)) : resolve(true)));
    const tooLong = new Promise<boolean>((resolve) => setTimeout(resolve, 10_000, false).unref());
    const { pg_ctl } = (await import(`@embedded-postgres/windows-${process.arch}`)) as { pg_ctl: string };
    spawn(pg_ctl, ["stop", "-D", dir, "-m", "fast", "-W"], { stdio: "ignore", windowsHide: true }).on("error", () => {});
    if (!(await Promise.race([gone, tooLong]))) return force();
    inner.process = undefined;
  };
  pg.stop = () => (ending ??= ask().catch(force));
}

/** Ends what a dead server has left behind on this port, and nothing else. */
function endLeftover(port: number) {
  const script = `
    $dead = Get-NetTCPConnection -State Listen -LocalPort ${port} | Select-Object -First 1 -ExpandProperty OwningProcess
    if ($dead -and -not (Get-Process -Id $dead -ErrorAction SilentlyContinue)) {
      Get-CimInstance Win32_Process -Filter "ParentProcessId=$dead and Name='postgres.exe'" | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
    }`;
  try {
    execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { stdio: "ignore", windowsHide: true, timeout: 20_000 });
  } catch {
    // the port is looked at again right after this
  }
}
