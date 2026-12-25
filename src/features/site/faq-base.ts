// The general questions: true whatever the prices are, so they need no figures. faq.ts adds the ones with numbers.
export const FAQ: ReadonlyArray<{ question: string; answer: string }> = [
  { question: 'What is PiggyBank?', answer: 'PiggyBank is a crypto card. You top it up with crypto and pay with it where cards are accepted. You get the card and manage it through our Telegram bot.' },
  { question: 'How do I get a card?', answer: 'Open the Telegram bot and press Start. The bot shows each step, and our team replies in the same chat if you get stuck.' },
  { question: 'Which coins and networks can I top up with?', answer: 'The Coins and networks page lists every coin and network the card accepts today. If a coin is missing there, the card does not take it yet.' },
  { question: 'What does it cost?', answer: 'The Fees and limits page shows the schedule, each line with its source and the date it was last checked. For anything not listed, ask in the bot.' },
  { question: 'What does this website keep about me?', answer: 'An email address if you leave one, your Telegram name when you write to the bot, and a first-party count of page visits. Card numbers never touch this website: card details stay with the card issuer.' },
  { question: 'Do I talk to a person?', answer: 'Yes, whenever you want one. Messages in the Telegram bot land in our team inbox and our team replies. Simple questions may get an automated answer first. Ask for a person and one takes over. Outside support hours the bot says so and we answer when support opens.' },
  { question: 'Is this investment advice?', answer: 'No. PiggyBank is a way to spend crypto you already hold. Crypto prices move, and nothing on this site tells you what to buy, sell or hold.' }
];
