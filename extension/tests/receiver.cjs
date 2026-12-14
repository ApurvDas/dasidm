// Stand in for the desktop on a test-only pipe. The Firefox native host stays real.
const net = require('node:net');
const fs = require('node:fs');
const [, , pipe, log, origin] = process.argv;
if (!/^ffcheck[a-f0-9]{32}$/.test(pipe)) throw new Error('Expected a disposable pipe');

let retried = false;
let shared = 0;
const server = net.createServer((socket) => {
  let body = '';
  socket.on('error', () => socket.destroy());
  socket.setEncoding('utf8');
  socket.on('data', (part) => {
    body += part;
    if (!body.includes('\n')) return;
    socket.pause();
    const message = JSON.parse(body);
    if (message.type === 'ping') {
      socket.end(JSON.stringify({ app: 'DasIDM', ok: true, version: 'test-receiver' }) + '\n');
      return;
    }
    const url = new URL(message.url);
    if (url.origin !== origin) throw new Error('Unexpected non-fixture request');
    const name = url.pathname.slice(1);
    const accepted = name === 'shared.bin' ? ++shared % 2 === 1 :
      !['fallback.bin', 'refused.bin', 'twice.bin', 'redirectedfallback.bin'].includes(name) &&
      !(name === 'retry.bin' && retried);
    if (name === 'retry.bin') retried = true;
    fs.appendFileSync(log, JSON.stringify([name, accepted]) + '\n');
    // Let the next request enter the real native host before the first reply.
    const delay = ['shared.bin', 'refused.bin', 'twice.bin', 'parallel.bin', 'accepted.bin'].includes(name) ? 350 : 0;
    setTimeout(() => socket.end(JSON.stringify({ accepted }) + '\n'), delay);
  });
});
server.listen('\\\\.\\pipe\\dasidm-browser-' + pipe, () => console.log('ready'));
