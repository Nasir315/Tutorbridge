/**
 * Textbook-style paragraphs for Classes 6-10, written for TutorBridge tests (not copied from any book).
 * `expected` lists words a teacher would be happy to see blanked. `never` lists words that must never be blanked.
 */
export interface Paragraph {
  id: string
  subject: string
  classLevel: number
  text: string
  /** At least `mustHit` of these should be blanks. */
  expected: string[]
  mustHit: number
}

export const PARAGRAPHS: Paragraph[] = [
  {
    id: 'photosynthesis-one-line',
    subject: 'Science',
    classLevel: 7,
    text: "Photosynthesis is an important process in a plant's life cycle.",
    expected: ['photosynthesis'],
    mustHit: 1,
  },
  {
    id: 'cell',
    subject: 'Science',
    classLevel: 8,
    text: `All living things are made up of cells. The cell is the basic unit of life. A cell is surrounded by a thin layer called the cell membrane. The jelly-like substance inside the cell is called cytoplasm. The nucleus controls all the activities of the cell. Plant cells also have a thick cell wall made of cellulose. Green plant cells contain chloroplasts, which help them make food.`,
    expected: ['cell', 'membrane', 'cytoplasm', 'nucleus', 'cellulose', 'chloroplasts', 'unit'],
    mustHit: 4,
  },
  {
    id: 'acids',
    subject: 'Science',
    classLevel: 7,
    text: `Substances that taste sour are called acids. Lemon juice contains citric acid. Substances that taste bitter and feel soapy are called bases. Litmus is a natural indicator made from lichens. Blue litmus paper turns red in an acid. Red litmus paper turns blue in a base. When an acid reacts with a base, salt and water are formed. This reaction is called neutralisation.`,
    expected: ['acids', 'bases', 'litmus', 'indicator', 'lichens', 'neutralisation', 'citric', 'salt'],
    mustHit: 4,
  },
  {
    id: 'electricity',
    subject: 'Science',
    classLevel: 10,
    text: `Electric current is the rate of flow of electric charge. The SI unit of electric current is the ampere. Current is measured with an instrument called an ammeter. The potential difference between two points is measured in volts. Ohm's law states that the current through a conductor is directly proportional to the potential difference across it. The resistance of a conductor depends on its length, its area of cross-section and its material.`,
    expected: ['ampere', 'ammeter', 'volts', 'conductor', 'resistance', 'current', 'charge'],
    mustHit: 4,
  },
  {
    id: 'mauryas',
    subject: 'Social Science',
    classLevel: 6,
    text: `The Mauryan Empire was founded by Chandragupta Maurya more than 2300 years ago. Chanakya, also known as Kautilya, was his minister. His ideas were written in a book called the Arthashastra. Ashoka was the most famous ruler of the Mauryan dynasty. After the war in Kalinga, Ashoka gave up fighting and followed the teachings of the Buddha. He spread his message of dhamma through inscriptions on rocks and pillars.`,
    expected: ['chandragupta', 'kautilya', 'arthashastra', 'ashoka', 'kalinga', 'dhamma', 'inscriptions', 'buddha', 'mauryan', 'chanakya', 'maurya'],
    mustHit: 4,
  },
  {
    id: 'constitution',
    subject: 'Social Science',
    classLevel: 8,
    text: `The Constitution of India came into effect on 26 January 1950. Dr B. R. Ambedkar was the chairman of the Drafting Committee. The Constitution makes India a secular country, which means the State does not favour any one religion. Fundamental Rights protect citizens against the misuse of power by the State. The Right to Equality says that all persons are equal before the law. India has a parliamentary form of government.`,
    expected: ['constitution', 'ambedkar', 'secular', 'equality', 'parliamentary', 'committee', '1950', 'drafting', 'rights', 'fundamental'],
    mustHit: 4,
  },
  {
    id: 'soil',
    subject: 'Geography',
    classLevel: 7,
    text: `Soil is formed when rocks break down over a very long time. This breaking down of rocks is called weathering. The top layer of soil is called topsoil, and it is rich in humus. Humus is made from dead and decaying plants and animals. Black soil is good for growing cotton. Strong winds and running water can carry away the topsoil. This loss of soil is known as soil erosion.`,
    expected: ['weathering', 'topsoil', 'humus', 'cotton', 'erosion', 'soil', 'rocks'],
    mustHit: 4,
  },
  {
    id: 'maths-facts',
    subject: 'Maths',
    classLevel: 6,
    text: `A polygon with three sides is called a triangle. A quadrilateral has four sides and four angles. The sum of the angles of a triangle is 180 degrees. An angle of exactly 90 degrees is called a right angle. A number that has only two factors, 1 and itself, is called a prime number. The perimeter of a shape is the total length of its boundary.`,
    expected: ['triangle', 'quadrilateral', '180', 'right', 'prime', 'perimeter', 'polygon', '90', 'boundary', 'factors', 'angles', 'sum'],
    mustHit: 4,
  },
]

/** Words that must never be the answer to a blank. */
export const NEVER_BLANK = ['on', 'as', 'the', 'is', 'are', 'was', 'were', 'an', 'a', 'in', 'of', 'to', 'and', 'it', 'its', 'this', 'that', 'which', 'with', 'by', 'from', 'into', 'called', 'known', 'also', 'has', 'have', 'made', 'make', 'important', 'very', 'many', 'some', 'they', 'their', 'there', 'when', 'gives', 'helps', 'does', 'more', 'most', 'all', 'only', 'exactly', 'nearly', 'long', 'time']
