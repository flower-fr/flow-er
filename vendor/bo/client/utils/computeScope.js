import computeCalendar from "./computeCalendar.js"

// Convertit "JJ/MM/AAAA" en "AAAA-MM-JJ", ou null si le format est invalide
const toISODate = (raw) => {
    const m = String(raw ?? "").trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
    if (!m) return null
    return `${m[3]}-${m[2]}-${m[1]}`
}

export default function computeScope(keys, properties, form, calendars, screen_id) {
    const field = (name) => form.querySelector(`#flAdd-${name}-${screen_id}`)

    // Lit toutes les modalités sélectionnées d'un select multiple,
    // ou splitte une valeur texte "1,2" 
    const readValues = (el) => {
        if (!el) return []
        if (el instanceof HTMLSelectElement && el.multiple) {
            return [...el.selectedOptions].map(o => o.value.trim()).filter(Boolean);
        }
        return String(el.value ?? "").split(",")
            .map(v => v.trim())
            .filter(Boolean)
    }

    const iterators = {}
    for (const key of keys) iterators[key] = properties[key]

    // 1. Un vecteur de valeurs { key, value } par itérateur
    const entries = Object.entries(iterators)
        .map(([key, def]) => {
            if (def.type === "date") {
                const start = toISODate(field(key)?.value)
                if (!start) return null // champ absent ou vide -> itérateur neutre

                let weekDays = null
                const daysField = field(`days_${key}`)
                weekDays = [...daysField.selectedOptions].map(o => Number(o.value))
                const dates = computeCalendar(start, def.frame, calendars, weekDays)
                if (!dates.length) return null // aucune date générée -> neutre aussi

                return dates.map(date => ({ key, value: date }))
            }

            const values = readValues(field(key))
                .map(v => (isNaN(Number(v)) ? v : Number(v)));

            if (!values.length) return null; // option B : itérateur neutre
            return values.map(value => ({ key, value }));
        })
        .filter(Boolean)

    // Les itérateurs de type date en premier (ordre des clés du résultat)
    const ordered = [
        ...entries.filter(v => iterators[v[0].key].type === "date"),
        ...entries.filter(v => iterators[v[0].key].type !== "date"),
    ]

    // 2. Produit cartésien
    return (ordered.length) ? ordered.reduce(
        (acc, vector) => acc.flatMap(combo =>
            vector.map(item => ({ ...combo, [item.key]: item.value }))
        ),
        [{}]
    )
        : []

}