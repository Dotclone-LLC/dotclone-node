// node examples/list-agents.mjs   (with DOTCLONE_API_KEY set)
import Dotclone from '@dotclone/node';

const client = new Dotclone();
for (const agent of await client.agents.list()) {
  console.log(agent.id, agent.agent_name);
}
