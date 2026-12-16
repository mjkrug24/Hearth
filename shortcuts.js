// Links that open one place in Hearth, used by the installed app's shortcuts (manifest.json).
// They are hashes, not query strings, so the cached app at "/" loads them offline too.
export const shortcutLinks={
 '#shopping':{go:'shopping',section:'list'},
 '#food-log':{go:'meals',section:'today'},
 '#workouts':{go:'workouts',section:''},
 '#calendar':{go:'calendar',section:''},
};
