export const isStoryNode = item => item.type === 'beat' || item.type === 'comedy';

export function storyNodes(records) {
  return records.filter(isStoryNode).toSorted((a, b) => (a.story?.order ?? Infinity) - (b.story?.order ?? Infinity) ||
    a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

export function inspectStory(records, { partial = false } = {}) {
  const nodes = storyNodes(records);
  const byId = new Map(nodes.map(node => [node.id, node]));
  const links = records.filter(item => item.storyLink && item.storyLink.active !== false).map(item => item.storyLink);
  const validLinks = links.filter(item => byId.has(item.fromId) && byId.has(item.toId));
  const findings = [];
  for (const link of validLinks) {
    const before = byId.get(link.fromId);
    const after = byId.get(link.toId);
    if (before.story?.order != null && after.story?.order != null && before.story.order >= after.story.order) {
      findings.push({ type: 'Order', ids: [before.id, after.id], text: `${after.title} is ordered before or alongside ${before.title}, its earlier beat.` });
    }
  }
  if (partial) return findings;
  const positions = Map.groupBy(nodes.filter(item => item.type === 'beat' && item.story?.order != null), item => item.story.order);
  for (const [order, group] of positions) {
    if (group.length > 1) findings.push({ type: 'Shared position', ids: group.map(item => item.id),
      text: `Position ${order} is shared by ${group.map(item => item.title).join(', ')}.` });
  }
  for (const node of nodes) {
    if (node.story?.role === 'Setup' && !validLinks.some(link => link.kind === 'Setup and payoff' && link.fromId === node.id)) {
      findings.push({ type: 'Open setup', ids: [node.id], text: `Choose where “${node.title}” pays off, or reconsider its role.` });
    }
    if (['Payoff', 'Callback'].includes(node.story?.role) && !validLinks.some(link =>
      link.toId === node.id && ['Setup and payoff', 'Callback'].includes(link.kind))) {
      findings.push({ type: 'Unlinked payoff', ids: [node.id], text: `Link “${node.title}” to the moment it builds on.` });
    }
  }
  for (const record of records.filter(item => item.runningJoke && item.runningJoke.active !== false)) {
    const occurrences = record.runningJoke.occurrenceIds.filter(id => byId.has(id));
    if (occurrences.length < 2) findings.push({ type: 'Recurrence', ids: occurrences,
      text: `“${record.title}” has fewer than two linked occurrences.` });
  }
  return findings;
}
