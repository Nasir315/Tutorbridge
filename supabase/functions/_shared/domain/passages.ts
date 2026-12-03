/** Original practice pages. They are not copied from a published textbook. */

export const PLANT_PAGE = `Plants take in water through their roots. The water moves up the stem to the leaves. Leaves use sunlight, water, and air to make food. This making of food is called photosynthesis. Tiny openings on the leaf let air in. They are called stomata. Extra water can leave the plant as water vapour. That loss of water is called transpiration. A plant that gets no water will wilt. Its stem becomes soft and the leaves droop.`

export const FRACTION_PAGE = `A fraction names part of a whole. The bottom number tells how many equal parts the whole has. The top number tells how many of those parts you have. One half means one of two equal parts. Two quarters make one half when the parts are equal. A fraction bar means you divide the top by the bottom. Equal parts must be the same size. If the parts are not equal, it is not a fair fraction.`

export const GARDEN_PAGE = `The school garden is a quiet place behind the hall. Students water the plants every morning before class. They pull weeds with their hands and leave the roots in a bucket. A notebook on the bench lists what they planted. Marigolds grow near the gate and beans climb a pole. At the end of the week the class writes what changed. No one picks a flower unless the teacher says yes.`

/** Original Kannada practice page. It is a draft for a Kannada speaker to review. */
export const KANNADA_PAGE = `ಸಸ್ಯಗಳು ತಮ್ಮ ಬೇರುಗಳ ಮೂಲಕ ಮಣ್ಣಿನಿಂದ ನೀರನ್ನು ನಿಧಾನವಾಗಿ ಹೀರುತ್ತವೆ. ಆ ನೀರು ಕಾಂಡದ ಒಳಗೆ ಮೇಲಕ್ಕೆ ಹೋಗಿ ಎಲೆಗಳನ್ನು ತಲುಪುತ್ತದೆ. ಎಲೆಗಳು ಬೆಳಕು ನೀರು ಮತ್ತು ಗಾಳಿಯನ್ನು ಉಪಯೋಗಿಸಿ ಆಹಾರವನ್ನು ತಯಾರಿಸುತ್ತವೆ. ಎಲೆಯ ಮೇಲಿನ ಸಣ್ಣ ರಂಧ್ರಗಳ ಮೂಲಕ ಗಾಳಿ ಒಳಗೆ ಬರುತ್ತದೆ. ಹೆಚ್ಚಾದ ನೀರು ಆವಿಯ ರೂಪದಲ್ಲಿ ಸಸ್ಯದಿಂದ ಹೊರಗೆ ಹೋಗುತ್ತದೆ. ನೀರು ಸಿಗದಿದ್ದರೆ ಸಸ್ಯದ ಕಾಂಡ ಮೆತ್ತಗಾಗಿ ಎಲೆಗಳು ಕೆಳಗೆ ಜೋತು ಬೀಳುತ್ತವೆ.`

export const PRACTICE_PAGES = [
  { id: 'plants', title: 'How a plant drinks', subject: 'Science', classLevel: 8, language: 'en' as const, text: PLANT_PAGE },
  { id: 'fractions', title: 'What a fraction means', subject: 'Maths', classLevel: 8, language: 'en' as const, text: FRACTION_PAGE },
  { id: 'kannada-plants', title: 'ಸಸ್ಯ ಮತ್ತು ನೀರು', subject: 'Science', classLevel: 8, language: 'kn' as const, text: KANNADA_PAGE },
] as const
