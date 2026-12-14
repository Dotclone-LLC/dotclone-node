# Dotclone Node.js library

The official Node.js / TypeScript library for the [Dotclone API](https://dotclone.com/pages/api-reference/):
AI voice and chat agents, phone calls, campaigns, text to speech and voice cloning.

> **Beta (0.1).** Method names follow the API reference and may still change before 1.0.

## Install

The package is not on npm yet. Install the beta from GitHub:

```sh
npm install github:Dotclone-LLC/dotclone-node
```

Once it is published, this will be `npm install @dotclone/node`.

Node.js 18 or newer. No dependencies: it uses the `fetch` built into Node.js.

## Quick start

Create a secret API key in the Dotclone app (**API Keys**), then:

```sh
export DOTCLONE_API_KEY="sk_live_..."
```

```ts
import Dotclone from '@dotclone/node';

const client = new Dotclone(); // reads DOTCLONE_API_KEY

// Place a call with one of your published agents
const call = await client.calls.create({
  workflow_id: 'YOUR_AGENT_ID',
  to_number: '+14155551234',
});
console.log(call.id, call.status);
```

With CommonJS: `const { Dotclone } = require('@dotclone/node');`

Keep the secret key on your server. Never put it in a website or mobile app: the client
refuses to run in a browser for that reason.

## What you can do

| Area | Methods |
|---|---|
| `client.agents` | `list`, `get`, `create`, `update`, `delete`, `publish` |
| `client.calls` | `create`, `list`, `listAll`, `get`, `end`, `delete`, `stats` |
| `client.calls.campaigns` | `create`, `list`, `listAll`, `get`, `update`, `start`, `pause`, `cancel`, `delete` |
| `client.chats` | `start`, `sendMessage`, `get`, `end`, `list`, `listAll`, `stats` |
| `client.phoneNumbers` | `list`, `get`, `update`, `delete`, `getForwarding`, `setForwarding`, `createSipTrunk` |
| `client.phoneProviders` | `list`, `get` |
| `client.tts` | `generate`, `multiVoice`, `preview`, `enhance`, `download`, `status`, `voices`, `providers`, `modelSettings`, `userSettings`, `updateUserSettings` |
| `client.voices` | `list`, `clone`, `delete`, `preview`, `cloneProviders` |

Each method matches one endpoint in the [API reference](https://dotclone.com/pages/api-reference/).
Parameter names are the API's own (`workflow_id`, `to_number`, ...), so the reference and
this library read the same.

### Chat with an agent

```ts
const chat = await client.chats.start({ workflow_id: 'YOUR_CHAT_AGENT_ID', customer_name: 'Ana' });
const reply = await client.chats.sendMessage(chat.session_id, 'Do you have a table for two tonight?');
console.log(reply.response);
await client.chats.end(chat.session_id, { reason: 'completed' });
```

### Text to speech

```ts
const result = await client.tts.generate({
  text: 'Hello! Thanks for calling.',
  voice_id: 'EXAVITQu4vr4xnSDxMaL',
  provider: 'elevenlabs',
  speed: 1.0,
});
await client.tts.download(result, 'hello.mp3');
```

### Every page of results

`listAll` fetches more pages as you loop:

```ts
for await (const call of client.calls.listAll({ status: 'completed', date_range: 'last_7_days' })) {
  console.log(call.id);
}
```

### Clone a voice

```ts
const voice = await client.voices.clone({
  name: 'Support voice',
  provider: 'elevenlabs',
  audio_files: ['sample1.mp3', 'sample2.wav'], // paths, Blobs, or { name, data }
});
```

## Errors

Every error extends `DotcloneError`. When the API answers with an error status you get an
`APIStatusError` subclass with `status`, `message` (the API's own text) and `body`:

| Class | When |
|---|---|
| `BadRequestError` | 400 / 422: a parameter is missing or invalid |
| `AuthenticationError` | the API key is missing, wrong or revoked |
| `InsufficientCreditsError` | 402: not enough credit |
| `PermissionDeniedError` | 403: the key may not do this |
| `NotFoundError` | 404 |
| `ConflictError` | 409 |
| `RateLimitError` | 429; `retryAfter` is the wait in seconds |
| `InternalServerError` | 5xx |
| `APIConnectionError` / `APITimeoutError` | no response |

```ts
import Dotclone, { InsufficientCreditsError, NotFoundError } from '@dotclone/node';

try {
  await client.calls.create({ workflow_id: 'YOUR_AGENT_ID', to_number: '+14155551234' });
} catch (err) {
  if (err instanceof InsufficientCreditsError) console.log('Top up your balance first.');
  else if (err instanceof NotFoundError) console.log('No such agent.');
  else throw err;
}
```

## Retries and timeouts

Busy or failed requests are retried twice with backoff. A request that creates something
(a call, a chat message, speech) is only retried on 429 "too many requests", so a call is never
placed twice.

```ts
const client = new Dotclone({
  timeout: 30_000, // ms per attempt (default 60 000)
  maxRetries: 0,   // default 2
});
```

## Options

| Option | Default |
|---|---|
| `apiKey` | `DOTCLONE_API_KEY` |
| `baseURL` | `DOTCLONE_BASE_URL` or `https://api.dotclone.com` |
| `timeout` | `60000` ms |
| `maxRetries` | `2` |
| `defaultHeaders` | none |
| `fetch` | the global `fetch` (pass your own for proxies or tests) |

## Development

```sh
npm install
npm test        # builds, then runs the offline tests (no network)
```

## Licence

MIT
