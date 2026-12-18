import { MatchMode, Settings } from "../settings";
import { fromHTML, UI } from "../utils/dom_utils";

export class AutofillMatchModeUI extends UI {
  root = fromHTML(`<div id="autofillMatchMode"></div>`) as HTMLDivElement;

  constructor(
    public settings: Settings,
    onChangeCallback: (mode: MatchMode) => void = () => {}
  ) {
    super();
    const labelTitle =
      "Elegí cómo identificar estudiantes en el CSV/TSV:\n- Solo por DNI: coincidencia exacta de DNI.\n- Primero DNI, luego nombre: intenta por DNI y, si no encuentra, busca coincidencia aproximada en la columna 'alumno' (que debe tener formato \"Apellido, Nombres\" sacados de Guaraní previamente, marcando la fila en amarillo).";
    const label = fromHTML(
      `<label for="autofillMatchModeSelect" title="${labelTitle}">Modo de búsqueda de estudiantes 🛈:</label>`
    ) as HTMLLabelElement;
    const select = fromHTML(
      `<select id="autofillMatchModeSelect">
        <option value="dni">Solo por DNI</option>
        <option value="dni_then_name">Primero DNI, luego nombre (columna 'alumno': "Apellido, Nombres")</option>
      </select>`
    ) as HTMLSelectElement;
    const hint = fromHTML(
      `<span id="autofillMatchModeHint">La columna "alumno" debe tener formato "Apellido, Nombres" (sacados de Guaraní previamente).</span>`
    ) as HTMLSpanElement;

    const updateHintVisibility = () => {
      hint.style.display = select.value === "dni_then_name" ? "inline" : "none";
    };

    select.value = this.settings.matchMode;
    updateHintVisibility();
    select.onchange = () => {
      const mode = select.value as MatchMode;
      this.settings.matchMode = mode;
      updateHintVisibility();
      this.settings.saveMatchMode();
      onChangeCallback(mode);
    };

    this.root.appendChild(label);
    this.root.appendChild(select);
    this.root.appendChild(hint);
  }
}
