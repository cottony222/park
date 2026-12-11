// app/shared(설정값·문구·데이터)를 앱에서 불러올 수 있게 Metro 감시 범위에 넣는다.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.watchFolders = [path.resolve(__dirname, '../shared')];
module.exports = config;
