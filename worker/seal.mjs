// Run only in a trusted terminal. stdout contains the sealed secret for the Worker.
import { randomBytes, createCipheriv } from "node:crypto";
import { writeFileSync } from "node:fs";
const token = process.env.OPENAI_API_KEY;
if (!token || !process.argv[2]) throw new Error("Supply OPENAI_API_KEY and a new private code file path");
const key = randomBytes(32);
const iv = randomBytes(12);
const cipher = createCipheriv("aes-256-gcm", key, iv);
const sealed = Buffer.concat([iv, cipher.update(token, "utf8"), cipher.final(), cipher.getAuthTag()]);
writeFileSync(process.argv[2], key.toString("base64url") + "\n", { flag: "wx", mode: 0o600 });
process.stdout.write(sealed.toString("base64"));
