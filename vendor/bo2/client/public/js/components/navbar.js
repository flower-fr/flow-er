/**
 * Navbar — top bar driven by the back-office route
 *   GET /bo/navbar/:application/:tab?locale=default
 * (sessionCookieMiddleware protected; the browser sends the "access" cookie).
 *
 * Config mapping:
 *   logo / logoHeight  -> brand image (/logos/<logo>)
 *   menu               -> tabs; each entry: controller/action/params/query + label + acl
 *                         (acl already filtered server-side). Click = full-page redirect.
 *   defaultTab         -> active tab id
 *   user.n_fn          -> profile dropdown header
 *   profileMenu.toggleTheme -> theme toggle entry
 *   translations.changePassword / lightVsDarkMode / logOut -> profile menu labels
 *   (legacy keys "Change password" / "Light vs dark mode" / "Log out" still supported)
 */

import { h, escapeHtml } from "../core/dom.js?v=104"

/**
 * Fetches the navbar config and renders the navbar element.
 * Redirects to /user/login when the session cookie is rejected.
 * @param {Object} [opts]
 * @param {string} [opts.app] - Application name (ex. "mes_notes")
 * @param {string} [opts.tab] - Default tab (ex. "exam")
 * @returns {Promise<HTMLElement>}
 */
export async function renderBoNavbar({ app = "mes_notes", tab = "exam" } = {}) {
    const res = await fetch(`/bo/navbar/${app}/${tab}?locale=default`, { credentials: "include" })
    if (!res.ok || res.redirected) {
        window.location.href = "/user/login"
        throw new Error("navbar: not authenticated")
    }
    const cfg = await res.json()
    const tr = cfg.translations || {}
    const t = (key, legacy) => tr[key] || tr[legacy] || key

    // Brand: logo image
    const brandChildren = []
    if (cfg.logo) {
        brandChildren.push(h("img", {
            src: `/logos/${cfg.logo}`,
            height: cfg.logoHeight || "40",
            alt: cfg.title || "",
            title: cfg.title || "",
        }))
    }
    const brand = h("a", { class: "navbar-brand bo-brand", href: "/" }, brandChildren)

    // Menu tabs: full-page redirect to controller/action/params?query
    const items = Object.entries(cfg.menu || {}).map(([id, entry]) => {
        const params = entry.params ? `/${Object.values(entry.params).join("/")}` : ""
        const query = entry.query
            ? `?${Object.entries(entry.query).map(([k, v]) => `${k}=${v}`).join("&")}`
            : ""
        const route = `/${entry.controller}${ (entry.controller === "bo2") ? "/#" : "" }/${entry.action}${params}${query}`
        return h("li", {}, [
            h("a", {
                href: route,
                class: `nav-link ${id === cfg.defaultTab ? "active" : ""}`,
                id: `${id}-anchor`,
                textContent: entry.label,
            }),
        ])
    })

    // Applications switcher (right side, before the user menu): tabs from viewModel_applications
    const apps = (cfg.applications && cfg.applications.menu) || {}
    const appEntries = Object.entries(apps)
    const currentAppEntry = appEntries.find(([id]) => id === cfg.application)
    let appsBlock = null
    if (appEntries.length > 1) {
        const routeOf = (entry) => {
            const params = entry.params ? `/${Object.values(entry.params).join("/")}` : ""
            const query = entry.query
                ? `?${Object.entries(entry.query).map(([k, v]) => `${k}=${v}`).join("&")}`
                : ""
            return `/${entry.controller}${(entry.controller === "bo2") ? "/#" : ""}/${entry.action}${params}${query}`
        }
        const appsMenuEl = h("div", { class: "bo-profile-menu bo-apps-menu" }, appEntries.map(([id, entry]) =>
            h("a", {
                href: routeOf(entry),
                class: `bo-profile-item ${id === cfg.application ? "active" : ""}`,
                textContent: entry.label,
                // full reload even when only the hash changes (same-app switch)
                onClick: (e) => { e.preventDefault(); window.location.href = routeOf(entry) },
            })
        ))
        const appsBtn = h("a", {
            class: "bo-nav-glyph bo-apps-btn",
            href: "#",
            title: currentAppEntry ? currentAppEntry[1].label : "",
            html: `${escapeHtml(currentAppEntry ? currentAppEntry[1].label : "")} <i class="fas fa-chevron-down"></i>`,
            onClick: (e) => {
                e.preventDefault()
                e.stopPropagation()
                appsMenuEl.classList.toggle("open")
            },
        })
        document.addEventListener("click", (e) => {
            if (!appsMenuEl.contains(e.target) && e.target !== appsBtn) appsMenuEl.classList.remove("open")
        })
        appsBlock = h("div", { class: "bo-profile bo-apps" }, [appsBtn, appsMenuEl])
    }

    // Profile dropdown
    const menuEl = h("div", { class: "bo-profile-menu" }, [
        h("div", { class: "bo-profile-name", textContent: cfg.user ? cfg.user.n_fn : "" }),
        h("a", {
            class: "bo-profile-item",
            href: "#",
            textContent: t("lightVsDarkMode", "Light vs dark mode"),
            onClick: (e) => {
                e.preventDefault()
                if (window.flToggleMode) window.flToggleMode()
                // Persist the theme on the session profile (profile.theme via core/v1)
                const mode = document.documentElement.getAttribute("data-mode") === "dark" ? "dark" : "light"
                const pid = cfg.user && cfg.user.profile_id
                if (pid) {
                    fetch(`/core/v1/profile?id=${pid}`, {
                        method: "POST",
                        credentials: "include",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify([{ theme: mode }]),
                    }).catch((err) => console.error("[bo2] theme persist failed:", err))
                }
            },
        }),
        h("a", {
            class: "bo-profile-item",
            href: "/user/change-password",
            textContent: t("changePassword", "Change password"),
        }),
    ])
    const profileBtn = h("a", {
        class: "bo-nav-glyph bo-profile-btn",
        href: "#",
        title: cfg.user ? cfg.user.n_fn : "",
        html: "<i class=\"fas fa-user\"></i>",
        onClick: (e) => {
            e.preventDefault()
            e.stopPropagation()
            menuEl.classList.toggle("open")
        },
    })
    document.addEventListener("click", (e) => {
        if (!menuEl.contains(e.target) && e.target !== profileBtn) menuEl.classList.remove("open")
    })

    // Logout glyph (title = logOut translation)
    const logoutLink = h("a", {
        class: "bo-nav-glyph bo-logout",
        href: "/user/logout",
        title: t("logOut", "Log out"),
        html: "<i class=\"fas fa-sign-out-alt\"></i>",
    })

    const nav = h("nav", { class: "navbar bo-navbar" }, [
        brand,
        h("ul", { class: "navbar-nav" }, items),
        h("div", { class: "bo-navbar-actions" }, [
            ...(appsBlock ? [appsBlock] : []),
            h("div", { class: "bo-profile" }, [profileBtn, menuEl]),
            logoutLink,
        ]),
    ])
    nav._config = cfg
    return nav
}
