import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalRoom } from '../src/battle/room.js';
import { THEMES } from '../src/battle/themes.js';

const avatar = {
  eq: { hair: 'hair_waves_choc', dress: 'dress_day_pink', shoes: 'shoes_flat_pink' },
  skin: 1, look: {},
};
function local(opts = {}) {
  return createLocalRoom({ me: { name: 'You', avatar }, owned: Object.values(avatar.eq), firstBattle: true, ...opts });
}

test('a preview uses the real theme and consumes none of the dressing timer', () => {
  const room = local({ recentThemes: THEMES.slice(1).map(t => t.id) });
  const joins = [];
  room.on('join', ({ player }) => joins.push(player));
  room.update(120000);
  assert.equal(room.phase, 'lobby');
  assert.equal(room.preview.id, THEMES[0].id);
  room.start({ previewed: true });
  room.start({ previewed: true });
  room.update(16);
  assert.equal(room.phase, 'dress');
  assert.equal(room.timeLeft(), 90000);
  assert.equal(room.theme, room.preview);
  assert.ok(room.rack.length);
  assert.equal(joins.length, 8);
  assert.equal(joins.filter(p => p.isBot).length, 7);
});

test('quick voting preserves runway votes, never auto-rates the rest or changes the field', () => {
  const room = local();
  room.start({ previewed: true });
  room.update(16);
  room.openBallot();
  assert.equal(room.phase, 'dress');
  room.submitLook(avatar);
  room.update(600);
  assert.equal(room.walker, room.meId);
  const [, a, b, c] = room.order;
  assert.equal(room.vote(a, 4), false);
  room.update(room.timeLeft());
  assert.equal(room.walker, a);
  assert.ok(room.vote(a, 4));
  room.openBallot();
  assert.equal(room.phase, 'vote');
  assert.equal(room.timeLeft(), 30000);
  assert.equal(room.walker, null);
  assert.equal(room.vote(room.meId, 5), false);
  assert.ok(room.vote(b, 3));
  room.doneVoting();
  room.openBallot();
  room.update(900);
  assert.equal(room.phase, 'results');
  assert.deepEqual(room.myVotes, { [a]: 4, [b]: 3 });
  assert.equal(room.results.length, 8);
  assert.ok(room.results.every(r => r.votes === 7));
  const marks = id => room.results.find(r => r.id === id).received[room.meId];
  assert.equal(marks(a), 4);
  assert.equal(marks(b), 3);
  assert.equal(marks(c), undefined);
});

test('the full show still walks all eight looks and honours a saved challenge', () => {
  const room = local({
    firstBattle: false, themeId: 'royal', recentThemes: ['royal'],
    challenger: { name: 'Friend', avatar, targetAvg: 4.2 },
  });
  room.start({ previewed: true });
  room.update(16);
  assert.equal(room.timeLeft(), 75000);
  assert.equal(room.theme.id, 'royal');
  assert.equal(room.players.filter(p => p.isBot).length, 6);
  room.update(room.timeLeft());
  const walked = [];
  while (room.phase === 'runway' && walked.length <= 8) {
    walked.push(room.walker);
    if (room.walker !== room.meId) assert.ok(room.vote(room.walker, 4));
    room.update(room.timeLeft());
  }
  assert.equal(new Set(walked).size, 8);
  assert.equal(room.phase, 'vote');
  room.update(room.timeLeft());
  assert.equal(room.phase, 'results');
  assert.equal(room.results.find(r => r.id === 'challenger').avg, 4.2);
  assert.equal(Object.keys(room.myVotes).length, 7);
});
