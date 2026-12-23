// Port forwarding, as VS Code does it: a port that listens on another machine
// shows up on this Mac as localhost:<port>, through `ssh -N -L`. Only you can
// open it, and nothing is opened to the network.

// Run on the other machine: the TCP ports its user's processes listen on, as
// "address<TAB>pid<TAB>name<TAB>command" lines. Other users' ports (Docker's,
// the system's) carry no process for us, so they're left out.
export const LISTENING = String.raw`command -v ss >/dev/null 2>&1 || { echo no-ss; exit 0; }
ss -ltnpH 2>/dev/null | awk '/pid=/ { match($0, /pid=[0-9]+/); pid = substr($0, RSTART + 4, RLENGTH - 4); match($0, /\(\("[^"]*"/); name = substr($0, RSTART + 3, RLENGTH - 4); print $4 "\t" pid "\t" name }' |
while IFS="	" read -r addr pid name; do printf '%s\t%s\t%s\t%s\n' "$addr" "$pid" "$name" "$(ps -o args= -p "$pid" 2>/dev/null | cut -c1-120)"; done`;

const LOOPBACK = new Set(["0.0.0.0", "*", "127.0.0.1", "::", "::1", "[::]", "[::1]"]);

// The lines above as [{ port, host, pid, name, cmd }], one per port, sorted.
// Claude Code's and VS Code Server's own ports are left out.
export function readPorts(text) {
  const byPort = new Map();
  for (const line of String(text || "").split("\n")) {
    const [addr, pid, name, cmd = ""] = line.split("\t");
    if (!addr || !pid) continue;
    const i = addr.lastIndexOf(":"), port = Number(addr.slice(i + 1)), host = addr.slice(0, i).replace(/^\[|\]$/g, "");
    // Claude Code's own ports and VS Code Server's aren't yours to open.
    if (!port || name === "claude" || /\.vscode-server\//.test(cmd)) continue;
    const seen = byPort.get(port);
    // Several sockets on one port (IPv4 and IPv6, or a LAN copy): keep the loopback one.
    if (!seen || (LOOPBACK.has(host) && !LOOPBACK.has(seen.host))) byPort.set(port, { port, host, pid: Number(pid), name, cmd: cmd.trim() });
  }
  return [...byPort.values()].sort((a, b) => a.port - b.port);
}

// Where ssh should send the forwarded port: the machine's own loopback,
// unless the port listens on one address only.
export function targetHost(host) {
  return !host || LOOPBACK.has(host) ? "127.0.0.1" : host;
}

// "ssh://user@host:port" (hc machine ls) as the ssh arguments.
export function sshArgs(target) {
  const m = /^ssh:\/\/(?:([^@]+)@)?([^:/]+)(?::(\d+))?/.exec(target || "");
  if (!m) return null;
  return [...(m[3] ? ["-p", m[3]] : []), `${m[1] ? m[1] + "@" : ""}${m[2]}`];
}

// The port a URL points at, such as 17301 for http://localhost:17301/.
export function urlPort(url) {
  const m = /^(https?):\/\/(?:\[[^\]]*\]|[^/:]+)(?::(\d+))?/.exec(url || "");
  return m ? Number(m[2] || (m[1] === "https" ? 443 : 80)) : null;
}
