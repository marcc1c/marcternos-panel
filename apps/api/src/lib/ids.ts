import { customAlphabet } from "nanoid"

const alphabet = "0123456789abcdefghijklmnopqrstuvwxyz"
const nano = customAlphabet(alphabet, 16)

/** Build a prefixed opaque id (e.g. usr_ / inst_). */
export function createId(
  prefix: "usr" | "inst" | "grant" | "sess" | "acc" | "ver" | "aud" | "bk" | "memb"
): string {
  return `${prefix}_${nano()}`
}
