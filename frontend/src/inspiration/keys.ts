const LABEL = /\b(?:\w*(?:app|client)[\s_-]*)?(?:id|secret)(?:[\s_-]*key)?\s*(?:[:=]|\s)\s*/gi

/** Sorts a paste that holds both the app id and the secret key, with or without their labels. Null when it doesn't hold exactly two values. */
export function bothKeys(text: string): { id: string; secret: string } | null {
  const [a, b, ...rest] = text.replace(LABEL, ' ').split(/[\s,;]+/).filter(Boolean)
  if (!a || !b || rest.length) return null
  const secretAt = text.search(/secret/i)
  const secretFirst = secretAt >= 0 && secretAt < text.search(/(?:\b|_)id\b/i)
  return secretFirst ? { id: b, secret: a } : { id: a, secret: b }
}
