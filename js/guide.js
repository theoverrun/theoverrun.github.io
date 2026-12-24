// v2.43: the Guide. What the game is for in one sentence, and every mechanic a player needs, in the order a new
// player meets them. Each one shows once at the bottom of the screen the first time it matters (a Tip line, not a
// bubble), and all of them can be read again on the Guide page (side menu and pause menu).
export const GOAL = 'Sneak into a Korp zone, grab what you can, free who you can, and get out alive. What you carry out builds your camp and your kit for the next raid.';

// key: the keyboard line, touch: the line for touch screens (when it differs)
export const GUIDE = [
  { id: 'goal', title: 'The raid', text: 'Your list is in the top left. Take each part to where it goes, then reach the way out. Only what you carry out is yours.' },
  { id: 'basics', title: 'Moving', text: 'A and D to move, Space to jump, hold S to crouch. J swings, E uses things. Esc pauses, and the Guide there explains everything.', touch: 'The stick moves you. Jump, Hit and Use are on the right. The pause button has the Guide, which explains everything.' },
  { id: 'search', title: 'Searching', text: 'Hold E at a crate, bin or knocked-out soldier to search it. What you find goes in your backpack.', touch: 'Hold Use at a crate, bin or knocked-out soldier to search it. What you find goes in your backpack.' },
  { id: 'seen', title: 'Being seen', text: 'A soldier who sees you stops and aims. Get out of sight, hide, or hit him first. A hit from behind, before he sees you, knocks him out in one.' },
  { id: 'fight', title: 'Fighting', text: 'J swings. Three swings in a row end with a finisher, and heavy weapons can hold J until the ring fills to charge one. Every weapon needs a moment between swings, and heavy ones wait longest.', touch: 'Hit swings. Three swings in a row end with a finisher, and heavy weapons can hold Hit until the ring fills to charge one. Every weapon needs a moment between swings, and heavy ones wait longest.' },
  { id: 'shield', title: 'Shield troopers', text: 'The shield stops hits from the front. Get behind them, jump and swing down, or break the guard with a charged swing, then hit while the bar runs.' },
  { id: 'laser', title: 'Lasers', text: 'Red beams set off the alarm. Jump the low ones, crouch under the high ones, or smash the post with your weapon.' },
  { id: 'hide', title: 'Hiding', text: 'Press E at a dumpster, wardrobe or shed to hide. Anyone who sees you get in will pull you out.', touch: 'Press Use at a dumpster, wardrobe or shed to hide. Anyone who sees you get in will pull you out.' },
  { id: 'drone', title: 'Drones', text: 'A drone that spots you calls in more Korp. Shoot it with your sidearm (H) or get out of its light.', touch: 'A drone that spots you calls in more Korp. Shoot it with your sidearm or get out of its light.' },
  { id: 'camp', title: 'Prisoners', text: 'One guard carries the cage key. Knock the guards out and search them for it. People you free run for the exit and join your camp.' },
  { id: 'dealer', title: 'Traders', text: 'A trader is tied up somewhere in each chapter. Press E to cut them free, then get out. They open a shop at your camp.', touch: 'A trader is tied up somewhere in each chapter. Press Use to cut them free, then get out. They open a shop at your camp.' },
  { id: 'enforcer', title: 'The Enforcer', text: 'The alarm brings the Enforcer. You cannot beat him: hide, or throw scrap (T) to pull him away. If he catches you, the raid is over.', touch: 'The alarm brings the Enforcer. You cannot beat him: hide, or throw scrap to pull him away. If he catches you, the raid is over.' },
  { id: 'bagfull', title: 'Backpack full', text: 'Drop something from your backpack in the inventory (M), or get out. What you carry goes to your stash at camp.', touch: 'Drop something from your backpack with the Bag button, or get out. What you carry goes to your stash at camp.' },
  { id: 'exit', title: 'Getting out', text: 'The way out is open. Get there to keep what you carry. On Raider and Overrun, if you get caught first, the Korp keeps what you found.' },
  { id: 'city', title: 'Free Roam', text: 'The whole city is open. Your panel lists jobs, a Korp Captain and a vault for everyone here. Anyone else who presses Free Roam joins this city, and nobody can hurt another player.' },
  { id: 'downed', title: 'Down', text: 'You are down. A teammate can hold E on you to get you up before the dial over you runs out. More Korp near you, or a teammate far off, gives them longer.', touch: 'You are down. A teammate can hold Use on you to get you up before the dial over you runs out. More Korp near you, or a teammate far off, gives them longer.' },
  { id: 'revive', title: 'Helping someone up', text: 'A teammate is down. Hold E next to them to get them up before the dial over them runs out.', touch: 'A teammate is down. Hold Use next to them to get them up before the dial over them runs out.' },
  { id: 'camphq', title: 'Your camp', text: 'Scrap buys gear from the traders you rescue. Rescued people raise your camp rank. Each chapter you clear opens the next and teaches you a new move.' },
  { id: 'diff', title: 'Difficulty', text: 'Scout: keep what you find even if caught. Raider: only what you get out with counts. Overrun: more Korp, more scrap.' },
];
export const guideText = (e, touch) => (touch && e.touch) || e.text;
