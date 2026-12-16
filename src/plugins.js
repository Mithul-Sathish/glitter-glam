// Every plug-in feature module is imported here, once, for its side effects
// (each one calls registerSideButton / registerMenuPopup / registerFeatureInit
// from src/features.js). Add one import line per feature.
import './onboarding.js'; // first-session flow guides (home + wardrobe), popup hold
import './battle/plugin.js'; // Style Battle: one-time "new mode" invite
import './capsule.js'; // Glam Capsule machine: side button (free capsule timer), news popup
import './pass.js'; // Glam Pass: season track, Glam XP, weekly/daily quests, titles
