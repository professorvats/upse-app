import { schoolQuizzes } from './school-maths.js';
// The hand-written starter pack. content.js seeds it into the question bank at startup, and the
// rest of the bank arrives through the content pipeline.
function question(id, prompt, choices, correctOptionId, explanation) {
  return {
    id,
    prompt,
    options: choices.map((text, index) => ({ id: String(index + 1), text })),
    correctOptionId,
    explanation,
  };
}

export const quizzes = [
  {
    id: 'indian-polity',
    title: 'Indian Constitution Basics',
    topicId: 'constitution',
    questions: [
      question('polity-1', 'Which part of the Constitution contains Fundamental Rights?',
        ['Part I', 'Part II', 'Part III', 'Part IV'], '3',
        'Part III contains Fundamental Rights. Part IV contains the Directive Principles.'),
      question('polity-2', 'In which house of Parliament must a Money Bill be introduced?',
        ['Lok Sabha', 'Rajya Sabha', 'Either house', 'A joint sitting'], '1',
        'Article 109 requires a Money Bill to be introduced in the Lok Sabha.'),
      question('polity-3', 'Which article provides the right to move the Supreme Court to enforce Fundamental Rights?',
        ['Article 14', 'Article 19', 'Article 21', 'Article 32'], '4',
        'Article 32 guarantees the right to move the Supreme Court for enforcement of Fundamental Rights.'),
      question('polity-4', 'Who chairs the Rajya Sabha ex officio?',
        ['The President', 'The Vice-President', 'The Prime Minister', 'The Speaker of the Lok Sabha'], '2',
        'The Vice-President is the ex officio Chairman of the Rajya Sabha.'),
    ],
  },
  {
    id: 'indian-geography',
    title: 'Physical Geography of India',
    topicId: 'physical-geography',
    questions: [
      question('geo-1', 'Which body of water does the Narmada flow into?',
        ['Bay of Bengal', 'Arabian Sea', 'Palk Strait', 'Chilika Lake'], '2',
        'The Narmada flows west into the Gulf of Khambhat, an inlet of the Arabian Sea.'),
      question('geo-2', 'Which island group lies in the Arabian Sea?',
        ['Andaman Islands', 'Nicobar Islands', 'Lakshadweep', 'Sriharikota'], '3',
        'Lakshadweep lies in the Arabian Sea off the southwestern coast of India.'),
      question('geo-3', 'Which imaginary line passes through central India?',
        ['Equator', 'Tropic of Capricorn', 'Arctic Circle', 'Tropic of Cancer'], '4',
        'The Tropic of Cancer lies near 23.5° north and crosses central India.'),
      question('geo-4', 'Which coastal range runs along the western edge of the Deccan Plateau?',
        ['Western Ghats', 'Eastern Ghats', 'Aravalli Range', 'Shivalik Hills'], '1',
        'The Western Ghats run roughly parallel to the western coast along the edge of the plateau.'),
    ],
  },
  {
    id: 'indian-parliament',
    title: 'How Parliament Works',
    topicId: 'parliament',
    questions: [
      question('parliament-1', 'Which house can be dissolved?',
        ['Rajya Sabha', 'Lok Sabha', 'Both houses', 'Neither house'], '2',
        'The Lok Sabha can be dissolved. The Rajya Sabha is a continuing house.'),
      question('parliament-2', 'To which house is the Union Council of Ministers collectively responsible?',
        ['Lok Sabha', 'Rajya Sabha', 'Both houses jointly', 'Neither house'], '1',
        'Article 75 makes the Council of Ministers collectively responsible to the Lok Sabha.'),
      question('parliament-3', 'Who normally presides over the Lok Sabha?',
        ['The Vice-President', 'The President', 'The Speaker', 'The Prime Minister'], '3',
        'The Lok Sabha elects its Speaker, who presides over its sittings.'),
      question('parliament-4', 'What fraction of Rajya Sabha members retire approximately every two years?',
        ['One-half', 'One-quarter', 'All members', 'One-third'], '4',
        'Approximately one-third retire every two years under Article 83.'),
    ],
  },
  {
    id: 'weather-and-climate',
    title: 'Weather and Climate Basics',
    topicId: 'climate',
    questions: [
      question('climate-1', 'What does a barometer measure?',
        ['Wind speed', 'Atmospheric pressure', 'Humidity', 'Rainfall'], '2',
        'A barometer measures atmospheric pressure.'),
      question('climate-2', 'What process forms clouds as moist air cools to its dew point?',
        ['Evaporation', 'Melting', 'Condensation', 'Infiltration'], '3',
        'Water vapour condenses into tiny droplets as saturated air cools.'),
      question('climate-3', 'What primarily causes the seasonal reversal of monsoon winds?',
        ['Differential heating of land and sea', 'Tides', 'Earthquakes', 'Volcanic ash'], '1',
        'Land and sea heat at different rates across seasons, helping shift pressure patterns and winds.'),
      question('climate-4', 'Which term describes average weather conditions over many years?',
        ['Humidity', 'Precipitation', 'Forecast', 'Climate'], '4',
        'Climate describes the long-term patterns of weather in an area.'),
    ],
  },
  {
    id: 'national-movement-basics',
    title: 'Indian National Movement',
    topicId: 'national-movement',
    questions: [
      question('history-1', 'Which movement is associated with Gandhi’s 1930 march to Dandi?',
        ['Quit India Movement', 'Civil Disobedience Movement', 'Swadeshi Movement', 'Home Rule Movement'], '2',
        'The Dandi March challenged the colonial salt laws and launched the Civil Disobedience Movement.'),
      question('history-2', 'In which year was the Quit India Movement launched?',
        ['1919', '1920', '1930', '1942'], '4',
        'The Indian National Congress launched the movement in August 1942.'),
      question('history-3', 'In which present-day state is Champaran, where Gandhi led a satyagraha in 1917?',
        ['Bihar', 'Gujarat', 'Odisha', 'Maharashtra'], '1',
        'Champaran is in Bihar. The satyagraha addressed grievances of indigo cultivators.'),
      question('history-4', 'Which 1905 decision gave impetus to the Swadeshi Movement?',
        ['Reversal of the salt duties', 'Abolition of the zamindari system', 'Partition of Bengal', 'Formation of the Constituent Assembly'], '3',
        'The British partition of Bengal in 1905 prompted protests, boycotts and support for Indian-made goods.'),
    ],
  },
  {
    id: 'inflation-and-money',
    title: 'Inflation and Money',
    topicId: 'money-and-banking',
    questions: [
      question('economy-1', 'What does inflation measure?',
        ['A sustained increase in the general price level', 'An increase in one particular price', 'A fall in total employment', 'A rise in the value of money'], '1',
        'Inflation is a rise in the general price level over time.'),
      question('economy-2', 'What does the Consumer Price Index track?',
        ['Stock market returns', 'Prices of a representative basket of consumer goods and services', 'Only export prices', 'The total volume of bank deposits'], '2',
        'The CPI tracks how prices change for a representative consumer basket.'),
      question('economy-3', 'Which institution issues most banknotes in India?',
        ['State Bank of India', 'NITI Aayog', 'Reserve Bank of India', 'Securities and Exchange Board of India'], '3',
        'The RBI issues Indian banknotes other than the one-rupee note, which is issued by the Government of India.'),
      question('economy-4', 'If prices rise while nominal income stays the same, what usually happens to purchasing power?',
        ['It doubles', 'It increases', 'It stays the same', 'It falls'], '4',
        'The same nominal income buys fewer goods and services as prices rise.'),
    ],
  },
  {
    id: 'ecology-basics',
    title: 'Ecosystems and Biodiversity',
    topicId: 'ecology',
    questions: [
      question('environment-1', 'Which organisms typically form the base of a terrestrial food chain?',
        ['Herbivores', 'Carnivores', 'Green plants', 'Detritivores'], '3',
        'Green plants are primary producers. They transform light energy into organic matter.'),
      question('environment-2', 'Which is an example of conserving a species in its natural habitat?',
        ['A seed bank', 'A botanical garden outside the habitat', 'A captive breeding centre', 'A protected area'], '4',
        'In situ conservation protects species in their natural habitats, including through protected areas.'),
      question('environment-3', 'What describes the increasing concentration of a persistent pollutant at higher levels of a food chain?',
        ['Biomagnification', 'Ecological succession', 'Pollination', 'Erosion'], '1',
        'Biomagnification is the increase in concentration as a pollutant moves up trophic levels.'),
      question('environment-4', 'What is a species called if it occurs naturally only in a particular geographic area?',
        ['Invasive', 'Endemic', 'Domesticated', 'Cosmopolitan'], '2',
        'An endemic species is native to and naturally restricted to a defined area.'),
    ],
  },
  {
    id: 'human-biology-basics',
    title: 'Human Biology Basics',
    topicId: 'human-biology',
    questions: [
      question('science-1', 'Which molecule in red blood cells carries most of the oxygen in blood?',
        ['Insulin', 'Haemoglobin', 'Starch', 'Cholesterol'], '2',
        'Haemoglobin binds oxygen in the lungs and releases it in tissues.'),
      question('science-2', 'Which organs filter blood to produce urine?',
        ['Kidneys', 'Lungs', 'Stomach', 'Pancreas'], '1',
        'The kidneys filter blood, regulate water and salts, and excrete wastes in urine.'),
      question('science-3', 'Which cells are primarily responsible for making antibodies following vaccination?',
        ['Red blood cells', 'Platelets', 'Neurons', 'B cells'], '4',
        'Activated B cells can differentiate into plasma cells that secrete antibodies.'),
      question('science-4', 'What is the main function of insulin?',
        ['Transporting oxygen', 'Breaking down fats in the intestine', 'Regulating blood glucose', 'Transmitting sound signals'], '3',
        'Insulin helps cells take up glucose and helps lower blood glucose after a meal.'),
    ],
  },
  ...schoolQuizzes,
];

// A question never leaves the server without its context. A context (a passage, or numbered
// statements) leads the prompt for clients that render one text field, and is also sent on its own.
export function publicQuestion({ id, context, prompt, options, subject, subjectId, topicId, source }, index) {
  const question = { id, number: index + 1, prompt: context ? context + '\n\n' + prompt : prompt, options };
  if (subjectId) Object.assign(question, { subject, subjectId, topicId });
  if (context) Object.assign(question, { context, stem: prompt });
  if (source) question.source = source;
  return question;
}
