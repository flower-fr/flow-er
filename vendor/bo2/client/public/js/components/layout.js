/**
 * Layout — horizontal FL-UI navbar on top + centered content.
 */

import { h, initials } from "../core/dom.js?v=101"
import { getState, logout } from "../core/store.js?v=101"
import { navigate } from "../core/router.js?v=101"
import { toast } from "../components/toast.js?v=101"

const NAV_ITEMS = [
    { path: "/", icon: "📊", label: "Dashboard" },
    { path: "/orders", icon: "🛒", label: "Orders" },
    { path: "/products", icon: "📦", label: "Products" },
    { path: "/users", icon: "👥", label: "Users" },
    { path: "/settings", icon: "⚙️", label: "Settings" },
]

/**
 * Builds the layout with a horizontal FL-UI navbar.
 * @param {string} title - Page title
 * @param {string|HTMLElement} content - Page content
 * @returns {HTMLElement}
 */
export function layout(title, content, navbarEl = null) {
    const { user } = getState()
    const currentPath = window.location.hash.replace(/^#/, "") || "/"

    const navLinks = NAV_ITEMS.map((item) =>
        h("li", {}, [
            h("a", {
                href: `#${item.path}`,
                class: `nav-link ${currentPath === item.path ? "active" : ""}`,
                textContent: `${item.icon} ${item.label}`,
            }),
        ])
    )

    const navbar = h("nav", { class: "navbar" }, [
        h("a", { class: "navbar-brand bo-brand", href: "#/" }, ["⚙️ BackOffice"]),
        h("ul", { class: "navbar-nav" }, navLinks),
        h("div", { class: "bo-navbar-actions" }, [
            h("div", {
                class: "bo-user-chip",
                onClick: () => {
                    logout()
                    toast("Logged out successfully.", "info")
                    navigate("/login")
                },
                title: "Log out",
            }, [
                h("div", { class: "bo-avatar", textContent: initials(user?.name) }),
                h("span", { textContent: user?.name || "" }),
            ]),
            h("button", {
                class: "btn btn-outline-secondary btn-sm",
                id: "boModeBtn",
                textContent: "DARK MODE",
                onClick: () => {
                    const mode = window.flToggleMode()
                    document.getElementById("boModeBtn").textContent =
                        mode === "dark" ? "LIGHT MODE" : "DARK MODE"
                },
            }),
        ]),
    ])

    // No page title: the active menu link in the navbar indicates the screen
    const contentEl = h("main", { class: "bo-content" })
    if (typeof content === "string") {
        const wrap = h("div", {})
        wrap.innerHTML = content
        contentEl.appendChild(wrap)
    } else if (content instanceof HTMLElement) {
        contentEl.appendChild(content)
    }

    return h("div", { class: "bo-layout" }, [navbarEl || navbar, contentEl])
}
