// Robust JSON extraction from LLM output. Some OpenAI-compatible servers
// ignore `response_format`, so models may wrap JSON in prose or code fences.

/**
 * Parse JSON from a model response. Accepts raw JSON, fenced ```json blocks,
 * or the first balanced {...} / [...] found in the text.
 * @param {string} text
 * @returns {any}
 */
export function parseJsonLoose(text) {
  if (typeof text !== 'string') throw new TypeError('expected string');
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    /* fall through */
  }

  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) {
    try {
      return JSON.parse(fence[1].trim());
    } catch {
      /* fall through */
    }
  }

  const candidate = findBalanced(trimmed);
  if (candidate) return JSON.parse(candidate);
  throw new SyntaxError('No JSON object found in model output');
}

function findBalanced(s) {
  for (let start = 0; start < s.length; start++) {
    const open = s[start];
    if (open !== '{' && open !== '[') continue;
    const close = open === '{' ? '}' : ']';
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < s.length; i++) {
      const ch = s[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === open) depth++;
      else if (ch === close) {
        depth--;
        if (depth === 0) {
          const slice = s.slice(start, i + 1);
          try {
            JSON.parse(slice);
            return slice;
          } catch {
            break;
          }
        }
      }
    }
  }
  return null;
}
