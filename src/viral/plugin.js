// Viral loops plug-in (src/plugins.js imports this once): the FRIENDS side
// button on the home screen (Friends & Sharing panel, Photo Booth, look codes,
// challenge links). Challenge/look links themselves are routed at boot by
// main.js -> viralBoot() (src/viral/challenge.js).

import { registerSideButton } from '../features.js';
import { friendsBadge } from './social.js';
import { openFriends } from './friends.js';

registerSideButton({
  id: 'friends',
  icon: 'heart',
  color: 0xff6f91,
  order: 40,
  label: () => 'FRIENDS',
  badge: () => friendsBadge(),
  onTap: (scene) => openFriends(scene, () => scene.buildSideButtons && scene.buildSideButtons()),
});
