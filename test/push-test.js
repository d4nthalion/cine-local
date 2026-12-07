// node test/push-test.js — notificaciones push (server/push.js) con un Firebase de mentira
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { Push } = require('../server/push');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-push-'));
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  fs.writeFileSync(path.join(dir, 'firebase-service-account.json'), JSON.stringify({
    client_email: 'sa@proj.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    token_uri: 'https://oauth2.googleapis.com/token'
  }));
  fs.writeFileSync(path.join(dir, 'google-services.json'), JSON.stringify({
    project_info: { project_number: '123', project_id: 'proj' },
    client: [{ client_info: { mobilesdk_app_id: '1:123:android:abc', android_client_info: { package_name: 'com.cinelocal.android' } }, api_key: [{ current_key: 'KEY' }] }]
  }));

  const calls = [];
  const fetch = async (url, o) => {
    calls.push({ url, o });
    if (url.includes('oauth2')) {
      const jwt = new URLSearchParams(o.body.toString()).get('assertion').split('.');
      assert.ok(crypto.verify('RSA-SHA256', Buffer.from(jwt[0] + '.' + jwt[1]), publicKey, Buffer.from(jwt[2], 'base64url')), 'JWT firmado');
      assert.strictEqual(JSON.parse(Buffer.from(jwt[1], 'base64url')).scope, 'https://www.googleapis.com/auth/firebase.messaging');
      return { ok: true, json: async () => ({ access_token: 'AT', expires_in: 3600 }) };
    }
    const tok = JSON.parse(o.body).message.token;
    if (tok.startsWith('dead')) return { ok: false, status: 404, text: async () => '{"error":{"status":"NOT_FOUND","details":[{"errorCode":"UNREGISTERED"}]}}' };
    return { ok: true, text: async () => '{}' };
  };
  const due = { Ana: 100, Luis: 0 };
  const push = new Push(dir, { fetch, due: u => due[u] || 0, env: {}, log: { error() {} } });
  assert.ok(push.enabled);
  assert.deepStrictEqual(push.config().android, { projectId: 'proj', senderId: '123', appId: '1:123:android:abc', apiKey: 'KEY' });

  const T1 = 'tok-ana-1'.padEnd(30, 'x'), T2 = 'dead-luis'.padEnd(30, 'x');
  push.register('Ana', T1, 'Pixel');
  push.register('Luis', T2, 'Moto');
  assert.throws(() => push.register('Ana', 'corto'), /Token/);

  // lo que ya tenía al registrar el móvil no se avisa
  push.pending = new Set(['ana', 'luis']);
  await push.flush();
  assert.strictEqual(calls.length, 0, 'nada nuevo: nada');

  // algo nuevo para Ana: un aviso a su móvil, de prioridad alta y sólo de datos
  due.Ana = 200;
  push.pending = new Set(['ana']);
  await push.flush();
  const sends = calls.filter(c => c.url.includes('fcm'));
  assert.strictEqual(sends.length, 1);
  assert.ok(sends[0].url.includes('/projects/proj/messages:send'));
  assert.strictEqual(sends[0].o.headers.Authorization, 'Bearer AT');
  const msg = JSON.parse(sends[0].o.body).message;
  assert.deepStrictEqual(msg.data, { t: 'check' });
  assert.strictEqual(msg.android.priority, 'HIGH');
  assert.ok(!msg.notification);

  // otra vez lo mismo: ya se le avisó
  push.pending = new Set(['ana']);
  await push.flush();
  assert.strictEqual(calls.filter(c => c.url.includes('fcm')).length, 1);

  // un móvil que Firebase ya no conoce se olvida; el token OAuth se reutiliza
  due.Luis = 300;
  push.pending = new Set(['luis']);
  await push.flush();
  assert.ok(!push.store.data.devices[T2], 'móvil desinstalado: fuera');
  assert.strictEqual(calls.filter(c => c.url.includes('oauth2')).length, 1);
  assert.deepStrictEqual(push.users(), ['Ana']);

  // sin los ficheros de Firebase, apagado
  const off = new Push(fs.mkdtempSync(path.join(os.tmpdir(), 'cl-push-')), { fetch, env: {} });
  assert.ok(!off.enabled);
  assert.deepStrictEqual(off.config(), { enabled: false });
  off.wake(['Ana']);

  push.store.flushSync();
  console.log('push OK');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
