import { observe } from "./utils/dom_utils";
//import { when_form_renglones_ready } from "./form_renglones";

export function getSaveButtons(root: ParentNode = document): HTMLInputElement[] {
    const buttons = root.querySelectorAll<HTMLInputElement>(
        '#js-btn-guardar, .form-renglones input[type="submit"][value="Guardar"]'
    );
    return Array.from(buttons);
}

export function enableSaveButtons(root: ParentNode = document): number {
    const buttons = getSaveButtons(root);
    buttons.forEach((btn) => {
        btn.disabled = false;
        btn.removeAttribute("disabled");
    });
    return buttons.length;
}

export function addSaveButton(form_renglones){
    const basic_save_button = document.querySelector("#js-btn-guardar") as HTMLInputElement;
    if (!basic_save_button) {
      return;
    }
    const save_button = document.createElement("input")
    save_button.type ="submit"
    save_button.value = "Guardar"
    save_button.classList.add("btn","btn-info","btn-small","pull-right")
    save_button.id="js-btn-guardar-bottom"
    save_button.disabled = basic_save_button.disabled;
     
    save_button.onclick = () =>{
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    form_renglones.appendChild(save_button);
    const update = function(){save_button.disabled = basic_save_button.disabled ;}

    observe(basic_save_button,update,{ attributes: true,subtree:true, childList:true,},false)
  }



//when_form_renglones_ready(add_save_button)
