import en from "./locales/en.js";
import pl from "./locales/pl.js";

const dictionaries = { en, pl };
const storageKey = "secret-santa.language";
const messageValues = new WeakMap();

function initialLanguage() {
    try {
        const saved = localStorage.getItem(storageKey);
        if (Object.hasOwn(dictionaries, saved)) return saved;
    } catch {
        // The switch still works if browser storage is unavailable.
    }

    for (const locale of navigator.languages ?? [navigator.language]) {
        const language = locale.toLowerCase().split("-")[0];
        if (Object.hasOwn(dictionaries, language)) return language;
    }

    return "en";
}

let language = initialLanguage();

export function t(key, values = {}) {
    const template = dictionaries[language][key] ?? en[key] ?? key;

    return template.replace(/\{(\w+)\}/g, (placeholder, name) =>
        Object.hasOwn(values, name) ? String(values[name]) : placeholder
    );
}

function translateElement(element) {
    element.textContent = t(element.dataset.i18n, messageValues.get(element));
}

export function setMessage(element, key, values = {}) {
    if (!key) {
        delete element.dataset.i18n;
        messageValues.delete(element);
        element.textContent = "";
        return;
    }

    element.dataset.i18n = key;
    messageValues.set(element, values);
    translateElement(element);
}

function renderLanguage() {
    document.documentElement.lang = language;

    for (const element of document.querySelectorAll("[data-i18n]")) {
        translateElement(element);
    }

    for (const button of document.querySelectorAll("[data-language]")) {
        button.setAttribute("aria-pressed", String(button.dataset.language === language));
    }
}

for (const button of document.querySelectorAll("[data-language]")) {
    button.addEventListener("click", () => {
        language = button.dataset.language;

        try {
            localStorage.setItem(storageKey, language);
        } catch {
            // Keep the selected language for the current page.
        }

        renderLanguage();
    });
}

renderLanguage();
