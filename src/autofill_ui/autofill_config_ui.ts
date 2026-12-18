import { Settings } from "../settings";
import {AutofillParser} from "../input/parser"
import { CSV, CSVData,CSVHeader } from "../input/csv";
import {fromHTML,appendChildren,UI} from "../utils/dom_utils"

import { AutofillMatchModeUI } from "./autofill_match_mode_ui";
import { AutofillResultUI } from "./autofill_result_ui";
import { AutofillInputUI } from "./autofill_input_ui";
import { BaseAutofill } from "../autofill/autofill";
import { Either } from "../utils/utils";

export class AutofillConfigUI extends UI{
    
    root = fromHTML(`<div id="autofillConfig" ></div>`) as HTMLDivElement
    
    public data : Either<string,CSV>
    protected autofillResultUI: AutofillResultUI

    constructor(protected autofill:BaseAutofill,onParseCallback:CallableFunction,protected settings:Settings){
        super()
        const getOptionalColumns = () =>
            settings.matchMode === "dni_then_name"
                ? [...autofill.parser.config.dataColumns, "alumno"]
                : autofill.parser.config.dataColumns

        const inputCSV = settings.getAutofillData(autofill.operationType,autofill.subjectName)
        this.autofillResultUI = new AutofillResultUI(Infinity, {
            requiredColumns: autofill.parser.config.requiredColumns,
            optionalColumns: getOptionalColumns(),
        })
        
        const inputUpdate = (inputCSV: string, persist = true) => {
            if (persist) {
                settings.saveAutofillData(autofill.operationType,autofill.subjectName,inputCSV)
            }
            this.data = autofill.parse(inputCSV);
            this.refreshResult()
            onParseCallback(this.data)
        }
        const inputUI = new AutofillInputUI(inputCSV, (val: string) => inputUpdate(val, true),autofill.parser.config.requiredColumns,getOptionalColumns())
        const matchModeUI = new AutofillMatchModeUI(settings, () => {
            const optionalColumns = getOptionalColumns()
            inputUI.setColumnsHelp(autofill.parser.config.requiredColumns, optionalColumns)
            this.autofillResultUI.setColumnRoles({
                requiredColumns: autofill.parser.config.requiredColumns,
                optionalColumns,
            })
            this.refreshResult()
        })
        appendChildren(this.root, [matchModeUI.root, inputUI.root, this.autofillResultUI.root])

        inputUpdate(inputCSV, false)

    
    }

    refreshResult() {
        if (this.data) {
            const completedDnis = this.settings.getCompletedStudents(
                this.autofill.operationType,
                this.autofill.subjectName
            )
            const completedNames = this.settings.getCompletedNames(
                this.autofill.operationType,
                this.autofill.subjectName
            )
            this.autofillResultUI.update(
                this.data,
                completedDnis,
                completedNames,
                this.settings.matchMode
            )
        }
    }
}