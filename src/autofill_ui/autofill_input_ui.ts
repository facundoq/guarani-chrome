import { Settings } from "../settings";
import {AutofillParser} from "../input/parser"
import { CSVData, CSVHeader, stripBom } from "../input/csv";
import {fromHTML,appendChildren,UI} from "../utils/dom_utils"

export async function readUploadedFileText(file: {
  text?: () => Promise<string>;
}): Promise<string> {
  if (typeof file.text === "function") {
    return stripBom(await file.text());
  }
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(stripBom(String(reader.result ?? "")));
    reader.onerror = () =>
      reject(reader.error ?? new Error("Error reading uploaded file"));
    reader.readAsText(file as unknown as Blob);
  });
}

export class AutofillInputUI extends UI {
    root = document.createElement("div")
    protected label: HTMLLabelElement
    protected requiredBadge: HTMLSpanElement
    protected optionalBadge: HTMLSpanElement

    constructor(inputCSV:string,changeCallback:CallableFunction,requiredColumns:string[],dataColumns:string[]){
        super()
        this.root.id="autofillInputUI"

        this.label = fromHTML(`<label for="autofillInput" style="display:block">Carga de CSV/TSV (pegar texto o subir archivo; separado por ';' o tabulación) 🛈:</label>`) as HTMLLabelElement

        const columnsHelp = fromHTML(`<div id="autofillColumnsHelp"></div>`) as HTMLDivElement
        const columnsHelpTitle = document.createElement("span")
        columnsHelpTitle.className = "autofill-columns-help-title"
        columnsHelpTitle.textContent = "Requisitos columnas:"
        this.requiredBadge = document.createElement("span")
        this.requiredBadge.className = "autofill-legend-item autofill-col-required"
        this.optionalBadge = document.createElement("span")
        this.optionalBadge.className = "autofill-legend-item autofill-col-optional"
        const ignoredBadge = document.createElement("span")
        ignoredBadge.className = "autofill-legend-item autofill-col-unused"
        ignoredBadge.textContent = "Otras columnas se pueden incluir, pero se ignoran"
        appendChildren(columnsHelp, [columnsHelpTitle, this.requiredBadge, this.optionalBadge, ignoredBadge])
        this.setColumnsHelp(requiredColumns, dataColumns)

        const fileUploadContainer = fromHTML(`<div id="autofillFileUploadContainer"></div>`) as HTMLDivElement
        const fileInput = fromHTML(
          `<input type="file" id="autofillFileInput" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain" style="display:none;">`
        ) as HTMLInputElement
        const fileButton = fromHTML(
          `<button type="button" id="autofillFileButton" class="btn btn-small" title="Cargar archivo CSV o TSV desde tu computadora"> 📂 Cargar archivo CSV/TSV </button>`
        ) as HTMLButtonElement
        const fileNameSpan = fromHTML(`<span id="autofillFileName"></span>`) as HTMLSpanElement
        appendChildren(fileUploadContainer, [fileInput, fileButton, fileNameSpan])

        const autofillDataInput = fromHTML(`
        <textarea type="text" name="autofill" 
        id="autofillInput">${inputCSV}</textarea>`) as HTMLTextAreaElement

        const loadFile = async (file: File) => {
          try {
            const content = await readUploadedFileText(file)
            autofillDataInput.value = content
            fileNameSpan.innerText = file.name
            changeCallback(content)
          } catch (error) {
            console.error("GUARANI-CHROME: Error reading uploaded file", error)
            fileNameSpan.innerText = "Error al leer el archivo"
          }
        }

        fileButton.onclick = () => fileInput.click()
        fileInput.onchange = () => {
          if (fileInput.files && fileInput.files.length > 0) {
            loadFile(fileInput.files[0])
            fileInput.value = ""
          }
        }

        autofillDataInput.addEventListener("dragover", (e) => {
          e.preventDefault()
        })
        autofillDataInput.addEventListener("drop", (e) => {
          if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
            e.preventDefault()
            loadFile(e.dataTransfer.files[0])
          }
        })

        this.root.appendChild(this.label)
        this.root.appendChild(columnsHelp)
        this.root.appendChild(fileUploadContainer)
        this.root.appendChild(autofillDataInput)
        
        autofillDataInput.onchange = e => changeCallback(autofillDataInput.value)
        autofillDataInput.addEventListener('input', e => changeCallback(autofillDataInput.value))

    }

    setColumnsHelp(requiredColumns: string[], dataColumns: string[]) {
        const formattedOptional = dataColumns.map((col) =>
            col === "alumno"
                ? 'alumno (formato "Apellido, Nombres", sacados de Guaraní)'
                : col
        );
        this.label.title = `El formato de entrada es de un CSV o TSV, con campos separados por ';' o tabulación (TAB). Podés pegar el texto o cargar un archivo. No se permiten comas (',') como separador porque los nombres en Guaraní contienen coma.\nSe requiere al menos la columna obligatoria y una columna de datos:\n
      Obligatorias: ${requiredColumns.join(", ")}.
      Opcionales: ${formattedOptional.join(", ")}.
      Otras columnas se pueden incluir, pero se ignoran.
      `
        this.requiredBadge.textContent = `Obligatorias: ${requiredColumns.join(", ")}`
        this.optionalBadge.textContent = `Opcionales (al menos una): ${formattedOptional.join(", ")}`
    }

}