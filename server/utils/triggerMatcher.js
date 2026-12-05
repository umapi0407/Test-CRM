/**
 * Trigger Matcher Utility
 * Supports advanced dynamic matching rules and variable extraction:
 * - exact: Exact equality
 * - contains: Substring inclusion
 * - starts_with: Prefix matching
 * - ends_with: Suffix matching
 * - not_equals: Inverted equality
 * - pattern: Template matching with dynamic {variable} extraction
 */

/**
 * Escapes special regex characters except curly braces used for variables
 */
function escapeRegexExceptVars(str) {
  return str.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
}

/**
 * Converts a pattern containing {variable_name} into an executable RegExp with named capture groups
 * Example: "track {tracking_id}" -> /^track\s+(?<tracking_id>.+)$/i
 */
function compilePatternToRegex(patternStr, caseSensitive = false) {
  if (!patternStr || typeof patternStr !== 'string') return null;

  const trimmed = patternStr.trim();
  const varRegex = /\{([a-zA-Z0-9_]+)\}/g;
  const matches = [...trimmed.matchAll(varRegex)];

  if (matches.length === 0) {
    // If no placeholders, compile as trimmed exact/normalized match
    const escaped = escapeRegexExceptVars(trimmed).replace(/\s+/g, '\\s+');
    return {
      regex: new RegExp(`^${escaped}$`, caseSensitive ? '' : 'i'),
      varNames: []
    };
  }

  const varNames = [];
  let lastIndex = 0;
  let regexPattern = '^';

  matches.forEach((m, idx) => {
    const rawMatch = m[0];
    const varName = m[1];
    varNames.push(varName);

    const matchStart = m.index;
    const literalBefore = trimmed.substring(lastIndex, matchStart);
    if (literalBefore) {
      regexPattern += escapeRegexExceptVars(literalBefore).replace(/\s+/g, '\\s+');
    }

    const isLast = idx === matches.length - 1 && matchStart + rawMatch.length === trimmed.length;
    if (isLast) {
      // Capture remainder to the end of string
      regexPattern += `(?<${varName}>.+)`;
    } else {
      // Non-greedy capture up to the next literal delimiter
      regexPattern += `(?<${varName}>.+?)`;
    }

    lastIndex = matchStart + rawMatch.length;
  });

  const remainingLiteral = trimmed.substring(lastIndex);
  if (remainingLiteral) {
    regexPattern += escapeRegexExceptVars(remainingLiteral).replace(/\s+/g, '\\s+');
  }

  regexPattern += '$';

  try {
    return {
      regex: new RegExp(regexPattern, caseSensitive ? '' : 'i'),
      varNames
    };
  } catch (err) {
    return null;
  }
}

/**
 * Evaluates a single trigger rule against incoming text
 * Returns { matched: boolean, variables: Record<string, string> }
 */
function evaluateTriggerRule(rule, incomingText) {
  if (!rule || !rule.value) return { matched: false, variables: {} };

  const rawInput = (incomingText || '').trim();
  const targetVal = (rule.value || '').trim();
  const isCaseSensitive = Boolean(rule.caseSensitive);

  const input = isCaseSensitive ? rawInput : rawInput.toLowerCase();
  const target = isCaseSensitive ? targetVal : targetVal.toLowerCase();

  const operator = (rule.operator || 'exact').toLowerCase();

  // 1. Dynamic Pattern (or any rule containing {variable} syntax)
  if (operator === 'pattern' || targetVal.includes('{')) {
    const compiled = compilePatternToRegex(targetVal, isCaseSensitive);
    if (compiled && compiled.regex) {
      const match = compiled.regex.exec(rawInput);
      if (match) {
        const variables = {};
        if (match.groups) {
          for (const [k, v] of Object.entries(match.groups)) {
            variables[k] = (v || '').trim();
          }
        }
        return { matched: true, variables };
      }
    }
    return { matched: false, variables: {} };
  }

  // 2. Exact Match
  if (operator === 'exact') {
    return { matched: input === target, variables: {} };
  }

  // 3. Contains
  if (operator === 'contains') {
    return { matched: input.includes(target), variables: {} };
  }

  // 4. Starts With
  if (operator === 'starts_with') {
    const matched = input.startsWith(target);
    return { matched, variables: {} };
  }

  // 5. Ends With
  if (operator === 'ends_with') {
    return { matched: input.endsWith(target), variables: {} };
  }

  // 6. Not Equal
  if (operator === 'not_equals') {
    return { matched: input !== '' && input !== target, variables: {} };
  }

  // Default fallback to exact match
  return { matched: input === target, variables: {} };
}

/**
 * Tests a workflow's trigger rules (or legacy trigger string) against incoming text
 * Returns { matched: boolean, variables: Record<string, string>, matchedRule: Object | null }
 */
function evaluateWorkflowTriggers(workflow, incomingText) {
  if (!workflow || !incomingText) {
    return { matched: false, variables: {}, matchedRule: null };
  }

  // 1. Evaluate explicit triggerRules array if configured
  if (Array.isArray(workflow.triggerRules) && workflow.triggerRules.length > 0) {
    for (const rule of workflow.triggerRules) {
      const result = evaluateTriggerRule(rule, incomingText);
      if (result.matched) {
        return {
          matched: true,
          variables: result.variables,
          matchedRule: rule
        };
      }
    }
    return { matched: false, variables: {}, matchedRule: null };
  }

  // 2. Fallback to legacy comma-separated trigger string
  const legacyTriggers = (workflow.trigger || '')
    .split(',')
    .map(t => t.trim())
    .filter(t => t.length > 0);

  for (const t of legacyTriggers) {
    const rule = {
      operator: t.includes('{') ? 'pattern' : 'exact',
      value: t,
      caseSensitive: false
    };
    const result = evaluateTriggerRule(rule, incomingText);
    if (result.matched) {
      return {
        matched: true,
        variables: result.variables,
        matchedRule: rule
      };
    }
  }

  return { matched: false, variables: {}, matchedRule: null };
}

/**
 * Matches an incoming message against all active workflows for a user
 * Respects priority:
 * 1. Exact Match
 * 2. Dynamic Pattern (with variables)
 * 3. Starts With / Ends With
 * 4. Contains
 * 5. Not Equals
 */
function matchWorkflowTrigger(workflows, incomingText) {
  if (!Array.isArray(workflows) || workflows.length === 0 || !incomingText) {
    return null;
  }

  const rawText = incomingText.trim();
  if (!rawText) return null;

  const matches = [];

  for (const wf of workflows) {
    const evalResult = evaluateWorkflowTriggers(wf, rawText);
    if (evalResult.matched) {
      const op = evalResult.matchedRule?.operator || 'exact';
      let priority = 5;
      if (op === 'exact') priority = 1;
      else if (op === 'pattern') priority = 2;
      else if (op === 'starts_with') priority = 3;
      else if (op === 'ends_with') priority = 3;
      else if (op === 'contains') priority = 4;
      else if (op === 'not_equals') priority = 6;

      matches.push({
        workflow: wf,
        variables: evalResult.variables,
        matchedRule: evalResult.matchedRule,
        priority
      });
    }
  }

  if (matches.length === 0) return null;

  // Sort by priority (1 is highest)
  matches.sort((a, b) => a.priority - b.priority);

  return {
    matchedWorkflow: matches[0].workflow,
    extractedVariables: matches[0].variables,
    matchedRule: matches[0].matchedRule
  };
}

module.exports = {
  compilePatternToRegex,
  evaluateTriggerRule,
  evaluateWorkflowTriggers,
  matchWorkflowTrigger
};

