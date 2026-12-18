import { BaseAutofill } from "./autofill/autofill";
import { Student } from "./guarani/Student";
import { CSV } from "./input/csv";
import { CSVCursadaConfig } from "./input/CSVCursadaConfig";
import { AutofillParser } from "./input/parser";
import { enableSaveButtons } from "./save_button";

class MockClassList {
  private classes = new Set<string>();
  toggle(token: string, force?: boolean) {
    if (force === undefined) {
      if (this.classes.has(token)) {
        this.classes.delete(token);
        return false;
      }
      this.classes.add(token);
      return true;
    }
    if (force) {
      this.classes.add(token);
      return true;
    }
    this.classes.delete(token);
    return false;
  }
  contains(token: string) {
    return this.classes.has(token);
  }
}

function makeMockFieldElement(initialValue: string, valorOriginal: string) {
  return {
    value: initialValue,
    dataset: { valorOriginal },
    classList: new MockClassList(),
    dispatchedEvents: [] as string[],
    dispatchEvent(event: Event) {
      this.dispatchedEvents.push(event.type);
      return true;
    },
  };
}

class MockStudent {
  public filled = false;
  public overwritten = false;
  public unmatched = false;
  public alreadyFilled = false;
  public fields: Record<string, ReturnType<typeof makeMockFieldElement>>;

  constructor(
    public dni: string,
    public isEmpty: boolean,
    initialValues: Record<string, { value: string; original: string }>
  ) {
    this.fields = {};
    for (const [k, v] of Object.entries(initialValues)) {
      this.fields[k] = makeMockFieldElement(v.value, v.original);
    }
  }

  getFillableFieldElement(name: string) {
    return this.fields[name];
  }
  markFilledStudent() {
    this.filled = true;
  }
  markOverwrittenStudent() {
    this.overwritten = true;
  }
  markUnmatchedStudent() {
    this.unmatched = true;
  }
  markAlreadyFilledStudent() {
    this.alreadyFilled = true;
  }
}

class MockAutofill extends BaseAutofill {
  operationType = "cursada";
  constructor(private mockStudents: MockStudent[]) {
    super(new AutofillParser(new CSVCursadaConfig()), "Algoritmos");
  }
  getStudents(_rowsElement: HTMLElement[]): Student[] {
    return this.mockStudents as unknown as Student[];
  }
}

describe("BaseAutofill.autofill filledCount and js-modificado tracking", () => {
  test("returns filledCount 0 when no student matches or already filled without overwrite", () => {
    const csv = new CSV(
      [new Map([["dni", "111"], ["nota", "A"], ["resultado", "Aprobado"]])],
      ["dni", "nota", "resultado"]
    );

    const unmatchedStudent = new MockStudent("999", true, {
      nota: { value: "", original: "" },
      resultado: { value: "", original: "" },
    });
    const filledStudent = new MockStudent("111", false, {
      nota: { value: "D", original: "D" },
      resultado: { value: "R", original: "R" },
    });

    const autofill = new MockAutofill([unmatchedStudent, filledStudent]);
    const result = autofill.autofill([] as HTMLElement[], csv, false);

    expect(result.filledCount).toBe(0);
    expect(result.unmatched).toEqual(["999"]);
    expect(unmatchedStudent.unmatched).toBe(true);
    expect(filledStudent.alreadyFilled).toBe(true);
  });

  test("returns filledCount >= 1 when student is filled and toggles js-modificado on changed values", () => {
    const csv = new CSV(
      [
        new Map([
          ["dni", "111"],
          ["nota", "A"],
          ["resultado", "Aprobado"],
          ["fecha", "01/12/2025"],
        ]),
      ],
      ["dni", "nota", "resultado", "fecha"]
    );

    const emptyStudent = new MockStudent("111", true, {
      nota: { value: "", original: "" },
      resultado: { value: "", original: "" },
      fecha: { value: "", original: "01/12/2025" },
    });

    const autofill = new MockAutofill([emptyStudent]);
    const result = autofill.autofill([] as HTMLElement[], csv, false);

    expect(result.filledCount).toBe(1);
    expect(result.unmatched).toEqual([]);
    expect(emptyStudent.filled).toBe(true);
    expect(emptyStudent.fields.nota.value).toBe("A");
    expect(emptyStudent.fields.nota.classList.contains("js-modificado")).toBe(true);
    expect(emptyStudent.fields.resultado.value).toBe("A");
    expect(emptyStudent.fields.resultado.classList.contains("js-modificado")).toBe(true);
    // fecha matches its valorOriginal so js-modificado should be false
    expect(emptyStudent.fields.fecha.classList.contains("js-modificado")).toBe(false);
    expect(emptyStudent.fields.nota.dispatchedEvents).toEqual(["change"]);
  });

  test("counts overwritten students in filledCount when overwrite is true", () => {
    const csv = new CSV(
      [new Map([["dni", "111"], ["nota", "A"]])],
      ["dni", "nota"]
    );

    const existingStudent = new MockStudent("111", false, {
      nota: { value: "D", original: "D" },
    });

    const autofill = new MockAutofill([existingStudent]);
    const result = autofill.autofill([] as HTMLElement[], csv, true);

    expect(result.filledCount).toBe(1);
    expect(existingStudent.overwritten).toBe(true);
    expect(existingStudent.fields.nota.value).toBe("A");
    expect(existingStudent.fields.nota.classList.contains("js-modificado")).toBe(true);
  });
});

describe("enableSaveButtons", () => {
  test("enables all matched save buttons and removes disabled attribute", () => {
    const btn1 = {
      disabled: true,
      removedAttrs: [] as string[],
      removeAttribute(attr: string) {
        this.removedAttrs.push(attr);
      },
    };
    const btn2 = {
      disabled: true,
      removedAttrs: [] as string[],
      removeAttribute(attr: string) {
        this.removedAttrs.push(attr);
      },
    };

    const mockRoot = {
      querySelectorAll: () => [btn1, btn2],
    } as unknown as ParentNode;

    const count = enableSaveButtons(mockRoot);
    expect(count).toBe(2);
    expect(btn1.disabled).toBe(false);
    expect(btn1.removedAttrs).toEqual(["disabled"]);
    expect(btn2.disabled).toBe(false);
    expect(btn2.removedAttrs).toEqual(["disabled"]);
  });

  test("returns 0 without throwing when no save buttons are present", () => {
    const emptyRoot = {
      querySelectorAll: () => [],
    } as unknown as ParentNode;

    expect(enableSaveButtons(emptyRoot)).toBe(0);
  });
});
