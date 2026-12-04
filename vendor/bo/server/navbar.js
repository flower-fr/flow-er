const { assert } = require("../../../core/api-utils")

const navbarAction = async ({ req }, { context }) => 
{
    const application = assert.notEmpty(req.params, "application")
    const tab = assert.notEmpty(req.params, "tab")
    const locale = req.query.locale || "default"
    const config = context.config[`viewModel_navbar_${ application }`]
    if (config.title[locale]) config.title = config.title[locale]
    config.defaultTab = tab
    config.user = context.user
    Object.values(config.menu).forEach(entry => { 
        if (entry.label[locale]) entry.label = entry.label[locale]
        else if (entry.label["default"]) entry.label = entry.label["default"]
    })

    // Filter menu based on ACL and user role
    const userRoles = Array.isArray(context.user.role) ? context.user.role : [context.user.role]
    const allowedMenu = {}

    for (const [menuTabId, menuTab] of Object.entries(config.menu)) {
        // If no ACL, allow it
        if (!menuTab.acl || menuTab.acl.length === 0) {
            allowedMenu[menuTabId] = menuTab
            continue
        }

        // Check if the user's role is allowed for this menu tab
        const isAllowed = menuTab.acl.some(
            role => userRoles.includes(role) || role === "user"
        )

        if (isAllowed) allowedMenu[menuTabId] = menuTab
    }

    config.menu = allowedMenu

    // Applications switcher (viewModel_applications): same ACL filter + label localization
    config.application = application
    const appsCfg = context.config["viewModel_applications"]
    if (appsCfg && appsCfg.menu) {
        const apps = {}
        for (const [appId, entry] of Object.entries(appsCfg.menu)) {
            if (entry.acl && entry.acl.length && !entry.acl.some((role) => userRoles.includes(role) || role === "user")) continue
            if (entry.label && entry.label[locale]) entry.label = entry.label[locale]
            else if (entry.label && entry.label["default"]) entry.label = entry.label["default"]
            apps[appId] = entry
        }
        config.applications = { menu: apps }
    }

    return [200, config, "application/json"]
}

module.exports = navbarAction