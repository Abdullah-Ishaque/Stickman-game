// =============================================================================
// relay.js — the game's built-in TURN RELAY (Metered.ca, app "stickman-duel").
//
// When two players' networks can't connect directly (strict routers, mobile
// data, school/office Wi-Fi), the game traffic is passed through this relay.
// Direct connections are always tried first, so the relay is only used when
// needed (it has a monthly data quota: see the Metered dashboard).
//
// These details are public on purpose: browsers need them to use the relay.
// If the quota is ever abused, create a new credential in the Metered
// dashboard (TURN Server -> Credentials) and paste it here.
// A player can also use their own relay in Settings -> Online.
// =============================================================================
export const BUILTIN_RELAY = {
  username: 'a472a07bc233a7bf20ed3d37',
  credential: 'dyyYngYoOdfasjCn',
  stun: 'stun:stun.relay.metered.ca:80',
  urls: [
    'turn:global.relay.metered.ca:80',
    'turn:global.relay.metered.ca:80?transport=tcp',
    'turn:global.relay.metered.ca:443',
    'turns:global.relay.metered.ca:443?transport=tcp',   // works even on networks that only allow web traffic
  ],
};
