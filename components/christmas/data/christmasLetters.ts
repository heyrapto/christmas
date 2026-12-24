export interface ChristmasLetterData {
  id: string;
  traditionLabel: string;
  postmark: string;
  title: string;
  salutation: string;
  paragraphs: string[];
  closing: string;
  signature: string;
  sealColor: string;
  accentColor: string;
  isPoem?: boolean;
}

export const CHRISTMAS_LETTERS: Record<string, ChristmasLetterData> = {
  'gift-burgundy': {
    id: 'gift-burgundy',
    traditionLabel: 'Victorian Fireside Blessing',
    postmark: 'December 25 · By Candlelight',
    title: 'A Blessing for Hearth & Home',
    salutation: 'Dearest Friend,',
    paragraphs: [
      'Outside, the winter night settles quiet and deep, wrapping every pine bough in fresh snow. Inside, may there always be a warm ember glowing for you—and a quiet corner where the rush of the world softens into peace.',
      'In the oldest Christmas tradition, a letter sent by winter post carries not grand declarations, but a simple wish: that your table stay generous, your heart stay unhurried, and the people you love sit close beside the fire.',
    ],
    closing: 'With warmth this Christmas night,',
    signature: 'Under the Evergreens',
    sealColor: '#6d1b24',
    accentColor: '#b98b48',
  },
  'gift-espresso': {
    id: 'gift-espresso',
    traditionLabel: 'Year-End Family Chronicle',
    postmark: 'Winter Solstice · Keepsake Edition',
    title: 'Notes on a Year Well Travelled',
    salutation: 'To Someone Cherished,',
    paragraphs: [
      'Every December invites us to pause beneath the lights and look back softly at the miles behind us—not counting only the big milestones, but the small, ordinary evenings that made the year worth living.',
      'Thank you for every kindness offered quietly, every laugh shared past midnight, and every moment you chose patience and grace. May the new year unfold gently ahead of you.',
    ],
    closing: 'Forever grateful,',
    signature: 'Your Winter Companion',
    sealColor: '#4a291e',
    accentColor: '#c9a063',
  },
  'gift-gold': {
    id: 'gift-gold',
    traditionLabel: 'North Pole Dispatch',
    postmark: 'Workshop Post · Express Sleigh',
    title: 'An Official Midnight Commendation',
    salutation: 'Warmest Greetings,',
    paragraphs: [
      'Our lookout penguins spotted your lantern glowing brightly through the December snow, and the workshop ledgers confirm what we already suspected: you brought genuine warmth into the lives around you this year.',
      'By decree of the Star at the top of the tree, you are hereby granted an abundance of slow mornings, warm cocoa, crisp winter air, and unexpected moments of wonder.',
    ],
    closing: 'Signed with stardust and cocoa,',
    signature: 'The Little Penguin & Friends',
    sealColor: '#9c712f',
    accentColor: '#6d1b24',
  },
  'gift-ivory': {
    id: 'gift-ivory',
    traditionLabel: 'Christmas Eve Verse',
    postmark: 'Midnight Chimes · Folio IV',
    title: 'Snowfall on the Pine',
    salutation: 'For Quiet Reading,',
    paragraphs: [
      'Soft falls the snow on branch and sill,\nWhile golden lanterns warm the chill;\nBeneath the boughs of deep evergreen,\nThe gentlest night the world has seen.',
      'May every ribbon loose its fold\nTo bless your days with quiet gold,\nAnd linger long past winter’s light—\nA peaceful heart, a starry night.',
    ],
    closing: 'Read beside the tree,',
    signature: 'Carols in the Snow',
    sealColor: '#7a252a',
    accentColor: '#a87d43',
    isPoem: true,
  },
  'gift-wine': {
    id: 'gift-wine',
    traditionLabel: 'Secret Keepsake Note',
    postmark: 'Wrapped in Velvet · No. 05',
    title: 'A Little Reminder to Keep',
    salutation: 'Dear You,',
    paragraphs: [
      'If this year asked more of you than you expected, let tonight be a soft exhale. You do not need to carry every yesterday into tomorrow.',
      'May the coming season surprise you with gentle mornings, brave new beginnings, music that makes you linger, and the unmistakable feeling of being right where you belong.',
    ],
    closing: 'Merry Christmas, truly,',
    signature: 'With Love & Light',
    sealColor: '#521521',
    accentColor: '#cfa25d',
  },
};
