import { AppError, discoveryResult, parse, result } from './domain.js';
import { compilePrompt } from './methodology.js';

function passes(scope, operation) {
  if (scope.kind === 'session') {
    return scope.pillars.map(primaryPillar => ({ primaryPillar, secondaryPillars: [] }));
  }
  if (['project', 'candidate'].includes(scope.kind) && operation !== 'discover') {
    return [{ primaryPillar: scope.primaryPillar, secondaryPillars: scope.secondaryPillars }];
  }
  throw new AppError(400, 'Choose a discovery session, candidate or project for this operation.');
}

function compiledPasses(store, input) {
  const scope = store.get(input.scopeId);
  const routes = passes(scope, input.operation);
  return routes.map(pillar => {
    try {
      return compilePrompt(store, { ...input, scope, ...pillar });
    } catch (error) {
      if (routes.length === 1 || !(error instanceof AppError) || error.status !== 422) throw error;
      return { primaryPillar: pillar.primaryPillar, error: error.message };
    }
  });
}

export function preview(store, input) {
  return compiledPasses(store, input).map(pass => pass.trace || pass);
}

function parseCompletion(completion, operation) {
  if (!completion.text || (completion.finish && completion.finish !== 'stop')) {
    throw new AppError(502, 'The model response was incomplete. No proposals were applied.');
  }
  try {
    return parse(operation === 'discover' ? discoveryResult : result, JSON.parse(completion.text));
  } catch {
    throw new AppError(502, 'The model did not return a valid structured response.');
  }
}

export async function runCreative(store, provider, input, signal) {
  if (!provider) throw new AppError(503, 'Configure a model provider to run AI tools. Manual workspaces are available.');
  const compiled = compiledPasses(store, input);
  const completed = [];
  for (const pass of compiled) {
    if (pass.error) {
      completed.push({ pillar: pass.primaryPillar, error: pass.error });
      continue;
    }
    const runId = store.beginRun(input.scopeId, input.operation, {
      ...pass.trace, model: provider.model, provider: provider.kind, request: input.request
    });
    try {
      signal.throwIfAborted();
      const completion = await provider.complete(pass.messages, signal);
      const output = parseCompletion(completion, input.operation);
      signal.throwIfAborted();
      const details = store.transaction(() => {
        let saved;
        if (input.operation === 'discover') {
          const candidates = output.candidates.map(candidate => {
            const sourceIds = candidate.sourceIds.filter(id => pass.sourceIds.includes(id));
            return store.create('candidate', input.scopeId, {
              ...candidate, runId, primaryPillar: pass.trace.primaryPillar, sourceIds,
              evidenceStatus: sourceIds.length ? 'has source leads' : 'unverified'
            });
          });
          saved = candidates.map(candidate => candidate.id);
        } else {
          const reviews = new Map(pass.retrospectives.map(review => [review.id, review.version]));
          saved = output.suggestions.filter(item => (item.type !== 'candidate-review' || pass.screening) &&
            (item.type !== 'memory-lesson' || reviews.has(item.retrospectiveId))).map(suggestion => {
            let screening;
            if (suggestion.type === 'candidate-review') {
              const cited = new Set(suggestion.review.evidenceIds);
              const evidenceVersions = pass.screening.evidenceVersions.filter(item => cited.has(item.id));
              screening = { ...pass.screening, ...suggestion.review, evidenceVersions,
                evidenceIds: evidenceVersions.map(item => item.id) };
            }
            return store.create('suggestion', input.scopeId, {
              ...suggestion, runId, screening,
              ...(suggestion.type === 'memory-lesson' ? { lesson: {
                projectId: input.scopeId, retrospectiveId: suggestion.retrospectiveId,
                retrospectiveVersion: reviews.get(suggestion.retrospectiveId), runId
              } } : {}),
              ...(suggestion.type === 'script' && pass.scriptPatch ? {
                scriptPatch: pass.scriptPatch, targetId: pass.scriptPatch.artifactId
              } : {})
            }).id;
          });
        }
        const result = { summary: output.summary, uncertainties: output.uncertainties, records: saved, usage: completion.usage };
        store.finishRun(runId, 'completed', result);
        return result;
      });
      completed.push({ runId, pillar: pass.trace.primaryPillar, ...details });
    } catch (error) {
      store.finishRun(runId, signal.aborted ? 'cancelled' : 'failed', {
        message: signal.aborted ? 'Cancelled by the creator.' : (error instanceof AppError ? error.message : 'Model request failed.')
      });
      if (signal.aborted) throw signal.reason;
      const message = error instanceof AppError ? error.message : 'Model request failed. Check provider configuration and retry.';
      if (!completed.length && compiled.length === 1) throw new AppError(error.status || 502, message);
      completed.push({ runId, pillar: pass.trace.primaryPillar, error: message });
    }
  }
  return completed;
}
