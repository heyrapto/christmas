export interface DialogueLine {
  speaker: 'penguin' | 'snowman';
  text: string;
  durationMs: number;
}

export const PENGUIN_SNOWMAN_CONVERSATIONS: DialogueLine[][] = [
  [
    { speaker: 'penguin', text: 'Hey Snowy! Look at those lights!', durationMs: 2200 },
    { speaker: 'snowman', text: 'Warmest night of the year, Pip!', durationMs: 2200 },
    { speaker: 'penguin', text: 'Want to skate around the tree?', durationMs: 2100 },
    { speaker: 'snowman', text: "I'm rooted in snow—spin for us!", durationMs: 2400 },
  ],
  [
    { speaker: 'penguin', text: 'Are your twig arms chilly?', durationMs: 2100 },
    { speaker: 'snowman', text: 'Not with this cozy scarf and lights!', durationMs: 2400 },
    { speaker: 'penguin', text: 'Merry Christmas, friend!', durationMs: 2000 },
    { speaker: 'snowman', text: 'Merry Christmas, little skater!', durationMs: 2300 },
  ],
  [
    { speaker: 'snowman', text: 'Did you peek inside the gifts?', durationMs: 2200 },
    { speaker: 'penguin', text: "Shh! They're full of Christmas letters!", durationMs: 2400 },
    { speaker: 'snowman', text: 'Save a fireside note for me!', durationMs: 2300 },
  ],
];
