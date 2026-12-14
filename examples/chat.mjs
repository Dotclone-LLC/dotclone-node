// A short conversation with a chat agent. Agent replies use credit.
import Dotclone from '@dotclone/node';

const client = new Dotclone();
const chat = await client.chats.start({ workflow_id: process.env.AGENT_ID, customer_name: 'Ana' });
const reply = await client.chats.sendMessage(chat.session_id, 'Do you have a table for two tonight?');
console.log(reply.response);
await client.chats.end(chat.session_id, { reason: 'completed' });
