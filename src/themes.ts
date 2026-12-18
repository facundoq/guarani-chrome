import { fromHTML, ready,UI } from "./utils/dom_utils";
import { Settings } from "./settings";
import { mapValues } from "./utils/utils";

function addCSS(href){
    const trueHref =chrome.runtime.getURL(href)
    var link = document.createElement('link');
    link.setAttribute('rel', 'stylesheet');
    link.setAttribute('href', trueHref);
    link.setAttribute('type', "text/css");
    // link.setAttribute('disabled', "disabled");
    document.head.appendChild(link);

    return link
}


class ThemesUI extends UI{

    root = fromHTML(`<select type="text" name="theme" id="theme">
    <option value="light">Claro 🌕</option>
    <option value="dark">Oscuro 🌑</option>
    </select>`) as HTMLSelectElement

    constructor(public themes:Map<string,HTMLLinkElement>,public settings:Settings){
        super()
        this.root.value = settings.theme
        this.root.addEventListener('change', (event) => this.updateTheme(true))
        this.updateTheme(false)
        

        
    }

    updateTheme(persist = true){
        const newTheme = this.root.value
        console.log(`GUARANI-CHROME: Changing theme to "${newTheme}"`)
        if (persist) {
            this.settings.theme=newTheme
            this.settings.saveTheme()
        }
        //disable all themes
        this.themes.forEach((v,k) => v.disabled = true)
        //enable just this one
        if ( this.themes.has(newTheme)){
            this.themes.get(newTheme).disabled=false
        }
    }

    
} 



export function initializeThemeChooser(settings:Settings){
    console.log(`GUARANI-CHROME: initializing theme chooser`)
    const themeURLs = new Map(Object.entries(
        {"dark":"themes/dark.css",
         "light":"themes/light.css"
    }))
    
    const themes = mapValues(themeURLs, addCSS )
    // wait a bit for css files to load before creating ThemesUI
    window.setTimeout(() =>{
        const themesUI = new ThemesUI(themes,settings)
        let notifications = document.querySelector(".notificaciones")
        if (notifications){
            notifications.appendChild(themesUI.root)
        }else{
            console.log(`GUARANI-CHROME: Did not find element ".notificaciones" to append the theme chooser`)
        }    
    }, 100);
    
}




