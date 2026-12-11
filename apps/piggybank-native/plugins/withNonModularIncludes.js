// React Native Firebase headers include React-Core headers that are not in a module. With static frameworks Xcode 16 stops
// on that. This lets those pods build: it sets one build setting on every pod after `pod install`.
const { withPodfile } = require('expo/config-plugins');
const MARK = '# piggybank: allow non-modular includes';
module.exports = (config) => withPodfile(config, (c) => {
  if (c.modResults.contents.includes(MARK)) return c;
  c.modResults.contents = c.modResults.contents.replace(
    /post_install do \|installer\|/,
    `post_install do |installer|\n    ${MARK}\n    installer.pods_project.targets.each do |t|\n      t.build_configurations.each { |b| b.build_settings['CLANG_ALLOW_NON_MODULAR_INCLUDES_IN_FRAMEWORK_MODULES'] = 'YES' }\n    end`
  );
  return c;
});
