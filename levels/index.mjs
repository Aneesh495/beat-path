import { authored, mixedTracks } from './tracks.mjs';
import { circuit, relay } from './relay.mjs';
import { custom } from './custom.mjs';
import { impossible } from './impossible.mjs';

export { authored, circuit, custom, impossible, mixedTracks, relay };
export const library = [relay, ...authored.filter(level => level !== relay), circuit, ...custom, ...impossible];
