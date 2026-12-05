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
    subject: 'Polity',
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
    subject: 'Geography',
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
];

export function quizSummary({ id, title, subject, questions }) {
  return { id, title, subject, questionCount: questions.length };
}

export function publicQuestion({ id, prompt, options }, index) {
  return { id, number: index + 1, prompt, options };
}
