const names = ['Riya', 'Kabir', 'Meera', 'Arjun'];
// Personal bests in the same order as the demo players above.
const scores = {
  'indian-polity': [4, 3, 2, 3],
  'indian-geography': [2, 4, 3, 2],
  'indian-parliament': [3, 2, 4, 2],
  'weather-and-climate': [4, 3, 2, 1],
  'national-movement-basics': [3, 2, 4, 3],
  'inflation-and-money': [2, 3, 3, 4],
  'ecology-basics': [4, 4, 3, 2],
  'human-biology-basics': [3, 2, 4, 1],
};

export function withDemoScores(entries, quizIds) {
  const quizzes = quizIds.map(id => scores[id]).filter(Boolean);
  if (!quizzes.length) return entries;
  const demos = names.map((name, index) => ({
    playerId: 'demo-' + name.toLowerCase(), name, isDemo: true,
    quizzesCompleted: quizzes.length, score: quizzes.reduce((sum, quiz) => sum + quiz[index], 0),
  }));
  const sorted = [...entries, ...demos].sort((a, b) =>
    b.score - a.score || a.name.localeCompare(b.name) || a.playerId.localeCompare(b.playerId));
  let rank = 0;
  return sorted.slice(0, 50).map((entry, index) => {
    if (!index || entry.score !== sorted[index - 1].score) rank = index + 1;
    return { ...entry, rank };
  });
}
