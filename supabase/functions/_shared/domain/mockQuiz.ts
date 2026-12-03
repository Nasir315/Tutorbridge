import { normaliseText } from './normalise.ts'
import { classifyInput, experimentBlocked, safeExperiment, type HomeExperiment } from './safety.ts'
import type { Difficulty, GenOptions, QuizDraft, QuizQuestion, QuestionType } from './types.ts'
import { validateQuestion } from './validateQuiz.ts'

const STOP = new Set([
  'the', 'a', 'an', 'and', 'or', 'to', 'of', 'in', 'on', 'for', 'with', 'is', 'are', 'was', 'were',
  'this', 'that', 'their', 'from', 'into', 'than', 'then', 'they', 'it', 'its', 'as', 'by', 'at', 'be',
  'can', 'will', 'your', 'page', 'says',
])

const DISTRACTORS = ['table', 'monday', 'purple', 'circle', 'basket', 'winter', 'pencil', 'garden']
const TYPE_CYCLE: QuestionType[] = ['mcq', 'true_false', 'fill_blank', 'short']

export function pageSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((part) => part.trim())
    .filter((part) => part.split(/\s+/).length >= 8)
}

function contentWords(sentence: string): string[] {
  return sentence
    .replace(/[.!?,]/g, '')
    .split(/\s+/)
    .filter((word) => {
      if (STOP.has(word.toLowerCase())) return false
      if (/[^\u0000-\u007f]/.test(word)) return [...word].length >= 2 && [...word].length <= 24
      return word.length >= 4 && word.length <= 14
    })
}

function explanation(language: 'en' | 'kn'): string {
  if (language === 'kn') return 'ಪುಟ ಇದನ್ನೇ ಹೇಳುತ್ತದೆ. ಹಳದಿ ಸಾಲನ್ನು ನೋಡಿ.'
  return 'The page says this. Look at the highlighted line.'
}

function linePrompt(language: 'en' | 'kn', english: string, kannada: string, sentence: string): string {
  return language === 'kn' ? `${kannada} ${sentence}` : `${english} ${sentence}`
}

function distractorsFor(sentence: string): string[] {
  const lower = sentence.toLowerCase()
  return DISTRACTORS.filter((word) => !lower.includes(word))
}

export function buildQuestion(
  sentence: string,
  type: QuestionType,
  difficulty: Difficulty,
  topic: string,
  word: string,
  variant: number,
  language: 'en' | 'kn' = 'en',
): QuizQuestion | null {
  if (!normaliseText(sentence).includes(normaliseText(word))) return null
  if (type === 'true_false') {
    if (variant % 2 === 1) {
      const fake = distractorsFor(sentence)[0]
      if (!fake) return null
      const changed = sentence.replace(word, fake)
      if (changed === sentence) return null
      return {
        type,
        prompt: linePrompt(language, 'Is this line on the page?', 'ಈ ಸಾಲು ಪುಟದಲ್ಲಿದೆಯೇ?', changed),
        options: ['True', 'False'],
        answer: 'False',
        explanation: explanation(language),
        source_quote: sentence,
        topic,
        difficulty,
      }
    }
    return {
      type,
      prompt: linePrompt(language, 'Is this line on the page?', 'ಈ ಸಾಲು ಪುಟದಲ್ಲಿದೆಯೇ?', sentence),
      options: ['True', 'False'],
      answer: 'True',
      explanation: explanation(language),
      source_quote: sentence,
      topic,
      difficulty,
    }
  }
  if (type === 'mcq') {
    const extras = distractorsFor(sentence).slice(0, 3)
    if (extras.length < 3) return null
    const options = [word, ...extras]
    const shift = variant % 4
    const rotated = options.map((_, index) => options[(index + shift) % 4]!)
    return {
      type,
      prompt: linePrompt(language, 'Which word fills this gap?', 'ಯಾವ ಪದ ಖಾಲಿ ಜಾಗಕ್ಕೆ ಬರುತ್ತದೆ?', sentence.replace(word, '____')),
      options: rotated,
      answer: word,
      explanation: explanation(language),
      source_quote: sentence,
      topic,
      difficulty,
    }
  }
  if (type === 'fill_blank') {
    return {
      type,
      prompt: linePrompt(language, 'Fill the gap.', 'ಖಾಲಿ ಜಾಗ ತುಂಬಿ.', sentence.replace(word, '____')),
      options: [],
      answer: word,
      explanation: explanation(language),
      source_quote: sentence,
      topic,
      difficulty,
    }
  }
  return {
    type: 'short',
    prompt: linePrompt(language, 'Type the missing word.', 'ಕಾಣೆಯಾದ ಪದವನ್ನು ಬರೆಯಿರಿ.', sentence.replace(word, '____')),
    options: [],
    answer: word,
    explanation: explanation(language),
    source_quote: sentence,
    topic,
    difficulty,
  }
}

export function assembleQuiz(text: string, options: GenOptions): { draft: QuizDraft; dropped: number } {
  const sentences = pageSentences(text)
  const topic = options.subject.slice(0, 40) || 'Page'
  const questions: QuizQuestion[] = []
  let dropped = 0
  for (let round = 0; round < 3 && questions.length < options.count; round += 1) {
    sentences.forEach((sentence, sentenceIndex) => {
      if (questions.length >= options.count) return
      const words = contentWords(sentence)
      const type = TYPE_CYCLE[(sentenceIndex + round) % TYPE_CYCLE.length]!
      const word = words[round] ?? words[0]
      if (!word) {
        dropped += 1
        return
      }
      let made = buildQuestion(sentence, type, options.difficulty, topic, word, round, options.language)
      if (!made || validateQuestion(made, text, options.classLevel)) {
        const alternate = words[round + 1]
        made = alternate ? buildQuestion(sentence, type, options.difficulty, topic, alternate, round + 1, options.language) : null
      }
      if (!made || validateQuestion(made, text, options.classLevel)) {
        dropped += 1
        return
      }
      if (questions.some((question) => question.prompt === made.prompt)) {
        dropped += 1
        return
      }
      questions.push(made)
    })
  }
  return { draft: { questions }, dropped }
}

export function simplifyExplanation(explanation: string, language: 'en' | 'kn', term: string): string {
  const first = explanation.split(/(?<=[.!?])\s+/)[0] ?? explanation
  const short = first.split(/\s+/).slice(0, 8).join(' ')
  const line = /[.!?]$/.test(short) ? short : `${short}.`
  const safeTerm = term.trim() || 'word'
  if (language === 'kn') return `ಸರಳವಾಗಿ: ${line} (${safeTerm})`
  return line
}

export function answerWhy(question: string, language: 'en' | 'kn'): {
  kind: 'ok' | 'self_harm' | 'blocked' | 'personal'
  answer: string
  experiment: HomeExperiment | null
} {
  const kind = classifyInput(question)
  if (kind !== 'ok') return { kind, answer: '', experiment: null }
  if (experimentBlocked(question)) {
    return {
      kind: 'ok',
      answer: 'I will not suggest that. No fire, no chemicals, no mains electricity, and no sharp tools.',
      experiment: null,
    }
  }
  const termMatch = question.match(/[A-Za-z]{6,}/)
  const term = termMatch?.[0] ?? 'school topic'
  const english = `Here is a short idea to check with your mentor. It stays close to a school topic (${term}).`
  return {
    kind: 'ok',
    answer: language === 'kn' ? `ಸರಳವಾಗಿ: ${english}` : english,
    experiment: safeExperiment(question),
  }
}
