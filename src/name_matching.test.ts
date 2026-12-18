import {
  BaseAutofill,
  createStudentMatcher,
} from "./autofill/autofill";
import {
  getRowName,
  isNameInCompletedSet,
  matchStudentByName,
  normalizeName,
} from "./autofill/name_matcher";
import {
  buildResultTableModel,
  countCompletedInCSV,
  getRowCompletionStatus,
  isRowCompleted,
} from "./autofill_ui/autofill_result_ui";
import { Student } from "./guarani/Student";
import { CSV, CSVRow } from "./input/csv";
import { CSVCursadaConfig } from "./input/CSVCursadaConfig";
import { AutofillParser } from "./input/parser";
import { Settings } from "./settings";

function makeRow(entries: [string, string][]): CSVRow {
  return new Map<string, string>(entries);
}

function makeMockField(initialValue = "") {
  return {
    value: initialValue,
    dataset: { valorOriginal: initialValue },
    classList: {
      toggle: () => false,
    },
    dispatchEvent: () => true,
  };
}

class MockStudent {
  public filled = false;
  public overwritten = false;
  public nameMatched = false;
  public nameMatchedWasEmpty: boolean | null = null;
  public unmatched = false;
  public alreadyFilled = false;
  public fields: Record<string, ReturnType<typeof makeMockField>> = {
    nota: makeMockField(),
    condicion: makeMockField(),
    fecha: makeMockField(),
    resultado: makeMockField(),
  };

  constructor(
    public dni: string,
    public nombre: string,
    public isEmpty = true
  ) {}

  getFillableFieldElement(name: string) {
    return this.fields[name];
  }
  markFilledStudent() {
    this.filled = true;
  }
  markOverwrittenStudent() {
    this.overwritten = true;
  }
  markNameMatchedStudent(wasEmpty = true) {
    this.nameMatched = true;
    this.nameMatchedWasEmpty = wasEmpty;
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

describe("approximate name matching", () => {
  test("normalizeName strips accents, punctuation, and case", () => {
    expect(normalizeName("Aldá, Lukas Guillermo")).toBe("alda lukas guillermo");
    expect(normalizeName("  Pérez-Gómez, María José  ")).toBe(
      "perez gomez maria jose"
    );
  });

  test("matches exact names ignoring case, accents, and Apellido, Nombre vs Nombre Apellido order", () => {
    const csv = new CSV(
      [
        makeRow([["alumno", "FRANCO ALCONADA FRONTINI"], ["nota", "A"]]),
        makeRow([["alumno", "Gómez, Ana María"], ["nota", "D"]]),
      ],
      ["alumno", "nota"]
    );

    const res1 = matchStudentByName("Alconada Frontini, Franco", csv);
    expect(res1.isRight()).toBe(true);
    expect((res1.get() as CSVRow).get("nota")).toBe("A");

    const res2 = matchStudentByName("Ana Maria Gomez", csv);
    expect(res2.isRight()).toBe(true);
    expect((res2.get() as CSVRow).get("nota")).toBe("D");
  });

  test("matches subset tokens when middle name or second surname is omitted", () => {
    const csv = new CSV(
      [
        makeRow([["alumno", "Alconada, Franco"], ["condicion", "Aprobado"]]),
        makeRow([["alumno", "Aldao Corrada, Valentín"], ["condicion", "Aprobado"]]),
        makeRow([["alumno", "Almanza Canales, Bruce"], ["condicion", "Desaprobado"]]),
      ],
      ["alumno", "condicion"]
    );

    const r1 = matchStudentByName("Alconada Frontini, Franco", csv);
    expect(r1.isRight()).toBe(true);
    expect((r1.get() as CSVRow).get("alumno")).toBe("Alconada, Franco");

    const r2 = matchStudentByName("Aldao Corrada, Tomas Valentín", csv);
    expect(r2.isRight()).toBe(true);
    expect((r2.get() as CSVRow).get("alumno")).toBe("Aldao Corrada, Valentín");

    const r3 = matchStudentByName("Almanza Canales, Bruce Ameth", csv);
    expect(r3.isRight()).toBe(true);
    expect((r3.get() as CSVRow).get("alumno")).toBe("Almanza Canales, Bruce");
  });

  test("matches single-token typo with Levenshtein distance <= 1", () => {
    const csv = new CSV(
      [makeRow([["alumno", "Alda, Lucas Guillermo"], ["nota", "A"]])],
      ["alumno", "nota"]
    );

    const res = matchStudentByName("Aldá, Lukas Guillermo", csv);
    expect(res.isRight()).toBe(true);
    expect((res.get() as CSVRow).get("nota")).toBe("A");
  });

  test("rejects unrelated names sharing a surname and ambiguous ties", () => {
    const csv = new CSV(
      [
        makeRow([["alumno", "Gonzalez, Maria"], ["nota", "A"]]),
        makeRow([["alumno", "Perez, Juan Carlos"], ["nota", "A"]]),
        makeRow([["alumno", "Perez, Juan Manuel"], ["nota", "D"]]),
      ],
      ["alumno", "nota"]
    );

    expect(matchStudentByName("Gonzalez, Juan", csv).isLeft()).toBe(true);
    const ambiguous = matchStudentByName("Perez, Juan", csv);
    expect(ambiguous.isLeft()).toBe(true);
    expect((ambiguous.get() as CSVRow[]).length).toBe(2);
  });

  test("prefers alumno column over nombre column and accepts alumno in AutofillParser", () => {
    const row = makeRow([
      ["alumno", "Perez, Juan"],
      ["nombre", "Otro, Nombre"],
    ]);
    expect(getRowName(row)).toBe("Perez, Juan");

    const parser = new AutofillParser(new CSVCursadaConfig());
    const parsed = parser.parse("alumno;condicion;nota\nPerez, Juan;Aprobado;A");
    expect(parsed.isRight()).toBe(true);
  });
});

describe("matchMode in BaseAutofill and Settings", () => {
  test("dni mode does not fall back to name, whereas dni_then_name falls back and marks yellow", () => {
    const csv = new CSV(
      [
        makeRow([
          ["dni", "111"],
          ["alumno", "Exacto, Dni"],
          ["nota", "A"],
        ]),
        makeRow([
          ["dni", "999"],
          ["alumno", "Perez, Juan"],
          ["nota", "D"],
        ]),
      ],
      ["dni", "alumno", "nota"]
    );

    // dni mode: second student has mismatched DNI -> unmatched
    const s1Dni = new MockStudent("111", "Exacto, Dni", true);
    const s2Dni = new MockStudent("222", "Perez, Juan", true);
    const autofillDni = new MockAutofill([s1Dni, s2Dni]);
    const resDni = autofillDni.autofill(
      [] as HTMLElement[],
      csv,
      false,
      createStudentMatcher("dni")
    );
    expect(resDni.filledCount).toBe(1);
    expect(resDni.nameMatchedCount).toBe(0);
    expect(s1Dni.filled).toBe(true);
    expect(s2Dni.unmatched).toBe(true);

    // dni_then_name mode: first matches by DNI (green), second falls back to alumno (yellow)
    const s1Both = new MockStudent("111", "Exacto, Dni", true);
    const s2Both = new MockStudent("222", "Juan Perez", true);
    const autofillBoth = new MockAutofill([s1Both, s2Both]);
    const resBoth = autofillBoth.autofill(
      [] as HTMLElement[],
      csv,
      false,
      createStudentMatcher("dni_then_name")
    );
    expect(resBoth.filledCount).toBe(2);
    expect(resBoth.nameMatchedCount).toBe(1);
    expect(s1Both.filled).toBe(true);
    expect(s1Both.nameMatched).toBe(false);
    expect(s2Both.nameMatched).toBe(true);
    expect(s2Both.nameMatchedWasEmpty).toBe(true);
    expect(s2Both.fields.nota.value).toBe("D");
  });

  test("Settings persists matchMode via saveMatchMode and defaults to dni", (done) => {
    let store: Record<string, unknown> = {
      [Settings.Keys.Version]: "2",
    };

    const local = {
      get: (
        keys: string | Record<string, unknown>,
        cb: (res: Record<string, unknown>) => void
      ) => {
        if (typeof keys === "string") {
          cb({ [keys]: store[keys] });
          return;
        }
        const out: Record<string, unknown> = {};
        for (const [k, def] of Object.entries(keys)) {
          out[k] = store[k] !== undefined ? store[k] : def;
        }
        cb(out);
      },
      set: (items: Record<string, unknown>) => {
        store = { ...store, ...items };
        return Promise.resolve();
      },
      clear: () => {
        store = {};
      },
    };

    (globalThis as unknown as { chrome: unknown }).chrome = {
      storage: { local, sync: local },
    };

    Settings.RestoreFromStorage((s1: Settings) => {
      expect(s1.matchMode).toBe("dni");
      s1.matchMode = "dni_then_name";
      s1.saveMatchMode(() => {
        Settings.RestoreFromStorage((s2: Settings) => {
          expect(s2.matchMode).toBe("dni_then_name");
          done();
        });
      });
    });
  });
});

describe("Global completion tracking by alumno name", () => {
  test("counts alumno-matched students in global total only in dni_then_name mode", () => {
    const csv = new CSV(
      [
        makeRow([["dni", "111"], ["alumno", "Uno, Dni"], ["nota", "A"]]),
        makeRow([["dni", ""], ["alumno", "Alconada, Franco"], ["nota", "A"]]),
        makeRow([["dni", "999"], ["alumno", "Aldá, Lukas Guillermo"], ["nota", "D"]]),
        makeRow([["dni", "888"], ["alumno", "Pendiente, Alumno"], ["nota", "A"]]),
      ],
      ["dni", "alumno", "nota"]
    );

    const completedDnis = new Set(["111"]);
    const completedNames = new Set([
      normalizeName("Alconada Frontini, Franco"),
      normalizeName("Alda, Lucas Guillermo"),
    ]);

    expect(isNameInCompletedSet("Alconada, Franco", completedNames)).toBe(true);
    expect(isNameInCompletedSet("Aldá, Lukas Guillermo", completedNames)).toBe(true);
    expect(isNameInCompletedSet("Pendiente, Alumno", completedNames)).toBe(false);

    // In dni mode, only row 1 (dni=111) counts
    expect(countCompletedInCSV(csv, completedDnis, completedNames, "dni")).toBe(1);
    expect(isRowCompleted(csv.rows[1], completedDnis, completedNames, "dni")).toBe(false);
    expect(
      getRowCompletionStatus(csv.rows[0], completedDnis, completedNames, "dni_then_name")
    ).toBe("dni");
    expect(
      getRowCompletionStatus(csv.rows[1], completedDnis, completedNames, "dni_then_name")
    ).toBe("name");
    expect(
      getRowCompletionStatus(csv.rows[3], completedDnis, completedNames, "dni_then_name")
    ).toBe("none");

    // In dni_then_name mode, rows 1, 2, and 3 all count toward global M/N,
    // with DNI matches shown as green and name matches as yellowish-green ("●")
    expect(
      countCompletedInCSV(csv, completedDnis, completedNames, "dni_then_name")
    ).toBe(3);

    const model = buildResultTableModel(
      csv,
      completedDnis,
      Infinity,
      undefined,
      completedNames,
      "dni_then_name"
    );
    expect(model.rows.map((r) => r.status)).toEqual(["dni", "name", "name", "none"]);
    expect(model.rows.map((r) => r.emoji)).toEqual(["🟢", "●", "●", "🔴"]);
  });

  test("multi-tab syncCompletedStudents merges completedStudentNames without overwriting", async () => {
    let store: Record<string, unknown> = {
      [Settings.Keys.Version]: "2",
      [Settings.Keys.CompletedStudents]: {},
      [Settings.Keys.CompletedStudentNames]: {},
    };
    const listeners = new Set<
      (changes: Record<string, { newValue?: unknown }>, area: string) => void
    >();
    const clone = <T>(v: T): T =>
      v === undefined ? v : JSON.parse(JSON.stringify(v));

    const local = {
      get: (
        keys: string | Record<string, unknown>,
        cb: (res: Record<string, unknown>) => void
      ) => {
        if (typeof keys === "string") {
          cb({ [keys]: clone(store[keys]) });
          return;
        }
        const out: Record<string, unknown> = {};
        for (const [k, def] of Object.entries(keys)) {
          out[k] = store[k] !== undefined ? clone(store[k]) : clone(def);
        }
        cb(out);
      },
      set: (items: Record<string, unknown>) => {
        const changes: Record<string, { newValue?: unknown }> = {};
        for (const [k, val] of Object.entries(items)) {
          store[k] = clone(val);
          changes[k] = { newValue: clone(val) };
        }
        listeners.forEach((fn) => fn(changes, "local"));
        return Promise.resolve();
      },
      clear: () => {
        store = {};
      },
    };

    (globalThis as unknown as { chrome: unknown }).chrome = {
      storage: {
        local,
        sync: local,
        onChanged: {
          addListener: (fn: any) => listeners.add(fn),
        },
      },
    };

    const restore = () =>
      new Promise<Settings>((resolve) =>
        Settings.RestoreFromStorage((s: Settings) => resolve(s))
      );

    const tabA = await restore();
    const tabB = await restore();

    tabA.syncCompletedStudents(
      "cursada",
      "Mat",
      ["111"],
      [],
      () => {},
      ["Alconada Frontini, Franco"],
      []
    );
    await tabA.waitForPendingSaves();

    tabB.syncCompletedStudents(
      "cursada",
      "Mat",
      ["222"],
      ["333"],
      () => {},
      ["Gomez, Ana"],
      ["Pendiente, Pepe"]
    );
    await tabB.waitForPendingSaves();

    const expectedNames = new Set([
      "alconada frontini franco",
      "gomez ana",
    ]);
    expect(tabA.getCompletedNames("cursada", "Mat")).toEqual(expectedNames);
    expect(tabB.getCompletedNames("cursada", "Mat")).toEqual(expectedNames);

    const restored = await restore();
    expect(restored.getCompletedNames("cursada", "Mat")).toEqual(expectedNames);
  });
});
