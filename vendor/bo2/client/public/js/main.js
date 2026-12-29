/**
 * Back-office application entry point.
 * Registers routes, applies the auth guard, starts the router.
 */

import { route, beforeEach, notFound, startRouter, navigate, getCurrentPath } from "./core/router.js?v=110"
import { getState, restoreSession } from "./core/store.js?v=110"
import { h } from "./core/dom.js?v=110"

import { loginView } from "./views/login.js?v=110"
import { dashboardView } from "./views/dashboard.js?v=110"
import { usersView } from "./views/users.js?v=110"
import { productsView } from "./views/products.js?v=110"
import { ordersView } from "./views/orders.js?v=110"
import { settingsView } from "./views/settings.js?v=110"
import { renderBoPage } from "./core/engine.js?v=131"
import { listProperties } from "./core/propertyRenderer.js?v=115"
import { layout } from "./components/layout.js?v=110"
import { renderBoNavbar } from "./components/navbar.js?v=110"

// Wrapper fetch global : marque les appels comme XHR (le middleware répond alors 401
// au lieu d'une redirection 302 suivie silencieusement) et redirige vers le login sur 401
// (jeton access expiré et non renouvelable)
const nativeFetch = window.fetch
window.fetch = async (input, init = {}) => {
    const headers = new Headers(init.headers || (typeof input === "object" && input.headers) || {})
    headers.set("X-Requested-With", "XMLHttpRequest")
    const res = await nativeFetch(input, { ...init, headers })
    if (res.status === 401) {
        window.location.href = "/user/login"
        throw new Error("Session expirée")
    }
    return res
}

// Dropdown "Plusieurs valeurs..." des cellules link : rendu dans un portail unique
// appendé à <body> (hors de tout contexte d'empilement : .bo-right-panel z-index:10,
// overflow du conteneur de liste) et affiché en fixed au survol, à la façon d'un tooltip
const multiPortal = document.createElement("div")
multiPortal.className = "bo-multi-drop bo-multi-portal"
multiPortal.style.display = "none"
document.body.appendChild(multiPortal)
let multiTrigger = null

function hideMultiPortal() {
    multiPortal.style.display = "none"
    multiTrigger = null
}

document.addEventListener("mouseover", (e) => {
    const trigger = e.target.closest && e.target.closest(".bo-multi")
    if (trigger) {
        if (trigger === multiTrigger) return
        const drop = trigger.querySelector(".bo-multi-drop")
        if (!drop) return
        drop.style.display = "none" // le portail prend le relais (évite le double affichage)
        multiTrigger = trigger
        multiPortal.innerHTML = drop.innerHTML
        multiPortal.style.display = "block"
        const r = trigger.getBoundingClientRect()
        const w = multiPortal.offsetWidth
        let left = r.left
        if (left + w > window.innerWidth - 8) left = Math.max(8, window.innerWidth - w - 8)
        multiPortal.style.left = `${left}px`
        multiPortal.style.top = `${r.bottom + 2}px`
    } else if (multiTrigger && !multiTrigger.contains(e.target) && !multiPortal.contains(e.target)) {
        hideMultiPortal()
    }
})
document.addEventListener("mouseout", (e) => {
    if (multiTrigger && !multiTrigger.contains(e.relatedTarget) && !multiPortal.contains(e.relatedTarget)) hideMultiPortal()
})
document.addEventListener("scroll", hideMultiPortal, true)

// Demo route: renders a viewModel-driven page from doc/example-viewModel-*/
async function demoViewModelView(params) {
    const entity = params.entity || "subscription"
    const base = `doc/example-viewModel-${entity}/`
    const actions = ["list", "add", "card", "form", "group", "global", "acl"]
    const viewModel = {}
    await Promise.all(actions.map(async (a) => {
        try {
            const res = await fetch(`${base}${a}.json`)
            if (res.ok) viewModel[a] = await res.json()
            else viewModel[`err_${a}`] = res.status
        } catch (e) { viewModel[`exc_${a}`] = String(e) }
    }))

    // Mock rows for the demo list
    // Mock rows for the demo list — keys aligned with viewModel properties
    const firstNames = ["Elisa", "Abdraman", "Sophie", "Lucas", "Marie", "Jean", "Inès", "Hugo", "Léa", "Thomas", "Camille", "Nina", "Paul", "Chloé", "Adam", "Emma", "Louis", "Jade", "Raphaël", "Alice"]
    const lastNames = ["Da Cruz Pereira", "Abakar", "Martin", "Petit", "Dupont", "Bernard", "Robert", "Richard", "Durand", "Moreau"]
    const programs = ["Bachelor Carrières Juridiques P", "M1 droit du travail et ressources humaines P", "M2 droit des affaires et de l'entreprise L", "M1 droit de l'entreprise et du numérique P"]
    const statuses = ["admitted", "registered", "international", "renewal", "alumni"]
    const regimes = ["initial", "apprentissage", "contrat_pro", "campus_france"]
    const rows = []
    for (let i = 0; i < 51; i++) {
        const fn = firstNames[i % firstNames.length]
        const ln = lastNames[i % lastNames.length]
        rows.push({
            id: 251 + i,
            place_id: i % 3 === 0 ? "2" : "1",
            place_name: i % 3 === 0 ? "Lyon" : "Paris",
            program_id: String(3 + (i % 3)),
            program_name: programs[i % programs.length],
            level: String(1 + (i % 5)),
            group_id: i % 4 === 0 ? [39, 84] : i % 4 === 1 ? [56] : [],
            is_elearning: i % 2 === 0 ? "1" : "0",
            n_title: i % 5 === 0 ? "M." : "Mme",
            n_first: fn,
            n_last: ln,
            n_fn: `${ln.toUpperCase()} ${fn}`,
            email: `${fn.toLowerCase()}.${ln.split(" ")[0].toLowerCase()}${i}@demo.fr`,
            tel_cell: i % 3 === 0 ? "" : `+336${String(10000000 + i)}`,
            ine: i % 7 === 0 ? "" : `10012${String(50000 + i)}HA`,
            cvec: i % 5 === 0 ? "" : `PAR${String(1000 + i)}X`,
            birth_date: `200${4 + (i % 4)}-${String(1 + (i % 12)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")}`,
            nationality: i % 6 === 0 ? "allemande" : "française",
            start_date: "2026-09-01",
            end_date: "2027-08-31",
            email_work: i % 4 === 0 ? `${fn.toLowerCase()}@ecole.fr` : "",
            status: statuses[i % statuses.length],
            regime: regimes[i % regimes.length],
            has_access: i % 10 === 0 ? "0" : "1",
        })
    }

    const page = renderBoPage(viewModel, {
        userRole: "responsible",
        rows,
        onAction: (action, payload) => console.log("[bo2] action:", action, payload),
    })

    // Real back-office navbar when the session cookie is accepted; demo navbar otherwise
    let navbarEl = null
    try {
        navbarEl = await renderBoNavbar({ app: "mes_notes", tab: "exam" })
    } catch {
        navbarEl = null
    }

    return layout(`Demo: ${entity}`, page, navbarEl)
}

// Restore session from localStorage
restoreSession()

// ---------- Auth guard ----------
beforeEach((path) => {
    const { isAuthenticated } = getState()
    if (path === "/login") {
        // If already logged in, redirect to dashboard
        return isAuthenticated ? "/" : true
    }
    // All other routes require authentication (demo routes allowed for dev)
    if (path.startsWith("/demo/") || path.startsWith("/index/")) return true
    return isAuthenticated ? true : "/login"
})

// Back-office page pendant of bo/index/:application/:tab?entity=...&view=...
// Config comes from the real bo/:action/:entity?view=... endpoints (session cookie),
// rows from /core/v1/:entity.
async function boIndexView(params) {
    const raw = getCurrentPath()
    const q = new URLSearchParams(raw.split("?")[1] || "")
    const entity = q.get("entity") || "subscription"
    const view = q.get("view") || "default"

    // Initial batch: list/card/global/acl only. bo/add, bo/group and bo/form are
    // loaded LAZY by the engine when their panel opens (loaders below).
    const actions = ["list", "card", "global", "acl"]
    const viewModel = {}
    for (const a of actions) {
        const res = await fetch(`/bo/${a}/${entity}?view=${view}`, { credentials: "include" })
        if (res.redirected || !res.ok) {
            window.location.href = "/user/login"
            throw new Error("bo index: not authenticated")
        }
        viewModel[a] = await res.json()
    }

    // Rows from the core API (columns = list properties, order/limit/where from config);
    // calendar view and consistency check also need the date/time columns
    const listParams = viewModel.list.params || {}
    // Extra columns needed by calendar view and consistency conflict detection:
    // start_date/start_time plus the consistency resource fields and overlay fields
    const extraCols = new Set()
    if (listParams.calendarView || listParams.consistency) { extraCols.add("start_date"); extraCols.add("start_time") }
    if (listParams.consistency && listParams.consistency.rules) {
        const cr = listParams.consistency.rules.conflictResources || {}
        for (const r of Object.values(cr)) for (const f of (r.fields || [])) extraCols.add(f)
        const ov = listParams.consistency.rules.overlay || {}
        if (ov.time) extraCols.add(ov.time)
        if (ov.duration) extraCols.add(ov.duration)
    }
    const cols = [...new Set([...Object.keys(listProperties(viewModel.list)), ...extraCols])].join(",")
    // Conflict detection runs over the whole table, not just the displayed/filtered rows:
    // fetch id + resource/overlay columns without where/limit
    let consistencyRows = null
    if (listParams.consistency && listParams.consistency.rules) {
        const cr = listParams.consistency.rules.conflictResources || {}
        const ccols = new Set(["id"])
        for (const r of Object.values(cr)) for (const f of (r.fields || [])) ccols.add(f)
        const ov = listParams.consistency.rules.overlay || {}
        if (ov.time) ccols.add(ov.time)
        if (ov.duration) ccols.add(ov.duration)
        if (!ccols.has("start_date")) ccols.add("start_date")
        if (!ccols.has("start_time")) ccols.add("start_time")
        const cres = await fetch(`/core/v1/${entity}?columns=${[...ccols].join(",")}&limit=100000`, { credentials: "include" })
        const cdata = cres.ok ? await cres.json() : []
        consistencyRows = Array.isArray(cdata) ? cdata : (cdata.rows || [])
    }
    const onQuery = async ({ where = "", order = "", limit = 1000 } = {}) => {
        const url = `/core/v1/${entity}?columns=${cols}&limit=${limit}` +
            (order ? `&order=${order}` : "") +
            (where ? `&where=${encodeURIComponent(where)}` : "")
        const rres = await fetch(url, { credentials: "include" })
        const rdata = rres.ok ? await rres.json() : []
        return Array.isArray(rdata) ? rdata : (rdata.rows || [])
    }
    // Reload bo/list on every list refetch: vector/link properties (modalities,
    // rows[].links) are computed server-side by bo/list and would otherwise
    // stay stale after group link upserts or other users' inputs.
    const reloadListModel = async () => {
        const res = await fetch(`/bo/list/${entity}?view=${view}`, { credentials: "include" })
        if (res.redirected || !res.ok) throw new Error(`bo/list/${entity} -> ${res.status}`)
        return res.json()
    }
    // Lazy viewModel loaders: bo/add (panel opening + Clear), bo/group (group
    // panel opening) and bo/form (form modal opening) are fetched on demand.
    const loadViewModel = async (action) => {
        const res = await fetch(`/bo/${action}/${entity}?view=${view}`, { credentials: "include" })
        if (res.redirected || !res.ok) throw new Error(`bo/${action}/${entity} -> ${res.status}`)
        return res.json()
    }

    // Real navbar (also gives the user role for ACL)
    let navbarEl = null
    let userRole = "responsible"
    try {
        navbarEl = await renderBoNavbar({ app: params.application, tab: params.tab })
        const u = navbarEl._config && navbarEl._config.user
        if (u) {
            userRole = Array.isArray(u.role) ? u.role[0] : u.role
            // Theme comes from the session user (profile.theme loaded in the JWT at login)
            if (u.theme === "dark" || u.theme === "light") {
                document.documentElement.setAttribute("data-mode", u.theme)
            }
        }
    } catch {
        navbarEl = null
    }

    // Initial rows are fetched by the engine (initPage) once bo/add is loaded,
    // so the initial where can be computed from the fresh add model.
    const page = renderBoPage(viewModel, {
        userRole,
        consistencyRows,
        onQuery,
        reloadListModel,
        loadAddModel: () => loadViewModel("add"),
        loadGroupModel: () => loadViewModel("group"),
        loadFormModel: () => loadViewModel("form"),
        onAction: (action, payload) => console.log("[bo2] action:", action, payload),
    })

    return layout(`${params.application} / ${params.tab}`, page, navbarEl)
}

// ---------- Routes ----------
route("/login", loginView)
route("/", dashboardView)
route("/users", usersView)
route("/products", productsView)
route("/orders", ordersView)
route("/settings", settingsView)
route("/demo/:entity", demoViewModelView)
route("/index/:application/:tab", boIndexView)

// ---------- 404 page ----------
notFound(() => {
    return h("div", { class: "bo-not-found" }, [
        h("h1", { textContent: "404" }),
        h("p", { textContent: "This page does not exist." }),
        h("a", { href: "#/", class: "btn btn-primary", textContent: "Back to dashboard" }),
    ])
})

// ---------- Startup ----------
const app = document.getElementById("app")

// If no hash, go to root
if (!window.location.hash) {
    navigate("/")
}

startRouter(app)
