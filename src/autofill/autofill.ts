import { MatchMode, Settings } from "../settings";
import { Either, Left, Optional, Right } from "../utils/utils";
import { fromHTML } from "../utils/dom_utils";
import { CSV, CSVData, CSVRow } from "../input/csv";
import { StudentCursada } from "../guarani/StudentCursada";
import {CSVCursadaConfig} from "../input/CSVCursadaConfig"
import { AutofillParser } from "../input/parser";
import { Student } from "../guarani/Student";
import { StudentFinal } from "../guarani/StudentFinal";
import { matchStudentByName } from "./name_matcher";

export type MatchMethod = "dni" | "name";

export interface StudentMatch {
  row: CSVRow;
  matchedBy: MatchMethod;
}

export type StudentMatcher = (
  student: Student,
  data: CSV
) => Either<CSVRow[], StudentMatch>;

export function dniMatcher(student: Student, data: CSV): Either<CSVRow[], StudentMatch> {
  const studentDni = (student.dni ?? "").trim();
  if (studentDni === "") {
    return new Left([]);
  }
  const matches = data.rows.filter((s) => (s.get("dni") ?? "").trim() === studentDni);

  if (matches.length === 1) {
    return new Right<StudentMatch>({ row: matches[0], matchedBy: "dni" });
  } else {
    return new Left(matches);
  }
}

export function nameMatcher(student: Student, data: CSV): Either<CSVRow[], StudentMatch> {
  return matchStudentByName(student.nombre, data).map((row: CSVRow) => ({
    row,
    matchedBy: "name" as MatchMethod,
  }));
}

export function createStudentMatcher(matchMode: MatchMode): StudentMatcher {
  if (matchMode === "dni_then_name") {
    return (student: Student, data: CSV) => {
      const byDni = dniMatcher(student, data);
      if (byDni.isRight()) {
        return byDni;
      }
      return nameMatcher(student, data);
    };
  }
  return dniMatcher;
}


export interface AutofillResult {
  unmatched: string[];
  filledCount: number;
  nameMatchedCount: number;
}

export abstract class BaseAutofill{
  constructor(public parser:AutofillParser,public subjectName:string){
  
  }

  abstract operationType:string

  parse(csv:string){ 
    const result = this.parser.parse(csv)
    return result
  }
  abstract getStudents(rowsElement: HTMLElement[]):Student[]

  autofill(
    rowsElement: HTMLElement[],
    autofillData: CSV,
    overwrite: boolean,
    matcher: StudentMatcher = dniMatcher
  ): AutofillResult {
    const students = this.getStudents(rowsElement)
    const unmatched = [];
    let filledCount = 0;
    let nameMatchedCount = 0;
    for (let student of students) {
      const studentFormEmpty = student.isEmpty;
      if (!overwrite && !studentFormEmpty) {
        student.markAlreadyFilledStudent();
        continue;
      }

      const studentDataResult = matcher(student, autofillData);
      studentDataResult.doRight((match: StudentMatch) => {
        this.autofillStudent(student, match.row);
        filledCount++;
        if (match.matchedBy === "name") {
          nameMatchedCount++;
          student.markNameMatchedStudent(studentFormEmpty);
        } else if (studentFormEmpty) {
          student.markFilledStudent();
        } else {
          student.markOverwrittenStudent();
        }
      });
      studentDataResult.doLeft((matches) => {
        if (studentFormEmpty) {
          student.markUnmatchedStudent(matches);
          unmatched.push(student.dni);
        } else {
          student.markAlreadyFilledStudent();
        }
      });
    }
    return { unmatched, filledCount, nameMatchedCount };
  }

  autofillStudent(student:Student, studentData:CSVRow) {
    this.parser.config.dataColumns.forEach((column) => {
      if (studentData.has(column)) {
        const autofillValue = this.convertValues(studentData.get(column), column);
        const element = student.getFillableFieldElement(column)
        element.value = autofillValue;
        if (element.dataset && "valorOriginal" in element.dataset) {
          element.classList.toggle("js-modificado", element.value !== element.dataset.valorOriginal);
        }
        var event = new Event("change");
        element.dispatchEvent(event);
      }
    });
  }

  convertValues(value, column) {
    // TODO test alternative
  
    if (column in this.parser.config.values) {
      return this.parser.config.values[column][value];
    } else {
      return value;
    }
  }
}

export class AutofillCursada extends BaseAutofill{

  public operationType= "cursada"

  getStudents(rowsElement: HTMLElement[]) {
    return Array.from(rowsElement.map(r => new StudentCursada(r)))
  }  
}

export class AutofillFinal extends BaseAutofill{

  public operationType= "final"

  getStudents(rowsElement: HTMLElement[]) {
    return Array.from(rowsElement.map(r => new StudentFinal(r)))
  }
  
  
}