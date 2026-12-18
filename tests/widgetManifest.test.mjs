import assert from 'node:assert/strict';
import test from 'node:test';
import withDigitalWellbeing from '../plugins/withDigitalWellbeing.js';

test('Android recognizes six widget providers after fresh and repeated prebuilds', async () => {
  const config = withDigitalWellbeing({ name: 'test', slug: 'test' });
  const application = { $: { 'android:name': '.MainApplication' } };
  const manifest = { $: {}, application: [application] };
  const apply = () => config.mods.android.manifest({
    ...config,
    modRequest: { platform: 'android', modName: 'manifest', introspect: false },
    modResults: { manifest },
  });
  const verify = () => {
    assert.equal(application.receiver.length, 6);
    for (const receiver of application.receiver) {
      assert.equal(receiver.$['android:exported'], 'false');
      const metadata = receiver['meta-data'].map(item => item.$);
      const providers = metadata.filter(item => item['android:name'] === 'android.appwidget.provider');
      assert.equal(providers.length, 1);
      assert.match(providers[0]['android:resource'], /^@xml\/widget_\w+_info$/);
      assert.ok(!metadata.some(item => item['android:name'] === 'android.appwidget'));
    }
  };
  await apply();
  verify();
  const first = application.receiver[0]['meta-data'];
  first[0].$['android:name'] = 'android.appwidget';
  first.push({ $: { 'android:name': 'other.metadata' } });
  await apply();
  await apply();
  verify();
  assert.equal(application.receiver[0]['meta-data'][0].$['android:name'], 'other.metadata');
});
