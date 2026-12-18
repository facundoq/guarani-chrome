import {  Settings} from "../settings";
import { BaseAutofill, AutofillCursada, createStudentMatcher } from "../autofill/autofill";
import { AutofillConfigUI } from "./autofill_config_ui";
import { AutofillOverwriteConfigUI } from "./autofill_overwrite_ui";
import {
  fromHTML,
  appendChildren,
  UI,
  toggleElement,
} from "../utils/dom_utils";
import { AutofillStatsUI } from "./autofill_status_ui";
import { CSV } from "../input/csv";
import { StudentCursada } from "../guarani/StudentCursada";
import { AutofillParser } from "../input/parser";
import { CSVCursadaConfig } from "../input/CSVCursadaConfig";
import { Student } from "../guarani/Student";
import { enableSaveButtons, getSaveButtons } from "../save_button";
import { getNextPageUrl } from "../pagination_reload";
import {
  createRenglonesSaveWaiter,
  isAutoModeActive,
  runAutoModeStep,
  setAutoModeActive,
} from "../autofill/auto_mode";


function shortenToolButtonsNames() {
  const autocomplete = document.getElementById("js-colapsar-autocompletar")
  if (autocomplete){
    autocomplete.children[1].innerHTML ="Autocompletar básico";
  }

  const scale = document.getElementById("ver_escala_regularidad")
  if (scale){
    scale.innerHTML = "Glosario";
  }
}

export class AutofillUI extends UI {
  // Create a bar above main form
  root = fromHTML(`<div id="autofillBar"> </div>`);

  constructor(protected rowsElement: HTMLElement[],public autofill:BaseAutofill,settings:Settings) {
    super();

    // add a container with the autofill config, a toggle button to open/close it, and an autofill button to operate it
    const toggleButton = fromHTML(
      `<button id="autofillAdvanced" class="btn btn-small" href="#" title="Abrir o cerrar la configuración para cargar los datos CSV/TSV (separado por ';' o tabulación) de la materia actual"><i class="icon-wrench"></i> Configuración </button>`
    );
    const autofillStartButton = fromHTML(
      `<button type='button' class="btn btn-small" title="Autocompletar la página actual en base a los datos CSV/TSV cargados en la configuración"> 📝 Autocompletar Página </button>`
    ) as HTMLButtonElement;
    const autoModeButton = fromHTML(
      `<button id="autofillAutoModeBtn" type="button" class="btn btn-small" title="Iniciar Autocompletar Automatizado: rellena, guarda y avanza a la siguiente página automáticamente"> ▶ Autocompletar Automatizado </button>`
    ) as HTMLButtonElement;

    const runFill = (csv: CSV) => {
      const result = this.autofill.autofill(
        rowsElement,
        csv,
        settings.overwriteOnAutofill,
        createStudentMatcher(settings.matchMode)
      );
      if (result.filledCount > 0) {
        enableSaveButtons();
        try {
          sessionStorage.hay_cambios = "true";
        } catch (_) {}
        console.log(
          `GUARANI-CHROME: Habilitando botón Guardar (${result.filledCount} estudiantes completados)`
        );
      }
      return result;
    };

    autofillStartButton.onclick = () => {
      autofillConfigUI.data.doRight((csv) => {
        runFill(csv);
      });
    };

    let csvValid = false;
    let autoRunning = false;
    let cancelPendingSave: (() => void) | null = null;
    let pendingAutoTimer: number | null = null;

    const updateAutoButtonUI = () => {
      const active = isAutoModeActive(autofill.operationType, autofill.subjectName);
      if (active) {
        autoModeButton.innerText = " ⏸ Autocompletar Automatizado ";
        autoModeButton.classList.add("btn-warning");
        autoModeButton.title = "Pausar Autocompletar Automatizado";
        autoModeButton.disabled = false;
      } else {
        autoModeButton.innerText = " ▶ Autocompletar Automatizado ";
        autoModeButton.classList.remove("btn-warning");
        autoModeButton.title =
          "Iniciar Autocompletar Automatizado: rellena, guarda y avanza a la siguiente página automáticamente";
        autoModeButton.disabled = !csvValid;
      }
    };

    const stopAutoMode = (reason?: string) => {
      setAutoModeActive(autofill.operationType, autofill.subjectName, false);
      if (pendingAutoTimer !== null) {
        window.clearTimeout(pendingAutoTimer);
        pendingAutoTimer = null;
      }
      cancelPendingSave?.();
      cancelPendingSave = null;
      autoRunning = false;
      updateAutoButtonUI();
      if (reason) {
        console.log(`GUARANI-CHROME: Modo AUTOFILL detenido (${reason})`);
      }
    };

    const startAutoStep = async () => {
      if (autoRunning || !isAutoModeActive(autofill.operationType, autofill.subjectName)) {
        return;
      }
      if (!autofillConfigUI.data || autofillConfigUI.data.isLeft()) {
        stopAutoMode("invalid-csv");
        return;
      }
      const csv = autofillConfigUI.data.get() as CSV;
      autoRunning = true;
      try {
        await runAutoModeStep({
          isActive: () => isAutoModeActive(autofill.operationType, autofill.subjectName),
          stop: stopAutoMode,
          fillPage: () => runFill(csv),
          waitForPendingSaves: () => settings.waitForPendingSaves(),
          hasUnsavedChanges: () =>
            document.querySelector(".form-renglones .js-modificado") !== null,
          triggerSaveAndWait: async () => {
            const renglones = document.getElementById("renglones");
            const saveBtn = getSaveButtons()[0];
            if (!renglones || !saveBtn) {
              return { ok: false, reason: "missing-save-button" };
            }
            if (renglones.querySelector(".error-renglon, .error")) {
              return { ok: false, reason: "validation-error" };
            }
            const waiter = createRenglonesSaveWaiter(renglones);
            cancelPendingSave = waiter.cancel;
            saveBtn.click();
            return await waiter.promise;
          },
          getNextUrl: () => getNextPageUrl(document, window.location.href),
          navigate: (url) => window.location.assign(url),
        });
      } finally {
        autoRunning = false;
        cancelPendingSave = null;
      }
    };

    autoModeButton.onclick = () => {
      if (isAutoModeActive(autofill.operationType, autofill.subjectName)) {
        stopAutoMode("paused-by-user");
      } else if (csvValid) {
        setAutoModeActive(autofill.operationType, autofill.subjectName, true);
        updateAutoButtonUI();
        startAutoStep();
      }
    };
    

    const config = fromHTML(
      `<div id="autofillConfigContainer" style="display:none;"> </div>`
    );
    const controls = fromHTML(`<div id="autofillControlsContainer"> </div>`);
    const statsRow = fromHTML(`<div id="autofillStatsRow"> </div>`);
    const buttonsRow = fromHTML(`<div id="autofillButtonsRow"> </div>`);
    toggleButton.onclick = () => {
      toggleElement(config, "block");
    };

    let autofillConfigUI: AutofillConfigUI;
    const statsUI = new AutofillStatsUI(rowsElement, autofill, settings, () => {
      autofillConfigUI?.refreshResult();
    });
    const overwriteUI = new AutofillOverwriteConfigUI(settings);
    statsRow.appendChild(statsUI.root);
    buttonsRow.appendChild(overwriteUI.root);
    buttonsRow.appendChild(autofillStartButton);
    buttonsRow.appendChild(autoModeButton);
    buttonsRow.appendChild(toggleButton);

    controls.appendChild(statsRow);
    controls.appendChild(buttonsRow);

    this.root.appendChild(controls);
    this.root.appendChild(config);

    autofillConfigUI = new AutofillConfigUI(autofill,result =>{
      csvValid = result.isRight();
      result.doLeft(error => {
        autofillStartButton.disabled = true
        if (isAutoModeActive(autofill.operationType, autofill.subjectName)) {
          stopAutoMode("invalid-csv");
        }
     })
     result.doRight(csv => {
         autofillStartButton.disabled = false
     });
     updateAutoButtonUI();
     statsUI.updateCSV(result);
    },settings);
    config.appendChild(autofillConfigUI.root);

    updateAutoButtonUI();
    if (isAutoModeActive(autofill.operationType, autofill.subjectName) && csvValid) {
      const schedule = () => {
        if (!isAutoModeActive(autofill.operationType, autofill.subjectName)) {
          return;
        }
        pendingAutoTimer = window.setTimeout(() => {
          pendingAutoTimer = null;
          startAutoStep();
        }, 400);
      };
      if (document.readyState === "complete") {
        schedule();
      } else {
        window.addEventListener("load", schedule, { once: true });
      }
    }
  }
}


export function addAutofillUI(rows:HTMLElement[],settings:Settings,autofill:BaseAutofill) {
  const autofillUI = new AutofillUI(rows,autofill,settings)
  const renglones = document.getElementById("renglones")
  renglones.parentElement.insertBefore(autofillUI.root, renglones)
  shortenToolButtonsNames()
}
