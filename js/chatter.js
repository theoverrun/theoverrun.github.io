// v2.15: the main characters talk as a raid goes on. Each moment has a few short exchanges; 'me' is whoever you play,
// 'stan' and 'chloe' only speak when they are with you. Each moment plays once a raid (some a couple of times).
export const CHAT = {
  start: {
    1: [
      [['me', 'Okay. Car parts, then the highway. Easy.'], ['stan', 'You said easy last time too.']],
      [['me', 'Stay low. The Korp love a highway.'], ['chloe', 'I love hitting things on highways.']],
    ],
    2: [
      [['me', 'Three houses. Somebody has to still be in here.'], ['stan', 'I know these houses. Mind the stairs.']],
      [['me', 'Quiet street. Too quiet.'], ['chloe', 'Say that again and I bonk you.']],
    ],
    3: [
      [['me', 'The drone yard. Keep your head down.'], ['stan', 'I hate this place. I hate it so much.']],
      [['me', 'Listen for the whirring and move when it stops.'], ['chloe', 'Or I knock them out of the sky. Faster.']],
    ],
    4: [
      [['me', 'The Tower. This is where it all comes from.'], ['stan', 'Big building, big guy in a coat. Great.']],
      [['me', 'One floor at a time. We can do this.'], ['chloe', 'I can do this. You can watch.']],
    ],
    free: [
      [['me', 'Nobody waiting on us today. Grab what we can.'], ['stan', 'And maybe find a sandwich.']],
      [['me', 'The city is ours to pick through.'], ['chloe', 'Last one to a chest buys lunch.']],
    ],
  },
  part: [
    [['me', 'One part in. Keep them coming.'], ['stan', 'Look at us, doing a good job.']],
    [['me', 'That fits. Next one.'], ['chloe', 'Faster, please. I am bored.']],
    [['me', 'Got it in. How many more?'], ['stan', 'Less than before. That is maths.']],
  ],
  exit: [
    [['me', 'The way out is open. Move!'], ['stan', 'Best words I have heard all day.']],
    [['me', "We're out of here. Go, go!"], ['chloe', 'Race you there.']],
  ],
  release: [
    [['me', 'That siren. He is coming.'], ['stan', 'The coat guy? The coat guy. Oh no.']],
    [['me', 'Enforcer. Find somewhere to hide.'], ['chloe', 'Or we fight him. No? Fine. Hiding.']],
  ],
  camp: [
    [['me', 'They are free. Get them home safe.'], ['stan', 'Hi! We are the good guys!']],
    [['me', 'Out you come. Follow us.'], ['chloe', 'Keep up. I do not wait.']],
  ],
  room: [
    [['me', 'Never been through here before.'], ['stan', 'Smells like old socks.']],
    [['me', 'New spot. Check every corner.'], ['chloe', 'Every corner. Got it. Starting with that one.']],
    [['me', 'Stay sharp. We do not know this place.'], ['stan', 'I do not know any place. I live in a basement.']],
  ],
  hurt: [
    [['me', 'I am hurt. Need to lie low a bit.'], ['stan', 'Stay behind me. I am big.']],
    [['me', 'That hurt. Careful now.'], ['chloe', 'Who did that? Point at them.']],
  ],
  quiet: [
    [['me', 'Keep moving. Look for anything shiny.']],
    [['stan', 'Do you think the Korp have snacks?'], ['me', 'Focus, Stan.']],
    [['chloe', 'This is taking forever.'], ['me', 'Then help me look.']],
    [['me', 'Check the map if you get lost. Tab.']],
    [['stan', 'My feet hurt.'], ['me', 'Your feet always hurt.']],
    [['chloe', 'I bet I can knock out more soldiers than you.'], ['me', 'Not a game, Chloe.'], ['chloe', 'Everything is a game.']],
  ],
};
// how many times a moment can play in one raid
export const CHAT_MAX = { start: 1, part: 3, exit: 1, release: 1, camp: 2, room: 3, hurt: 2, quiet: 4 };
