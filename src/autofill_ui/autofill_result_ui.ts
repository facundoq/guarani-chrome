
import { getRowName, isNameInCompletedSet } from "../autofill/name_matcher";
import {CSVParseResult} from "../input/parser"
import { CSV, CSVData, CSVRow } from "../input/csv";
import { MatchMode } from "../settings";
import {fromHTML,appendChildren,UI} from "../utils/dom_utils"
import { Either, mapMap } from "../utils/utils";


export type RowCompletionStatus = "dni" | "name" | "none";

export function getRowCompletionStatus(
    row: CSVRow,
    completedDnis: Set<string>,
    completedNames: Set<string> = new Set(),
    matchMode: MatchMode = "dni"
): RowCompletionStatus {
    const dni = row.get("dni")?.trim();
    if (dni !== undefined && dni !== "" && completedDnis.has(dni)) {
        return "dni";
    }
    if (matchMode === "dni_then_name") {
        const rowName = getRowName(row);
        if (rowName !== "" && isNameInCompletedSet(rowName, completedNames)) {
            return "name";
        }
    }
    return "none";
}

export function isRowCompleted(
    row: CSVRow,
    completedDnis: Set<string>,
    completedNames: Set<string> = new Set(),
    matchMode: MatchMode = "dni"
): boolean {
    return (
        getRowCompletionStatus(row, completedDnis, completedNames, matchMode) !==
        "none"
    );
}

export function countCompletedInCSV(
    csv: CSV,
    completedDnis: Set<string>,
    completedNames: Set<string> = new Set(),
    matchMode: MatchMode = "dni"
): number {
    return csv.rows.filter((row) =>
        isRowCompleted(row, completedDnis, completedNames, matchMode)
    ).length;
}

export function rowToString(row: CSVRow, index: number, completedDnis: Set<string> = new Set()){
    const emoji = isRowCompleted(row, completedDnis) ? "🟢" : "🔴";
    const data = Array.from(mapMap(row,(k,v) =>[k,`${k}=${v}`]).values()).join(", ")
    return `${emoji} ${index}: ${data}`
}

export function autofillDataToString(rows: CSVData, completedDnis: Set<string> = new Set()) {
    let asStr = rows.map((v,i,a) =>rowToString(v,i,completedDnis))
    return asStr.join("\n")
}

export type ColumnRole = "required" | "optional" | "unused";

export interface ColumnRolesConfig {
    requiredColumns: string[];
    optionalColumns: string[];
}

export function getColumnRole(
    columnName: string,
    config?: ColumnRolesConfig
): ColumnRole {
    if (!config) {
        return "optional";
    }
    const normalized = columnName.trim().toLowerCase();
    if (config.requiredColumns.some((c) => c.trim().toLowerCase() === normalized)) {
        return "required";
    }
    if (config.optionalColumns.some((c) => c.trim().toLowerCase() === normalized)) {
        return "optional";
    }
    return "unused";
}

export interface ResultTableRow {
    index: number;
    status: RowCompletionStatus;
    completed: boolean;
    emoji: string;
    values: string[];
}

export interface ResultTableModel {
    headers: string[];
    columnRoles: (ColumnRole | "meta")[];
    rows: ResultTableRow[];
}

const STATUS_EMOJIS: Record<RowCompletionStatus, string> = {
    dni: "🟢",
    name: "●",
    none: "🔴",
};

const STATUS_TITLES: Record<RowCompletionStatus, string> = {
    dni: "Completado (por DNI)",
    name: "Completado por nombre (coincidencia aproximada, revisar)",
    none: "Pendiente",
};

export function buildResultTableModel(
    csv: CSV,
    completedDnis: Set<string> = new Set(),
    maxRows = Infinity,
    columnRoles?: ColumnRolesConfig,
    completedNames: Set<string> = new Set(),
    matchMode: MatchMode = "dni"
): ResultTableModel {
    const shortRows = csv.rows.slice(0, Math.min(maxRows, csv.rows.length));
    return {
        headers: ["#", "Estado", ...csv.header],
        columnRoles: [
            "meta",
            "meta",
            ...csv.header.map((col) => getColumnRole(col, columnRoles)),
        ],
        rows: shortRows.map((row, idx) => {
            const status = getRowCompletionStatus(
                row,
                completedDnis,
                completedNames,
                matchMode
            );
            return {
                index: idx + 1,
                status,
                completed: status !== "none",
                emoji: STATUS_EMOJIS[status],
                values: csv.header.map((col) => row.get(col) ?? ""),
            };
        }),
    };
}

const COLUMN_ROLE_TITLES: Record<ColumnRole, string> = {
    required: "Columna obligatoria para identificar estudiantes",
    optional: "Columna opcional usada para autocompletar",
    unused: "Columna no utilizada por el autocompletado",
};

export class AutofillResultUI extends UI {
    
    
    public root = document.createElement("div")
    protected result = document.createElement("div")
    protected status = document.createElement("span")
    protected legend = document.createElement("div")
    constructor(protected maxRows=Infinity, protected columnRoles?: ColumnRolesConfig){
        super()
        const autofillDataViewerLabel = fromHTML(`<p style="display:block">Resultado de la carga: </p>`)
        autofillDataViewerLabel.appendChild(this.status)
        this.legend.id = "autofillColumnLegend"
        this.legend.style.display = "none"
        this.legend.appendChild(
            fromHTML(`<span class="autofill-legend-item autofill-col-required" title="${COLUMN_ROLE_TITLES.required}">Obligatoria</span>`)
        )
        this.legend.appendChild(
            fromHTML(`<span class="autofill-legend-item autofill-col-optional" title="${COLUMN_ROLE_TITLES.optional}">Opcional</span>`)
        )
        this.legend.appendChild(
            fromHTML(`<span class="autofill-legend-item autofill-col-unused" title="${COLUMN_ROLE_TITLES.unused}">No se usa</span>`)
        )
        this.result.id = "autofillResult"
        this.root.appendChild(autofillDataViewerLabel)
        this.root.appendChild(this.legend)
        this.root.appendChild(this.result)
    }

    setColumnRoles(columnRoles: ColumnRolesConfig) {
        this.columnRoles = columnRoles
    }
    
    update(
        result:CSVParseResult,
        completedDnis: Set<string> = new Set(),
        completedNames: Set<string> = new Set(),
        matchMode: MatchMode = "dni"
    ){
        result.doLeft(error => {
            this.legend.style.display = "none"
            this.result.innerHTML = ""
            const errorPre = document.createElement("pre")
            errorPre.className = "autofill-result-error"
            errorPre.textContent = error
            this.result.appendChild(errorPre)
            this.status.innerText = "❌"
         })
         result.doRight(csv => {
            const model = buildResultTableModel(
                csv,
                completedDnis,
                this.maxRows,
                this.columnRoles,
                completedNames,
                matchMode
            )
            this.legend.style.display = "flex"
            this.result.innerHTML = ""

            const table = document.createElement("table")
            table.id = "autofillResultTable"
            table.className = "table table-bordered table-condensed"

            const thead = document.createElement("thead")
            const headerRow = document.createElement("tr")
            model.headers.forEach((h, i) => {
                const th = document.createElement("th")
                const role = model.columnRoles[i]
                if (role !== "meta") {
                    th.textContent = `${h} 🛈`
                    th.className = `autofill-col-${role}`
                    if (h.trim().toLowerCase() === "alumno" && role === "optional") {
                        th.title =
                            "Columna opcional para matcheo por nombre. Debe tener formato 'Apellido, Nombres' (sacados de Guaraní previamente)"
                    } else {
                        th.title = COLUMN_ROLE_TITLES[role]
                    }
                } else {
                    th.textContent = h
                }
                headerRow.appendChild(th)
            })
            thead.appendChild(headerRow)
            table.appendChild(thead)

            const tbody = document.createElement("tbody")
            const fragment = document.createDocumentFragment()
            model.rows.forEach((row) => {
                const tr = document.createElement("tr")

                const indexTd = document.createElement("td")
                indexTd.textContent = String(row.index)
                tr.appendChild(indexTd)

                const statusTd = document.createElement("td")
                statusTd.className = `autofill-status-cell autofill-status-${row.status}`
                statusTd.textContent = row.emoji
                statusTd.title = STATUS_TITLES[row.status]
                tr.appendChild(statusTd)

                row.values.forEach((val, colIdx) => {
                    const td = document.createElement("td")
                    td.textContent = val
                    const role = model.columnRoles[colIdx + 2]
                    if (role !== "meta") {
                        td.className = `autofill-col-${role}`
                    }
                    tr.appendChild(td)
                })

                fragment.appendChild(tr)
            })
            tbody.appendChild(fragment)
            table.appendChild(tbody)
            this.result.appendChild(table)

            const completedCount = countCompletedInCSV(
                csv,
                completedDnis,
                completedNames,
                matchMode
            );
            this.status.innerText = `✅ (Filas: ${csv.rows.length}, Columnas: ${csv.header.length}, Completados: ${completedCount}/${csv.rows.length})`
             
         });
    }

    
}
