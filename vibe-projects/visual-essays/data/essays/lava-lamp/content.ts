import type { EssaySection } from '../types'
import { block, blocks } from './blocks'

/** One Spam Zine–style paragraph per block (skip empty splits). */
function prose(...indices: number[]): EssaySection[] {
  return indices
    .filter((i) => block(i).length > 0)
    .map((i) => ({ type: 'prose' as const, text: block(i) }))
}

const pullQuote = (i: number): EssaySection => ({ type: 'pullQuote', text: block(i) })
const spacing = (glyph = '·'): EssaySection => ({ type: 'spacing', glyph })

export const lavaLampSections: EssaySection[] = [
  ...prose(0, 1, 2),
  ...prose(4),
  ...prose(6),
  ...prose(7, 8, 9, 10, 11, 12, 13, 14, 15),
  ...prose(16, 17, 18, 19),
  pullQuote(20),
  ...prose(21, 22),
  {
    type: 'interactive',
    moduleId: 'lava-lamp',
    modes: ['visual', 'text'],
    intro: 'Two readings of the same goo — visual wax or text as material.',
    config: { textBlockStart: 6, textBlockEnd: 20 },
  },
  {
    type: 'structuredText',
    variant: 'faq',
    text: blocks(23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 34),
  },
  ...prose(35, 36, 37, 38, 39, 40, 41, 42),
  {
    type: 'structuredText',
    variant: 'forum',
    text: blocks(43, 44, 45, 47, 48, 49, 51, 52, 53, 55, 56, 57, 58, 60, 61, 62),
  },
  ...prose(63, 64, 65, 66),
  {
    type: 'structuredText',
    variant: 'faq',
    text: blocks(67, 68, 69),
  },
  {
    type: 'structuredText',
    variant: 'twoColumn',
    text: blocks(70, 71, 72, 73),
  },
  ...prose(74, 75),
  ...prose(76),
  ...prose(77, 78, 79, 80, 81),
  {
    type: 'structuredText',
    variant: 'patent',
    text: blocks(82, 83),
  },
  ...prose(84, 85, 86, 87, 88, 89, 90),
  {
    type: 'structuredText',
    variant: 'faq',
    text: blocks(91, 92, 93),
  },
  ...prose(94, 95, 96),
  pullQuote(97),
  spacing(' '),
  ...prose(99, 100, 101, 102),
  spacing(' '),
  ...prose(103, 104),
  ...prose(105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115),
  spacing('·'),
  ...prose(119),
  spacing('·'),
  ...prose(120, 121),
  spacing('·'),
  spacing('·'),
  ...prose(124),
  spacing('·'),
  spacing('·'),
  ...prose(126),
  spacing('·'),
  ...prose(127, 128),
  ...prose(129),
]
