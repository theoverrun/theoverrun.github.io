// v2.25: what everyone says, in one place, with plenty of each so lines rarely repeat.
// line(key) deals lines from a shuffled pile, so you hear every line in a pile before any comes round again.
export const LINES = {
  // Enlinement Korp soldiers
  'korp.spot': ['Hey! Stop right there!', 'Survivor spotted!', 'Over here, I see one!', 'Freeze!', 'Got a runner!', 'Contact! Survivor on the move!', 'There! By the wall!',
    'You are out past curfew!', 'Hands where I can see them!', 'Base, I have eyes on a survivor.', 'Do not make me chase you!', 'Got you now!', 'Movement! Over there!', 'Stay where you are!'],
  'korp.lost': ['Where did they go?', 'Lost them. Spread out.', 'They were just here...', 'Check behind the crates.', 'Anyone see where that one went?', 'Gone again. Typical.',
    'They cannot have gone far.', 'Keep your eyes open.', 'I swear they were right there.', 'Base, I lost visual.', 'Sneaky little scavenger.', 'Look in the bins.'],
  'korp.wake': ['Tighten up, someone is around.', 'Ugh... my head. They are close.', 'Base, I got hit. Stay sharp.', 'Who turned the lights off? Oh. It was my face.', 'Ow. Okay. That was rude.',
    'Somebody knocked me out! Everyone up!', 'My helmet has a dent in it now.', 'I am up, I am up. Where are they?', 'Note to self: look behind you.', 'They got the jump on me. Watch your backs.'],
  'korp.noRadio': ['Where is my radio?!', 'My radio... someone took my radio!', 'Who took my radio? That is Korp property!', 'Great. No radio. Sarge will love this.', 'Hello? Base? Oh, right. No radio.', 'They nicked my radio. Unbelievable.'],
  'korp.bin': ['I saw you get in there!', 'Come on out of there.', 'Nice try. Out you come.', 'That bin is not a house. Out!', 'I can hear you breathing in there.', 'Knock knock. Korp here.'],
  'korp.chase': ['You are mine!', 'Stop right there!', 'Runner! I have got this one!', 'You can run, but I have cardio!', 'Nobody outruns the Korp!', 'Get back here!', 'I have been training for this!', 'Cut them off!'],
  'korp.clear': ['Area clear.', 'Nothing here. Moving back.', 'Clear. Must have slipped away.', 'All quiet. Back to my post.', 'Nothing. Probably a rat.', 'Clear. I hate this shift.', 'Fine. Back to patrol.', 'Nobody. False alarm.'],
  // soldiers talking among themselves when they do not know you are there
  'korp.idle': ['Twelve hours on this street. My feet are crying.', 'Did you hear? The Enforcer flattened a whole checkpoint because the coffee was cold.', 'Sarge says curfew starts at six. It is always six.',
    'I joined the Korp for the free boots. Nobody said walking.', 'If you see a kid with a racket, call it in.', 'Drones get the night shift. Lucky drones.', 'My mum thinks I work in a bank.',
    'They want the whole city tidy by Friday. Tidy!', 'Why do we lock up people who just want snacks?', 'Do not tell anyone, but I am scared of the Enforcer too.', 'Another report of a girl with a bat. Probably nothing.',
    'Is it me, or are there more cages every week?', 'I heard the Tower has a canteen. With pudding.', 'Keep it down. Something feels off tonight.', 'One more patrol, then I am done. I said that yesterday.',
    'The new helmets do not fit. Mine squeaks.', 'Someone keeps taking stuff from our crates.', 'Lights stay on, rules stay on. That is the Korp way.'],
  'drone.spot': ['Human detected.', 'Target acquired.', 'Survivor located.', 'Motion detected.', 'Curfew violation logged.', 'Heat signature found.', 'Unknown citizen. Alerting.', 'Please remain still.', 'Scanning. Match found.', 'Intruder in sector.'],
  'drone.idle': ['Sector clear. Sector clear.', 'Scanning.', 'Curfew is in effect. Thank you.', 'All citizens are safe and happy.', 'Battery at sixty percent.', 'Please report suspicious behaviour.'],
  // the Enforcer (you never see him hurt anyone: he grabs and carries you off)
  'enf.caught': ['Got you. Curfew is over.', 'Nobody runs from me.', 'Lights out, scavenger.', 'That is the end of the road.', 'Back in the cage you go.', 'You made this too easy.', 'Rules are rules.', 'Hush now. It is over.'],
  'enf.arrive': ['What happened here?', 'Who called me out at this hour?', 'Somebody has been busy.', 'Let me see who is making a mess.', 'I can smell scavengers.'],
  'enf.leave': ['Nobody here. I am leaving.', 'Waste of my time.', 'Fine. Next time.', 'They got lucky. Back to the Tower.'],
  'enf.chase': ['I see you!', 'You cannot hide from me.', 'Run all you like.', 'Every step you take, I take two.', 'Come here, little one.', 'The Tower wants you back.', 'Stop running. It only makes me cross.'],
  // prisoners
  'pris.beg': ['Please, help us!', 'Hey! Over here! Get us out!', 'Please, they took the key. One of the guards has it.', "Don't leave us here!", 'Is someone there? Help!', 'Please, I have a family.',
    'One of the guards has the key. Search them when they are down!', 'Psst! Over here! Quietly!', 'We have been in here for days.', 'Are you with the resistance? Please say yes.', 'I can hear the drones coming. Hurry!'],
  'pris.freed': ['You came for us? Thank you! We will wait by the exit.', 'Finally! I will head for the way out and keep my head down.', 'I owe you one. See you at the exit.', 'Free! I can feel my legs again!',
    'I knew someone would come. I will be at the exit.', 'Thank you, thank you. I am going, I am going.', 'Remind me to bake you something.', 'Let us get out of here before they come back.'],
  'pris.left': ['Wow. Thanks for nothing.', "Seriously? You're just leaving?", 'Great. Some hero you are.', "Fine! Go! We'll rot in here.", 'You suck, you know that?', 'Come back! Please?', 'I will remember your face.'],
  'pris.hq': ['It feels good to be safe.', 'I am keeping this place tidy for you.', 'Thanks for getting me out.', 'If you see my friends out there, bring them home too.', 'The Korp will not find us here.',
    'I made a little bed out of jackets. It is great.', 'Do you need anything? I can sweep. I am good at sweeping.', 'I still hear drones in my sleep. Not here, though.', 'Somebody said there is soup tonight.', 'You are kind of a legend around here.'],
};

const bags = new Map(), lastOf = new Map();
export function line(key, pool = LINES[key]) {
  if (!pool || !pool.length) return '';
  let bag = bags.get(key);
  if (!bag || !bag.length || bag.size !== pool.length) {
    bag = pool.map((_, i) => i);
    for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
    if (bag.length > 1 && bag[bag.length - 1] === lastOf.get(key)) [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1], bag[0]];
    bag.size = pool.length; bags.set(key, bag);
  }
  const i = bag.pop(); lastOf.set(key, i);
  return pool[i];
}
// deal one exchange (a list of lines) from a pile of exchanges, the same way
export function exchange(key, pool) { const i = pool.indexOf(line(key, pool)); return pool[i]; }
