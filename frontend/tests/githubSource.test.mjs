import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGitHubRepo, sourceUrlWithOptions, detectPort, detectCategory } from '../src/utils/githubSource.js';

test('only repository URLs are GitHub sources; options are kept in the fragment', () => {
  assert.deepEqual(parseGitHubRepo('https://github.com/drakmor/ShadowMountPlus'), { owner: 'drakmor', repo: 'ShadowMountPlus' });
  assert.deepEqual(parseGitHubRepo('https://github.com/a/b.git/#port=1'), { owner: 'a', repo: 'b' });
  assert.equal(parseGitHubRepo('https://github.com/a/b/releases'), null);
  assert.equal(parseGitHubRepo('https://example.com/a/b'), null);
  assert.equal(parseGitHubRepo('https://github.com/a/..'), null);
  assert.equal(sourceUrlWithOptions('https://github.com/a/b/', { port: 2121, category: 'Networking & Servers' }),
    'https://github.com/a/b#port=2121&category=Networking%20%26%20Servers');
  assert.equal(sourceUrlWithOptions('https://github.com/a/b#port=1', { port: 0, category: 'Nope' }), 'https://github.com/a/b');
});

test('port detection prefers the listening port and skips loader ports', () => {
  const readme = 'Send the payload to port 9021 with nc.\nThen open http://192.168.1.10:12800 in a browser.\nThe web UI listens on port 12800.';
  assert.equal(detectPort(readme, 'onionHEN'), 12800);
  assert.equal(detectPort('An ELF loader that accepts payloads on port 9021', 'elfldr'), 9021);
  assert.equal(detectPort('Connect with ftp to <PS5 IP>:2121', 'ftpsrv'), 2121);
  assert.equal(detectPort('The port is bound to 127.0.0.1 only; use port 2121.', 'zftpd'), 2121);
  assert.equal(detectPort('Works on firmware 4.03 and 10.01. Version 1.2.3', 'tool'), null);
});

test('category detection needs a clear signal', () => {
  assert.equal(detectCategory('A simple FTP server. Start the server and connect with any FTP client.'), 'Networking & Servers');
  assert.equal(detectCategory('Cheat menu and trainer for games'), 'Games');
  assert.equal(detectCategory('Just a tool'), null);
});
