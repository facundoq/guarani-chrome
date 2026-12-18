import { CSV, CSVRow } from "../input/csv";
import { Either, Left, Right } from "../utils/utils";

export function normalizeName(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function tokenizeName(raw: string): string[] {
  const normalized = normalizeName(raw);
  return normalized === "" ? [] : normalized.split(/\s+/);
}

export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const curr = [i];
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    prev = curr;
  }
  return prev[n];
}

export function getRowName(row: CSVRow): string {
  return (row.get("alumno") ?? row.get("nombre") ?? "").trim();
}

function isExactTokenSetMatch(tokensA: string[], tokensB: string[]): boolean {
  if (tokensA.length === 0 || tokensA.length !== tokensB.length) {
    return false;
  }
  const sortedA = [...tokensA].sort();
  const sortedB = [...tokensB].sort();
  return sortedA.every((t, i) => t === sortedB[i]);
}

function isSubsetTokenMatch(tokensA: string[], tokensB: string[]): boolean {
  if (tokensA.length < 2 || tokensB.length < 2) {
    return false;
  }
  const [shorter, longer] =
    tokensA.length <= tokensB.length ? [tokensA, tokensB] : [tokensB, tokensA];
  const longerSet = new Set(longer);
  return shorter.every((t) => longerSet.has(t));
}

function isFuzzyTokenMatch(tokensA: string[], tokensB: string[]): boolean {
  if (tokensA.length < 2 || tokensB.length < 2) {
    return false;
  }
  const [shorter, longer] =
    tokensA.length <= tokensB.length ? [tokensA, tokensB] : [tokensB, tokensA];

  const used = new Array<boolean>(longer.length).fill(false);
  let exactMatches = 0;
  let totalDistance = 0;

  for (const s of shorter) {
    let bestIdx = -1;
    let bestDist = Infinity;

    for (let j = 0; j < longer.length; j++) {
      if (used[j]) continue;
      const l = longer[j];
      const dist =
        s === l
          ? 0
          : s.length >= 4 && l.length >= 4
          ? levenshteinDistance(s, l)
          : Infinity;
      if (dist <= 1 && dist < bestDist) {
        bestDist = dist;
        bestIdx = j;
      }
    }

    if (bestIdx === -1) {
      return false;
    }
    used[bestIdx] = true;
    if (bestDist === 0) {
      exactMatches++;
    }
    totalDistance += bestDist;
  }

  return exactMatches >= 1 && totalDistance <= 2;
}

export function matchStudentByName(
  studentName: string,
  data: CSV
): Either<CSVRow[], CSVRow> {
  const studentTokens = tokenizeName(studentName);
  if (studentTokens.length === 0) {
    return new Left([]);
  }

  const candidates = data.rows
    .map((row) => ({ row, tokens: tokenizeName(getRowName(row)) }))
    .filter((c) => c.tokens.length > 0);

  const tiers = [isExactTokenSetMatch, isSubsetTokenMatch, isFuzzyTokenMatch];
  for (const matcher of tiers) {
    const matches = candidates
      .filter((c) => matcher(studentTokens, c.tokens))
      .map((c) => c.row);
    if (matches.length === 1) {
      return new Right(matches[0]);
    }
    if (matches.length > 1) {
      // Ambiguous tie: refuse to guess and stop before trying looser tiers
      return new Left(matches);
    }
  }

  return new Left([]);
}

export function namesMatch(nameA: string, nameB: string): boolean {
  const tokensA = tokenizeName(nameA);
  const tokensB = tokenizeName(nameB);
  if (tokensA.length === 0 || tokensB.length === 0) {
    return false;
  }
  return (
    isExactTokenSetMatch(tokensA, tokensB) ||
    isSubsetTokenMatch(tokensA, tokensB) ||
    isFuzzyTokenMatch(tokensA, tokensB)
  );
}

export function isNameInCompletedSet(
  rowName: string,
  completedNormalizedNames: Set<string>
): boolean {
  if (completedNormalizedNames.size === 0) {
    return false;
  }
  const normalized = normalizeName(rowName);
  if (normalized === "") {
    return false;
  }
  if (completedNormalizedNames.has(normalized)) {
    return true;
  }
  const rowTokens = normalized.split(" ");
  for (const completedName of completedNormalizedNames) {
    const completedTokens = completedName.split(" ").filter((t) => t !== "");
    if (completedTokens.length === 0) {
      continue;
    }
    if (
      isExactTokenSetMatch(rowTokens, completedTokens) ||
      isSubsetTokenMatch(rowTokens, completedTokens) ||
      isFuzzyTokenMatch(rowTokens, completedTokens)
    ) {
      return true;
    }
  }
  return false;
}
