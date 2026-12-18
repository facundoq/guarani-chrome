import { Settings } from "./settings";
import { CSV, CSVRow } from "./input/csv";
import {
  autofillDataToString,
  buildResultTableModel,
  countCompletedInCSV,
  getColumnRole,
  isRowCompleted,
  rowToString,
} from "./autofill_ui/autofill_result_ui";
import { CSVCursadaConfig } from "./input/CSVCursadaConfig";
import { CSVFinalConfig } from "./input/CSVFinalConfig";

function makeRow(entries: [string, string][]): CSVRow {
  return new Map<string, string>(entries);
}

describe("Settings completed students tracking", () => {
  test("accumulates completed DNIs across multiple pages of the same course", () => {
    const settings = new Settings();

    const changedPage1 = settings.updateCompletedStudents(
      "cursada",
      "Algoritmos",
      ["111", "222"],
      ["333"]
    );
    expect(changedPage1).toBe(true);
    expect(settings.getCompletedStudents("cursada", "Algoritmos")).toEqual(
      new Set(["111", "222"])
    );

    const changedPage2 = settings.updateCompletedStudents(
      "cursada",
      "Algoritmos",
      ["444"],
      ["555"]
    );
    expect(changedPage2).toBe(true);
    expect(settings.getCompletedStudents("cursada", "Algoritmos")).toEqual(
      new Set(["111", "222", "444"])
    );
  });

  test("removes a student who becomes empty on the current page without removing DNIs from other pages", () => {
    const settings = new Settings();
    settings.setCompletedStudents("cursada", "Algoritmos", ["111", "222", "333"]);

    const changed = settings.updateCompletedStudents(
      "cursada",
      "Algoritmos",
      ["111"],
      ["222"]
    );
    expect(changed).toBe(true);
    expect(settings.getCompletedStudents("cursada", "Algoritmos")).toEqual(
      new Set(["111", "333"])
    );
  });

  test("keeps duplicate DNI on the same page completed when at least one row has data", () => {
    const settings = new Settings();

    const changed = settings.updateCompletedStudents(
      "cursada",
      "Algoritmos",
      ["111"],
      ["111", "222"]
    );
    expect(changed).toBe(true);
    expect(settings.getCompletedStudents("cursada", "Algoritmos")).toEqual(
      new Set(["111"])
    );
  });

  test("isolates completed DNIs by operationType and subjectName", () => {
    const settings = new Settings();

    settings.updateCompletedStudents("cursada", "Materia A", ["111"]);
    settings.updateCompletedStudents("final", "Materia A", ["222"]);
    settings.updateCompletedStudents("cursada", "Materia B", ["333"]);

    expect(settings.getCompletedStudents("cursada", "Materia A")).toEqual(
      new Set(["111"])
    );
    expect(settings.getCompletedStudents("final", "Materia A")).toEqual(
      new Set(["222"])
    );
    expect(settings.getCompletedStudents("cursada", "Materia B")).toEqual(
      new Set(["333"])
    );
  });

  test("updateCompletedStudents returns false when set does not change", () => {
    const settings = new Settings();
    expect(
      settings.updateCompletedStudents("cursada", "Algoritmos", ["111"], ["222"])
    ).toBe(true);
    expect(
      settings.updateCompletedStudents("cursada", "Algoritmos", ["111"], ["222"])
    ).toBe(false);
    expect(
      settings.updateCompletedStudents("cursada", "Algoritmos", ["", "   "], [""])
    ).toBe(false);
  });

function createMockChromeStorage(initialStore: Record<string, unknown> = {}) {
  let store: Record<string, unknown> = { ...initialStore };
  type ChangeListener = (
    changes: Record<string, { oldValue?: unknown; newValue?: unknown }>,
    areaName: string
  ) => void;
  const listeners = new Set<ChangeListener>();

  const clone = <T>(val: T): T =>
    val === undefined ? val : JSON.parse(JSON.stringify(val));

  const local = {
    get: (keys: string | Record<string, unknown>, cb: (res: Record<string, unknown>) => void) => {
      if (typeof keys === "string") {
        cb({ [keys]: clone(store[keys]) });
        return;
      }
      const result: Record<string, unknown> = {};
      for (const [k, def] of Object.entries(keys)) {
        result[k] = store[k] !== undefined ? clone(store[k]) : clone(def);
      }
      cb(result);
    },
    set: (items: Record<string, unknown>) => {
      const changes: Record<string, { oldValue?: unknown; newValue?: unknown }> = {};
      for (const [k, newVal] of Object.entries(items)) {
        changes[k] = { oldValue: clone(store[k]), newValue: clone(newVal) };
        store[k] = clone(newVal);
      }
      listeners.forEach((l) => l(changes, "local"));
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
        addListener: (fn: ChangeListener) => listeners.add(fn),
        removeListener: (fn: ChangeListener) => listeners.delete(fn),
      },
    },
  };

  return {
    getStore: () => clone(store),
    disableOnChanged: () => listeners.clear(),
  };
}

  test("save and RestoreFromStorage round-trip completedStudents and handle legacy storage without it", (done) => {
    createMockChromeStorage({
      [Settings.Keys.Theme]: "light",
      [Settings.Keys.OverwriteOnAutofill]: true,
      [Settings.Keys.AutofillDataCSV]: { cursada_Mat: "dni;nota\n111;A" },
      [Settings.Keys.Version]: "2",
    });

    Settings.RestoreFromStorage((legacySettings: Settings) => {
      expect(legacySettings.getCompletedStudents("cursada", "Mat")).toEqual(
        new Set()
      );
      expect(legacySettings.getAutofillData("cursada", "Mat")).toBe(
        "dni;nota\n111;A"
      );

      legacySettings.updateCompletedStudents("cursada", "Mat", ["111", "222"]);
      legacySettings.save(() => {
        Settings.RestoreFromStorage((restored: Settings) => {
          expect(restored.getCompletedStudents("cursada", "Mat")).toEqual(
            new Set(["111", "222"])
          );
          done();
        });
      });
    });
  });

  test("multi-tab syncCompletedStudents merges without overwriting and notifies open tabs", async () => {
    const mock = createMockChromeStorage({
      [Settings.Keys.Version]: "2",
      [Settings.Keys.CompletedStudents]: {},
    });

    const restore = () =>
      new Promise<Settings>((resolve) =>
        Settings.RestoreFromStorage((s: Settings) => resolve(s))
      );

    // Open three tabs concurrently on pages 10, 3, and 5
    const tabA = await restore();
    const tabB = await restore();
    const tabC = await restore();

    let tabCNotifications = 0;
    tabC.onCompletedStudentsChange(() => {
      tabCNotifications++;
    });

    // Tab A (page 10) marks students 1001 and 1002
    expect(
      tabA.syncCompletedStudents("cursada", "Mat", ["1001", "1002"], ["1003"])
    ).toBe(true);
    await tabA.waitForPendingSaves();

    // Tab B (page 3) marks student 3001 (without losing 1001 and 1002 from Tab A)
    expect(
      tabB.syncCompletedStudents("cursada", "Mat", ["3001"], ["3002"])
    ).toBe(true);
    await tabB.waitForPendingSaves();

    const expected = new Set(["1001", "1002", "3001"]);
    expect(tabA.getCompletedStudents("cursada", "Mat")).toEqual(expected);
    expect(tabB.getCompletedStudents("cursada", "Mat")).toEqual(expected);
    expect(tabC.getCompletedStudents("cursada", "Mat")).toEqual(expected);
    expect(tabCNotifications).toBeGreaterThanOrEqual(2);
    expect(
      new Set(
        (mock.getStore()[Settings.Keys.CompletedStudents] as Record<string, string[]>)[
          "cursada_Mat"
        ]
      )
    ).toEqual(expected);
  });

  test("per-key saves and saveAutofillData do not clobber completedStudents or other courses", async () => {
    const mock = createMockChromeStorage({
      [Settings.Keys.Version]: "2",
      [Settings.Keys.CompletedStudents]: {},
      [Settings.Keys.AutofillDataCSV]: { cursada_MatA: "dni;nota\n111;A" },
    });

    const restore = () =>
      new Promise<Settings>((resolve) =>
        Settings.RestoreFromStorage((s: Settings) => resolve(s))
      );

    const tabA = await restore();
    const tabB = await restore();

    tabA.syncCompletedStudents("cursada", "MatA", ["1001"]);
    await tabA.waitForPendingSaves();

    // Even if tabB updates theme, overwrite, or another course's CSV, completedStudents stays intact
    tabB.theme = "light";
    tabB.saveTheme();
    tabB.overwriteOnAutofill = true;
    tabB.saveOverwrite();
    tabB.saveAutofillData("cursada", "MatB", "dni;nota\n222;A");
    await tabB.waitForPendingSaves();

    const store = mock.getStore();
    expect(
      (store[Settings.Keys.CompletedStudents] as Record<string, string[]>)[
        "cursada_MatA"
      ]
    ).toEqual(["1001"]);
    expect(store[Settings.Keys.AutofillDataCSV]).toEqual({
      cursada_MatA: "dni;nota\n111;A",
      cursada_MatB: "dni;nota\n222;A",
    });
    expect(store[Settings.Keys.Theme]).toBe("light");
    expect(store[Settings.Keys.OverwriteOnAutofill]).toBe(true);
  });
});

describe("DNI completeness helpers and result formatting", () => {
  test("isRowCompleted matches by DNI with trimming and handles missing dni column", () => {
    const completed = new Set(["44960966", "45814671"]);

    expect(isRowCompleted(makeRow([["dni", "44960966"], ["nota", "A"]]), completed)).toBe(true);
    expect(isRowCompleted(makeRow([["dni", " 45814671 "], ["nota", "A"]]), completed)).toBe(true);
    expect(isRowCompleted(makeRow([["dni", "99999999"], ["nota", "D"]]), completed)).toBe(false);
    expect(isRowCompleted(makeRow([["dni", ""], ["nota", "D"]]), completed)).toBe(false);
    expect(isRowCompleted(makeRow([["nombre", "Sin DNI"], ["nota", "A"]]), completed)).toBe(false);
  });

  test("countCompletedInCSV returns M/N scoped strictly to CSV rows", () => {
    const csv = new CSV(
      [
        makeRow([["dni", "111"], ["nota", "A"]]),
        makeRow([["dni", "222"], ["nota", "D"]]),
        makeRow([["dni", "333"], ["nota", "A"]]),
      ],
      ["dni", "nota"]
    );
    // Extra completed DNIs not in CSV ("999", "888") must not inflate M above N
    const completed = new Set(["111", "333", "999", "888"]);
    expect(countCompletedInCSV(csv, completed)).toBe(2);

    const noDniCsv = new CSV(
      [makeRow([["nombre", "A"], ["nota", "A"]])],
      ["nombre", "nota"]
    );
    expect(countCompletedInCSV(noDniCsv, completed)).toBe(0);
  });

  test("rowToString and autofillDataToString prefix completed rows with green emoji and uncompleted with red emoji", () => {
    const rows = [
      makeRow([["dni", "111"], ["nota", "A"]]),
      makeRow([["dni", "222"], ["nota", "D"]]),
    ];
    const completed = new Set(["111"]);

    expect(rowToString(rows[0], 0, completed)).toBe("🟢 0: dni=111, nota=A");
    expect(rowToString(rows[1], 1, completed)).toBe("🔴 1: dni=222, nota=D");
    expect(autofillDataToString(rows, completed)).toBe(
      "🟢 0: dni=111, nota=A\n🔴 1: dni=222, nota=D"
    );
  });

  test("buildResultTableModel creates table headers, 1-based rows, completion emojis, and supports maxRows", () => {
    const csv = new CSV(
      [
        makeRow([["dni", "111"], ["nombre", "Perez, Juan"], ["nota", "A"]]),
        makeRow([["dni", "222"], ["nombre", "Gomez, Ana"], ["nota", "D"]]),
        makeRow([["dni", "333"], ["nombre", "Lopez, Luz"], ["nota", "A"]]),
      ],
      ["dni", "nombre", "nota"]
    );
    const completed = new Set(["111", "333"]);

    const fullModel = buildResultTableModel(csv, completed);
    expect(fullModel.headers).toEqual(["#", "Estado", "dni", "nombre", "nota"]);
    expect(fullModel.rows).toEqual([
      {
        index: 1,
        status: "dni",
        completed: true,
        emoji: "🟢",
        values: ["111", "Perez, Juan", "A"],
      },
      {
        index: 2,
        status: "none",
        completed: false,
        emoji: "🔴",
        values: ["222", "Gomez, Ana", "D"],
      },
      {
        index: 3,
        status: "dni",
        completed: true,
        emoji: "🟢",
        values: ["333", "Lopez, Luz", "A"],
      },
    ]);

    const limitedModel = buildResultTableModel(csv, completed, 2);
    expect(limitedModel.rows.length).toBe(2);
    expect(limitedModel.rows[1].index).toBe(2);
  });

  test("getColumnRole and buildResultTableModel classify required, optional, and unused columns", () => {
    const cursadaConfig = new CSVCursadaConfig();
    const cursadaRoles = {
      requiredColumns: cursadaConfig.requiredColumns,
      optionalColumns: cursadaConfig.dataColumns,
    };

    expect(getColumnRole("dni", cursadaRoles)).toBe("required");
    expect(getColumnRole(" DNI ", cursadaRoles)).toBe("required");
    expect(getColumnRole("condicion", cursadaRoles)).toBe("optional");
    expect(getColumnRole("fecha", cursadaRoles)).toBe("optional");
    expect(getColumnRole("nota", cursadaRoles)).toBe("optional");
    expect(getColumnRole("resultado", cursadaRoles)).toBe("optional");
    expect(getColumnRole("sarasa", cursadaRoles)).toBe("unused");
    expect(getColumnRole("nombre", cursadaRoles)).toBe("unused");

    const finalConfig = new CSVFinalConfig();
    const finalRoles = {
      requiredColumns: finalConfig.requiredColumns,
      optionalColumns: finalConfig.dataColumns,
    };
    expect(getColumnRole("dni", finalRoles)).toBe("required");
    expect(getColumnRole("nota", finalRoles)).toBe("optional");
    expect(getColumnRole("condicion", finalRoles)).toBe("unused");
    expect(getColumnRole("sarasa", finalRoles)).toBe("unused");

    const csv = new CSV(
      [makeRow([["dni", "111"], ["condicion", "Aprobado"], ["sarasa", "xyz"]])],
      ["dni", "condicion", "sarasa"]
    );
    const model = buildResultTableModel(csv, new Set(["111"]), Infinity, cursadaRoles);
    expect(model.headers).toEqual(["#", "Estado", "dni", "condicion", "sarasa"]);
    expect(model.columnRoles).toEqual([
      "meta",
      "meta",
      "required",
      "optional",
      "unused",
    ]);
  });
});
