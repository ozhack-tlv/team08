import { resolveMx } from "node:dns/promises";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import net from "node:net";

// Checks that an email address can really receive mail, in two steps:
//  1. DNS: the domain must publish mail servers (MX records).
//  2. SMTP: we connect to that mail server and ask "RCPT TO:<address>" (no mail is sent).
//     Only a clear "no such mailbox" answer (5xx) rejects the address. If the server is
//     unreachable, slow, greylists us, or the host blocks outgoing port 25 (many do), the
//     answer is "unknown" and the address is accepted, because step 1 already passed.

export type EmailCheck = { ok: true; verified: boolean } | { ok: false; reason: "domain" | "mailbox" };

const SMTP_TIMEOUT_MS = 6000;

function isPrivateAddress(ip: string): boolean {
  if (ip.includes(":")) return ip === "::1" || ip.startsWith("fc") || ip.startsWith("fd") || ip.startsWith("fe80");
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/** Talks to one mail server. "yes" = mailbox exists, "no" = clearly does not, "unknown" = can't tell. */
function probeMailbox(host: string, address: string): Promise<"yes" | "no" | "unknown"> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port: 25 });
    let buffer = "";
    let step = 0; // 0 greeting, 1 EHLO, 2 MAIL FROM, 3 RCPT TO
    let done = false;
    const finish = (result: "yes" | "no" | "unknown") => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(SMTP_TIMEOUT_MS, () => finish("unknown"));
    socket.on("error", () => finish("unknown"));
    socket.on("close", () => finish("unknown"));
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      // A reply is complete when its last line is "NNN text" (a "-" after the code means "more lines follow")
      const lines = buffer.split(/\r?\n/).filter(Boolean);
      const last = lines[lines.length - 1];
      if (!last || !/^\d{3}( |$)/.test(last)) return;
      buffer = "";
      const code = Number(last.slice(0, 3));
      if (step === 0) {
        if (code !== 220) return finish("unknown");
        step = 1;
        socket.write("EHLO verify.local\r\n");
      } else if (step === 1) {
        if (code !== 250) return finish("unknown");
        step = 2;
        socket.write("MAIL FROM:<>\r\n");
      } else if (step === 2) {
        if (code !== 250) return finish("unknown");
        step = 3;
        socket.write(`RCPT TO:<${address}>\r\n`);
      } else {
        socket.write("QUIT\r\n");
        if (code === 250 || code === 251) return finish("yes");
        if (code === 550 || code === 551 || code === 553) return finish("no"); // no such user
        finish("unknown"); // 4xx (greylisting, try later), 552, 554 ... can't conclude
      }
    });
  });
}

export async function checkEmailExists(address: string): Promise<EmailCheck> {
  const domain = address.slice(address.lastIndexOf("@") + 1).toLowerCase();

  // 1. Does the domain accept mail at all?
  let hosts: string[] = [];
  try {
    const records = await resolveMx(domain);
    hosts = records.sort((x, y) => x.priority - y.priority).map((r) => r.exchange);
  } catch {
    // No MX: mail can still go to the domain's own address (A record) if it has one
    try {
      await lookup(domain);
      hosts = [domain];
    } catch {
      return { ok: false, reason: "domain" };
    }
  }
  if (!hosts.length) return { ok: false, reason: "domain" };

  // 2. Ask the best mail server whether the mailbox exists.
  const host = hosts[0];
  try {
    const ip = isIP(host) ? host : (await lookup(host)).address;
    if (isPrivateAddress(ip)) return { ok: true, verified: false }; // never connect to internal addresses
    const answer = await probeMailbox(ip, address);
    if (answer === "no") return { ok: false, reason: "mailbox" };
    return { ok: true, verified: answer === "yes" };
  } catch {
    return { ok: true, verified: false };
  }
}
