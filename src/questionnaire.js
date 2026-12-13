export const defaultQuestion = { format: 'text', options: [], example: '', optional: true };

export function currentAnswers(records) {
  const answers = new Map();
  for (const record of records) {
    if (record.type === 'answer' && record.response && !answers.has(record.response.questionId)) {
      answers.set(record.response.questionId, record);
    }
  }
  return answers;
}

export function visibleQuestion(question, questions, answers, visited = new Set()) {
  const rule = question.question?.branch;
  if (!rule) return true;
  if (visited.has(question.id)) return false;
  visited.add(question.id);
  const parent = questions.get(rule.questionId);
  const answer = answers.get(rule.questionId)?.response;
  if (!parent || answer?.state !== 'answered' || answer.questionVersion !== parent.version || !visibleQuestion(parent, questions, answers, visited)) return false;
  if (rule.operator === 'answered') return true;
  return Array.isArray(answer.value) ? answer.value.includes(rule.value) : String(answer.value) === rule.value;
}
