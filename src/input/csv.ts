import { Either, Left, Right, dictFromLists } from "../utils/utils";

export function validateCSV(input,separator=";"){
  return input.trim().length>0;
}

function toEntries<T>(a: T[]) {
  return a.map((value, index) => [index, value] as const);
}

export class CSVParseError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CSVParseError';
  }
}
export type CSVRow = Map<string,string>
export type CSVData = Array<CSVRow>
export type CSVHeader = Array<string>
export const SUPPORTED_SEPARATORS = [";", "\t"] as const;

export const COMMA_SEPARATOR_WARNING =
  'No se pudo detectar un formato válido (separado por \';\' o tabulación). Se detectó más de una coma por línea: no se permite usar comas (\',\') como separador porque los nombres de los estudiantes en Guaraní están separados por coma (ej. "Apellido, Nombre"). Por favor, usá punto y coma (\';\') o tabulación (TAB) como separador.';

export const UNRECOGNIZED_SEPARATOR_ERROR =
  "No se pudo detectar un separador válido en el CSV. Los campos deben estar separados por punto y coma (';') o tabulación (TAB).";

export function stripBom(input: string): string {
  return input.replace(/^\uFEFF/, "");
}

export function hasMoreThanOneCommaPerLine(input: string): boolean {
  input = stripBom(input);
  const nonemptyLines = input
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  if (nonemptyLines.length === 0) {
    return false;
  }
  const totalCommas = nonemptyLines.reduce(
    (sum, line) => sum + (line.match(/,/g)?.length ?? 0),
    0
  );
  return totalCommas / nonemptyLines.length > 1;
}

export function detectSeparator(
  input: string,
  candidates: readonly string[] = SUPPORTED_SEPARATORS
): string | null {
  input = stripBom(input);
  const nonemptyLines = input
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  if (nonemptyLines.length === 0) {
    return null;
  }

  const headerLine = nonemptyLines[0];
  let bestSeparator: string | null = null;
  let bestConsistent = false;
  let bestHeaderCols = 0;

  for (const sep of candidates) {
    const headerCols = headerLine.split(sep).length;
    if (headerCols < 2) {
      continue;
    }
    const allConsistent = nonemptyLines.every(
      (line) => line.split(sep).length === headerCols
    );
    const isBetter =
      bestSeparator === null ||
      (allConsistent && !bestConsistent) ||
      (allConsistent === bestConsistent && headerCols > bestHeaderCols);

    if (isBetter) {
      bestSeparator = sep;
      bestConsistent = allConsistent;
      bestHeaderCols = headerCols;
    }
  }

  return bestSeparator;
}

export class CSV {
  constructor(
    public rows: CSVData,
    public header: CSVHeader,
    public separator: string = ";"
  ) {}
}
export function parseCSV(
  input: string,
  separator: string | readonly string[] = SUPPORTED_SEPARATORS,
  normalize_header = false
): Either<string, CSV> {
  input = stripBom(input);
  if (input.trim() === "") {
    return new Right(new CSV([], []));
  }
  const nonemptyLines = input
    .split(/\r?\n/)
    .filter((r) => r.trim().length > 0);

  const resolvedSeparator =
    typeof separator === "string"
      ? separator
      : detectSeparator(input, separator);

  if (!resolvedSeparator) {
    const message = hasMoreThanOneCommaPerLine(input)
      ? COMMA_SEPARATOR_WARNING
      : UNRECOGNIZED_SEPARATOR_ERROR;
    return new Left(message);
  }

  const splitLines = nonemptyLines.map((l) =>
    l.split(resolvedSeparator).map((v) => v.trim())
  );
  const basicHeader = splitLines.shift();
  const header = normalize_header
    ? basicHeader.map((h) => h.trim().toLowerCase())
    : basicHeader;

  const rows = [];

  for (const [i, values] of toEntries(splitLines)) {
    if (header.length != values.length) {
      const commaHint =
        typeof separator !== "string" && hasMoreThanOneCommaPerLine(input)
          ? `\n\n${COMMA_SEPARATOR_WARNING}`
          : "";
      return new Left(
        `Number of values in row ${i} does not match number of values in header.\nHeader: "${header}"\nRow ${i}: "${values}"${commaHint}`
      );
    }
    const row = dictFromLists(header, values);
    rows.push(row);
  }

  return new Right(new CSV(rows, header, resolvedSeparator));
}

  // parseCSV("dni;h1\n23;v1\n  \n  \n")