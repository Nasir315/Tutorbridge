import { masteryLabel, masteryPlain } from './mastery.ts'

export interface TopicStat {
  name: string
  correctFlags: boolean[]
}

export interface MistakeSnippet {
  prompt: string
  topic: string
}

/** Plain sentences a mentor can say. Computed from answers. Not an AI rewrite. */
export function talkingPoints(displayName: string, topics: TopicStat[], mistakes: MistakeSnippet[]): string[] {
  const lines: string[] = []
  const weak = topics.filter((topic) => masteryLabel(topic.correctFlags) === 'weak')
  const learning = topics.filter((topic) => masteryLabel(topic.correctFlags) === 'still_learning')
  if (weak.length === 0 && mistakes.length === 0) {
    lines.push(`${displayName} has no weak topic yet. Ask them to explain one page in their own words.`)
  }
  for (const topic of weak) {
    lines.push(`${displayName}: ${topic.name}. ${masteryPlain(topic.correctFlags)}`)
    lines.push(`Ask ${displayName} to point at the sentence on the page, then say it without looking.`)
  }
  for (const topic of learning.slice(0, 2)) {
    lines.push(`${displayName} is still learning ${topic.name}. ${masteryPlain(topic.correctFlags)}`)
  }
  for (const mistake of mistakes.slice(0, 3)) {
    lines.push(`One miss on ${mistake.topic}: "${mistake.prompt}" Ask what the page said, not what they guessed.`)
  }
  return lines.slice(0, 6)
}
