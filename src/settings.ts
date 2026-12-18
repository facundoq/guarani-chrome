import { normalizeName } from "./autofill/name_matcher";
import { CSV } from "./input/csv";

type AutofillDataMap = { [key: string]: string }
type CompletedStudentsMap = { [key: string]: string[] }
export type MatchMode = "dni" | "dni_then_name"

function mergeCompletedLists(
  existing: string[],
  completedDnis: Iterable<string>,
  uncompletedDnis: Iterable<string> = []
): { list: string[]; changed: boolean } {
  const current = new Set(existing)
  const completedSet = new Set(
    Array.from(completedDnis)
      .map(d => d.trim())
      .filter(d => d !== "")
  )
  let changed = false

  for (const dni of completedSet) {
    if (!current.has(dni)) {
      current.add(dni)
      changed = true
    }
  }

  for (const rawDni of uncompletedDnis) {
    const dni = rawDni.trim()
    if (dni !== "" && !completedSet.has(dni) && current.has(dni)) {
      current.delete(dni)
      changed = true
    }
  }

  return { list: Array.from(current), changed }
}

function storageGetLocal<T extends Record<string, unknown>>(defaults: T): Promise<T> {
  return new Promise(resolve => {
    chrome.storage.local.get(defaults, values => {
      resolve(values as T)
    })
  })
}

export class Settings {

  static Keys = {
    // MissingStudents:"missingStudents",
    Theme: "theme",
    OverwriteOnAutofill: "overwriteOnAutofill",
    AutofillDataCSV: "autofillDataCSV",
    CompletedStudents: "completedStudents",
    CompletedStudentNames: "completedStudentNames",
    MatchMode: "matchMode",
    Version: "version"
    // Unmatched:"unmatched"
  }

  static defaultSettings = {
    [Settings.Keys.Theme]: "dark",
    [Settings.Keys.OverwriteOnAutofill]: false,
    [Settings.Keys.AutofillDataCSV]: {},
    [Settings.Keys.CompletedStudents]: {},
    [Settings.Keys.CompletedStudentNames]: {},
    [Settings.Keys.MatchMode]: "dni",
    [Settings.Keys.Version]: "2"
    // [Settings2.Keys.Unmatched]:[],
  }


  static CheckVersion(callback: CallableFunction) {
    chrome.storage.local.get(Settings.Keys.Version, settings => {
      const currentVersion = this.defaultSettings[Settings.Keys.Version] 
      const settingsVersion = settings[Settings.Keys.Version] 
      if (settingsVersion != currentVersion) {
        // if versions don`t match, clear local storage and restart settings to prevent errors
        console.log(`GUARANI-CHROME: New version ${currentVersion} found, deleting settings from ${settingsVersion} `)
        chrome.storage.local.clear()
        chrome.storage.sync.clear()
        chrome.storage.local.set({[Settings.Keys.Version]:currentVersion})
      }
      callback()
    })
  }
  static RestoreFromStorage(callback: CallableFunction) {
    console.log(`GUARANI-CHROME: Initializing settings... `)
    this.CheckVersion(() => {
      // console.log(`Initialized with settings: ${Object.entries(v)}`)
      chrome.storage.local.get(Settings.defaultSettings, values => {
        const s = new Settings(
          values[Settings.Keys.Theme],
          values[Settings.Keys.OverwriteOnAutofill],
          values[Settings.Keys.AutofillDataCSV],
          values[Settings.Keys.Version],
          values[Settings.Keys.CompletedStudents],
          values[Settings.Keys.MatchMode],
          values[Settings.Keys.CompletedStudentNames])
        s.listenToStorageChanges()
        callback(s)
      })
    })
  }

  private storageWriteQueue: Promise<void> = Promise.resolve()
  private completedListeners = new Set<() => void>()
  private storageListenerAttached = false

  constructor(
    public theme: string = "dark",
    public overwriteOnAutofill: boolean = true,
    public autofillData: AutofillDataMap = {},
    public version: string = "2",
    public completedStudents: CompletedStudentsMap = {},
    public matchMode: MatchMode = "dni",
    public completedStudentNames: CompletedStudentsMap = {},
    // public  unmatched:Map<string,string>,
  ) {

  }

  listenToStorageChanges() {
    if (
      this.storageListenerAttached ||
      typeof chrome === "undefined" ||
      !chrome.storage?.onChanged?.addListener
    ) {
      return
    }
    this.storageListenerAttached = true
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local") {
        return
      }
      if (Settings.Keys.Theme in changes) {
        this.theme = changes[Settings.Keys.Theme].newValue
      }
      if (Settings.Keys.OverwriteOnAutofill in changes) {
        this.overwriteOnAutofill = changes[Settings.Keys.OverwriteOnAutofill].newValue
      }
      if (Settings.Keys.AutofillDataCSV in changes) {
        this.autofillData = changes[Settings.Keys.AutofillDataCSV].newValue ?? {}
      }
      let shouldNotifyCompleted = false
      if (Settings.Keys.MatchMode in changes) {
        this.matchMode = changes[Settings.Keys.MatchMode].newValue ?? "dni"
        shouldNotifyCompleted = true
      }
      if (Settings.Keys.CompletedStudents in changes) {
        this.completedStudents = changes[Settings.Keys.CompletedStudents].newValue ?? {}
        shouldNotifyCompleted = true
      }
      if (Settings.Keys.CompletedStudentNames in changes) {
        this.completedStudentNames =
          changes[Settings.Keys.CompletedStudentNames].newValue ?? {}
        shouldNotifyCompleted = true
      }
      if (shouldNotifyCompleted) {
        this.notifyCompletedListeners()
      }
    })
  }

  onCompletedStudentsChange(listener: () => void): () => void {
    this.completedListeners.add(listener)
    return () => {
      this.completedListeners.delete(listener)
    }
  }

  private notifyCompletedListeners() {
    this.completedListeners.forEach(listener => listener())
  }

  waitForPendingSaves(): Promise<void> {
    return this.storageWriteQueue
  }

  save(callback: CallableFunction = () => { }) {
    const s = {
      [Settings.Keys.Theme]: this.theme,
      [Settings.Keys.OverwriteOnAutofill]: this.overwriteOnAutofill,
      [Settings.Keys.AutofillDataCSV]: this.autofillData,
      [Settings.Keys.CompletedStudents]: this.completedStudents,
      [Settings.Keys.CompletedStudentNames]: this.completedStudentNames,
      [Settings.Keys.MatchMode]: this.matchMode,
      [Settings.Keys.Version]: this.version
    }

    chrome.storage.local.set(s).then(() => callback())

  }

  saveTheme(callback: CallableFunction = () => { }) {
    chrome.storage.local.set({ [Settings.Keys.Theme]: this.theme }).then(() => callback())
  }

  saveOverwrite(callback: CallableFunction = () => { }) {
    chrome.storage.local
      .set({ [Settings.Keys.OverwriteOnAutofill]: this.overwriteOnAutofill })
      .then(() => callback())
  }

  saveMatchMode(callback: CallableFunction = () => { }) {
    this.notifyCompletedListeners()
    if (typeof chrome === "undefined" || !chrome.storage?.local) {
      callback()
      return
    }
    chrome.storage.local
      .set({ [Settings.Keys.MatchMode]: this.matchMode })
      .then(() => callback())
  }

  saveAutofillData(
    operation: string,
    subject: string,
    data: string,
    callback: CallableFunction = () => { }
  ) {
    this.setAutofillData(operation, subject, data)
    if (typeof chrome === "undefined" || !chrome.storage?.local) {
      callback()
      return
    }
    const id = this.getDataID(operation, subject)
    this.storageWriteQueue = this.storageWriteQueue.then(async () => {
      const res = await storageGetLocal({
        [Settings.Keys.AutofillDataCSV]: {} as AutofillDataMap,
      })
      const latest = { ...(res[Settings.Keys.AutofillDataCSV] ?? {}) }
      latest[id] = data
      this.autofillData = latest
      await chrome.storage.local.set({ [Settings.Keys.AutofillDataCSV]: latest })
      callback()
    })
  }

  getDataID(operation: string, subject: string) {
    return `${operation}_${subject}`
  }
  getAutofillData(operation: string, subject = "") {
    return this.autofillData[this.getDataID(operation, subject)] ?? ""
  }
  setAutofillData(operation, subject, data: string) {
    this.autofillData[this.getDataID(operation, subject)] = data
  }
  getCompletedStudents(operation: string, subject = ""): Set<string> {
    return new Set(this.completedStudents[this.getDataID(operation, subject)] ?? [])
  }
  setCompletedStudents(operation: string, subject: string, dnis: Iterable<string>) {
    this.completedStudents[this.getDataID(operation, subject)] = Array.from(new Set(dnis))
  }
  updateCompletedStudents(
    operation: string,
    subject: string,
    completedDnis: Iterable<string>,
    uncompletedDnis: Iterable<string> = []
  ): boolean {
    const id = this.getDataID(operation, subject)
    const { list, changed } = mergeCompletedLists(
      this.completedStudents[id] ?? [],
      completedDnis,
      uncompletedDnis
    )
    if (changed) {
      this.completedStudents[id] = list
    }
    return changed
  }

  getCompletedNames(operation: string, subject = ""): Set<string> {
    return new Set(this.completedStudentNames[this.getDataID(operation, subject)] ?? [])
  }
  updateCompletedNames(
    operation: string,
    subject: string,
    completedNames: Iterable<string>,
    uncompletedNames: Iterable<string> = []
  ): boolean {
    const id = this.getDataID(operation, subject)
    const normalizedCompleted = Array.from(completedNames)
      .map(n => normalizeName(n))
      .filter(n => n !== "")
    const normalizedUncompleted = Array.from(uncompletedNames)
      .map(n => normalizeName(n))
      .filter(n => n !== "")
    const { list, changed } = mergeCompletedLists(
      this.completedStudentNames[id] ?? [],
      normalizedCompleted,
      normalizedUncompleted
    )
    if (changed) {
      this.completedStudentNames[id] = list
    }
    return changed
  }

  syncCompletedStudents(
    operation: string,
    subject: string,
    completedDnis: Iterable<string>,
    uncompletedDnis: Iterable<string> = [],
    callback: CallableFunction = () => { },
    completedNames: Iterable<string> = [],
    uncompletedNames: Iterable<string> = []
  ): boolean {
    const completedList = Array.from(completedDnis)
    const uncompletedList = Array.from(uncompletedDnis)
    const normalizedCompletedNames = Array.from(completedNames)
      .map(n => normalizeName(n))
      .filter(n => n !== "")
    const normalizedUncompletedNames = Array.from(uncompletedNames)
      .map(n => normalizeName(n))
      .filter(n => n !== "")

    const dnisChanged = this.updateCompletedStudents(
      operation,
      subject,
      completedList,
      uncompletedList
    )
    const namesChanged = this.updateCompletedNames(
      operation,
      subject,
      normalizedCompletedNames,
      normalizedUncompletedNames
    )
    if (!dnisChanged && !namesChanged) {
      callback()
      return false
    }
    if (typeof chrome === "undefined" || !chrome.storage?.local) {
      callback()
      return true
    }
    const id = this.getDataID(operation, subject)
    this.storageWriteQueue = this.storageWriteQueue.then(async () => {
      const res = await storageGetLocal({
        [Settings.Keys.CompletedStudents]: {} as CompletedStudentsMap,
        [Settings.Keys.CompletedStudentNames]: {} as CompletedStudentsMap,
      })
      const latestDniMap = res[Settings.Keys.CompletedStudents] ?? {}
      const mergedDniMap: CompletedStudentsMap = { ...latestDniMap }
      const { list: dniList, changed: storageDniChanged } = mergeCompletedLists(
        mergedDniMap[id] ?? [],
        completedList,
        uncompletedList
      )
      if (storageDniChanged) {
        mergedDniMap[id] = dniList
      }
      this.completedStudents = mergedDniMap

      const latestNameMap = res[Settings.Keys.CompletedStudentNames] ?? {}
      const mergedNameMap: CompletedStudentsMap = { ...latestNameMap }
      const { list: nameList, changed: storageNameChanged } = mergeCompletedLists(
        mergedNameMap[id] ?? [],
        normalizedCompletedNames,
        normalizedUncompletedNames
      )
      if (storageNameChanged) {
        mergedNameMap[id] = nameList
      }
      this.completedStudentNames = mergedNameMap

      const toPersist: Record<string, unknown> = {}
      if (storageDniChanged) {
        toPersist[Settings.Keys.CompletedStudents] = mergedDniMap
      }
      if (storageNameChanged) {
        toPersist[Settings.Keys.CompletedStudentNames] = mergedNameMap
      }
      if (Object.keys(toPersist).length > 0) {
        await chrome.storage.local.set(toPersist)
      }
      this.notifyCompletedListeners()
      callback()
    })
    return true
  }
}
