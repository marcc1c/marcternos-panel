import type { Messages } from "./messages"

export type MessageParams = Record<string, string | number>

export function getMessage(
  messages: Messages,
  key: string
): string | undefined {
  const parts = key.split(".")
  let current: unknown = messages

  for (const part of parts) {
    if (!current || typeof current !== "object" || !(part in current)) {
      return undefined
    }
    current = (current as Record<string, unknown>)[part]
  }

  return typeof current === "string" ? current : undefined
}

export function translate(
  messages: Messages,
  key: string,
  params?: MessageParams
): string {
  const template = getMessage(messages, key) ?? key
  if (!params) {
    return template
  }

  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    if (params[name] === undefined) {
      return match
    }
    return String(params[name])
  })
}
