/** Sample textbook-style pages written for TutorBridge. Used by the demo and the tests. */
export interface SamplePage {
  id: string
  subject: string
  classLevel: string
  text: string
}

export const SAMPLE_PAGES: SamplePage[] = [
  {
    id: 'plants',
    subject: 'Science',
    classLevel: 'Class 7',
    text: `How Plants Make Food

Green plants make their own food. This process is called photosynthesis. It takes place mainly in the leaves.
Leaves contain a green pigment called chlorophyll. Chlorophyll traps the energy of sunlight. Plants take in
carbon dioxide from the air through tiny pores called stomata. Water and minerals are absorbed by the roots
and carried up to the leaves. Using sunlight, the leaves turn carbon dioxide and water into glucose. Oxygen
is released into the air during this process. Some glucose is stored in the plant as starch. Animals and
humans depend on plants for food and oxygen.`,
  },
  {
    id: 'water',
    subject: 'Geography',
    classLevel: 'Class 6',
    text: `The Water Cycle

Water on Earth moves in a never-ending loop called the water cycle. The Sun heats water in oceans, rivers
and lakes. The warm water turns into vapour and rises into the air. This change is called evaporation. High in
the sky, the vapour cools down and forms tiny droplets. This process is called condensation. The droplets
join together to form clouds. When the droplets become heavy, they fall as rain, snow or hail. This is called
precipitation. Rainwater flows into rivers and seeps into the ground as groundwater. In this way, water keeps
moving between the land, the sky and the sea.`,
  },
  {
    id: 'freedom',
    subject: 'History',
    classLevel: 'Class 8',
    text: `The Salt March

In 1930, Mahatma Gandhi started a protest against the British salt law. The law did not allow Indians to
make or sell their own salt. Gandhi and his followers walked from Sabarmati Ashram to the village of Dandi.
The march covered nearly 390 kilometres in 24 days. At Dandi, Gandhi picked up a lump of natural salt from
the seashore. This simple act broke the salt law. Thousands of people across India joined the protest.
The Salt March showed the world the power of peaceful protest.`,
  },
]
