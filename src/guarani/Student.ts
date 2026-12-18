import { fromHTML } from "../utils/dom_utils";



export abstract class Student {

  abstract fillableFields: string[]
  abstract fillableFieldsNames: string[]
  abstract fillableFieldsElements: (HTMLInputElement | HTMLSelectElement)[]

  getFillableFieldElement(name: string) {
    const i = this.fillableFieldsNames.indexOf(name)
    return this.fillableFieldsElements[i]
  }
  getFillableField(name: string) {
    const i = this.fillableFieldsNames.indexOf(name)
    return this.fillableFields[i]
  }

  static EmojiClass = "result-emoji"
  static EmojiSelector = `.${Student.EmojiClass}`


  static elementSelectors = {
    dni: ".identificacion",
    nombre: ".nombre",
    fecha: ".fecha",
    resultado: ".resultado",
    condicion: ".condicion",
    observacion: ".observacion",
  };

  constructor(public row: HTMLElement) {
    this.addResultEmojiElement()
  }

  addResultEmojiElement() {
    if (this.emojiElement) {
      // don't create element if it already exists
      return
    }
    const alumnoDiv = this.row.querySelector(".ficha-alumno").children[1];
    const emojiElement = fromHTML(`<span class="${Student.EmojiClass}"> <span>`);
    alumnoDiv.appendChild(emojiElement);
  }
  get emojiElement(): HTMLSpanElement {
    return this.row.querySelector(Student.EmojiSelector) as HTMLSpanElement
  }

  get dniElement(): HTMLSpanElement {
    return this.row.querySelector(Student.elementSelectors.dni) as HTMLSpanElement
  }

  get dni(): string {
    const text = (this.dniElement?.innerText ?? this.dniElement?.textContent ?? "").trim();
    return text.split(/\s+/)[1] ?? "";
  }

  get nombreElement(): HTMLSpanElement {
    return this.row.querySelector(Student.elementSelectors.nombre) as HTMLSpanElement
  }

  get nombre(): string {
    return (this.nombreElement?.innerText ?? this.nombreElement?.textContent ?? "").trim();
  }

  get fechaElement(): HTMLInputElement {
    return this.row.querySelector(Student.elementSelectors.fecha) as HTMLInputElement
  }
  get fecha(): string {
    return this.fechaElement.value;
  }
  set fecha(v: string) {
    this.fechaElement.value = v
  }

  abstract get notaElement(): HTMLSelectElement

  get nota(): string {
    const v = this.notaElement.value
    // nota uses - as no value
    return (v === "-") ? "" : v
  }
  set nota(v: string) {
    // nota uses - as no value
    v = (v === "") ? "-" : v
    this.notaElement.value = v
  }

  get resultadoElement(): HTMLSelectElement {
    return this.row.querySelector(Student.elementSelectors.resultado) as HTMLSelectElement
  }
  get resultado(): string {
    return this.resultadoElement.value;
  }
  set resultado(v: string) {
    this.resultadoElement.value = v
  }


  addToStudentTitle(message: string) {
    function appendToTitle(element: HTMLElement, s: string) {
      element.title = `${element.title}${s}`
    }
    appendToTitle(this.nombreElement, `\n Autofill: ${message}`)
    appendToTitle(this.dniElement, `\n Autofill: ${message}`)
    appendToTitle(this.emojiElement, `\n Autofill: ${message}`)
  }

  setStudentClass(klass) {
    this.row.classList.remove(...this.row.classList);
    this.row.classList.add(klass);
  }
  markFilledStudent() {
    this.setStudentClass("autofilledStudent");
    this.addEmojiStudent("✅");
    this.addToStudentTitle("ha sido completado automaticamente");
  }

  markOverwrittenStudent() {
    this.setStudentClass("modifiedStudent");
    this.addEmojiStudent("✏️");
    this.addToStudentTitle("ha sido editado automáticamente");
  }
  markNameMatchedStudent(wasEmpty = true) {
    this.setStudentClass("nameMatchedStudent");
    this.addColoredIndicator("●", "#9acd32");
    const action = wasEmpty ? "completado" : "editado";
    this.addToStudentTitle(
      `ha sido ${action} por coincidencia aproximada de nombre (revisar)`
    );
  }
  addColoredIndicator(symbol: string, color: string) {
    const span = document.createElement("span");
    span.className = "name-match-indicator";
    span.style.color = color;
    span.style.fontWeight = "bold";
    span.textContent = symbol;
    this.emojiElement.appendChild(span);
  }
  markUnmatchedStudent(matches) {
    this.setStudentClass("unmatchedStudent");
    this.addEmojiStudent("❌");
    this.addToStudentTitle("no se pudo encontrar en el csv");
  }
  addEmojiStudent(emoji) {
    this.emojiElement.innerText = `${this.emojiElement.innerText}${emoji}`
  }
  markAlreadyFilledStudent() {
    this.setStudentClass("alreadyFilledStudent");
    this.addEmojiStudent("⚠️");
    this.addToStudentTitle("No se modificó porque ya tenía valores cargados");
  }


  get emptyFields() {
    return this.fillableFields.filter(f => f === "")
  }
  get isFull() {
    return this.emptyFields.length === 0;
  }
  get isEmpty() {
    return this.emptyFields.length == this.fillableFields.length;
  }


}