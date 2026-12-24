export const thanksLabel = (count: number): string => {
  if (count === 0) return 'Be the first to thank'
  if (count === 1) return 'Thanked once'
  return `Thanked ${count} times`
}
