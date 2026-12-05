export const practiceNames = ['Riya', 'Kabir', 'Meera', 'Arjun', 'Diya', 'Aman'];
export const practiceId = name => 'demo-' + name.toLowerCase();
// Personal bests in the same order as the demo players above.
const scores = {
  'indian-polity': [4, 3, 2, 3, 1, 2],
  'indian-geography': [2, 4, 3, 2, 3, 1],
  'indian-parliament': [3, 2, 4, 2, 2, 4],
  'weather-and-climate': [4, 3, 2, 1, 3, 2],
  'national-movement-basics': [3, 2, 4, 3, 3, 2],
  'inflation-and-money': [2, 3, 3, 4, 1, 3],
  'ecology-basics': [4, 4, 3, 2, 2, 2],
  'human-biology-basics': [3, 2, 4, 1, 4, 2],
};

export function withDemoScores(entries, quizIds) {
  const quizzes = quizIds.map(id => scores[id]).filter(Boolean);
  if (!quizzes.length) return entries;
  const demos = practiceNames.map((name, index) => ({
    playerId: practiceId(name), name, isDemo: true,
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
