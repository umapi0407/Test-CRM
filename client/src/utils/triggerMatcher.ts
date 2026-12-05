import type { TriggerRule } from '../modules/workflows/types';

export interface TriggerMatchResult {
  matched: boolean;
  variables: Record<string, string>;
  matchedRule?: TriggerRule | null;
}

function escapeRegexExceptVars(str: string): string {
  return str.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
}

export function compilePatternToRegex(patternStr: string, caseSensitive: boolean = false) {
  if (!patternStr || typeof patternStr !== 'string') return null;

  const trimmed = patternStr.trim();
  const varRegex = /\{([a-zA-Z0-9_]+)\}/g;
  const matches = [...trimmed.matchAll(varRegex)];

  if (matches.length === 0) {
    const escaped = escapeRegexExceptVars(trimmed).replace(/\s+/g, '\\s+');
    return {
      regex: new RegExp(`^${escaped}$`, caseSensitive ? '' : 'i'),
      varNames: []
    };
  }

  const varNames: string[] = [];
  let lastIndex = 0;
  let regexPattern = '^';

  matches.forEach((m, idx) => {
    const rawMatch = m[0];
    const varName = m[1];
    varNames.push(varName);

    const matchStart = m.index ?? 0;
    const literalBefore = trimmed.substring(lastIndex, matchStart);
    if (literalBefore) {
      regexPattern += escapeRegexExceptVars(literalBefore).replace(/\s+/g, '\\s+');
    }

    const isLast = idx === matches.length - 1 && matchStart + rawMatch.length === trimmed.length;
    if (isLast) {
      regexPattern += `(?<${varName}>.+)`;
    } else {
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

export function evaluateTriggerRule(rule: TriggerRule, incomingText: string): TriggerMatchResult {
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
        const variables: Record<string, string> = {};
        if (match.groups) {
          for (const [k, v] of Object.entries(match.groups)) {
            variables[k] = (v || '').trim();
          }
        }
        return { matched: true, variables, matchedRule: rule };
      }
    }
    return { matched: false, variables: {} };
  }

  // 2. Exact Match
  if (operator === 'exact') {
    return { matched: input === target, variables: {}, matchedRule: input === target ? rule : null };
  }

  // 3. Contains
  if (operator === 'contains') {
    const matched = input.includes(target);
    return { matched, variables: {}, matchedRule: matched ? rule : null };
  }

  // 4. Starts With
  if (operator === 'starts_with') {
    const matched = input.startsWith(target);
    return { matched, variables: {}, matchedRule: matched ? rule : null };
  }

  // 5. Ends With
  if (operator === 'ends_with') {
    const matched = input.endsWith(target);
    return { matched, variables: {}, matchedRule: matched ? rule : null };
  }

  // 6. Not Equal
  if (operator === 'not_equals') {
    const matched = input !== '' && input !== target;
    return { matched, variables: {}, matchedRule: matched ? rule : null };
  }

  return { matched: input === target, variables: {}, matchedRule: input === target ? rule : null };
}

export function evaluateMultipleTriggerRules(rules: TriggerRule[], incomingText: string): TriggerMatchResult {
  if (!rules || rules.length === 0 || !incomingText) {
    return { matched: false, variables: {} };
  }

  for (const rule of rules) {
    const res = evaluateTriggerRule(rule, incomingText);
    if (res.matched) {
      return res;
    }
  }

  return { matched: false, variables: {} };
}

