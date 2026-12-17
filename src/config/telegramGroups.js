/**
 * YouDu's flea markets on Telegram. The /baraholka-dubai page lists them, and
 * blog articles about buying and selling secondhand open with buttons to them.
 * Member counts are rounded down and updated by hand.
 */
export const TELEGRAM_GROUPS = [
  {
    nameId: 'BaraholkaPage.group1Name',
    handle: '@baraholkadubae',
    url: 'https://t.me/baraholkadubae',
    members: 25000,
    descriptionId: 'BaraholkaPage.group1Description',
  },
  {
    nameId: 'BaraholkaPage.group2Name',
    handle: '@prodai_dubai',
    url: 'https://t.me/prodai_dubai',
    members: 22000,
    descriptionId: 'BaraholkaPage.group2Description',
  },
  {
    nameId: 'BaraholkaPage.group3Name',
    handle: '@dubaibaraholka',
    url: 'https://t.me/dubaibaraholka',
    members: 6000,
    descriptionId: 'BaraholkaPage.group3Description',
  },
];

// Blog articles that start with the buttons to the groups
export const TELEGRAM_GROUPS_ARTICLES = ['analog-avito-v-dubae', 'otdam-darom-dubai'];
