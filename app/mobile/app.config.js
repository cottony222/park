// 앱 이름은 app/shared/config/app.json에서 가져온다. 이름이 바뀌면 그 파일만 고친다.
const shared = require('../shared/config/app.json');

module.exports = ({ config }) => ({
  ...config,
  name: shared.appName,
  slug: 'supplement-app',
  scheme: 'supplementapp',
  ios: { ...config.ios, bundleIdentifier: `${shared.bundleIdPrefix}` },
  android: { ...config.android, package: shared.bundleIdPrefix },
  splash: { backgroundColor: shared.colors.background },
  extra: { ...config.extra, appName: shared.appName, mascotName: shared.mascotName },
});
