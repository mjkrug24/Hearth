// Links that open one place in Hearth, used by the installed app's shortcuts (manifest.json) and by notifications.
// They are hashes, not query strings, so the cached app at "/" loads them offline too.
export const shortcutLinks={
 '#shopping':{go:'shopping',section:'list'},
 '#food-log':{go:'meals',section:'today'},
 '#tasks':{go:'tasks',section:''},
 '#security':{go:'security',section:''},
 '#calendar':{go:'calendar',section:''},
};
