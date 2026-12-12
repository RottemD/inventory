/** מסיר גרש/מרכאות לסוגיהם ומאחד רווחים */
export const normalize = (s: string) =>
  s
    .replace(/['"`´׳״‘’“”]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

/** כל מילה בחיפוש צריכה להופיע (גם חלקית) בשם */
export function matches(name: string, query: string): boolean {
  const n = normalize(name)
  return normalize(query)
    .split(' ')
    .every((word) => n.includes(word))
}
