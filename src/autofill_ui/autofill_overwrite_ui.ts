
import { Settings } from "../settings"
import {fromHTML,UI} from "../utils/dom_utils"

export class AutofillOverwriteConfigUI extends UI {

    root = fromHTML(`<div id="autofillOverwrite"></div>`) as HTMLDivElement
     
    constructor(public settings:Settings){
        super()
        const labelTitle = "Si está marcado, al autocompletar se sobreescriben los valores ya cargados (nota, condición, fecha, resultado) de los estudiantes. Si está desmarcado, solo se rellenan los estudiantes sin datos."
        this.root.title = labelTitle
        const label = fromHTML(`<label for="autofillOverwriteCheckbox" title="${labelTitle}">Sobreescribir valores 🛈 </label>`) as HTMLLabelElement
        const checkbox = fromHTML(`<input type="checkbox" id="autofillOverwriteCheckbox"/>`) as HTMLInputElement
        checkbox.checked = this.settings.overwriteOnAutofill
        checkbox.onchange = (e) => {
            this.settings.overwriteOnAutofill = checkbox.checked
            this.settings.saveOverwrite()            
        }
        this.root.appendChild(label)
        this.root.appendChild(checkbox)
    }
}