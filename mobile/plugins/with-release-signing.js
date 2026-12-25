// Signs release builds with the key described in credentials/keystore.properties (never in git).
// Without that file a release build gets Android's public debug key: good for testing only.
const { withAppBuildGradle } = require('expo/config-plugins');

const CONFIG = `        release {
            def keyFile = rootProject.file('../credentials/keystore.properties')
            if (keyFile.exists()) {
                def key = new Properties()
                keyFile.withInputStream { key.load(it) }
                storeFile rootProject.file('../credentials/' + key['storeFile'])
                storePassword key['storePassword']
                keyAlias key['keyAlias']
                keyPassword key['keyPassword']
            }
        }
`;

module.exports = (config) => withAppBuildGradle(config, (c) => {
  let s = c.modResults.contents;
  if (!s.includes('credentials/keystore.properties')) {
    s = s.replace(/signingConfigs \{\n/, (m) => m + CONFIG);
    const before = s;
    s = s.replace(/(release \{\n\s*\/\/ Caution![\s\S]*?)signingConfig signingConfigs\.debug/, "$1signingConfig rootProject.file('../credentials/keystore.properties').exists() ? signingConfigs.release : signingConfigs.debug");
    if (s === before) throw new Error('with-release-signing: the release block of build.gradle has changed');
  }
  c.modResults.contents = s;
  return c;
});
