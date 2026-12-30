// Every plug-in feature module is imported here, once, for its side effects
// (each one calls registerSideButton / registerMenuPopup / registerFeatureInit
// from src/features.js). Add one import line per feature.
import './onboarding.js'; // first-session flow guides (home + wardrobe), popup hold
import './battle/plugin.js'; // Style Battle: one-time "new mode" invite
import './capsule.js'; // Glam Capsule machine: side button (free capsule timer), news popup
import './pass.js'; // Glam Pass: season track, Glam XP, weekly/daily quests, titles
import './league.js'; // Weekly Style Leagues: 20-stylist groups, Glam Points, promotion/demotion, week results
import './boutique.js'; // My Boutique (idle coins, welcome-back popup) + Pets (imports ./pets.js: companions, daily care)
import './viral/plugin.js'; // Friends & Sharing: FRIENDS side button (look codes, challenge links, Photo Booth)
import './masteryplugin.js'; // Minigame mastery: Daily Featured Game / star-reward ribbon on the home Minigames card
import './music.js'; // background music: local playlist (Settings -> Music), paused in background tabs and during ads
import './covers/plugin.js'; // Cover Star magazine studio and album
import './sweep.js'; // drag through sparkles on the debut runway and in Star Catch
import './puzzleplugin.js'; // Daily Puzzle after the attendance gift
import './battle/remixplugin.js'; // remix and undo in the battle dressing room
import './twins/plugin.js'; // Bestie Sync blind outfit game and two-player reveals
import './pose.js'; // tap the home model for a short pose
import './glamfx.js'; // ribbon and sparkle effects for live outfit previews
import './requests/plugin.js'; // Boutique styling requests and thank-you cards
import './runwayphotos.js'; // optional photo timing game in Fashion Show
