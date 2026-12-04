/**
 * i18n helper — creates a translation function from the merged
 * "translations" objects of all viewModels (list, add, card, form, group, global).
 *
 * Usage:
 *   const t = createT(viewModel)
 *   t("add")        -> "Ajouter"
 *   t("unknown", "Fallback") -> "Fallback"
 */

/**
 * Merges all translations from a flattened viewModel into one dictionary.
 * Later sources override earlier ones (add > list, etc.).
 * @param {Object} viewModel - { list, add, card, form, group, global }
 * @returns {Object} Merged translations
 */
export function mergeTranslations(viewModel) {
    const merged = {}
    const sources = [viewModel.list, viewModel.add, viewModel.card, viewModel.form, viewModel.group, viewModel.global]
    for (const src of sources) {
        if (src && src.translations) Object.assign(merged, src.translations)
    }
    return merged
}

/**
 * Creates a translate function.
 * @param {Object} translations - Merged translations dictionary
 * @returns {Function} t(key, fallback?) -> string
 */
export function createT(translations = {}) {
    return function t(key, fallback) {
        const val = translations[key]
        if (val != null && val !== "") return val
        return fallback != null ? fallback : key
    }
}
