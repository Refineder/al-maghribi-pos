/**
 * Creates the first administrator account securely.
 *
 * Usage:
 *   ADMIN_USERNAME=admin ADMIN_PASSWORD='...' pnpm seed:admin
 * or run interactively and type the credentials when prompted.
 *
 * Refuses to run if an ADMIN already exists (use the Users page instead).
 */
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { PrismaClient } from "@prisma/client";
import { hash } from "@node-rs/argon2";

const prisma = new PrismaClient();

async function prompt(question: string, hidden = false): Promise<string> {
  const rl = createInterface({ input: stdin, output: stdout });
  if (hidden && stdin.isTTY) {
    // best-effort hidden input
    (rl as any)._writeToOutput = (s: string) => {
      if ((rl as any).line.length === 0 && s.includes(question)) (rl as any).output.write(s);
      else (rl as any).output.write("*");
    };
  }
  const answer = await rl.question(question);
  rl.close();
  return answer.trim();
}

async function main() {
  const existingAdmin = await prisma.user.findFirst({ where: { role: "ADMIN" } });
  if (existingAdmin) {
    console.log(`An ADMIN account already exists (${existingAdmin.username}).`);
    console.log("Manage users from the Settings → Users page instead.");
    return;
  }

  let username = process.env.ADMIN_USERNAME || "";
  let password = process.env.ADMIN_PASSWORD || "";

  if (!username && stdin.isTTY) username = await prompt("Admin username: ");
  if (!/^[a-zA-Z0-9_.-]{3,50}$/.test(username)) {
    throw new Error("Username must be 3-50 chars: letters, digits, _ . - (set ADMIN_USERNAME)");
  }
  if (!password && stdin.isTTY) password = await prompt("Admin password (min 8 chars): ", true);
  if (password.length < 8) throw new Error("Password must be at least 8 characters (set ADMIN_PASSWORD).");

  const name =
    process.env.ADMIN_NAME ||
    (stdin.isTTY ? (await prompt("Display name [Administrator]: ")) || "Administrator" : "Administrator");

  const passwordHash = await hash(password, {
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });

  const user = await prisma.user.create({
    data: { username, name, passwordHash, role: "ADMIN" },
  });
  console.log(`Admin account created: ${user.username} (${user.name})`);
  console.log("Store the password somewhere safe — it is not shown again.");
}

main()
  .catch((e) => {
    console.error(e.message || e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
