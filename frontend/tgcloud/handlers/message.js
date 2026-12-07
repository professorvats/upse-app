import { api } from 'sdk';

export default async function (message) {
  if (message.chat.type !== 'private' || !/^\/start(?:@\w+)?(?:\s|$)/.test(message.text ?? '')) return;
  const bot = await api.getMe();
  await api.sendMessage({
    chat_id: message.chat.id,
    text: 'Practice a quiz or challenge your study group.',
    reply_markup: { inline_keyboard: [[{ text: 'Play Quiz Battle', url: `https://t.me/${bot.username}?startapp` }]] },
  });
}
