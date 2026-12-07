// Moves questions between review states. Only approved questions are ever put into a quiz.
//
//   draft ──approve──> approved ──reject──> rejected
//    ▲                                         │
//    └────────── imported again with changes ──┘
export async function setQuestionStatus(database, { status, note = null, ids, source, topic, verifiedOnly, checkedOnly, now = Date.now }) {
  const scope = ['status <> ?'];
  const values = [status];
  const add = (clause, ...params) => { scope.push(clause); values.push(...params); };
  if (ids && !ids.length) return 0;
  if (source) add('source_id = ?', source);
  if (topic) add('topic_id = ?', topic);
  // Only questions whose answer a model confirmed blind, without seeing the key.
  if (verifiedOnly) add(`verification LIKE '%"agreed":true%' AND verification LIKE '%"subjectAgreed":true%'`);
  if (checkedOnly) add(`status = 'draft' AND origin = 'generated' AND near_duplicate_of IS NULL AND verification LIKE '%"confidence":"high"%'`);
  return database.transaction('write', db => db.run(
    `UPDATE questions SET status = ?, review_note = ?, updated_at = ? WHERE ${scope.join(' AND ')}
      ${ids ? `AND id IN (${db.jsonTextList})` : ''}`,
    status, note, now(), ...values, ...(ids ? [JSON.stringify(ids)] : [])));
}
