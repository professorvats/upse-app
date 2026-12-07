// Moves questions between review states. Only approved questions are ever put into a quiz.
//
//   draft ──approve──> approved ──reject──> rejected
//    ▲                                         │
//    └────────── imported again with changes ──┘
export async function setQuestionStatus(database, { status, note = null, ids, source, topic, verifiedOnly, now = Date.now }) {
  const scope = ['status <> ?'];
  const values = [status];
  const add = (clause, ...params) => { scope.push(clause); values.push(...params); };
  if (ids?.length) add(`id IN (${ids.map(() => '?').join(', ')})`, ...ids);
  if (source) add('source_id = ?', source);
  if (topic) add('topic_id = ?', topic);
  // Only questions whose answer a model confirmed blind, without seeing the key.
  if (verifiedOnly) add(`verification LIKE '%"agreed":true%' AND verification LIKE '%"subjectAgreed":true%'`);
  return database.transaction('write', db => db.run(
    `UPDATE questions SET status = ?, review_note = ?, updated_at = ? WHERE ${scope.join(' AND ')}`, status, note, now(), ...values));
}
