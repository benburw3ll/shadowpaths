// A tag in words where only its slug is at hand: "rail-bed" is "Rail bed".
export function tagWords(slug: string): string {
  const words = slug.replaceAll('-', ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}
