import * as fs from "fs";
import * as path from "path";
import {
  COMMA_SEPARATOR_WARNING,
  UNRECOGNIZED_SEPARATOR_ERROR,
  detectSeparator,
  hasMoreThanOneCommaPerLine,
  parseCSV,
  stripBom,
} from "./input/csv";
import { CSVCursadaConfig } from "./input/CSVCursadaConfig";
import { CSVFinalConfig } from "./input/CSVFinalConfig";
import { AutofillParser } from "./input/parser";
import { readUploadedFileText } from "./autofill_ui/autofill_input_ui";

function loadTestData(relPath: string): string {
  return fs.readFileSync(path.join(__dirname, "..", "test_data", relPath), "utf8");
}

describe("CSV separator detection (semicolon and tab)", () => {
  test("parses semicolon-separated CSVs including names with commas and real test_data files", () => {
    const cursadaParser = new AutofillParser(new CSVCursadaConfig());
    const finalParser = new AutofillParser(new CSVFinalConfig());

    const resCursadaTodo = cursadaParser.parse(loadTestData("cursada/correcto_todo.csv"));
    expect(resCursadaTodo.isRight()).toBe(true);
    expect((resCursadaTodo.get() as any).rows.length).toBe(4);

    const resCursadaNames = cursadaParser.parse(loadTestData("cursada/correcto_dni_nombre.csv"));
    expect(resCursadaNames.isRight()).toBe(true);
    const nameRows = (resCursadaNames.get() as any).rows;
    expect(nameRows[0].get("nombre")).toBe("Alconada Frontini, Franco");

    const resFinalTodo = finalParser.parse(loadTestData("final/correcto_todo.csv"));
    expect(resFinalTodo.isRight()).toBe(true);
    expect((resFinalTodo.get() as any).rows.length).toBe(5);
  });

  test("parses tab-separated CSVs for both Cursada and Final configs", () => {
    const cursadaParser = new AutofillParser(new CSVCursadaConfig());
    const tsvCursada = [
      "dni\tcondicion\tfecha\tresultado\tnota\tnombre",
      "44960966\tAprobado\t1/02/2024\tAprobado\tA\tPerez, Juan",
      "44785441\tInsuficiente\t1/02/2024\tReprobado\tD\tGomez, Ana",
    ].join("\n");

    const resCursada = cursadaParser.parse(tsvCursada);
    expect(resCursada.isRight()).toBe(true);
    const cursadaCsv = resCursada.get() as any;
    expect(cursadaCsv.separator).toBe("\t");
    expect(cursadaCsv.rows.length).toBe(2);
    expect(cursadaCsv.rows[0].get("dni")).toBe("44960966");
    expect(cursadaCsv.rows[0].get("nombre")).toBe("Perez, Juan");
    expect(cursadaCsv.rows[1].get("condicion")).toBe("Insuficiente");

    const finalParser = new AutofillParser(new CSVFinalConfig());
    const tsvFinal = [
      "dni\tfecha\tresultado\tnota",
      "11222333\t01/02/2024\tReprobado\t1",
      "11222336\t01/02/2024\tAprobado\t10",
    ].join("\n");

    const resFinal = finalParser.parse(tsvFinal);
    expect(resFinal.isRight()).toBe(true);
    const finalCsv = resFinal.get() as any;
    expect(finalCsv.separator).toBe("\t");
    expect(finalCsv.rows.length).toBe(2);
    expect(finalCsv.rows[1].get("nota")).toBe("10");
  });

  test("preserves empty trailing tab-delimited cells", () => {
    const cursadaParser = new AutofillParser(new CSVCursadaConfig());
    const tsvWithEmptyTrailing = [
      "dni\tnota\tobs",
      "44960966\tA\t",
      "44785441\tD\tAusente parcial",
    ].join("\n");

    const res = cursadaParser.parse(tsvWithEmptyTrailing);
    expect(res.isRight()).toBe(true);
    const csv = res.get() as any;
    expect(csv.rows[0].get("obs")).toBe("");
    expect(csv.rows[1].get("obs")).toBe("Ausente parcial");
  });

  test("detects tab separator via consistency even when a non-key column contains semicolons", () => {
    const tsvWithSemicolonInObs = [
      "dni\tnota\tobs",
      "44960966\tA\tnota1;nota2",
      "44785441\tD\tsin obs",
    ].join("\n");

    expect(detectSeparator(tsvWithSemicolonInObs)).toBe("\t");
    const cursadaParser = new AutofillParser(new CSVCursadaConfig());
    const res = cursadaParser.parse(tsvWithSemicolonInObs);
    expect(res.isRight()).toBe(true);
    expect((res.get() as any).rows[0].get("obs")).toBe("nota1;nota2");
  });

  test("keeps parseCSV backwards compatible with explicit single string separator", () => {
    const res = parseCSV("dni;nota\n44960966;A", ";", true);
    expect(res.isRight()).toBe(true);
    expect((res.get() as any).rows[0].get("nota")).toBe("A");
  });
});

describe("Comma separator warning when format is unrecognized", () => {
  test("warns user when comma-separated CSV has more than 1 comma per line", () => {
    const cursadaParser = new AutofillParser(new CSVCursadaConfig());
    const commaCsv = [
      "dni,condicion,fecha,resultado,nota",
      "44960966,Aprobado,1/02/2024,Aprobado,A",
      "44785441,Insuficiente,1/02/2024,Reprobado,D",
    ].join("\n");

    expect(hasMoreThanOneCommaPerLine(commaCsv)).toBe(true);
    const res = cursadaParser.parse(commaCsv);
    expect(res.isLeft()).toBe(true);
    const msg = res.get() as string;
    expect(msg).toBe(COMMA_SEPARATOR_WARNING);
    expect(msg.toLowerCase()).toContain("coma");
    expect(msg.toLowerCase()).toContain("nombre");
  });

  test("warns user on 2-column comma-separated CSV with student names containing commas", () => {
    const cursadaParser = new AutofillParser(new CSVCursadaConfig());
    const commaCsvWithNames = [
      "dni,nombre",
      "44960966,Perez, Juan",
    ].join("\n");

    const res = cursadaParser.parse(commaCsvWithNames);
    expect(res.isLeft()).toBe(true);
    expect(res.get()).toBe(COMMA_SEPARATOR_WARNING);
  });

  test("warns user even if a comma-separated CSV happens to have a semicolon inside a value", () => {
    const cursadaParser = new AutofillParser(new CSVCursadaConfig());
    const commaCsvWithStraySemicolon = [
      "dni,nota,obs;extra",
      "44960966,A,comentario;otro",
    ].join("\n");

    const res = cursadaParser.parse(commaCsvWithStraySemicolon);
    expect(res.isLeft()).toBe(true);
    expect(res.get()).toBe(COMMA_SEPARATOR_WARNING);
  });

  test("does NOT show comma warning when unrecognized format has at most 1 comma per line", () => {
    const cursadaParser = new AutofillParser(new CSVCursadaConfig());

    const singleCol = "dni\n44960966";
    expect(hasMoreThanOneCommaPerLine(singleCol)).toBe(false);
    const resSingle = cursadaParser.parse(singleCol);
    expect(resSingle.isLeft()).toBe(true);
    expect(resSingle.get()).toBe(UNRECOGNIZED_SEPARATOR_ERROR);

    const namesOnly = "Perez, Juan\nGomez, Ana";
    expect(hasMoreThanOneCommaPerLine(namesOnly)).toBe(false);
    const resNamesOnly = cursadaParser.parse(namesOnly);
    expect(resNamesOnly.isLeft()).toBe(true);
    expect(resNamesOnly.get()).toBe(UNRECOGNIZED_SEPARATOR_ERROR);
  });

  test("empty input does not trigger comma warning", () => {
    const cursadaParser = new AutofillParser(new CSVCursadaConfig());
    expect(hasMoreThanOneCommaPerLine("")).toBe(false);
    const res = cursadaParser.parse("");
    expect(res.isLeft()).toBe(true);
    expect(res.get()).not.toBe(COMMA_SEPARATOR_WARNING);
  });
});

describe("File upload & UTF-8 BOM handling", () => {
  test("stripBom removes leading UTF-8 BOM and parsers handle BOM in CSV and TSV", () => {
    expect(stripBom("\uFEFFdni;nota\n44960966;A")).toBe("dni;nota\n44960966;A");

    const cursadaParser = new AutofillParser(new CSVCursadaConfig());
    const bomCsv = cursadaParser.parse("\uFEFFdni;nota\n44960966;A");
    expect(bomCsv.isRight()).toBe(true);
    expect((bomCsv.get() as any).header).toEqual(["dni", "nota"]);
    expect((bomCsv.get() as any).rows[0].get("dni")).toBe("44960966");

    const bomTsv = cursadaParser.parse("\uFEFFdni\tnota\n44960966\tA");
    expect(bomTsv.isRight()).toBe(true);
    expect((bomTsv.get() as any).separator).toBe("\t");
    expect((bomTsv.get() as any).header).toEqual(["dni", "nota"]);
  });

  test("readUploadedFileText reads CSV and TSV files, strips BOM, and parses cleanly", async () => {
    const cursadaParser = new AutofillParser(new CSVCursadaConfig());
    const mockCsvFile = {
      text: async () => "\uFEFFdni;condicion;nota\n44960966;Aprobado;A",
    };
    const csvContent = await readUploadedFileText(mockCsvFile);
    expect(csvContent).toBe("dni;condicion;nota\n44960966;Aprobado;A");
    expect(cursadaParser.parse(csvContent).isRight()).toBe(true);

    const mockTsvFile = {
      text: async () => "dni\tnota\n44960966\tA",
    };
    const tsvContent = await readUploadedFileText(mockTsvFile);
    const parsedTsv = cursadaParser.parse(tsvContent);
    expect(parsedTsv.isRight()).toBe(true);
    expect((parsedTsv.get() as any).separator).toBe("\t");
  });
});
